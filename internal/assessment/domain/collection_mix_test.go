package domain

import (
	"encoding/json"
	"testing"
)

const blueBank = "00000000-0000-0000-0000-000000000001"
const greenBank = "00000000-0000-0000-0000-000000000002"
const commonBank = "00000000-0000-0000-0000-000000000003"

func TestCollectionMixRoundingAndOverlap(t *testing.T) {
	weights := []CollectionWeight{{blueBank, 50}, {greenBank, 30}, {commonBank, 20}}
	caps, err := CollectionMixQuotas(11, weights)
	if err != nil || len(caps) != 3 || caps[0] != 6 || caps[1] != 3 || caps[2] != 2 {
		t.Fatalf("quotas %v %v", caps, err)
	}
	caps, err = CollectionMixQuotas(2, []CollectionWeight{{blueBank, 50}, {greenBank, 50}})
	if err != nil || caps[0] != 1 || caps[1] != 1 {
		t.Fatalf("split: %v %v", caps, err)
	}
	if !CanAllocateCollectionMix(caps, [][]string{{"shared", "blue-only"}, {"shared"}}) {
		t.Fatal("must reassign shared question to green; greedy picking would fail")
	}
	if CanAllocateCollectionMix(caps, [][]string{{"shared"}, {"shared"}}) {
		t.Fatal("same question cannot satisfy two banks")
	}
	if _, err = CollectionMixQuotas(10, []CollectionWeight{{blueBank, 50}, {blueBank, 50}}); err == nil {
		t.Fatal("duplicate bank accepted")
	}
	if _, err = CollectionMixQuotas(10, []CollectionWeight{{blueBank, 99}, {greenBank, 1}}); err == nil {
		t.Fatal("bank rounded to zero must not be silently dropped")
	}
}

func TestReadCollectionMixRequiresMatchingExplicitSources(t *testing.T) {
	valid := json.RawMessage(`{"questionBankMix":{"count":10,"weights":[{"bankId":"` + blueBank + `","percent":50},{"bankId":"` + greenBank + `","percent":50}]}}`)
	mix, err := ReadCollectionMix(valid, []string{blueBank, greenBank})
	if err != nil || mix == nil || mix.Count != 10 {
		t.Fatalf("valid mix: %+v %v", mix, err)
	}
	if _, err := ReadCollectionMix(valid, []string{blueBank, commonBank}); err == nil {
		t.Fatal("mixed source mismatch accepted")
	}
	if _, err := ReadCollectionMix(json.RawMessage(`{"questionBankMix":null}`), nil); err == nil {
		t.Fatal("explicit null accepted")
	}
}
