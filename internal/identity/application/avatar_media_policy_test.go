package application

import (
	"context"
	"encoding/base64"
	"errors"
	"strings"
	"testing"

	"github.com/nasef6464/almeaago/internal/identity/domain"
)

func TestAvatarMediaPolicy(t *testing.T) {
	png := "data:image/png;base64," + base64.StdEncoding.EncodeToString(
		append([]byte("\x89PNG\r\n\x1a\n"), make([]byte, 32)...))
	for _, bad := range []string{
		"javascript:alert(1)",
		"data:text/html;base64,PHNjcmlwdD5hbGVydCgxKTwvc2NyaXB0Pg==",
		"data:image/png;base64," + base64.StdEncoding.EncodeToString([]byte("<script>alert(1)</script>")),
		"data:image/svg+xml;base64," + base64.StdEncoding.EncodeToString([]byte(`<svg onload="alert(1)"></svg>`)),
		"//evil.example/avatar.png",
		"https://user:secret@cdn.example/avatar.png",
		strings.Repeat("x", 100),
	} {
		repo := &accountRepoMock{}
		avatar := bad
		_, err := NewAccountService(repo).UpdateProfile(context.Background(),
			domain.User{ID: "user-1"}, domain.SelfProfileUpdate{AvatarURL: &avatar})
		if !errors.Is(err, ErrInvalidInput) {
			t.Fatalf("unsafe avatar %q accepted, err=%v", bad, err)
		}
	}
	for _, ok := range []string{"", "https://cdn.example/avatar.webp", "/images/avatar.png", png} {
		repo := &accountRepoMock{}
		avatar := ok
		if _, err := NewAccountService(repo).UpdateProfile(context.Background(),
			domain.User{ID: "user-1"}, domain.SelfProfileUpdate{AvatarURL: &avatar}); err != nil {
			t.Fatalf("valid avatar %q rejected: %v", ok, err)
		}
	}
}
