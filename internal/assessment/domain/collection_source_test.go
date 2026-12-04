package domain

import (
	"encoding/json"
	"testing"
)

func TestCollectionSourceIDs(t *testing.T) {
	valid := "00000000-0000-0000-0000-000000000001"
	cases := []struct {
		raw     string
		want    int
		invalid bool
	}{
		{`{}`, 0, false},
		{`{"questionBankCollectionIds":["` + valid + `","` + valid + `"]}`, 1, false},
		{`{"questionBankCollectionIds":["Not-ID"]}`, 0, true},
		{`{"questionBankCollectionIds":"Not-array"}`, 0, true},
	}
	for _, tc := range cases {
		ids, err := CollectionSourceIDs(json.RawMessage(tc.raw))
		if (err != nil) != tc.invalid || len(ids) != tc.want {
			t.Errorf("%s: %v %v", tc.raw, ids, err)
		}
	}
}
