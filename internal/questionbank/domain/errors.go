package domain

import "errors"

var (
	ErrNotFound           = errors.New("question not found")
	ErrInvalidInput       = errors.New("invalid question input")
	ErrConflict           = errors.New("question conflict")
	ErrInvalidTaxonomy    = errors.New("invalid question taxonomy")
	ErrVersionConflict    = errors.New("question version conflict")
	ErrWorkflowTransition = errors.New("invalid question workflow transition")
	ErrImportPreflight    = errors.New("question import preflight required")
	ErrHasDependencies    = errors.New("question is referenced by active assessments or attempts")
)
