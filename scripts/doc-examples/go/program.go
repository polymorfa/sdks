package main

import (
	"encoding/json"
	"errors"
	"fmt"
	"go/format"
	"go/types"
	"regexp"
	"slices"
	"strconv"
	"strings"
)

// requestCase is one entry of contracts/doc-examples/cases.json.
type requestCase struct {
	ID          string            `json:"id"`
	OperationID string            `json:"operationId"`
	Family      string            `json:"family"`
	Method      string            `json:"method"`
	Path        string            `json:"path"`
	SDK         map[string]string `json:"sdk"`
	PathParams  *object           `json:"pathParams"`
	Query       *object           `json:"query"`
	Body        anyJSON           `json:"body"`
	ContentType string            `json:"contentType"`
	Accepts     bool              `json:"acceptsIdempotencyKey"`
	Key         string            `json:"idempotencyKey"`
	Read        struct {
		Kind   string   `json:"kind"`
		At     string   `json:"at"`
		Fields []string `json:"fields"`
		Next   string   `json:"next"`
	} `json:"read"`
}

// program collects the parts of one example before they are laid out.
type program struct {
	s       *sdk
	c       requestCase
	imports map[string]bool
	body    strings.Builder
	// usesPtr adds the ptr helper below main.
	usesPtr bool
	// names holds every identifier in main.
	names map[string]bool
	// result is the type that the SDK method returns.
	result types.Type
}

func (p *program) line(format string, args ...any) {
	fmt.Fprintf(&p.body, format+"\n", args...)
}

func (p *program) use(path string) { p.imports[path] = true }

// reserve returns a variable name that nothing else in main uses.
func (p *program) reserve(name string) string {
	for p.names[name] {
		name += "Value"
	}
	p.names[name] = true
	return name
}

var reserved = []string{
	"ctx", "client", "err", "apiErr", "request", "response", "page", "ptr",
	"context", "errors", "fmt", "log", "os", "io", "json", "base64", "polymorfa",
	"len", "string", "true", "false", "nil", "new", "max", "min", "error", "copy", "any",
}

// generate writes the program for a case and returns the Go type of its result.
func generate(s *sdk, c requestCase) (string, types.Type, error) {
	code, result, err := generateFrom(s, c, c.SDK["go"])
	// A team client cannot name a project for some settings. The same method on
	// a project client can.
	if reason := (unsupported{}); errors.As(err, &reason) && reason.project && !projectPaths[c.SDK["go"]] {
		name := strings.Replace(c.SDK["go"], "TeamClient.", "ProjectClient.", 1)
		if scoped, t, err := generateFrom(s, c, name); err == nil {
			return scoped, t, nil
		}
	}
	return code, result, err
}

func generateFrom(s *sdk, c requestCase, method string) (string, types.Type, error) {
	p := &program{s: s, c: c, imports: map[string]bool{"context": true, "errors": true, "fmt": true, "log": true}, names: map[string]bool{}}
	for _, name := range reserved {
		p.names[name] = true
	}
	chain := strings.Split(strings.ReplaceAll(method, "()", ""), ".")
	if len(chain) < 2 {
		return "", nil, cannot("contracts/coverage.json names no Go method")
	}
	in := newInputs(c)
	for _, k := range implied[c.SDK["go"]] {
		in.take(k)
	}
	if err := p.client(chain[0], in); err != nil {
		return "", nil, err
	}
	if custom, ok := customCalls[method]; ok {
		if err := custom(p, in); err != nil {
			return "", nil, err
		}
	} else if err := p.call(chain, in); err != nil {
		return "", nil, err
	}
	code, err := p.source()
	return code, p.result, err
}

func (p *program) source() (string, error) {
	var b strings.Builder
	b.WriteString("package main\n\nimport (\n")
	paths := make([]string, 0, len(p.imports))
	for path := range p.imports {
		paths = append(paths, path)
	}
	slices.Sort(paths)
	for _, path := range paths {
		fmt.Fprintf(&b, "%q\n", path)
	}
	fmt.Fprintf(&b, "\npolymorfa %q\n)\n\nfunc main() {\n%s}\n", sdkPath, p.body.String())
	if p.usesPtr {
		b.WriteString("\n// ptr returns a pointer to v, for optional request fields.\nfunc ptr[T any](v T) *T { return &v }\n")
	}
	out, err := format.Source([]byte(b.String()))
	if err != nil {
		return "", fmt.Errorf("%s: %w\n%s", p.c.ID, err, b.String())
	}
	return string(out), nil
}

