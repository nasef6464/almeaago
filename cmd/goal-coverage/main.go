package main

import (
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"os"

	learning "github.com/nasef6464/almeaago/internal/learning/domain"
)

func run(input io.Reader, output io.Writer) error {
	decoder := json.NewDecoder(input)
	decoder.DisallowUnknownFields()
	var snapshot learning.GoalReadinessInput
	if err := decoder.Decode(&snapshot); err != nil {
		return fmt.Errorf("decode goal snapshot: %w", err)
	}
	if err := decoder.Decode(new(json.RawMessage)); !errors.Is(err, io.EOF) {
		return errors.New("expected exactly one goal snapshot")
	}
	result, err := learning.EvaluateGoalReadiness(snapshot)
	if err != nil {
		return err
	}
	encoder := json.NewEncoder(output)
	encoder.SetIndent("", "  ")
	return encoder.Encode(result)
}

func main() {
	if err := run(os.Stdin, os.Stdout); err != nil {
		fmt.Fprintln(os.Stderr, err)
		os.Exit(1)
	}
}
