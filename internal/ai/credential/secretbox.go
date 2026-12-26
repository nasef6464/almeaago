package credential

import (
	"crypto/aes"
	"crypto/cipher"
	"crypto/hmac"
	"crypto/rand"
	"crypto/sha256"
	"encoding/base64"
	"errors"
	"strings"
)

// Box encrypts provider API keys with AES-256-GCM. Keys are bound to the
// provider name as additional authenticated data, so a ciphertext cannot be
// moved to another provider row.
type Box struct {
	aead           cipher.AEAD
	fingerprintKey [32]byte
}

func NewBox(secret string) (*Box, error) {
	secret = strings.TrimSpace(secret)
	raw, err := base64.StdEncoding.DecodeString(secret)
	if err != nil || len(raw) != 32 || base64.StdEncoding.EncodeToString(raw) != secret {
		return nil, errors.New("ai credential encryption key must be 32 random bytes encoded as standard base64")
	}
	key := sha256.Sum256([]byte("almeaa.ai_provider_credentials.v1|" + secret))
	block, err := aes.NewCipher(key[:])
	if err != nil {
		return nil, err
	}
	aead, err := cipher.NewGCM(block)
	if err != nil {
		return nil, err
	}
	return &Box{aead: aead, fingerprintKey: sha256.Sum256(append([]byte("almeaa.ai_provider_credential_request.v1|"), raw...))}, nil
}

func (b *Box) Encrypt(provider, plaintext string) (string, error) {
	if b == nil || b.aead == nil {
		return "", errors.New("ai credential encryption key is not configured")
	}
	if strings.TrimSpace(plaintext) == "" {
		return "", errors.New("empty provider credential")
	}
	nonce := make([]byte, b.aead.NonceSize())
	if _, err := rand.Read(nonce); err != nil {
		return "", err
	}
	sealed := b.aead.Seal(nonce, nonce, []byte(plaintext), []byte(provider))
	return "v1:" + base64.RawURLEncoding.EncodeToString(sealed), nil
}

func (b *Box) Decrypt(provider, token string) (string, error) {
	if b == nil || b.aead == nil {
		return "", errors.New("ai credential encryption key is not configured")
	}
	if !strings.HasPrefix(token, "v1:") {
		return "", errors.New("unsupported provider credential ciphertext")
	}
	raw, err := base64.RawURLEncoding.DecodeString(strings.TrimPrefix(token, "v1:"))
	if err != nil {
		return "", err
	}
	nonceSize := b.aead.NonceSize()
	if len(raw) <= nonceSize {
		return "", errors.New("invalid provider credential ciphertext")
	}
	plain, err := b.aead.Open(nil, raw[:nonceSize], raw[nonceSize:], []byte(provider))
	if err != nil {
		return "", err
	}
	return string(plain), nil
}

func (b *Box) Fingerprint(payload string) string {
	h := hmac.New(sha256.New, b.fingerprintKey[:])
	_, _ = h.Write([]byte(payload))
	return base64.RawURLEncoding.EncodeToString(h.Sum(nil))
}
