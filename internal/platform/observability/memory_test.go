package observability

import (
	"runtime"
	"testing"
)

func TestShouldReturnMemoryThreshold(t *testing.T) {
	cases := []struct {
		sys, alloc uint64
		want       bool
	}{
		{0, 0, false},
		{10 << 20, 0, false},
		{24 << 20, 0, true},
		{64 << 20, 48 << 20, false},
		{64 << 20, 32 << 20, true},
		{10 << 20, 20 << 20, false},
	}
	for _, tc := range cases {
		stats := &runtime.MemStats{HeapSys: tc.sys, HeapAlloc: tc.alloc}
		if got := shouldReturnMemory(stats); got != tc.want {
			t.Errorf("sys=%d alloc=%d: got %v want %v", tc.sys, tc.alloc, got, tc.want)
		}
	}
}
