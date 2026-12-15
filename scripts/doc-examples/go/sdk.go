package main

import (
	"bufio"
	"bytes"
	"fmt"
	"go/constant"
	"go/importer"
	"go/token"
	"go/types"
	"io"
	"os"
	"os/exec"
	"reflect"
	"strings"
)

const (
	sdkPath    = "github.com/polymorfa/sdks/packages/go"
	sdkVersion = "0.1.0"
)

// sdk is the type information of the published package. Every name a program
// uses is looked up here, so the generator cannot invent a method or a field.
type sdk struct {
	pkg *types.Package
	// constants maps a named type to its declared constants by value.
	constants map[string]map[string]string
}

func loadSDK() (*sdk, error) {
	cmd := exec.Command("go", "list", "-export", "-deps", "-f", "{{.ImportPath}}\t{{.Export}}", sdkPath)
	cmd.Stderr = os.Stderr
	out, err := cmd.Output()
	if err != nil {
		return nil, fmt.Errorf("go list: %w", err)
	}
	exports := map[string]string{}
	for lines := bufio.NewScanner(bytes.NewReader(out)); lines.Scan(); {
		if path, file, ok := strings.Cut(lines.Text(), "\t"); ok {
			exports[path] = file
		}
	}
	imp := importer.ForCompiler(token.NewFileSet(), "gc", func(path string) (io.ReadCloser, error) {
		return os.Open(exports[path])
	})
	pkg, err := imp.Import(sdkPath)
	if err != nil {
		return nil, err
	}
	s := &sdk{pkg: pkg, constants: map[string]map[string]string{}}
	for _, name := range pkg.Scope().Names() {
		c, ok := pkg.Scope().Lookup(name).(*types.Const)
		if !ok || c.Val().Kind() != constant.String {
			continue
		}
		if named, ok := c.Type().(*types.Named); ok && c.Exported() {
			t := named.Obj().Name()
			if s.constants[t] == nil {
				s.constants[t] = map[string]string{}
			}
			if _, dup := s.constants[t][constant.StringVal(c.Val())]; !dup {
				s.constants[t][constant.StringVal(c.Val())] = name
			}
		}
	}
	return s, nil
}

// typeName writes t as a program refers to it.
func (s *sdk) typeName(t types.Type) string {
	return types.TypeString(t, func(p *types.Package) string {
		if p == s.pkg {
			return "polymorfa"
		}
		return p.Name()
	})
}

func (s *sdk) lookup(name string) types.Type {
	return s.pkg.Scope().Lookup(name).Type()
}

// named returns the declared name of an SDK type, without type arguments.
func (s *sdk) named(t types.Type) string {
	if p, ok := types.Unalias(t).(*types.Pointer); ok {
		t = p.Elem()
	}
	if n, ok := types.Unalias(t).(*types.Named); ok && n.Obj().Pkg() == s.pkg {
		return n.Obj().Name()
	}
	return ""
}

func typeArg(t types.Type) types.Type {
	return types.Unalias(t).(*types.Named).TypeArgs().At(0)
}

func (s *sdk) method(t types.Type, name string) (*types.Signature, bool) {
	m, _, _ := types.LookupFieldOrMethod(t, true, s.pkg, name)
	f, ok := m.(*types.Func)
	if !ok {
		return nil, false
	}
	return f.Type().(*types.Signature), true
}

// field is a struct field with the JSON name it has on the wire.
type field struct {
	v      *types.Var
	json   string
	tagged bool
	// path holds the embedded structs to set v through, outermost first.
	path []*types.Var
}

func structOf(t types.Type) *types.Struct {
	if p, ok := types.Unalias(t).(*types.Pointer); ok {
		t = p.Elem()
	}
	st, _ := t.Underlying().(*types.Struct)
	return st
}

func fieldsOf(t types.Type) []field {
	st := structOf(t)
	if st == nil {
		return nil
	}
	var out, embedded []field
	for i := range st.NumFields() {
		v := st.Field(i)
		if !v.Exported() {
			continue
		}
		tag, hasTag := reflect.StructTag(st.Tag(i)).Lookup("json")
		name, _, _ := strings.Cut(tag, ",")
		if v.Embedded() && name == "" {
			for _, f := range fieldsOf(v.Type()) {
				f.path = append([]*types.Var{v}, f.path...)
				embedded = append(embedded, f)
			}
			continue
		}
		f := field{v: v, json: name, tagged: hasTag && name != "-"}
		if !f.tagged {
			f.json = ""
		}
		out = append(out, f)
	}
	return append(out, embedded...)
}

// findField finds the field that carries a JSON key: by its tag, or by name for
// the types that build their request themselves.
func findField(t types.Type, key string) (field, bool) {
	fields := fieldsOf(t)
	for _, f := range fields {
		if f.tagged && f.json == key {
			return f, true
		}
	}
	for _, f := range fields {
		if !f.tagged && strings.EqualFold(f.v.Name(), strings.TrimPrefix(key, "_")) {
			return f, true
		}
	}
	return field{}, false
}

func hasTags(t types.Type) bool {
	for _, f := range fieldsOf(t) {
		if f.tagged {
			return true
		}
	}
	return false
}
