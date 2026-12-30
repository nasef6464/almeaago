//go:build linux

package main

import "syscall"

func limitWorker() bool {
	// RLIMIT_DATA bounds Linux process data allocations. Not a full RSS/cgroup cap.
	lim := syscall.Rlimit{Cur: 128 << 20, Max: 128 << 20}
	return syscall.Setrlimit(syscall.RLIMIT_DATA, &lim) == nil
}
