package domain

import (
	"encoding/json"
	"testing"
)

func TestLearnerPresentationPreservesExplicitFalseAndSafeFields(t *testing.T) {
	value, err := ParseLearnerPresentation(json.RawMessage(`{"private":"not exposed","learnerPresentation":{"questionNumber":"١٢","showQuestionNumber":false,"showOptionText":false,"optionLabelStyle":"latin","optionLabels":["A","B"]}}`))
	if err != nil || value == nil || value.ShowQuestionNumber == nil || *value.ShowQuestionNumber || value.ShowOptionText == nil || *value.ShowOptionText || value.OptionLabels[1] != "B" {
		t.Fatalf("presentation lost: %+v %v", value, err)
	}
	if _, err = ParseLearnerPresentation(json.RawMessage(`{"learnerPresentation":{"optionLabelStyle":"invalid"}}`)); err == nil {
		t.Fatal("expected invalid style")
	}
}

func TestLearnerPresentationMathDirectionDefaultsAndRejectsUnknown(t *testing.T) {
	defaulted, err := ParseLearnerPresentation(json.RawMessage(`{"learnerPresentation":{"showOptionLabels":true}}`))
	if err != nil || defaulted == nil || defaulted.MathDirection != "ltr" {
		t.Fatalf("expected default ltr mathDirection: %+v %v", defaulted, err)
	}
	rtl, err := ParseLearnerPresentation(json.RawMessage(`{"learnerPresentation":{"mathDirection":" rtl "}}`))
	if err != nil || rtl == nil || rtl.MathDirection != "rtl" {
		t.Fatalf("expected normalized rtl mathDirection: %+v %v", rtl, err)
	}
	if _, err = ParseLearnerPresentation(json.RawMessage(`{"learnerPresentation":{"mathDirection":"up"}}`)); err == nil {
		t.Fatal("expected invalid mathDirection to be rejected")
	}
}
