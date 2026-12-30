//go:build linux

package main

import (
	"os"
	"os/exec"
	"syscall"
	"testing"
)

func TestMemoryGuard(t *testing.T) {
	if os.Getenv("FORMULA_TEST_LIMIT_CHILD") == "1" {
		if !limitWorker() {
			os.Exit(2)
		}
		var got syscall.Rlimit
		if syscall.Getrlimit(syscall.RLIMIT_DATA, &got) != nil || got.Cur != 128<<20 || got.Max != 128<<20 {
			os.Exit(3)
		}
		// Synthetic anonymous data mapping, never commit/touch pages.
		// Linux RLIMIT_DATA applies to this mmap too on modern kernels.
		b, e := syscall.Mmap(-1, 0, 140<<20, syscall.PROT_READ|syscall.PROT_WRITE, syscall.MAP_PRIVATE|syscall.MAP_ANON)
		if e == nil {
			syscall.Munmap(b)
			os.Exit(4)
		}
		if e != syscall.ENOMEM {
			os.Exit(5)
		}
		os.Exit(0)
	}
	cmd := exec.Command(os.Args[0], "-test.run=^TestMemoryGuard$")
	cmd.Env = []string{"FORMULA_TEST_LIMIT_CHILD=1", "GOMAXPROCS=1", "GOMEMLIMIT=64MiB"}
	if e := cmd.Run(); e != nil {
		t.Fatal(e)
	}
}
