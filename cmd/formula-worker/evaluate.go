package main

import (
	"encoding/json"
	"github.com/dop251/goja"
	"github.com/nasef6464/almeaago/internal/questionbank/validation/formula"
)

// Evaluate executes only embedded, known-source JS. Untrusted question data is
// decoded as JSON values and never concatenated into executable source.
func evaluate(input []byte) (result formula.Response, err error) {
	defer func() {
		if recover() != nil {
			result = formula.Response{}
			err = formula.ErrUnavailable
		}
	}()
	req, parseErr := formula.DecodeWorkerRequest(input)
	if parseErr != nil {
		return result, formula.ErrInvalid
	}
	q, e := json.Marshal(req.Question)
	if e != nil {
		return result, formula.ErrInvalid
	}
	vm := goja.New()
	vm.SetMaxCallStackSize(1024)

	// Load only embedded, verified vendor source. Native RTL formulas do not
	// instantiate KaTeX or mhchem. Never pass question content to RunString.
	loaded := false
	var vendorErr error
	if e = vm.Set("__loadAlmeaaKatex", func() {
		if !loaded {
			loaded = true
			_, vendorErr = vm.RunString(formula.WorkerVendorBundle())
		}
	}); e != nil {
		return result, formula.ErrUnavailable
	}
	if _, e = vm.RunString(formula.WorkerBundle()); e != nil {
		return result, formula.ErrUnavailable
	}
	j, e := vm.RunString("JSON.parse")
	if e != nil {
		return result, formula.ErrUnavailable
	}
	parse, ok := goja.AssertFunction(j)
	if !ok {
		return result, formula.ErrUnavailable
	}
	value, e := parse(goja.Undefined(), vm.ToValue(string(q)))
	if e != nil {
		return result, formula.ErrUnavailable
	}
	fn, ok := goja.AssertFunction(vm.Get("inspectQuestion"))
	if !ok {
		return result, formula.ErrUnavailable
	}
	out, e := fn(goja.Undefined(), value)
	if e != nil || vendorErr != nil {
		return result, formula.ErrUnavailable
	}
	raw, e := json.Marshal(out.Export())
	if e != nil {
		return result, formula.ErrUnavailable
	}
	warnings, parseErr := formula.DecodeWorkerWarnings(raw)
	if parseErr != nil {
		return result, formula.ErrUnavailable
	}
	return formula.Response{Protocol: formula.Protocol, SourceDigest: req.SourceDigest, Revision: req.Revision, Warnings: warnings}, nil
}
