package main

import (
 "encoding/json"
 "fmt"
 "go/parser"
 "go/token"
 "os"
 "strconv"
)

func main() {
 var files []string
 if err := json.NewDecoder(os.Stdin).Decode(&files); err != nil { fail(err) }
 result := make(map[string][]string, len(files))
 for _, path := range files {
  f, err := parser.ParseFile(token.NewFileSet(), path, nil, parser.ImportsOnly)
  if err != nil { fail(err) }
  imports := []string{}
  for _, spec := range f.Imports {
   value, err := strconv.Unquote(spec.Path.Value)
   if err != nil { fail(err) }
   imports = append(imports, value)
  }
  result[path] = imports
 }
 if err := json.NewEncoder(os.Stdout).Encode(result); err != nil { fail(err) }
}

func fail(err error) {
 fmt.Fprintln(os.Stderr, err)
 os.Exit(2)
}
