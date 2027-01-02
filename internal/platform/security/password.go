package security

import (
	"context"
	"crypto/rand"
	"crypto/subtle"
	"encoding/base64"
	"errors"
	"fmt"
	"os"
	"runtime"
	"strconv"
	"strings"
	"sync"
	"sync/atomic"
	"time"

	"golang.org/x/crypto/argon2"
)

const (
	passwordAlgorithm   = "argon2id"
	passwordMemoryKiB   = 19 * 1024
	passwordIterations  = 2
	passwordParallelism = 1
	passwordSaltBytes   = 16
	passwordKeyBytes    = 32
)

// Upper bounds accepted from a stored hash. Current hashes use 19 MiB / t=2;
// the caps leave headroom for a future parameter upgrade while ensuring a
// corrupted or tampered database row cannot make verification allocate
// unbounded memory or CPU. Raising the current parameters above these caps
// requires raising the caps in the same change, or existing hashes would
// fail closed instead of verifying.
const (
	passwordMaxMemoryKiB  = 64 * 1024
	passwordMaxIterations = 8
	passwordMaxSaltBytes  = 64
)

// ErrPasswordBusy reports that password hashing/verification could not start
// because the bounded Argon2 work gate (see below) was saturated: either the
// wait queue was full or the wait exceeded its timeout. It is not a verdict
// on the password itself, so callers must not count it as a failed login;
// they should ask the client to retry (e.g. HTTP 429).
var ErrPasswordBusy = errors.New("password work busy: too many concurrent attempts, retry later")

// Argon2id allocates passwordMemoryKiB (19 MiB) per operation. Without a
// bound, a burst of simultaneous logins (e.g. a whole school signing in)
// allocates that per request and can exhaust instance memory long before CPU
// becomes the limit. All hashing and verification therefore pass through a
// process-wide gate:
//
//   - at most maxConcurrency operations run at once, bounding Argon2 memory
//     to maxConcurrency * 19 MiB (plus small per-operation overhead);
//   - at most maxQueue further callers wait; beyond that they fail fast with
//     ErrPasswordBusy instead of piling up goroutines and connections;
//   - a waiter gives up after waitTimeout (ErrPasswordBusy) or when its
//     context is cancelled (the context error), whichever comes first.
//
// Cancellation only applies while waiting: argon2.IDKey takes no context, so
// an operation that has started runs to completion (~tens of milliseconds).
//
// Tuning via environment (read once, on first use; invalid values fall back
// to the default, out-of-range values are clamped):
//
//	AUTH_ARGON2_MAX_CONCURRENCY  default min(4, GOMAXPROCS), range 1..32
//	AUTH_ARGON2_MAX_QUEUE        default 1024 (a 600-student school-morning
//	                             burst queues instead of being rejected), range 0..4096 (0 = no waiting)
//	AUTH_ARGON2_WAIT_TIMEOUT     default 20s (inside the 30s HTTP write
//	                             deadline; a queued burst drains in seconds), Go duration, max 60s (0 = wait
//	                             until the caller's context ends)
const (
	envArgon2MaxConcurrency = "AUTH_ARGON2_MAX_CONCURRENCY"
	envArgon2MaxQueue       = "AUTH_ARGON2_MAX_QUEUE"
	envArgon2WaitTimeout    = "AUTH_ARGON2_WAIT_TIMEOUT"

	argon2HardMaxConcurrency = 32
	argon2HardMaxQueue       = 4096
	argon2HardMaxWaitTimeout = 60 * time.Second
)

type passwordWorkGate struct {
	slots       chan struct{}
	maxQueue    int64
	waitTimeout time.Duration

	waiters      atomic.Int64
	inFlight     atomic.Int64
	peakInFlight atomic.Int64
}

func newPasswordWorkGate(maxConcurrency int, maxQueue int64, waitTimeout time.Duration) *passwordWorkGate {
	return &passwordWorkGate{
		slots:       make(chan struct{}, maxConcurrency),
		maxQueue:    maxQueue,
		waitTimeout: waitTimeout,
	}
}

