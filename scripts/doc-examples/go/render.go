package main

import (
	"encoding/base64"
	"encoding/json"
	"fmt"
	"go/token"
	"go/types"
	"strconv"
	"strings"
	"unicode"
)

// node is a Go expression. A leaf has only text; a composite literal has a
// prefix such as "polymorfa.PollContent" and elements.
type node struct {
	text     string
	prefix   string
	elements []element
	// pointer marks a scalar the SDK takes by pointer. The program gives it a
	// variable, or the ptr helper when there are several.
	pointer bool
	// bytes marks base64 text that the program decodes before the call.
	bytes bool
	// json marks a raw string that can be indented with the code around it.
	json bool
	name string
}

type element struct {
	key   string
	value *node
}

func leaf(format string, args ...any) *node { return &node{text: fmt.Sprintf(format, args...)} }

func (n *node) composite() bool { return n.prefix != "" || n.elements != nil }

func (n *node) flat() string {
	if !n.composite() {
		return n.text
	}
	parts := make([]string, len(n.elements))
	for i, e := range n.elements {
		parts[i] = e.value.flat()
		if e.key != "" {
			parts[i] = e.key + ": " + parts[i]
		}
	}
	return n.prefix + "{" + strings.Join(parts, ", ") + "}"
}

func (n *node) leaves() int {
	if !n.composite() {
		return 1
	}
	total := 0
	for _, e := range n.elements {
		total += e.value.leaves()
	}
	return total
}

func (n *node) depth() int {
	deepest := 0
	if !n.composite() {
		return 0
	}
	for _, e := range n.elements {
		deepest = max(deepest, e.value.depth())
	}
	return deepest + 1
}

// oneLine decides whether a literal reads well on the line it starts on.
func (n *node) oneLine(used int) bool {
	text := n.flat()
	if strings.Contains(text, "\n") {
		return false
	}
	if !n.composite() || len(n.elements) == 0 {
		return true
	}
	if used+len(text) > 92 {
		return false
	}
	keyed := n.elements[0].key != ""
	if !keyed && n.depth() == 1 {
		return true
	}
	return n.leaves() <= 3 && n.depth() <= 2 && len(text) <= 80
}

// write renders n for a line that already holds used characters and whose
// closing brace belongs at indent.
func (n *node) write(indent, used int) string {
	if n.oneLine(used) {
		return n.flat()
	}
	if n.json {
		return strings.ReplaceAll(n.text, "\n", "\n"+strings.Repeat("\t", indent))
	}
	if !n.composite() {
		return n.text
	}
	tabs := strings.Repeat("\t", indent+1)
	var b strings.Builder
	b.WriteString(n.prefix + "{\n")
	for _, e := range n.elements {
		key := ""
		if e.key != "" {
			key = e.key + ": "
		}
		b.WriteString(tabs + key + e.value.write(indent+1, 4*(indent+1)+len(key)+1) + ",\n")
	}
	b.WriteString(strings.Repeat("\t", indent) + "}")
	return b.String()
}

func (n *node) walk(f func(*node)) {
	f(n)
	for _, e := range n.elements {
		e.value.walk(f)
	}
}

// unsupported is the reason a value cannot be expressed with the SDK's types.
type unsupported struct {
	reason string
	// project is set when only a project client can send the case's project.
	project bool
}

func (u unsupported) Error() string { return u.reason }

func cannot(format string, args ...any) error {
	return unsupported{reason: fmt.Sprintf(format, args...)}
}

