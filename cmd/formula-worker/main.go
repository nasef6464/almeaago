package main

import (
	"encoding/json"
	"github.com/nasef6464/almeaago/internal/questionbank/validation/formula"
	"io"
	"os"
	"runtime/debug"
)

func main() {
	debug.SetMemoryLimit(32 << 20)
	debug.SetGCPercent(25)
	if !limitWorker() {
		os.Exit(3)
	}
	data, e := io.ReadAll(io.LimitReader(os.Stdin, formula.MaxInput+1))
	if e != nil || len(data) > formula.MaxInput {
		os.Exit(2)
	}
	result, e := evaluate(data)
	if e != nil {
		os.Exit(4)
	}
	raw, e := json.Marshal(result)
	if e != nil || len(raw) > formula.MaxOutput {
		os.Exit(5)
	}
	if _, e = os.Stdout.Write(raw); e != nil {
		os.Exit(5)
	}
}
