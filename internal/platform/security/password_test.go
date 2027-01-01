package security

import (
	"context"
	"errors"
	"strings"
	"sync"
	"testing"
	"time"
)

func TestPasswordHashRoundTrip(t *testing.T) {
	hash, err := HashPassword("StrongPass123")
	if err != nil {
		t.Fatal(err)
	}
	if !VerifyPassword(hash, "StrongPass123") {
		t.Fatal("expected password to verify")
	}
	if VerifyPassword(hash, "wrong-password") {
		t.Fatal("wrong password must not verify")
	}
	if PasswordHashNeedsUpgrade(hash) {
		t.Fatal("new hash should use current parameters")
	}
}

func TestPasswordHashesUseUniqueSalt(t *testing.T) {
	first, err := HashPassword("StrongPass123")
	if err != nil {
		t.Fatal(err)
	}
	second, err := HashPassword("StrongPass123")
	if err != nil {
		t.Fatal(err)
	}
	if first == second {
		t.Fatal("password hashes must differ because salts are unique")
	}
}

func TestMalformedPasswordHashFailsClosed(t *testing.T) {
	values := []string{
		"",
		"abc",
		"$argon2id$v=19$m=1,t=1,p=1$bad$bad",
		"$argon2id$v=18$m=19456,t=2,p=1$YWJjZGVmZ2hpamtsbW5vcA$YWJjZGVmZ2hpamtsbW5vcA",
	}
	for _, value := range values {
		if VerifyPassword(value, "StrongPass123") {
			t.Fatalf("malformed hash %q unexpectedly verified", value)
		}
	}
}

func TestPasswordHashIsSelfDescribing(t *testing.T) {
	hash, err := HashPassword("StrongPass123")
	if err != nil {
		t.Fatal(err)
	}
	if !strings.HasPrefix(hash, "$argon2id$v=19$m=19456,t=2,p=1$") {
		t.Fatalf("unexpected hash parameters: %s", hash)
	}
}

func BenchmarkHashPassword(b *testing.B) {
	for i := 0; i < b.N; i++ {
		if _, err := HashPassword("StrongPass123"); err != nil {
			b.Fatal(err)
		}
	}
}

// swapPasswordGate installs a deterministic gate for one test and restores the
// previous one afterwards. Tests using it must not run in parallel.
func swapPasswordGate(t *testing.T, gate *passwordWorkGate) {
	t.Helper()
	previous := passwordGate.Load()
	passwordGate.Store(gate)
	t.Cleanup(func() { passwordGate.Store(previous) })
}

func waitForWaiters(t *testing.T, gate *passwordWorkGate, want int64) {
	t.Helper()
	deadline := time.Now().Add(2 * time.Second)
	for gate.waiters.Load() != want {
		if time.Now().After(deadline) {
			t.Fatalf("waiters = %d, want %d", gate.waiters.Load(), want)
		}
		time.Sleep(time.Millisecond)
	}
}

// A 500-login burst must never run more Argon2 operations at once than the
// gate allows, so peak Argon2 memory stays at concurrency * 19 MiB instead
// of growing with the burst (500 * 19 MiB ≈ 9.3 GiB unbounded).
func TestPasswordWorkGateBoundsBurstConcurrencyAndMemory(t *testing.T) {
	const (
		burst       = 500
		concurrency = 4
	)
	gate := newPasswordWorkGate(concurrency, burst, 30*time.Second)

	var wg sync.WaitGroup
	errs := make(chan error, burst)
	start := make(chan struct{})
	for i := 0; i < burst; i++ {
		wg.Add(1)
		go func() {
			defer wg.Done()
			<-start
			release, err := gate.acquire(context.Background())
			if err != nil {
				errs <- err
				return
			}
			// Stand in for the Argon2 operation holding its 19 MiB.
			time.Sleep(2 * time.Millisecond)
			release()
		}()
	}
	close(start)
	wg.Wait()
	close(errs)
	for err := range errs {
		t.Fatalf("burst acquire failed: %v", err)
	}

	peak := gate.peakInFlight.Load()
	if peak > concurrency {
		t.Fatalf("peak in-flight = %d, exceeds gate concurrency %d", peak, concurrency)
	}
	if peak != concurrency {
		t.Fatalf("peak in-flight = %d, want the gate saturated at %d", peak, concurrency)
	}
	peakMemoryKiB := peak * passwordMemoryKiB
	if peakMemoryKiB > concurrency*passwordMemoryKiB {
		t.Fatalf("peak argon2 memory = %d KiB, exceeds bound %d KiB", peakMemoryKiB, concurrency*passwordMemoryKiB)
	}
	if got := gate.inFlight.Load(); got != 0 {
		t.Fatalf("in-flight after burst = %d, want 0 (slot leak)", got)
	}
	if got := gate.waiters.Load(); got != 0 {
		t.Fatalf("waiters after burst = %d, want 0", got)
	}
}

