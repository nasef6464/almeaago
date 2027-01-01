package formula

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"os"
	"os/exec"
	"path/filepath"
	"reflect"
	"runtime"
	"strings"
	"testing"
	"time"
)

func question(s, path, math string) Question {
	return Question{PathCode: path, LearnerPresentation: &Presentation{MathDirection: math}, Text: s, Options: []string{}}
}
func req(t *testing.T, q Question) []byte {
	t.Helper()
	d, e := Digest()
	if e != nil {
		t.Fatal(e)
	}
	raw, e := json.Marshal(Request{Protocol, d, 42, q})
	if e != nil {
		t.Fatal(e)
	}
	return raw
}
func tests() []struct {
	name string
	q    Question
	want []Warning
} {
	label := "نص السؤال"
	return []struct {
		name string
		q    Question
		want []Warning
	}{
		{"RTL forced despite stored LTR", question(`$\sin(س)$`, "QDR", "ltr"), []Warning{{label, "unsupported_rtl"}}},
		{"LTR forced despite stored RTL", question(`$\sin(x)$`, "TAH", "rtl"), []Warning{}},
		{"explicit RTL NAFES fraction", question(`$\frac{١}{٢}$`, "NAFES", "rtl"), []Warning{}},
		{"Arabic indexed root", question(`$\sqrt[٣]{٢}$`, "NAFES", "rtl"), []Warning{}},
		{"escaped percentage", question(`$٣٥\%$`, "NAFES", "rtl"), []Warning{}},
		{"invalid formula", question(`$\frac{١}{2$`, "NAFES", "rtl"), []Warning{{label, "invalid_tex"}}},
		{"unsupported RTL integral", question(`$\int_0^1 x^2 dx$`, "QDR", "ltr"), []Warning{{label, "unsupported_rtl"}}},
		{"supported LTR matrix", question(`$\begin{matrix}1&2\\3&4\end{matrix}$`, "TAH", "rtl"), []Warning{}},
		{"unclosed", question(`س $x+1`, "QDR", "ltr"), []Warning{{label, "unclosed_delimiter"}}},
		{"ordinary Arabic prose", question("المجموع ١٢", "QDR", "ltr"), []Warning{}},
		{"chemistry equation in Arabic path", question(`$\ce{2 H2 + O2 -> 2 H2O}$`, "QDR", "rtl"), []Warning{}},
		{"native Arabic vector accents", question(`$\vec{س}+\ddot{ص}+\hat{ع}$`, "QDR", "rtl"), []Warning{}},
		{"native Arabic named operator and scientific symbols", question(`$\operatorname{جا}(س)+\rho+\hbar+\partial$`, "QDR", "rtl"), []Warning{}},
		{"scientific units", question(`$\pu{9.81 m/s2}$`, "QDR", "rtl"), []Warning{}},
		{"native RTL matrix", question(`$\begin{pmatrix}١&٢\\٣&٤\end{pmatrix}$`, "QDR", "rtl"), []Warning{}},
		{"explicit LTR matrix in Arabic path", question(`$\almeaaLTR{\begin{pmatrix}1&2\\3&4\end{pmatrix}}$`, "QDR", "rtl"), []Warning{}},
		{"explicit RTL fraction in Latin path", question(`$\almeaaRTL{\frac{١}{٣}}$`, "TAH", "ltr"), []Warning{}},
		{"malformed direction wrapper", question(`$\almeaaLTR{1}+2$`, "QDR", "rtl"), []Warning{{label, "invalid_tex"}}},
		{"trust denied", question(`$\href{https://example.invalid}{x}$`, "TAH", "rtl"), []Warning{{label, "invalid_tex"}}},
		{"explicit RTL trust denied", question(`$\href{https://example.invalid}{x}$`, "QDR", "ltr"), []Warning{{label, "invalid_tex"}}},
		{"ambiguous LTR power", question(`$x^12$`, "TAH", "rtl"), []Warning{{label, "ambiguous_tex_argument"}}},
		{"ambiguous explicit LTR root", question(`$\almeaaLTR{\sqrt[3]12}$`, "QDR", "rtl"), []Warning{{label, "ambiguous_tex_argument"}}},
		{"ambiguous Arabic digits in LTR", question(`$x_١٢$`, "TAH", "ltr"), []Warning{{label, "ambiguous_tex_argument"}}},
		{"explicit unambiguous grouping", question(`$x^{12}+x^{1}2+\sqrt[3]{12}+\frac12$`, "TAH", "ltr"), []Warning{}},
		{"literal and chemistry arguments", question(`$\verb|x^12|+\ce{C^12}+\pu{m/s^12}$`, "TAH", "ltr"), []Warning{}},
		{"plain signed power stays author source", question(`٥^-٥`, "QDR", "rtl"), []Warning{}},
		{"signed explicit RTL ambiguity", question(`$٥^-٥$`, "QDR", "rtl"), []Warning{{label, "ambiguous_tex_argument"}}},
		{"signed explicit LTR ambiguity", question(`$x^\pm 2$`, "TAH", "ltr"), []Warning{{label, "ambiguous_tex_argument"}}},
		{"signed explicit grouped", question(`$٥^{-٥}$`, "QDR", "rtl"), []Warning{}},
		{"signed charge and chemical literal", question(`$Na^+$ $\ce{C^-2}$`, "TAH", "ltr"), []Warning{}},
		{"Unicode text macro", question(`$\text{س}$`, "NAFES", "rtl"), []Warning{}},
		{"limit", question(strings.Repeat("$x$ ", 31), "TAH", "ltr"), []Warning{{label, "limit"}}},
		{"all authoritative fields", Question{PathCode: "TAH", Text: "ordinary", Passage: `$\notACommand$`, Explanation: `$\href{https://example.invalid}{x}$`, Hint: `$x+1`, SolvingStrategy: `$1+2$`, Options: []string{`$x+2$`, `$\badCommand$`}}, []Warning{{"القطعة", "invalid_tex"}, {"الشرح", "invalid_tex"}, {"التلميح", "unclosed_delimiter"}, {"الخيار 2", "invalid_tex"}}},
	}
}
func TestEvaluateAndNodeParity(t *testing.T) {
	node := os.Getenv("FORMULA_NODE")
	worker := os.Getenv("FORMULA_WORKER")
	if worker == "" {
		t.Skip("compiled worker required for parity gate")
	}
	adapter, err := NewAdapter(worker, 2*time.Second)
	if err != nil {
		t.Fatal(err)
	}
	if node == "" {
		t.Skip("set FORMULA_NODE to pinned Node executable for parity gate")
	}
	path, e := filepath.Abs("bundle.js")
	if e != nil {
		t.Fatal(e)
	}
	for _, c := range tests() {
		t.Run(c.name, func(t *testing.T) {
			data := req(t, c.q)
			got, e := adapter.Check(context.Background(), c.q, 42)
			if e != nil {
				t.Fatal(e)
			}
			if !reflect.DeepEqual(got.Warnings, c.want) {
				t.Fatalf("got %#v want %#v", got.Warnings, c.want)
			}
			// Independent runtime, same exact generated bundle, JSON only through stdin.
			code := `const fs=require('fs'),vm=require('vm');const c={};let loaded=false;c.__loadAlmeaaKatex=()=>{if(!loaded){loaded=true;vm.runInContext(fs.readFileSync(process.argv[2],'utf8'),c)}};vm.createContext(c);vm.runInContext(fs.readFileSync(process.argv[1],'utf8'),c);const q=JSON.parse(fs.readFileSync(0,'utf8')).question;process.stdout.write(JSON.stringify(c.inspectQuestion(q)));`
			cmd := exec.Command(node, "-e", code, path, filepath.Join(filepath.Dir(path), "vendor-bundle.js"))
			cmd.Stdin = strings.NewReader(string(data))
			out, e := cmd.Output()
			if e != nil {
				t.Fatal(e)
			}
			var v []Warning
			if json.Unmarshal(out, &v) != nil || !reflect.DeepEqual(v, got.Warnings) {
				t.Fatalf("Node parity mismatch: %s %#v", out, got.Warnings)
			}
		})
	}
}
func TestWorkerAndStrictProtocol(t *testing.T) {
	worker := os.Getenv("FORMULA_WORKER")
	if worker == "" {
		t.Skip("set FORMULA_WORKER to compiled worker for process integration gate")
	}
	a, e := NewAdapter(worker, 2*time.Second)
	if e != nil {
		t.Fatal(e)
	}
	for _, c := range tests() {
		t.Run(c.name, func(t *testing.T) {
			got, e := a.Check(context.Background(), c.q, 42)
			if e != nil {
				t.Fatal(e)
			}
			if !reflect.DeepEqual(got.Warnings, c.want) || got.Revision != 42 {
				t.Fatalf("%#v", got)
			}
		})
	}
	q := question("ordinary", "TAH", "ltr")
	data := string(req(t, q))
	bad := []string{
		data + "{}", strings.Replace(data, `"revision":42`, `"revision":42,"revision":43`, 1),
		strings.Replace(data, `"text":"ordinary"`, `"text":null`, 1),
		strings.Replace(data, `"text":"ordinary",`, "", 1),
		strings.Replace(data, `"text":"ordinary"`, `"Text":"ordinary"`, 1),
		strings.Replace(data, `"options":[]`, `"options":null`, 1),
		strings.Replace(data, `"options":[]`, `"options":[null]`, 1),
		strings.Replace(data, `"revision":42`, `"revision":0`, 1),
		strings.Replace(data, `"pathCode":"TAH"`, `"pathCode":""`, 1),
		strings.Replace(data, `"mathDirection":"ltr"`, `"mathDirection":"invalid"`, 1),
		strings.Replace(data, `"sourceDigest":"`, `"sourceDigest":"0`, 1),
		strings.Replace(data, `"text":"ordinary"`, `"text":"ordinary","unexpected":true`, 1),
		strings.Repeat(" ", MaxInput+1),
	}
	for i, s := range bad {
		if _, e := DecodeWorkerRequest([]byte(s)); e == nil {
			t.Errorf("bad case %d accepted", i)
		}
		cmd := exec.Command(worker)
		cmd.Stdin = strings.NewReader(s)
		out, e := cmd.Output()
		if e == nil || len(out) != 0 {
			t.Errorf("bad child case %d accepted or emitted output", i)
		}
	}
}
func TestHelperProcess(t *testing.T) {
	// Test binary helper with fixed behavior, never exposed as worker mode.
	idx := 0
	for i, a := range os.Args {
		if a == "--" {
			idx = i
			break
		}
	}
	if idx == 0 || idx+1 >= len(os.Args) {
		return
	}
	switch os.Args[idx+1] {
	case "sleep":
		time.Sleep(5 * time.Second)
		os.Exit(0)
	case "fail":
		os.Exit(9)
	case "oversized":
		fmt.Print(strings.Repeat("x", MaxOutput+1))
		os.Exit(0)
	case "bad-json":
		fmt.Print(`{"protocol":1}`)
		os.Exit(0)
	}
	os.Exit(10)
}
func TestAdapterFailClosed(t *testing.T) {
	if _, err := NewAdapter("formula-worker", time.Second); !errors.Is(err, ErrInvalid) {
		t.Fatalf("relative worker executable must be rejected, got %v", err)
	}

	exe, e := os.Executable()
	if e != nil {
		t.Fatal(e)
	}
	q := question("ordinary", "TAH", "ltr")
	for _, m := range []struct {
		mode string
		want error
	}{
		{"sleep", ErrDeadline}, {"fail", ErrUnavailable}, {"oversized", ErrUnavailable}, {"bad-json", ErrUnavailable},
	} {
		t.Run(m.mode, func(t *testing.T) {
			timeout := 5 * time.Second
			// Only sleep tests the deadline. Allow the other helpers to start on busy Windows hosts.
			if m.want == ErrDeadline {
				timeout = 100 * time.Millisecond
			}
			a, e := NewAdapter(exe, timeout)
			if e != nil {
				t.Fatal(e)
			}
			a.args = []string{"-test.run=^TestHelperProcess$", "--", m.mode}
			start := time.Now()
			_, e = a.Check(context.Background(), q, 42)
			if !errors.Is(e, m.want) {
				t.Fatalf("unexpected %v", e)
			}
			// Windows process teardown can outlast the deadline. Still require
			// cancellation well before the five-second helper completes.
			maxElapsed := 500 * time.Millisecond
			if runtime.GOOS == "windows" {
				maxElapsed = 2 * time.Second
			}
			if m.want == ErrDeadline && time.Since(start) > maxElapsed {
				t.Fatal("deadline not enforced")
			}
		})
	}
	a, _ := NewAdapter(exe, 200*time.Millisecond)
	a.args = []string{"-test.run=^TestHelperProcess$", "--", "sleep"}
	done := make(chan error, 1)
	go func() { _, e := a.Check(context.Background(), q, 42); done <- e }()
	deadline := time.Now().Add(time.Second)
	for len(a.slot) == 0 && time.Now().Before(deadline) {
		time.Sleep(time.Millisecond)
	}
	if _, e := a.Check(context.Background(), q, 42); !errors.Is(e, ErrBusy) {
		t.Fatalf("expected busy, got %v", e)
	}
	if e := <-done; !errors.Is(e, ErrDeadline) {
		t.Fatalf("expected deadline, got %v", e)
	}
	ctx, cancel := context.WithCancel(context.Background())
	cancel()
	if _, e := a.Check(ctx, q, 42); !errors.Is(e, ErrDeadline) {
		t.Fatal(e)
	}
}
