package domain

import (
	"bytes"
	"encoding/json"
	"sort"
)

type CollectionWeight struct {
	BankID  string `json:"bankId"`
	Percent int    `json:"percent"`
}

type CollectionMix struct {
	Count   int                `json:"count"`
	Weights []CollectionWeight `json:"weights"`
}

// The order of the weights breaks ties in the largest-remainder method.
func CollectionMixQuotas(count int, weights []CollectionWeight) ([]int, error) {
	if count < 1 || count > 500 || len(weights) < 2 || len(weights) > 10 {
		return nil, ErrInvalidCollectionSource
	}
	seen := map[string]bool{}
	quotas := make([]int, len(weights))
	order := make([]int, len(weights))
	total, used := 0, 0
	for i, w := range weights {
		id, ok := canonicalSelfQuizUUID(w.BankID)
		if !ok || id != w.BankID || seen[id] || w.Percent < 1 || w.Percent > 99 {
			return nil, ErrInvalidCollectionSource
		}
		seen[id] = true
		total += w.Percent
		quotas[i] = count * w.Percent / 100
		used += quotas[i]
		order[i] = i
	}
	if total != 100 {
		return nil, ErrInvalidCollectionSource
	}
	sort.SliceStable(order, func(i, j int) bool { return count*weights[order[i]].Percent%100 > count*weights[order[j]].Percent%100 })
	for i := 0; i < count-used; i++ {
		quotas[order[i]]++
	}
	for _, quota := range quotas {
		if quota < 1 {
			return nil, ErrInvalidCollectionSource
		}
	}
	return quotas, nil
}

func ReadCollectionMix(presentation json.RawMessage, sources []string) (*CollectionMix, error) {
	if trimmed := bytes.TrimSpace(presentation); len(trimmed) == 0 || trimmed[0] != '{' {
		return nil, nil
	}
	var items map[string]json.RawMessage
	if err := json.Unmarshal(presentation, &items); err != nil {
		return nil, ErrInvalidCollectionSource
	}
	raw, ok := items["questionBankMix"]
	if !ok {
		return nil, nil
	}
	var mix *CollectionMix
	dec := json.NewDecoder(bytes.NewReader(raw))
	dec.DisallowUnknownFields()
	if err := dec.Decode(&mix); err != nil || mix == nil {
		return nil, ErrInvalidCollectionSource
	}
	if _, err := CollectionMixQuotas(mix.Count, mix.Weights); err != nil {
		return nil, err
	}
	if len(sources) != len(mix.Weights) {
		return nil, ErrInvalidCollectionSource
	}
	ids := make(map[string]bool, len(sources))
	for _, id := range sources {
		ids[id] = true
	}
	for _, w := range mix.Weights {
		if !ids[w.BankID] {
			return nil, ErrInvalidCollectionSource
		}
	}
	return mix, nil
}

// Try augmenting paths, so a question in two banks can be reassigned when a
// competing bank has fewer choices. A question fills exactly one quota slot.
func CanAllocateCollectionMix(quotas []int, candidates [][]string) bool {
	if len(quotas) != len(candidates) {
		return false
	}
	assigned := make(map[string]int)
	var augment func(int, []bool) bool
	augment = func(bank int, visited []bool) bool {
		if visited[bank] {
			return false
		}
		visited[bank] = true
		for _, id := range candidates[bank] {
			other, used := assigned[id]
			if !used || (other != bank && augment(other, visited)) {
				assigned[id] = bank
				return true
			}
		}
		return false
	}
	for bank, n := range quotas {
		for i := 0; i < n; i++ {
			if !augment(bank, make([]bool, len(quotas))) {
				return false
			}
		}
	}
	return true
}