// value renders a JSON value as type t. at names it for messages and variables.
func (s *sdk) value(t types.Type, v any, at string) (*node, error) {
	if build, ok := unions[s.named(t)]; ok {
		return build(s, t, v, at)
	}
	switch s.named(t) {
	case "Nullable", "NullableString":
		return s.nullable(t, v, at)
	}
	if s.typeName(t) == "json.RawMessage" {
		return rawMessage(v), nil
	}
	switch u := t.Underlying().(type) {
	case *types.Basic:
		return s.scalar(t, u, v, at)
	case *types.Pointer:
		if v == nil {
			return nil, cannot("%s cannot send null", at)
		}
		if _, ok := types.Unalias(u.Elem()).(*types.Named); ok && s.named(u.Elem()) == "" {
			return nil, cannot("%s has type %s", at, s.typeName(t))
		}
		n, err := s.value(u.Elem(), v, at)
		if err != nil {
			return nil, err
		}
		if n.composite() {
			n.prefix = "&" + n.prefix
			return n, nil
		}
		n.pointer, n.name = true, variableName(at)
		// An untyped literal needs its type once it stands alone.
		n.text = s.typedLiteral(u.Elem(), n)
		return n, nil
	case *types.Struct:
		return s.structure(t, v, at)
	case *types.Slice:
		if b, ok := u.Elem().Underlying().(*types.Basic); ok && b.Kind() == types.Byte {
			text, ok := v.(string)
			if !ok {
				return nil, cannot("%s must be base64 text", at)
			}
			if _, err := base64.StdEncoding.DecodeString(text); err != nil {
				return nil, cannot("%s is bytes in the SDK and %q is not base64", at, text)
			}
			return &node{text: strconv.Quote(text), bytes: true, name: variableName(at)}, nil
		}
		list, ok := v.([]any)
		if !ok {
			return nil, cannot("the SDK type of %s is a list", at)
		}
		n := &node{prefix: s.typeName(t), elements: []element{}}
		for i, item := range list {
			child, err := s.value(u.Elem(), item, fmt.Sprintf("%s[%d]", at, i))
			if err != nil {
				return nil, err
			}
			elide(child, s.typeName(u.Elem()), u.Elem())
			n.elements = append(n.elements, element{value: child})
		}
		return n, nil
	case *types.Map:
		o, ok := v.(*object)
		if !ok {
			return nil, cannot("the SDK type of %s is a map", at)
		}
		n := &node{prefix: s.typeName(t), elements: []element{}}
		for _, k := range o.keys {
			child, err := s.value(u.Elem(), o.values[k], at+"."+k)
			if err != nil {
				return nil, err
			}
			elide(child, s.typeName(u.Elem()), u.Elem())
			n.elements = append(n.elements, element{strconv.Quote(k), child})
		}
		return n, nil
	case *types.Interface:
		if u.NumMethods() == 0 {
			return openValue(v), nil
		}
	}
	return nil, cannot("the generator cannot build %s for %s", s.typeName(t), at)
}

// elide drops the element type that a list or map literal already states.
func elide(n *node, typeName string, t types.Type) {
	if _, ok := t.Underlying().(*types.Interface); ok {
		return
	}
	if !n.composite() || n.elements == nil {
		return
	}
	if n.prefix == typeName || n.prefix == "&"+strings.TrimPrefix(typeName, "*") {
		n.prefix = ""
	}
}

func (s *sdk) scalar(t types.Type, b *types.Basic, v any, at string) (*node, error) {
	info := b.Info()
	switch v := v.(type) {
	case string:
		if info&types.IsString == 0 {
			break
		}
		if name, ok := s.constants[s.named(t)][v]; ok {
			return leaf("polymorfa.%s", name), nil
		}
		return leaf("%s", quote(v)), nil
	case bool:
		if info&types.IsBoolean != 0 {
			return leaf("%t", v), nil
		}
	case json.Number:
		if info&types.IsNumeric != 0 {
			if info&types.IsInteger != 0 && strings.ContainsAny(v.String(), ".eE") {
				return nil, cannot("%s is %s but the SDK type is %s", at, v, s.typeName(t))
			}
			return leaf("%s", v), nil
		}
	}
	return nil, cannot("%s is %s but the SDK type is %s", at, jsonKind(v), s.typeName(t))
}

