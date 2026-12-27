package questionhttp

import (
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"testing"

	question "github.com/nasef6464/almeaago/internal/questionbank/domain"
)

func TestTaxonomyConflictIsActionable(t *testing.T) {
	rec := httptest.NewRecorder()
	writeError(rec, fmt.Errorf("wrapped validation: %w", question.ErrInvalidTaxonomy))
	var body map[string]string
	if err := json.Unmarshal(rec.Body.Bytes(), &body); err != nil {
		t.Fatal(err)
	}
	if rec.Code != http.StatusConflict || body["message"] != "تصنيف السؤال غير صالح أو غير مكتمل. راجع المهارة الرئيسية والفرعية والمسار والمادة قبل إعادة المحاولة." {
		t.Fatalf("status=%d; body=%v", rec.Code, body)
	}
	if len(body) != 1 {
		t.Fatalf("unexpected internal error disclosure: %v", body)
	}
}
