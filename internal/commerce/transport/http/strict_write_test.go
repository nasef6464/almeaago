package commercehttp

import (
	"net/http/httptest"
	"strings"
	"testing"
)

func TestCommerceWriteRequiresOneStrictDocument(t *testing.T) {
	for _, tc := range []struct {
		body  string
		valid bool
	}{
		{"{\"code\":\"TEST\"} \n", true},
		{"{\"code\":\"TEST\"}{}", false},
		{"{} null", false},
		{"{} junk", false},
		{"{\"unknown\":true}", false},
		{"{}" + strings.Repeat(" ", 256<<10), false},
	} {
		w := httptest.NewRecorder()
		var dst struct{ Code string }
		ok := decode(w, httptest.NewRequest("POST", "/", strings.NewReader(tc.body)), &dst)
		if ok != tc.valid || (!ok && w.Code != 400) {
			t.Errorf("body length %d: accepted=%v status=%d", len(tc.body), ok, w.Code)
		}
	}
}
