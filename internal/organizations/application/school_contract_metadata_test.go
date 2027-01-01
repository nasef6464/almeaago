package application

import (
	"errors"
	org "github.com/nasef6464/almeaago/internal/organizations/domain"
	"testing"
)

func TestContractRejectsMalformedCapacityAndPathMetadata(t *testing.T) {
	for _, raw := range []string{
		`[]`, `{"maxSeats":0}`, `{"maxClasses":-2}`, `{"maxSeats":1.5}`, `{"maxClasses":"5"}`, `{"maxSeats":100001}`, `{"maxClasses":10001}`, `{"allowedPaths":"qudrat"}`, `{"allowedPaths":[""]}`, `{"allowedPaths":["x","x"]}`, `{"allowedPaths":[42]}`, `{"logoUrl":"javascript:alert(1)"}`, `{"logoUrl":42}`, `{"logoUrl":"data:image/svg+xml;base64,PHN2ZyBvbmxvYWQ9ImFsZXJ0KDEpIj48L3N2Zz4="}`,
	} {
		if _, err := normalizeContractWrite(org.SchoolContractWrite{Status: org.SchoolContractActive, Metadata: []byte(raw)}); !errors.Is(err, ErrInvalidInput) {
			t.Errorf("invalid contract %s returned %v", raw, err)
		}
	}
	for _, raw := range []string{`{}`, `{"maxSeats":200,"maxClasses":5,"allowedPaths":["qudrat_general"],"branding":{"subtitle":"School"}}`, `{"allowedPaths":[]}`, `{"logoUrl":"https://cdn.example/school-logo.png"}`, `{"logoUrl":""}`} {
		if _, err := normalizeContractWrite(org.SchoolContractWrite{Status: org.SchoolContractActive, Metadata: []byte(raw)}); err != nil {
			t.Errorf("valid contract %s returned %v", raw, err)
		}
	}
}
