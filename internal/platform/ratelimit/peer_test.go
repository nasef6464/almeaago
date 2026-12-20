package ratelimit

import (
	"github.com/go-chi/chi/v5/middleware"
	"net/http"
	"net/http/httptest"
	"testing"
)

func TestPeerIsRetainedAcrossRealIP(t *testing.T) {
	h := PreservePeer(middleware.RealIP(http.HandlerFunc(func(_ http.ResponseWriter, r *http.Request) {
		if got := PeerIP(r); got != "203.0.113.9" {
			t.Fatalf("peer = %q", got)
		}
	})))
	req := httptest.NewRequest(http.MethodPost, "/api/v1/ai/chat", nil)
	req.RemoteAddr = "203.0.113.9:32109"
	req.Header.Set("X-Forwarded-For", "198.51.100.6")
	h.ServeHTTP(httptest.NewRecorder(), req)
}

func TestUntrustedPeerCannotSpoofForwardedHeaders(t *testing.T) {
	var got string
	h := PreservePeer(http.HandlerFunc(func(_ http.ResponseWriter, r *http.Request) {
		got = PeerIP(r)
	}))
	req := httptest.NewRequest(http.MethodPost, "/api/v1/ai/chat", nil)
	req.RemoteAddr = "203.0.113.9:32109"
	req.Header.Set("X-Forwarded-For", "198.51.100.6")
	req.Header.Set("X-Vercel-Forwarded-For", "198.51.100.7")
	h.ServeHTTP(httptest.NewRecorder(), req)
	if got != "203.0.113.9" {
		t.Fatalf("untrusted headers must be ignored; peer = %q", got)
	}
}

func TestTrustedProxyUsesFirstUntrustedAddressFromRight(t *testing.T) {
	policy, err := ParseTrustedProxyPolicy("10.0.0.0/8, 192.168.0.0/16", 0)
	if err != nil {
		t.Fatal(err)
	}
	var got string
	h := PreservePeerWithPolicy(policy)(http.HandlerFunc(func(_ http.ResponseWriter, r *http.Request) {
		got = PeerIP(r)
	}))
	req := httptest.NewRequest(http.MethodPost, "/api/v1/auth/login", nil)
	req.RemoteAddr = "10.0.0.7:443"
	req.Header.Set("X-Vercel-Forwarded-For", "198.51.100.20, 10.0.0.8")
	h.ServeHTTP(httptest.NewRecorder(), req)
	if got != "198.51.100.20" {
		t.Fatalf("trusted chain must resolve the first untrusted address from the right; got %q", got)
	}
}

func TestTrustedProxyHopsAndMalformedChainFallBackToDirectPeer(t *testing.T) {
	policy, err := ParseTrustedProxyPolicy("", 1)
	if err != nil {
		t.Fatal(err)
	}
	if got := policy.Resolve("192.0.2.10:1234", http.Header{"X-Forwarded-For": []string{"203.0.113.20"}}); got != "203.0.113.20" {
		t.Fatalf("one trusted hop = %q", got)
	}
	if got := policy.Resolve("192.0.2.10:1234", http.Header{"X-Forwarded-For": []string{"not-an-ip"}}); got != "192.0.2.10" {
		t.Fatalf("malformed chain must fail closed to the direct peer; got %q", got)
	}
	if _, err := ParseTrustedProxyPolicy("10.0.0.0/8", 9); err == nil {
		t.Fatal("out-of-range hops must fail")
	}
	if _, err := ParseTrustedProxyPolicy("not-a-cidr", 0); err == nil {
		t.Fatal("invalid CIDR must fail")
	}
}

func TestHopTrustIgnoresSpoofedVercelHeaderAndUsesXForwardedFor(t *testing.T) {
	policy, err := ParseTrustedProxyPolicy("", 1)
	if err != nil {
		t.Fatal(err)
	}
	header := http.Header{}
	header.Set("X-Forwarded-For", "203.0.113.20")
	header.Set("X-Vercel-Forwarded-For", "1.2.3.4")
	if got := policy.Resolve("192.0.2.10:1234", header); got != "203.0.113.20" {
		t.Fatalf("hop-only trust must ignore X-Vercel-Forwarded-For; got %q", got)
	}
}