// acquire blocks until a work slot is free, the queue is full, the wait
// timeout elapses, or ctx is done. The returned release func must be called
// exactly once when the Argon2 operation finishes.
func (g *passwordWorkGate) acquire(ctx context.Context) (func(), error) {
	if err := ctx.Err(); err != nil {
		return nil, err
	}

	// Fast path: a slot is free, no queueing.
	select {
	case g.slots <- struct{}{}:
		return g.track(), nil
	default:
	}

	if g.maxQueue == 0 {
		return nil, ErrPasswordBusy
	}
	if g.waiters.Add(1) > g.maxQueue {
		g.waiters.Add(-1)
		return nil, ErrPasswordBusy
	}
	defer g.waiters.Add(-1)

	var timeout <-chan time.Time
	if g.waitTimeout > 0 {
		timer := time.NewTimer(g.waitTimeout)
		defer timer.Stop()
		timeout = timer.C
	}

	select {
	case g.slots <- struct{}{}:
		if err := ctx.Err(); err != nil {
			// Cancelled at the moment the slot freed up: hand it back
			// rather than burning an Argon2 operation nobody awaits.
			<-g.slots
			return nil, err
		}
		return g.track(), nil
	case <-ctx.Done():
		return nil, ctx.Err()
	case <-timeout:
		return nil, ErrPasswordBusy
	}
}

// track records a newly occupied slot and returns its release func.
func (g *passwordWorkGate) track() func() {
	current := g.inFlight.Add(1)
	for {
		peak := g.peakInFlight.Load()
		if current <= peak || g.peakInFlight.CompareAndSwap(peak, current) {
			break
		}
	}
	var once sync.Once
	return func() {
		once.Do(func() {
			g.inFlight.Add(-1)
			<-g.slots
		})
	}
}

// passwordGate is the process-wide gate, built from the environment on first
// use. Tests in this package swap it for a small deterministic gate.
var passwordGate atomic.Pointer[passwordWorkGate]

func currentPasswordGate() *passwordWorkGate {
	if gate := passwordGate.Load(); gate != nil {
		return gate
	}
	gate := passwordGateFromEnv(os.Getenv)
	if passwordGate.CompareAndSwap(nil, gate) {
		return gate
	}
	return passwordGate.Load()
}

func passwordGateFromEnv(getenv func(string) string) *passwordWorkGate {
	maxConcurrency := min(4, max(1, runtime.GOMAXPROCS(0)))
	if parsed, err := strconv.Atoi(strings.TrimSpace(getenv(envArgon2MaxConcurrency))); err == nil {
		maxConcurrency = min(argon2HardMaxConcurrency, max(1, parsed))
	}

	maxQueue := int64(1024)
	if parsed, err := strconv.ParseInt(strings.TrimSpace(getenv(envArgon2MaxQueue)), 10, 64); err == nil {
		maxQueue = min(argon2HardMaxQueue, max(0, parsed))
	}

	waitTimeout := 20 * time.Second
	if parsed, err := time.ParseDuration(strings.TrimSpace(getenv(envArgon2WaitTimeout))); err == nil && parsed >= 0 {
		waitTimeout = min(argon2HardMaxWaitTimeout, parsed)
	}

	return newPasswordWorkGate(maxConcurrency, maxQueue, waitTimeout)
}

type argon2Parameters struct {
	MemoryKiB   uint32
	Iterations  uint32
	Parallelism uint8
	KeyBytes    uint32
}

func HashPassword(password string) (string, error) {
	return HashPasswordContext(context.Background(), password)
}

// HashPasswordContext is HashPassword with queueing governed by ctx: if the
// Argon2 gate is saturated it waits for a slot until ctx ends or the gate's
// wait timeout elapses, then returns ErrPasswordBusy (or the context error).
func HashPasswordContext(ctx context.Context, password string) (string, error) {
	release, err := currentPasswordGate().acquire(ctx)
	if err != nil {
		return "", err
	}
	defer release()

	salt := make([]byte, passwordSaltBytes)
	if _, err := rand.Read(salt); err != nil {
		return "", fmt.Errorf("generate password salt: %w", err)
	}

	hash := argon2.IDKey(
		[]byte(password),
		salt,
		passwordIterations,
		passwordMemoryKiB,
		passwordParallelism,
		passwordKeyBytes,
	)

	return fmt.Sprintf(
		"$%s$v=%d$m=%d,t=%d,p=%d$%s$%s",
		passwordAlgorithm,
		argon2.Version,
		passwordMemoryKiB,
		passwordIterations,
		passwordParallelism,
		base64.RawStdEncoding.EncodeToString(salt),
		base64.RawStdEncoding.EncodeToString(hash),
	), nil
}