// Real verification through the gate: correct passwords still verify, wrong
// ones still fail, and concurrency stays bounded.
func TestVerifyPasswordContextConcurrentBurst(t *testing.T) {
	gate := newPasswordWorkGate(2, 64, 30*time.Second)
	swapPasswordGate(t, gate)

	hash, err := HashPassword("StrongPass123")
	if err != nil {
		t.Fatal(err)
	}

	const attempts = 24
	var wg sync.WaitGroup
	failures := make(chan string, attempts)
	for i := 0; i < attempts; i++ {
		wg.Add(1)
		go func(i int) {
			defer wg.Done()
			password := "StrongPass123"
			want := true
			if i%2 == 1 {
				password = "wrong-password"
				want = false
			}
			verified, err := VerifyPasswordContext(context.Background(), hash, password)
			if err != nil {
				failures <- err.Error()
				return
			}
			if verified != want {
				failures <- "unexpected verification result"
			}
		}(i)
	}
	wg.Wait()
	close(failures)
	for failure := range failures {
		t.Fatal(failure)
	}
	if peak := gate.peakInFlight.Load(); peak > 2 {
		t.Fatalf("peak in-flight = %d, exceeds gate concurrency 2", peak)
	}
}

func TestPasswordWorkGateQueueFullFailsFast(t *testing.T) {
	gate := newPasswordWorkGate(1, 1, 30*time.Second)
	release, err := gate.acquire(context.Background())
	if err != nil {
		t.Fatal(err)
	}

	waiterDone := make(chan error, 1)
	go func() {
		releaseWaiter, err := gate.acquire(context.Background())
		if err == nil {
			releaseWaiter()
		}
		waiterDone <- err
	}()
	waitForWaiters(t, gate, 1)

	start := time.Now()
	if _, err := gate.acquire(context.Background()); !errors.Is(err, ErrPasswordBusy) {
		t.Fatalf("queue-full acquire error = %v, want ErrPasswordBusy", err)
	}
	if elapsed := time.Since(start); elapsed > time.Second {
		t.Fatalf("queue-full acquire took %v, want fail-fast", elapsed)
	}

	release()
	if err := <-waiterDone; err != nil {
		t.Fatalf("queued waiter failed after slot freed: %v", err)
	}
}

func TestPasswordWorkGateNoQueueRejectsImmediately(t *testing.T) {
	gate := newPasswordWorkGate(1, 0, 30*time.Second)
	release, err := gate.acquire(context.Background())
	if err != nil {
		t.Fatal(err)
	}
	defer release()

	if _, err := gate.acquire(context.Background()); !errors.Is(err, ErrPasswordBusy) {
		t.Fatalf("no-queue acquire error = %v, want ErrPasswordBusy", err)
	}
}

func TestPasswordWorkGateContextCancelWhileWaiting(t *testing.T) {
	gate := newPasswordWorkGate(1, 4, 30*time.Second)
	release, err := gate.acquire(context.Background())
	if err != nil {
		t.Fatal(err)
	}

	ctx, cancel := context.WithCancel(context.Background())
	waiterDone := make(chan error, 1)
	go func() {
		_, err := gate.acquire(ctx)
		waiterDone <- err
	}()
	waitForWaiters(t, gate, 1)
	cancel()

	if err := <-waiterDone; !errors.Is(err, context.Canceled) {
		t.Fatalf("cancelled waiter error = %v, want context.Canceled", err)
	}
	waitForWaiters(t, gate, 0)

	// The cancelled waiter must not have consumed the slot.
	release()
	releaseAgain, err := gate.acquire(context.Background())
	if err != nil {
		t.Fatalf("acquire after cancel+release failed: %v", err)
	}
	releaseAgain()
}

func TestPasswordWorkGateWaitTimeout(t *testing.T) {
	gate := newPasswordWorkGate(1, 4, 50*time.Millisecond)
	release, err := gate.acquire(context.Background())
	if err != nil {
		t.Fatal(err)
	}
	defer release()

	start := time.Now()
	if _, err := gate.acquire(context.Background()); !errors.Is(err, ErrPasswordBusy) {
		t.Fatalf("timed-out acquire error = %v, want ErrPasswordBusy", err)
	}
	if elapsed := time.Since(start); elapsed < 40*time.Millisecond || elapsed > 2*time.Second {
		t.Fatalf("wait timeout elapsed = %v, want about 50ms", elapsed)
	}
	waitForWaiters(t, gate, 0)
}

