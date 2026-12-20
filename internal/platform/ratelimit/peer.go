package ratelimit

import (
	"context"
	"fmt"
	"net"
	"net/http"
	"net/netip"
	"strings"
)

type peerKey struct{}

// ProxyPolicy describes which forwarding hops are allowed to supply the client
// IP. The zero value is fail-closed: forwarding headers are ignored.
type ProxyPolicy struct {
	CIDRs []netip.Prefix
	Hops  int
}

// ParseTrustedProxyPolicy parses TRUSTED_PROXY_CIDRS and TRUSTED_PROXY_HOPS.
// Empty CIDRs with zero hops preserve the old fail-closed behavior.
func ParseTrustedProxyPolicy(rawCIDRs string, hops int) (ProxyPolicy, error) {
	if hops < 0 || hops > 8 {
		return ProxyPolicy{}, fmt.Errorf("TRUSTED_PROXY_HOPS must be between 0 and 8")
	}
	policy := ProxyPolicy{Hops: hops}
	for _, part := range strings.Split(rawCIDRs, ",") {
		part = strings.TrimSpace(part)
		if part == "" {
			continue
		}
		prefix, err := netip.ParsePrefix(part)
		if err != nil {
			addr, addrErr := netip.ParseAddr(part)
			if addrErr != nil {
				return ProxyPolicy{}, fmt.Errorf("invalid trusted proxy CIDR %q", part)
			}
			if addr.Is4() {
				prefix = netip.PrefixFrom(addr, 32)
			} else {
				prefix = netip.PrefixFrom(addr, 128)
			}
		}
		policy.CIDRs = append(policy.CIDRs, prefix.Masked())
	}
	return policy, nil
}

func (p ProxyPolicy) trusts(addr netip.Addr) bool {
	for _, prefix := range p.CIDRs {
		if prefix.Contains(addr) {
			return true
		}
	}
	return false
}

func parsePeerAddress(raw string) (netip.Addr, bool) {
	raw = strings.TrimSpace(raw)
	if raw == "" {
		return netip.Addr{}, false
	}
	if host, _, err := net.SplitHostPort(raw); err == nil {
		raw = host
	}
	raw = strings.Trim(raw, "[]")
	if zone := strings.IndexByte(raw, '%'); zone >= 0 {
		raw = raw[:zone]
	}
	addr, err := netip.ParseAddr(raw)
	if err != nil {
		return netip.Addr{}, false
	}
	return addr.Unmap(), true
}

func peerIPString(addr netip.Addr) string {
	if addr.Is6() && !addr.Is4In6() {
		return netip.PrefixFrom(addr.WithZone(""), 64).Masked().String()
	}
	return addr.Unmap().String()
}

func forwardedAddresses(header http.Header, allowVercel bool) ([]netip.Addr, bool) {
	values := header.Values("X-Forwarded-For")
	if allowVercel && len(header.Values("X-Vercel-Forwarded-For")) > 0 {
		values = header.Values("X-Vercel-Forwarded-For")
	}
	var addresses []netip.Addr
	for _, value := range values {
		for _, part := range strings.Split(value, ",") {
			if strings.TrimSpace(part) == "" {
				continue
			}
			addr, ok := parsePeerAddress(part)
			if !ok {
				return nil, false
			}
			addresses = append(addresses, addr)
		}
	}
	return addresses, true
}

// Resolve returns the canonical client key for a request. Forwarded headers
// are used only when the direct peer is in a trusted CIDR or is one of the
// explicitly configured rightmost hops. X-Forwarded-For is the default source;
// X-Vercel-Forwarded-For is considered only when the direct peer is explicitly
// trusted by CIDR (hop-only trust must not honour a spoofable Vercel header).
// The first untrusted address from the right is the client; anything else
// falls back to the direct peer.
func (p ProxyPolicy) Resolve(remoteAddr string, header http.Header) string {
	remote, ok := parsePeerAddress(remoteAddr)
	if !ok {
		return "unknown-peer"
	}
	allowVercel := len(p.CIDRs) > 0 && p.trusts(remote)
	forwarded, valid := forwardedAddresses(header, allowVercel)
	if !valid {
		forwarded = nil
	}
	chain := append(forwarded, remote)
	for i := len(chain) - 1; i >= 0; i-- {
		hopFromRight := len(chain) - 1 - i
		if p.trusts(chain[i]) || hopFromRight < p.Hops {
			continue
		}
		return peerIPString(chain[i])
	}
	return peerIPString(remote)
}

// PreservePeerWithPolicy stores the resolved client key in the request context
// so rate limiting never reads spoofable headers directly.
func PreservePeerWithPolicy(policy ProxyPolicy) func(http.Handler) http.Handler {
	return func(next http.Handler) http.Handler {
		return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			if r.Method == http.MethodPost && guardedPeerRoute(r.URL.Path) {
				resolved := policy.Resolve(r.RemoteAddr, r.Header)
				r = r.WithContext(context.WithValue(r.Context(), peerKey{}, resolved))
			}
			next.ServeHTTP(w, r)
		})
	}
}

// PreservePeer is the fail-closed default: it never trusts forwarding headers.
func PreservePeer(next http.Handler) http.Handler {
	return PreservePeerWithPolicy(ProxyPolicy{})(next)
}

func guardedPeerRoute(path string) bool {
	switch path {
	case "/api/v1/ai/chat", "/api/v1/auth/login", "/api/v1/auth/login/national-id", "/api/v1/auth/login/phone-password":
		return true
	default:
		return false
	}
}

// PeerIP returns the resolved client key when the trusted-proxy middleware
// stored one; otherwise it falls back to the direct peer.
func PeerIP(r *http.Request) string {
	value, ok := r.Context().Value(peerKey{}).(string)
	if ok && value != "" {
		if addr, valid := parsePeerAddress(value); valid {
			return peerIPString(addr)
		}
		return value
	}
	addr, valid := parsePeerAddress(r.RemoteAddr)
	if !valid {
		return "unknown-peer"
	}
	return peerIPString(addr)
}