func jsonKind(v any) string {
	switch v.(type) {
	case nil:
		return "null"
	case string:
		return "a string"
	case bool:
		return "a boolean"
	case json.Number:
		return "a number"
	case []any:
		return "a list"
	}
	return "an object"
}

// typedLiteral adds a conversion when Go would infer another type for n.
func (s *sdk) typedLiteral(t types.Type, n *node) string {
	name := s.typeName(t)
	if n.composite() {
		return ""
	}
	switch {
	case name == "string" || name == "bool" || name == "int":
		return n.text
	case name == "float64" && strings.Contains(n.text, "."):
		return n.text
	case strings.HasPrefix(n.text, "polymorfa."):
		return n.text
	}
	return name + "(" + n.text + ")"
}

func (s *sdk) nullable(t types.Type, v any, at string) (*node, error) {
	name := strings.TrimPrefix(s.typeName(t), "*")
	if _, ok := types.Unalias(t).(*types.Pointer); ok {
		name = "&" + name
	}
	n := &node{prefix: name, elements: []element{}}
	if v == nil {
		return n, nil
	}
	value, _ := findField(t, "value")
	child, err := s.value(value.v.Type(), v, at)
	if err != nil {
		return nil, err
	}
	n.elements = append(n.elements, element{"Value", child})
	return n, nil
}

func (s *sdk) structure(t types.Type, v any, at string) (*node, error) {
	o, ok := v.(*object)
	if !ok {
		return nil, cannot("%s is %s but the SDK type is %s", at, jsonKind(v), s.typeName(t))
	}
	root := &node{prefix: s.typeName(t), elements: []element{}}
	embedded := map[*types.Var]*node{}
	extra := &object{values: map[string]any{}}
	for _, key := range o.keys {
		f, ok := findField(t, key)
		if !ok {
			if _, open := findField(t, "extra"); open {
				extra.set(key, o.values[key])
				continue
			}
			return nil, unsupported{
				fmt.Sprintf("%s has no field for %s", s.typeName(t), strings.TrimPrefix(at+"."+key, ".")),
				at == "" && key == "projectId",
			}
		}
		child, err := s.value(f.v.Type(), o.values[key], strings.TrimPrefix(at+"."+key, "."))
		if err != nil {
			return nil, err
		}
		parent := root
		for _, step := range f.path {
			if embedded[step] == nil {
				embedded[step] = &node{prefix: s.typeName(step.Type())}
				parent.elements = append(parent.elements, element{step.Name(), embedded[step]})
			}
			parent = embedded[step]
		}
		parent.elements = append(parent.elements, element{f.v.Name(), child})
	}
	if len(extra.keys) > 0 {
		f, _ := findField(t, "extra")
		child, err := s.value(f.v.Type(), extra, at)
		if err != nil {
			return nil, err
		}
		root.elements = append(root.elements, element{"Extra", child})
	}
	return root, nil
}

// openValue renders JSON for a field the SDK types as any.
func openValue(v any) *node {
	switch v := v.(type) {
	case nil:
		return leaf("nil")
	case string:
		return leaf("%s", quote(v))
	case bool:
		return leaf("%t", v)
	case json.Number:
		return leaf("%s", v)
	case []any:
		n := &node{prefix: "[]any", elements: []element{}}
		for _, item := range v {
			n.elements = append(n.elements, element{value: openValue(item)})
		}
		return n
	case *object:
		n := &node{prefix: "map[string]any", elements: []element{}}
		for _, k := range v.keys {
			n.elements = append(n.elements, element{strconv.Quote(k), openValue(v.values[k])})
		}
		return n
	}
	panic("not a JSON value")
}

// rawMessage renders JSON for a field the SDK leaves undescribed.
func rawMessage(v any) *node {
	text := prettyJSON(v, "")
	if strings.Contains(text, "`") {
		return leaf("json.RawMessage(%s)", strconv.Quote(string(encodeJSON(v))))
	}
	return &node{text: "json.RawMessage(`" + text + "`)", json: true}
}

