package config

import "testing"

func TestIndependentGoalMeasurementShadowRequiresLocalDevelopment(t *testing.T) {
	const raw = `{"goalId":"77000000-0000-4000-8000-000000000090","version":"v1","from":"2026-11-01","minimum":2}`
	const local = "postgres://almeaa@127.0.0.1/demo?sslmode=disable"
	if got, err := loadIndependentGoalMeasurementShadow(raw, "development", local); err != nil || got.Minimum != 2 || got.Until.Sub(got.From).Hours() != 28*24 {
		t.Fatalf("local shadow config should have a fixed 28-day UTC window: %+v %v", got, err)
	}
	for _, tc := range []struct{ raw, environment, dsn string }{
		{raw, "production", local}, {raw, "staging", local}, {raw, "development", "postgres://almeaa@example.invalid/demo"},
		{raw, "development", "postgres://almeaa@127.0.0.1,example.invalid/demo"}, {raw + "{}", "development", local},
	} {
		if _, err := loadIndependentGoalMeasurementShadow(tc.raw, tc.environment, tc.dsn); err == nil {
			t.Errorf("shadow config was accepted: %+v", tc)
		}
	}
}