func TestPasswordContextVariantsReportBusy(t *testing.T) {
	gate := newPasswordWorkGate(1, 0, time.Second)
	swapPasswordGate(t, gate)

	hash, err := HashPassword("StrongPass123")
	if err != nil {
		t.Fatal(err)
	}

	// Occupy the only slot: hashing and verification must report busy,
	// and the legacy bool API must fail closed rather than verify.
	release, err := gate.acquire(context.Background())
	if err != nil {
		t.Fatal(err)
	}
	if _, err := HashPasswordContext(context.Background(), "StrongPass123"); !errors.Is(err, ErrPasswordBusy) {
		t.Fatalf("busy hash error = %v, want ErrPasswordBusy", err)
	}
	if verified, err := VerifyPasswordContext(context.Background(), hash, "StrongPass123"); verified || !errors.Is(err, ErrPasswordBusy) {
		t.Fatalf("busy verify = (%v, %v), want (false, ErrPasswordBusy)", verified, err)
	}
	if VerifyPassword(hash, "StrongPass123") {
		t.Fatal("legacy VerifyPassword must fail closed while the gate is saturated")
	}
	release()

	if verified, err := VerifyPasswordContext(context.Background(), hash, "StrongPass123"); !verified || err != nil {
		t.Fatalf("verify after release = (%v, %v), want (true, nil)", verified, err)
	}

	ctx, cancel := context.WithCancel(context.Background())
	cancel()
	if _, err := VerifyPasswordContext(ctx, hash, "StrongPass123"); !errors.Is(err, context.Canceled) {
		t.Fatalf("cancelled verify error = %v, want context.Canceled", err)
	}
	if _, err := HashPasswordContext(ctx, "StrongPass123"); !errors.Is(err, context.Canceled) {
		t.Fatalf("cancelled hash error = %v, want context.Canceled", err)
	}
}

func TestPasswordGateFromEnv(t *testing.T) {
	env := func(values map[string]string) func(string) string {
		return func(key string) string { return values[key] }
	}

	defaults := passwordGateFromEnv(env(nil))
	if got := cap(defaults.slots); got < 1 || got > 4 {
		t.Fatalf("default concurrency = %d, want 1..4", got)
	}
	if defaults.maxQueue != 1024 || defaults.waitTimeout != 20*time.Second {
		t.Fatalf("defaults = queue %d timeout %v, want 1024 / 20s", defaults.maxQueue, defaults.waitTimeout)
	}

	custom := passwordGateFromEnv(env(map[string]string{
		envArgon2MaxConcurrency: "8",
		envArgon2MaxQueue:       "0",
		envArgon2WaitTimeout:    "250ms",
	}))
	if cap(custom.slots) != 8 || custom.maxQueue != 0 || custom.waitTimeout != 250*time.Millisecond {
		t.Fatalf("custom gate = concurrency %d queue %d timeout %v", cap(custom.slots), custom.maxQueue, custom.waitTimeout)
	}

	clamped := passwordGateFromEnv(env(map[string]string{
		envArgon2MaxConcurrency: "100000",
		envArgon2MaxQueue:       "100000",
		envArgon2WaitTimeout:    "1h",
	}))
	if cap(clamped.slots) != argon2HardMaxConcurrency ||
		clamped.maxQueue != argon2HardMaxQueue ||
		clamped.waitTimeout != argon2HardMaxWaitTimeout {
		t.Fatalf("clamped gate = concurrency %d queue %d timeout %v", cap(clamped.slots), clamped.maxQueue, clamped.waitTimeout)
	}

	invalid := passwordGateFromEnv(env(map[string]string{
		envArgon2MaxConcurrency: "lots",
		envArgon2MaxQueue:       "-5",
		envArgon2WaitTimeout:    "-1s",
	}))
	if cap(invalid.slots) != cap(defaults.slots) || invalid.maxQueue != 0 || invalid.waitTimeout != 20*time.Second {
		t.Fatalf("invalid-env gate = concurrency %d queue %d timeout %v", cap(invalid.slots), invalid.maxQueue, invalid.waitTimeout)
	}
}

// A stored hash claiming huge Argon2 parameters must be rejected before any
// allocation, not honoured.
func TestOversizedStoredParametersFailClosed(t *testing.T) {
	salt := "YWJjZGVmZ2hpamtsbW5vcA"                     // 16 bytes
	key := "YWJjZGVmZ2hpamtsbW5vcHFyc3R1dnd4eXoxMjM0NTY" // 32 bytes
	values := []string{
		"$argon2id$v=19$m=4194304,t=2,p=1$" + salt + "$" + key, // 4 GiB
		"$argon2id$v=19$m=131072,t=2,p=1$" + salt + "$" + key,  // 128 MiB, above cap
		"$argon2id$v=19$m=19456,t=100000,p=1$" + salt + "$" + key,
	}
	for _, value := range values {
		start := time.Now()
		if VerifyPassword(value, "StrongPass123") {
			t.Fatalf("oversized hash %q unexpectedly verified", value)
		}
		if elapsed := time.Since(start); elapsed > time.Second {
			t.Fatalf("oversized hash %q took %v; parameters must be rejected before hashing", value, elapsed)
		}
	}
}
