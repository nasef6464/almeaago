package application

import (
	"encoding/json"
	"strings"
	"testing"
)

func mustWhiteboardJSON(t *testing.T, value any) json.RawMessage {
	t.Helper()
	encoded, err := json.Marshal(value)
	if err != nil {
		t.Fatal(err)
	}
	return encoded
}

func TestWhiteboardValidationAcceptsExistingAndFormulaElements(t *testing.T) {
	for name, raw := range map[string]string{
		"minimal-legacy": `[{"id":"el-1","tool":"pen"}]`,
		"formula":        `[{"id":"f1","tool":"formula","color":"#1e293b","strokeWidth":4,"startX":40,"startY":40,"formula":"\\frac{1}{2}"}]`,
		"points":         `[{"id":"p1","tool":"pen","color":"#1e293b","strokeWidth":4,"points":[{"x":1,"y":2},{"x":3.5,"y":4}]}]`,
		"text":           `[{"id":"t1","tool":"text","color":"#fff","strokeWidth":4,"startX":10,"startY":20,"text":"ملاحظة"}]`,
	} {
		t.Run(name, func(t *testing.T) {
			if err := validateWhiteboardElements(json.RawMessage(raw)); err != nil {
				t.Fatalf("valid whiteboard rejected: %v", err)
			}
		})
	}
}

func TestWhiteboardValidationRejectsDisallowedFieldsAndOversizedValues(t *testing.T) {
	tooLongFormula := mustWhiteboardJSON(t, []any{map[string]any{"id": "f1", "tool": "formula", "formula": strings.Repeat("x", 2001)}})
	tooLongText := mustWhiteboardJSON(t, []any{map[string]any{"id": "t1", "tool": "text", "text": strings.Repeat("ن", 4001)}})
	boundaryFormula := mustWhiteboardJSON(t, []any{map[string]any{"id": "f1", "tool": "formula", "formula": strings.Repeat("x", 2000)}})
	if err := validateWhiteboardElements(boundaryFormula); err != nil {
		t.Fatalf("formula at the documented limit rejected: %v", err)
	}
	tooManyPoints := make([]map[string]float64, maxWhiteboardPoints+1)
	for i := range tooManyPoints {
		tooManyPoints[i] = map[string]float64{"x": float64(i), "y": float64(i)}
	}
	oversizedPoints := make([]map[string]float64, 1200)
	for i := range oversizedPoints {
		oversizedPoints[i] = map[string]float64{"x": float64(i), "y": float64(i)}
	}
	oversizedElement := mustWhiteboardJSON(t, []any{map[string]any{"id": "p1", "tool": "pen", "points": oversizedPoints}})
	if len(oversizedElement) <= maxWhiteboardElementBytes {
		t.Fatalf("oversized fixture only %d bytes; adjust the fixture", len(oversizedElement))
	}
	cases := map[string]json.RawMessage{
		"null element":        json.RawMessage(`[null]`),
		"number element":      json.RawMessage(`[123]`),
		"empty object":        json.RawMessage(`[{}]`),
		"empty tool":          json.RawMessage(`[{"id":"1","tool":""}]`),
		"unknown tool":        json.RawMessage(`[{"id":"1","tool":"unknown_tool"}]`),
		"unknown field":       json.RawMessage(`[{"id":"1","tool":"pen","note":"extra"}]`),
		"unknown point field": json.RawMessage(`[{"id":"1","tool":"pen","points":[{"x":1,"y":2,"z":3}]}]`),
		"out of range point":  json.RawMessage(`[{"id":"1","tool":"pen","points":[{"x":100001,"y":2}]}]`),
		"stroke too large":    json.RawMessage(`[{"id":"1","tool":"pen","strokeWidth":101}]`),
		"stroke negative":     json.RawMessage(`[{"id":"1","tool":"pen","strokeWidth":-1}]`),
		"wrong filled type":   json.RawMessage(`[{"id":"1","tool":"pen","filled":"yes"}]`),
		"formula wrong type":  json.RawMessage(`[{"id":"1","tool":"formula","formula":5}]`),
		"formula too long":    tooLongFormula,
		"text too long":       tooLongText,
		"too many points":     mustWhiteboardJSON(t, []any{map[string]any{"id": "p1", "tool": "pen", "points": tooManyPoints}}),
		"oversized element":   oversizedElement,
	}
	for name, raw := range cases {
		t.Run(name, func(t *testing.T) {
			if err := validateWhiteboardElements(raw); err == nil {
				t.Fatalf("invalid whiteboard accepted: %s", raw)
			}
		})
	}
}