func VerifyPassword(encoded, password string) bool {
	verified, err := VerifyPasswordContext(context.Background(), encoded, password)
	return err == nil && verified
}

// VerifyPasswordContext is VerifyPassword with queueing governed by ctx. A
// malformed stored hash returns (false, nil), exactly like a wrong password.
// The only errors are ErrPasswordBusy (gate saturated; not a failed login)
// and context errors while waiting for a slot.
func VerifyPasswordContext(ctx context.Context, encoded, password string) (bool, error) {
	params, salt, expected, err := decodePasswordHash(encoded)
	if err != nil {
		return false, nil
	}

	release, err := currentPasswordGate().acquire(ctx)
	if err != nil {
		return false, err
	}
	defer release()

	actual := argon2.IDKey(
		[]byte(password),
		salt,
		params.Iterations,
		params.MemoryKiB,
		params.Parallelism,
		params.KeyBytes,
	)

	return subtle.ConstantTimeCompare(actual, expected) == 1, nil
}

func PasswordHashNeedsUpgrade(encoded string) bool {
	params, _, _, err := decodePasswordHash(encoded)
	if err != nil {
		return true
	}

	return params.MemoryKiB != passwordMemoryKiB ||
		params.Iterations != passwordIterations ||
		params.Parallelism != passwordParallelism ||
		params.KeyBytes != passwordKeyBytes
}

func decodePasswordHash(encoded string) (argon2Parameters, []byte, []byte, error) {
	parts := strings.Split(encoded, "$")
	if len(parts) != 6 || parts[0] != "" || parts[1] != passwordAlgorithm {
		return argon2Parameters{}, nil, nil, errors.New("invalid password hash format")
	}

	versionText := strings.TrimPrefix(parts[2], "v=")
	version, err := strconv.Atoi(versionText)
	if err != nil || version != argon2.Version {
		return argon2Parameters{}, nil, nil, errors.New("unsupported argon2 version")
	}

	var memory uint64
	var iterations uint64
	var parallelism uint64
	for _, item := range strings.Split(parts[3], ",") {
		key, value, found := strings.Cut(item, "=")
		if !found {
			return argon2Parameters{}, nil, nil, errors.New("invalid argon2 parameters")
		}
		parsed, err := strconv.ParseUint(value, 10, 32)
		if err != nil {
			return argon2Parameters{}, nil, nil, errors.New("invalid argon2 parameter value")
		}
		switch key {
		case "m":
			memory = parsed
		case "t":
			iterations = parsed
		case "p":
			parallelism = parsed
		default:
			return argon2Parameters{}, nil, nil, errors.New("unknown argon2 parameter")
		}
	}

	if memory < 7*1024 ||
		memory > passwordMaxMemoryKiB ||
		iterations < 1 ||
		iterations > passwordMaxIterations ||
		parallelism < 1 ||
		parallelism > 32 {
		return argon2Parameters{}, nil, nil, errors.New("unsafe argon2 parameters")
	}

	salt, err := base64.RawStdEncoding.DecodeString(parts[4])
	if err != nil || len(salt) < 16 || len(salt) > passwordMaxSaltBytes {
		return argon2Parameters{}, nil, nil, errors.New("invalid argon2 salt")
	}

	expected, err := base64.RawStdEncoding.DecodeString(parts[5])
	if err != nil || len(expected) < 16 || len(expected) > 64 {
		return argon2Parameters{}, nil, nil, errors.New("invalid argon2 hash")
	}

	return argon2Parameters{
		MemoryKiB:   uint32(memory),
		Iterations:  uint32(iterations),
		Parallelism: uint8(parallelism),
		KeyBytes:    uint32(len(expected)),
	}, salt, expected, nil
}
