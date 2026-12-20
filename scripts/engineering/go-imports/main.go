package main

import (
	"encoding/json"
	"fmt"
	"go/ast"
	"go/parser"
	"go/token"
	"os"
	"strconv"
)

type metric struct {
	Name string `json:"name"`
	Line int `json:"line"`
	Lines int `json:"lines"`
	Complexity int `json:"complexity"`
}
type interfaceMetric struct {
	Name string `json:"name"`
	Line int `json:"line"`
	Methods int `json:"methods"`
	Embedded int `json:"embedded"`
}
type report struct {
	Imports []string `json:"imports"`
	Functions []metric `json:"functions"`
	Interfaces []interfaceMetric `json:"interfaces"`
}

func main() {
	var files []string
	if err := json.NewDecoder(os.Stdin).Decode(&files); err != nil {
		fail(err)
	}
	result := make(map[string]report, len(files))
	for _, path := range files {
		fs := token.NewFileSet()
		f, err := parser.ParseFile(fs, path, nil, 0)
		if err != nil {
			fail(err)
		}
		r := report{Imports: []string{}, Functions: []metric{}, Interfaces: []interfaceMetric{}}
		for _, spec := range f.Imports {
			value, err := strconv.Unquote(spec.Path.Value)
			if err != nil {
				fail(err)
			}
			r.Imports = append(r.Imports, value)
		}
		for _, decl := range f.Decls {
			switch d := decl.(type) {
			case *ast.FuncDecl:
				if d.Body == nil {
					continue
				}
				start := fs.Position(d.Pos()).Line
				r.Functions = append(r.Functions, metric{d.Name.Name, start, fs.Position(d.End()).Line-start+1, complexity(d.Body)})
			case *ast.GenDecl:
				for _, spec := range d.Specs {
					ts, ok := spec.(*ast.TypeSpec)
					if !ok {
						continue
					}
					it, ok := ts.Type.(*ast.InterfaceType)
					if !ok {
						continue
					}
					m := interfaceMetric{Name: ts.Name.Name, Line: fs.Position(ts.Pos()).Line}
					for _, field := range it.Methods.List {
						if len(field.Names) == 0 {
							m.Embedded++
						} else {
							m.Methods += len(field.Names)
						}
					}
					r.Interfaces = append(r.Interfaces, m)
				}
			}
		}
		result[path] = r
	}
	if err := json.NewEncoder(os.Stdout).Encode(result); err != nil {
		fail(err)
	}
}

// Count explicit decision points; nested function literals are separate scopes.
func complexity(body *ast.BlockStmt) int {
	n := 1
	ast.Inspect(body, func(node ast.Node) bool {
		switch v := node.(type) {
		case *ast.FuncLit:
			return false
		case *ast.IfStmt, *ast.ForStmt, *ast.RangeStmt:
			n++
		case *ast.CaseClause:
			if v.List != nil {
				n++
			}
		case *ast.CommClause:
			if v.Comm != nil {
				n++
			}
		case *ast.BinaryExpr:
			if v.Op == token.LAND || v.Op == token.LOR {
				n++
			}
		}
		return true
	})
	return n
}

func fail(err error) {
	fmt.Fprintln(os.Stderr, err)
	os.Exit(2)
}
