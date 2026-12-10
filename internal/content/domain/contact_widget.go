package domain

type PublicContactWidgetSettings struct {
	Enabled              bool   `json:"enabled"`
	Channel              string `json:"channel"`
	WhatsAppNumber       string `json:"whatsappNumber"`
	WhatsAppMessage      string `json:"whatsappMessage"`
	OpenInNewTab         bool   `json:"openInNewTab"`
	ShowOnPublicPages    bool   `json:"showOnPublicPages"`
	ShowOnDashboardPages bool   `json:"showOnDashboardPages"`
}

func DefaultContactWidgetSettings() PublicContactWidgetSettings {
	return PublicContactWidgetSettings{
		Enabled:              true,
		Channel:              "whatsapp",
		WhatsAppNumber:       "+966500000000",
		WhatsAppMessage:      "مرحبا، أرغب في الاستفسار عن منصة المعا",
		OpenInNewTab:         true,
		ShowOnPublicPages:    true,
		ShowOnDashboardPages: true,
	}
}

// placeholderWhatsAppDigits is the seed value shipped in migrations 000049 and 000065.
// It is not a real number, so a public widget must never link to it.
const placeholderWhatsAppDigits = "966500000000"

// IsPlaceholderWhatsAppNumber reports whether n is the seeded dummy number.
func IsPlaceholderWhatsAppNumber(n string) bool {
	digits := make([]rune, 0, len(n))
	for _, r := range n {
		if r >= '0' && r <= '9' {
			digits = append(digits, r)
		}
	}
	return string(digits) == placeholderWhatsAppDigits || string(digits) == "00"+placeholderWhatsAppDigits
}

// PublicView returns the settings safe to show visitors: a widget that still
// points at the placeholder number is reported as disabled.
func (s PublicContactWidgetSettings) PublicView() PublicContactWidgetSettings {
	if IsPlaceholderWhatsAppNumber(s.WhatsAppNumber) {
		s.Enabled = false
		s.WhatsAppNumber = ""
	}
	return s
}