const keyPlaceholder = "{{POLYMORFA_API_KEY}}"

// client writes the context and the constructor for the case's client type.
func (p *program) client(kind string, in *inputs) error {
	credential := "polymorfa.TeamAPIKey"
	p.line("ctx := context.Background()\n")
	if kind == "BridgeClient" {
		credential = "polymorfa.ProjectToken"
		p.line("// This client needs a project token. It refuses a team API key.")
	}
	p.line("client, err := polymorfa.New%s(polymorfa.Config{", kind)
	if kind != "SystemClient" {
		p.line("Credential: polymorfa.Credential{\nKind: %s,\nValue: %q,\n},", credential, keyPlaceholder)
	}
	p.line("Region: polymorfa.RegionEU,")
	if kind == "ProjectClient" {
		id, ok := in.project()
		if !ok {
			return cannot("the case names no project and the SDK's ProjectClient needs one")
		}
		p.line("}, %s)", quote(id))
	} else {
		p.line("})")
	}
	p.line("if err != nil {\nlog.Fatal(err)\n}\n")
	return nil
}

// inputs hands each part of the request to the argument that carries it.
type inputs struct {
	path  []string
	named map[string]string
	query *object
	body  any
	used  bool // the body has been passed
	has   bool // the case has a body
}

func newInputs(c requestCase) *inputs {
	in := &inputs{named: map[string]string{}, query: c.Query.without(nil), body: c.Body.value, has: c.Body.present}
	for _, m := range pathParam.FindAllStringSubmatch(c.Path, -1) {
		v, _ := c.PathParams.get(m[1])
		in.path = append(in.path, queryText(v))
		in.named[m[1]] = queryText(v)
	}
	if o, ok := in.body.(*object); ok {
		in.body = o.without(nil)
	}
	return in
}

var pathParam = regexp.MustCompile(`\{([^{}]+)\}`)

// project takes the project ID the client is bound to out of the request.
func (in *inputs) project() (string, bool) {
	if id, ok := in.named["projectId"]; ok {
		in.path = slices.DeleteFunc(in.path, func(v string) bool { return v == id })
		return id, true
	}
	if id, ok := in.take("projectId"); ok {
		return queryText(id), true
	}
	return "", false
}

// take removes a named value from the query or the body.
func (in *inputs) take(name string) (any, bool) {
	bodyObject, _ := in.body.(*object)
	for _, o := range []*object{in.query, bodyObject} {
		if o == nil {
			continue
		}
		for _, k := range o.keys {
			if strings.EqualFold(k, name) {
				v := o.values[k]
				*o = *o.without(map[string]bool{k: true})
				return v, true
			}
		}
	}
	return nil, false
}

// next takes the value for a plain argument: the query or body key with its
// name, then the path parameters in order, then the only key left.
func (in *inputs) next(param string) (any, bool) {
	for _, name := range []string{param, param + "Id"} {
		if param == "id" && len(in.path) > 0 {
			break // id alone means the resource in the path.
		}
		if v, ok := in.take(name); ok {
			return v, true
		}
	}
	if len(in.path) > 0 {
		v := in.path[0]
		in.path = in.path[1:]
		return v, true
	}
	bodyObject, _ := in.body.(*object)
	for _, o := range []*object{in.query, bodyObject} {
		if o != nil && len(o.keys) == 1 {
			return in.take(o.keys[0])
		}
	}
	return nil, false
}

// call writes the arguments, the request and the code that reads the response.
func (p *program) call(chain []string, in *inputs) error {
	recv := types.Type(types.NewPointer(p.s.lookup(chain[0])))
	expr := "client"
	for _, step := range chain[1 : len(chain)-1] {
		sig, ok := p.s.method(recv, step)
		if !ok {
			return cannot("%s has no method %s", p.s.typeName(recv), step)
		}
		args := ""
		// Team-wide voice resources take the project when they are selected. The
		// SDK asks for it even when the request has no use for it.
		if sig.Params().Len() == 1 {
			id, ok := in.query.get("projectId")
			if !sig.Variadic() {
				id, ok = in.take("projectId")
			} else if ok {
				in.take("projectId")
			}
			if ok {
				args = quote(queryText(id))
			} else if !sig.Variadic() {
				args = quote("{{projectId}}")
			}
		}
		expr += "." + step + "(" + args + ")"
		recv = sig.Results().At(0).Type()
	}
	name := chain[len(chain)-1]
	sig, ok := p.s.method(recv, name)
	if !ok {
		return cannot("%s has no method %s", p.s.typeName(recv), name)
	}
	args, err := p.arguments(sig, in)
	if err != nil {
		return err
	}
	return p.invoke(expr+"."+name, args, sig.Results())
}

