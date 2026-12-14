// Command docexamples writes a complete Go program for every case in
// contracts/doc-examples/cases.json, and proves each one against the published
// module. Run it through generate.mjs.
package main

import (
	"encoding/json"
	"errors"
	"flag"
	"fmt"
	"go/types"
	"os"
	"path/filepath"
	"slices"
)

type request struct {
	Method         string  `json:"method"`
	Path           string  `json:"path"`
	Query          *object `json:"query"`
	Body           any     `json:"body,omitempty"`
	IdempotencyKey bool    `json:"idempotencyKey"`
}

type example struct {
	Code    string  `json:"code"`
	Request request `json:"request"`
}

type output struct {
	Language string             `json:"language"`
	Package  string             `json:"package"`
	Version  string             `json:"version"`
	Install  string             `json:"install"`
	Examples map[string]example `json:"examples"`
	Omitted  map[string]string  `json:"omitted"`
}

func main() {
	contracts := flag.String("contracts", "../../../contracts", "directory with the specs and doc-examples/cases.json")
	write := flag.String("out", "", "write the result to this file instead of standard output")
	committed := flag.String("programs", "", "verify the programs in this file instead of new ones")
	flag.Parse()
	if err := run(*contracts, *write, *committed); err != nil {
		fmt.Fprintln(os.Stderr, err)
		os.Exit(1)
	}
}

func run(contracts, write, committed string) error {
	b, err := os.ReadFile(filepath.Join(contracts, "doc-examples", "cases.json"))
	if err != nil {
		return err
	}
	var cases []requestCase
	if err := json.Unmarshal(b, &cases); err != nil {
		return err
	}
	// Two guides can make the same request, which gives one example.
	seen := map[string]bool{}
	cases = slices.DeleteFunc(cases, func(c requestCase) bool {
		repeated := seen[c.ID]
		seen[c.ID] = true
		return repeated
	})
	s, err := loadSDK()
	if err != nil {
		return err
	}
	out := output{
		Language: "go", Package: sdkPath, Version: sdkVersion,
		Install:  "go get " + sdkPath + "@v" + sdkVersion,
		Examples: map[string]example{}, Omitted: map[string]string{},
	}
	programs, resultTypes := map[string]string{}, map[string]types.Type{}
	for _, c := range cases {
		code, result, err := generate(s, c)
		if reason := (unsupported{}); errors.As(err, &reason) {
			out.Omitted[c.ID] = reason.Error()
			continue
		}
		if err != nil {
			return err
		}
		programs[c.ID], resultTypes[c.ID] = code, result
	}
	if committed != "" {
		b, err := os.ReadFile(committed)
		if err != nil {
			return err
		}
		var saved output
		if err := json.Unmarshal(b, &saved); err != nil {
			return err
		}
		for id := range programs {
			if e, ok := saved.Examples[id]; ok {
				programs[id] = e.Code
			}
		}
	}
	results, err := verify(s, contracts, cases, programs, resultTypes)
	if err != nil {
		return err
	}
	for id, r := range results {
		if r.problem != "" {
			out.Omitted[id] = r.problem
			continue
		}
		out.Examples[id] = example{programs[id], r.request}
	}
	encoded, err := json.MarshalIndent(out, "", "  ")
	if err != nil {
		return err
	}
	ids := make([]string, 0, len(out.Omitted))
	for id := range out.Omitted {
		ids = append(ids, id)
	}
	slices.Sort(ids)
	for _, id := range ids {
		fmt.Fprintf(os.Stderr, "omitted %s: %s\n", id, out.Omitted[id])
	}
	fmt.Fprintf(os.Stderr, "%d examples, %d omitted\n", len(out.Examples), len(ids))
	if write == "" {
		_, err = os.Stdout.Write(encoded)
		return err
	}
	return os.WriteFile(write, encoded, 0o644)
}