// prettyJSON keeps short objects and lists on one line.
func prettyJSON(v any, indent string) string {
	flat, deeper := prettyParts(v, func(v any) string { return prettyJSON(v, "") }), indent+"\t"
	open, parts, end := flat.open, flat.parts, flat.end
	if line := open + strings.Join(parts, ", ") + end; len(line) <= 60 && !strings.Contains(line, "\n") || len(parts) == 0 {
		return line
	}
	parts = prettyParts(v, func(v any) string { return prettyJSON(v, deeper) }).parts
	return open + "\n" + deeper + strings.Join(parts, ",\n"+deeper) + "\n" + indent + end
}

type jsonParts struct {
	open, end string
	parts     []string
}

func prettyParts(v any, inner func(any) string) jsonParts {
	switch v := v.(type) {
	case []any:
		out := jsonParts{open: "[", end: "]"}
		for _, item := range v {
			out.parts = append(out.parts, inner(item))
		}
		return out
	case *object:
		out := jsonParts{open: "{", end: "}"}
		for _, k := range v.keys {
			out.parts = append(out.parts, string(encodeJSON(k))+": "+inner(v.values[k]))
		}
		return out
	}
	return jsonParts{open: string(encodeJSON(v))}
}

// quote prefers a raw string when escapes would hide the text.
func quote(s string) string {
	quoted := strconv.Quote(s)
	if strings.ContainsAny(s, "\"\n") && !strings.ContainsAny(s, "`\r\t") {
		return "`" + s + "`"
	}
	// Code that has both quotes and backticks reads best one line at a time.
	if strings.Contains(strings.TrimSuffix(s, "\n"), "\n") {
		lines := strings.SplitAfter(strings.TrimSuffix(s, "\n"), "\n")
		if strings.HasSuffix(s, "\n") {
			lines[len(lines)-1] += "\n"
		}
		for i, line := range lines {
			lines[i] = strconv.Quote(line)
		}
		return strings.Join(lines, " +\n")
	}
	// Quote escapes characters such as emoji joiners; keep readable text as is.
	if strings.Contains(quoted, `\u`) && !strings.ContainsAny(s, "\"\\\n\r\t`") {
		return `"` + s + `"`
	}
	return quoted
}

// variableName turns the last JSON key of a path into a local variable name.
func variableName(at string) string {
	at = at[strings.LastIndex(at, ".")+1:]
	at, _, _ = strings.Cut(at, "[")
	return goName(at)
}

var initialisms = map[string]string{"Id": "ID", "Url": "URL", "Uri": "URI", "Ids": "IDs", "Api": "API", "Sip": "SIP", "Pbx": "PBX", "Csv": "CSV", "Sha256": "SHA256"}

// goName writes a camelCase or snake_case name the way Go code spells it.
func goName(s string) string {
	words := splitWords(s)
	for i, w := range words {
		if i == 0 {
			words[i] = strings.ToLower(w)
			continue
		}
		words[i] = strings.ToUpper(w[:1]) + w[1:]
		if fixed, ok := initialisms[words[i]]; ok {
			words[i] = fixed
		}
	}
	name := strings.Join(words, "")
	if token.IsKeyword(name) || name == "" {
		name += "Value"
	}
	return name
}

// splitWords splits camelCase, PascalCase with initialisms and snake_case.
func splitWords(s string) []string {
	var words []string
	runes, start := []rune(s), 0
	flush := func(end int) {
		if end > start {
			words = append(words, string(runes[start:end]))
		}
		start = end
	}
	for i, r := range runes {
		switch {
		case !unicode.IsLetter(r) && !unicode.IsDigit(r):
			flush(i)
			start = i + 1
		case i > start && unicode.IsUpper(r) &&
			(!unicode.IsUpper(runes[i-1]) || i+1 < len(runes) && unicode.IsLower(runes[i+1])):
			flush(i)
		}
	}
	flush(len(runes))
	return words
}