func (p *program) arguments(sig *types.Signature, in *inputs) ([]*node, error) {
	var args []*node
	params := sig.Params()
	for i := range params.Len() {
		param := params.At(i)
		t := param.Type()
		if i == params.Len()-1 && sig.Variadic() {
			t = t.(*types.Slice).Elem()
		}
		switch {
		case p.s.typeName(t) == "context.Context":
			args = append(args, leaf("ctx"))
		case p.s.named(t) == "RequestOptions":
			if o := p.requestOptions(); o != nil {
				args = append(args, o)
			} else if !sig.Variadic() {
				args = append(args, leaf("polymorfa.RequestOptions{}"))
			}
		default:
			n, err := p.argument(param.Name(), t, in)
			if err != nil {
				return nil, err
			}
			args = append(args, n)
		}
	}
	if len(in.path) > 0 {
		return nil, cannot("the SDK method has no argument for path value %s", in.path[0])
	}
	if rest := in.query.keys; len(rest) > 0 {
		return nil, unsupported{"the SDK method has no argument for the query field " + rest[0], rest[0] == "projectId"}
	}
	if o, _ := in.body.(*object); in.has && !in.used && (o == nil || len(o.keys) > 0) {
		return nil, cannot("the SDK method has no argument for the request body")
	}
	return args, nil
}

func (p *program) argument(name string, t types.Type, in *inputs) (*node, error) {
	_, isMap := t.Underlying().(*types.Map)
	if structOf(t) == nil && !isMap {
		return p.plainArgument(name, t, in)
	}
	// A struct argument can hold one key of the body, such as rules.
	if o, ok := in.body.(*object); ok && len(name) > 1 {
		if _, exists := o.get(name); exists {
			v, _ := in.take(name)
			return p.s.value(t, v, name)
		}
	}
	if in.has && !in.used && (isMap || hasTags(t) || len(in.query.keys) == 0 || !p.fitsQuery(t, in)) {
		in.used = true
		return p.s.value(t, in.body, "")
	}
	if isMap {
		return leaf("nil"), nil
	}
	// Anything else selects a page or a filter.
	o := in.query
	for _, name := range []string{"projectId", "scope"} {
		if v, ok := in.named[name]; ok && len(in.path) > 0 {
			if _, has := findField(t, name); has {
				o.set(name, v)
				in.path = slices.DeleteFunc(in.path, func(s string) bool { return s == v })
			}
		}
	}
	in.query = &object{values: map[string]any{}}
	return p.queryStruct(t, o)
}

func (p *program) fitsQuery(t types.Type, in *inputs) bool {
	for _, k := range in.query.keys {
		if _, ok := findField(t, k); !ok {
			return false
		}
	}
	return true
}

// queryStruct fills a parameter struct. Its list fields are sent joined.
func (p *program) queryStruct(t types.Type, o *object) (*node, error) {
	fixed := &object{values: map[string]any{}}
	for _, k := range o.keys {
		v := o.values[k]
		if f, ok := findField(t, k); ok {
			ft := f.v.Type()
			if pt, ok := ft.(*types.Pointer); ok {
				ft = pt.Elem()
			}
			if text, isText := v.(string); isText {
				if _, list := ft.Underlying().(*types.Slice); list {
					items := []any{}
					for _, item := range strings.Split(text, ",") {
						items = append(items, item)
					}
					v = items
				}
			}
			if b, ok := ft.Underlying().(*types.Basic); ok {
				v = queryValue(b, v)
			}
		}
		fixed.set(k, v)
	}
	return p.s.value(t, fixed, "")
}

// queryValue gives a query value the type of its SDK field. On the wire every
// query value is text.
func queryValue(b *types.Basic, v any) any {
	text := queryText(v)
	switch {
	case b.Info()&types.IsString != 0:
		return text
	case b.Info()&types.IsBoolean != 0 && (text == "true" || text == "false"):
		return text == "true"
	case b.Info()&types.IsNumeric != 0:
		if _, err := strconv.ParseFloat(text, 64); err == nil {
			return json.Number(text)
		}
	}
	return v
}

