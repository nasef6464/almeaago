package domain

import "testing"

func TestPublicViewHidesPlaceholderNumber(t *testing.T) {
	got := DefaultContactWidgetSettings().PublicView()
	if got.Enabled || got.WhatsAppNumber != "" {
		t.Fatalf("placeholder must be hidden, got %#v", got)
	}
	real := DefaultContactWidgetSettings()
	real.WhatsAppNumber = "+966 55 123 4567"
	if v := real.PublicView(); !v.Enabled || v.WhatsAppNumber != real.WhatsAppNumber {
		t.Fatalf("real number must pass through, got %#v", v)
	}
}
