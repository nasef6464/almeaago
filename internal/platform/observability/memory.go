package observability

import (
	"context"
	"log/slog"
	"math"
	"os"
	"runtime"
	"runtime/debug"
	"strings"
	"time"
)

// LogMemoryBudget records the effective Go soft memory limit at startup so
// an operator can prove from the boot log which budget the process actually
// runs under (see docs/deployment/VPS_MEMORY_BUDGET_AR.md). It only reads
// the limit; GOMEMLIMIT/GOGC themselves stay operator environment.
func LogMemoryBudget(logger *slog.Logger, service string) {
	if logger == nil {
		return
	}
	limit := debug.SetMemoryLimit(-1)
	limitMiB := int64(-1)
	if limit > 0 && limit != math.MaxInt64 {
		limitMiB = limit >> 20
	}
	logger.Info("memory_budget",
		"service", service,
		"gomemlimit_mib", limitMiB, // -1 means no soft limit configured
		"gomemlimit_env_set", strings.TrimSpace(os.Getenv("GOMEMLIMIT")) != "",
		"gogc_env_set", strings.TrimSpace(os.Getenv("GOGC")) != "",
		"gomaxprocs", runtime.GOMAXPROCS(0),
	)
}

// Bursty Argon2 logins allocate tens of MiB that the Go heap then retains
// as idle spans; RSS stays far above the live set for minutes after the
// burst (measured: idle ~25MiB, login-burst peak ~90-104MiB, still
// ~70-88MiB a minute later). The background scavenger returns that memory
// only gradually. StartMemoryReturner forces the return when a large idle
// surplus exists, at most once per interval, so a small VPS actually gets
// its headroom back between school-morning bursts. FreeOSMemory runs a GC;
// at this cadence and threshold the pause is amortized noise next to the
// Argon2 work that created the surplus.
const (
	memoryReturnInterval  = 30 * time.Second
	memoryReturnThreshold = 24 << 20 // heap obtained from OS beyond live alloc
)

func shouldReturnMemory(stats *runtime.MemStats) bool {
	// HeapIdle alone misses the burst case: with a generous GOMEMLIMIT no
	// GC may have run since the burst, so the dead Argon2 arenas still
	// count as allocated. HeapSys-HeapAlloc captures both collected-idle
	// and not-yet-collected surplus; FreeOSMemory collects then returns.
	if stats.HeapSys <= stats.HeapAlloc {
		return false
	}
	return stats.HeapSys-stats.HeapAlloc >= memoryReturnThreshold
}

func StartMemoryReturner(ctx context.Context, logger *slog.Logger) {
	go func() {
		ticker := time.NewTicker(memoryReturnInterval)
		defer ticker.Stop()
		for {
			select {
			case <-ctx.Done():
				return
			case <-ticker.C:
				var stats runtime.MemStats
				runtime.ReadMemStats(&stats)
				if logger != nil {
					logger.Debug("memory_return_check",
						"heap_sys_mib", stats.HeapSys>>20,
						"heap_alloc_mib", stats.HeapAlloc>>20,
						"heap_idle_mib", stats.HeapIdle>>20,
						"heap_released_mib", stats.HeapReleased>>20,
						"stack_sys_mib", stats.StackSys>>20,
						"sys_mib", stats.Sys>>20)
				}
				if shouldReturnMemory(&stats) {
					debug.FreeOSMemory()
					if logger != nil {
						logger.Debug("memory_returned_to_os",
							"heap_sys_mib", stats.HeapSys>>20,
							"heap_alloc_mib", stats.HeapAlloc>>20)
					}
				}
			}
		}
	}()
}
