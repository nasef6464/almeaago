package database

import "testing"

func TestPoolLimits(t *testing.T) {
	for _, tc := range []struct {
		max, min         string
		wantMax, wantMin int32
		fail             bool
	}{
		{"", "", 20, 2, false},
		{"1", "", 1, 1, false},
		{"12", "0", 12, 0, false},
		{"2", "3", 0, 0, true},
		{"99999999999", "", 0, 0, true},
		{"0", "", 0, 0, true},
		{"12", "-1", 0, 0, true},
	} {
		t.Run(tc.max+"_"+tc.min, func(t *testing.T) {
			t.Setenv("DB_MAX_CONNS", tc.max)
			t.Setenv("DB_MIN_CONNS", tc.min)
			max, min, err := poolLimits()
			if (err != nil) != tc.fail || max != tc.wantMax || min != tc.wantMin {
				t.Fatalf("got %d/%d, %v", max, min, err)
			}
		})
	}
}
