package ratelimit

import (
	"context"
	"net"
	"net/http"
	"net/netip"
)

type peerKey struct{}

// PreservePeer runs before middleware that rewrites RemoteAddr using client headers.
func PreservePeer(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Method == http.MethodPost && guardedPeerRoute(r.URL.Path) {
			r = r.WithContext(context.WithValue(r.Context(), peerKey{}, r.RemoteAddr))
		}
		next.ServeHTTP(w, r)
	})
}

func guardedPeerRoute(path string) bool {
	switch path {
	case "/api/v1/ai/chat", "/api/v1/auth/login", "/api/v1/auth/login/national-id", "/api/v1/auth/login/phone-password":
		return true
	default:
		return false
	}
}

// PeerIP intentionally never trusts forwarding headers. Behind a proxy without a
// trusted client-IP contract, the whole proxy shares a quota (fail-safe).
func PeerIP(r *http.Request) string {
	value, ok := r.Context().Value(peerKey{}).(string)
	if !ok {
		value = r.RemoteAddr
	}
	host, _, err := net.SplitHostPort(value)
	if err != nil {
		host = value
	}
	if ip, err := netip.ParseAddr(host); err == nil {
		if ip.Is6() && !ip.Is4In6() {
			return netip.PrefixFrom(ip.WithZone(""), 64).Masked().String()
		}
		return ip.Unmap().String()
	}
	return "unknown-peer"
}
