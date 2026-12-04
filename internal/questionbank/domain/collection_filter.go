package domain

import "errors"

const CollectionFilterLimit = 5000

var ErrCollectionPreviewChanged = errors.New("question bank preview changed")

type CollectionFilterResult struct {
	Matched int    `json:"matched"`
	Changed int    `json:"changed"`
	Limit   int    `json:"limit"`
	Token   string `json:"token,omitempty"`
}