func (p *program) plainArgument(name string, t types.Type, in *inputs) (*node, error) {
	v, ok := in.next(name)
	if !ok {
		switch u := t.Underlying().(type) {
		case *types.Basic:
			if u.Info()&types.IsString != 0 {
				return leaf(`""`), nil
			}
		case *types.Pointer, *types.Slice:
			return leaf("nil"), nil
		}
		return nil, cannot("the case has no value for the SDK argument %s", name)
	}
	if text, isText := v.(string); isText {
		if list, ok := t.Underlying().(*types.Slice); ok {
			if b, ok := list.Elem().Underlying().(*types.Basic); ok && b.Kind() == types.String {
				items := []any{}
				for _, item := range strings.Split(text, ",") {
					items = append(items, item)
				}
				v = items
			}
		}
		if b, ok := t.Underlying().(*types.Basic); ok && b.Info()&types.IsInteger != 0 {
			if _, err := strconv.ParseInt(text, 10, 64); err == nil {
				v = json.Number(text)
			} else {
				// A number cannot hold a {{placeholder}}.
				v = json.Number("1")
			}
		}
	}
	return p.s.value(t, v, name)
}

func (p *program) requestOptions() *node {
	key := p.c.Key
	if key == "" {
		if !p.c.Accepts {
			return nil
		}
		words := splitWords(p.c.OperationID)
		key = strings.ToLower(strings.Join(words, "-")) + "-1"
	}
	return &node{prefix: "polymorfa.RequestOptions", elements: []element{{"IdempotencyKey", leaf("%s", quote(key))}}}
}

// invoke lays out the call. Scalars taken by pointer get a variable each, or
// the ptr helper when there are more than two.
func (p *program) invoke(expr string, args []*node, results *types.Tuple) error {
	p.hoist(args)
	for i, arg := range args {
		if !arg.composite() || strings.HasPrefix(arg.prefix, "polymorfa.RequestOptions") {
			continue
		}
		if strings.Count(arg.write(1, 0), "\n") > 9 {
			p.line("request := %s\n", arg.write(1, 11))
			args[i] = leaf("request")
			break
		}
	}
	p.result = results.At(0).Type()
	result := "response"
	if p.s.named(results.At(0).Type()) == "CursorPage" || p.s.named(results.At(0).Type()) == "RequestLogPage" {
		result = "page"
	}
	p.line("%s, err := %s", result, callText(result+", err := "+expr, expr, args))
	p.check()
	p.line("")
	return p.read(result, results.At(0).Type())
}

// callText breaks the argument list only when one line cannot hold it.
func callText(lead, expr string, args []*node) string {
	parts := make([]string, len(args))
	used := 4 + len(lead) + 1
	longest := used
	for i, arg := range args {
		parts[i] = arg.write(1, used)
		lines := strings.Split(parts[i], "\n")
		longest = max(longest, used+len(lines[0])+2)
		if len(lines) > 1 {
			used = 4 + len(lines[len(lines)-1]) + 2
		} else {
			used += len(parts[i]) + 2
		}
	}
	if longest <= 100 {
		return expr + "(" + strings.Join(parts, ", ") + ")"
	}
	for i, arg := range args {
		parts[i] = arg.write(2, 8)
	}
	return expr + "(\n" + strings.Join(parts, ",\n") + ",\n)"
}

func (p *program) hoist(args []*node) {
	var pointers []*node
	seen := map[string]int{}
	for _, arg := range args {
		arg.walk(func(n *node) {
			if strings.Contains(n.text+n.prefix, "json.RawMessage") {
				p.use("encoding/json")
			}
			if n.bytes {
				p.use("encoding/base64")
				name := p.reserve(n.name)
				p.line("%s, err := base64.StdEncoding.DecodeString(%s)\nif err != nil {\nlog.Fatal(err)\n}", name, n.text)
				n.text = name
			}
			if n.pointer {
				pointers = append(pointers, n)
				seen[n.name]++
			}
		})
	}
	single := len(pointers) <= 2
	for _, n := range pointers {
		single = single && seen[n.name] == 1 && !p.names[n.name]
	}
	for _, n := range pointers {
		if !single {
			p.usesPtr = true
			n.text = "ptr(" + n.text + ")"
			continue
		}
		p.names[n.name] = true
		p.line("%s := %s", n.name, n.flat())
		*n = *leaf("&%s", n.name)
	}
}

// check writes the error handling that every call has.
func (p *program) check() {
	p.line(`if err != nil {
var apiErr *polymorfa.Error
if errors.As(err, &apiErr) && apiErr.Status != 0 {
log.Fatalf("Polymorfa API error: HTTP %%d, code %%s: %%s (request ID %%s)",
apiErr.Status, apiErr.Code, apiErr.Message, apiErr.RequestID)
}
log.Fatal(err)
}`)
}
