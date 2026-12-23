package main

import (
	"fmt"
	"go/types"
	"regexp"
	"slices"
	"strings"
)

// secret matches response fields that a program must not print.
var secret = regexp.MustCompile(`(?i)^(secret|token|password|apiKey|credential|ticket)$|(Secret|Token|Password|PrivateKey|ApiKey)$`)

// shortLived matches secrets that go to a browser or a device.
var shortLived = regexp.MustCompile(`(?i)token$|ticket$`)

// exportBodies names the field that holds the text of one exported page.
var exportBodies = map[string]string{"CampaignRecipientExportPage": "CSV", "CallRecordExportPage": "Body"}

// readable lists scalar fields to show when the case names none the SDK models.
var readable = []string{"id", "_id", "name", "status", "state", "url", "enabled", "total", "count", "operationId", "createdAt", "message", "success"}

// shown is a response field with the Go expression that reads it.
type shown struct {
	json string
	expr string // selector below the value, such as .ID
	t    types.Type
	// guards are the pointers on the way to the field, outermost first.
	guards []string
}

// read writes the code that prints the response.
func (p *program) read(result string, t types.Type) error {
	base := result
	if p.s.named(t) == "Response" {
		base += ".Data"
		t = typeArg(t)
	}
	switch {
	case p.s.typeName(t) == "[]byte":
		extension := ".bin"
		if p.c.Read.Kind == "application/zip" {
			extension = ".zip"
		}
		return p.saveFile(result, base, p.fileName(extension))
	case p.s.typeName(t) == "string":
		return p.saveFile(result, "[]byte("+base+")", p.fileName(".txt"))
	case exportBodies[p.s.named(t)] != "":
		if err := p.saveFile(result, "[]byte("+base+"."+exportBodies[p.s.named(t)]+")", p.fileName(".csv")); err != nil {
			return err
		}
		f, _ := findField(t, "nextCursor")
		p.printCursor(base+".NextCursor", f.v.Type())
		return nil
	}
	root, rootType := base, t
	p.shareObject()
	for _, step := range strings.Split(p.c.Read.At, ".") {
		f, ok := findField(t, step)
		if !ok || !f.tagged {
			// Some methods return the data itself, without its envelope.
			continue
		}
		base, t = p.present(base, t), elem(t)
		base, t = base+selector(f), f.v.Type()
	}
	// An envelope or an action reply whose data Polymorfa can finish later.
	if f, ok := findField(t, "data"); ok && p.c.Read.At == "" && p.s.named(f.v.Type()) == "AsyncResult" {
		p.line("if accepted := %s.Data.Accepted; accepted != nil {\nfmt.Println(\"Accepted. Request ID:\", accepted.RequestID)\nreturn\n}", base)
		p.line("fmt.Println(\"Success:\", %s.Success)", base)
		if m, ok := findField(t, "message"); ok && slices.Contains(p.c.Read.Fields, "message") && p.s.typeName(m.v.Type()) == "string" {
			p.line("if %s.Message != \"\" {\nfmt.Println(\"Message:\", %s.Message)\n}", base, base)
		}
		return nil
	}
	if f, ok := findField(t, "items"); ok && !f.tagged && p.c.Read.Kind == "list" {
		base, t = base+".Items", f.v.Type()
	}
	// The case's reader may stop at the envelope.
	if p.s.named(t) == "Envelope" {
		base, t = base+".Data", typeArg(t)
	}
	if p.s.named(t) == "LabelRead" {
		name := "Labels"
		if _, ok := p.c.Query.get("includeObservation"); ok {
			name = "Collection"
		}
		f, _ := findField(t, name)
		base, t = base+"."+name, f.v.Type()
		if name == "Collection" {
			inner, _ := findField(t, "labels")
			base, t = p.present(base, t)+".Labels", inner.v.Type()
		}
	}
	if p.s.named(t) == "AsyncResult" {
		base, t = p.asyncResult(base, t)
	}
	if list, ok := t.Underlying().(*types.Slice); ok {
		if err := p.list(base, list.Elem()); err != nil {
			return err
		}
		p.cursor(root, rootType)
		return nil
	}
	base = p.present(base, t)
	p.object(base, t)
	p.cursor(root, rootType)
	return nil
}

// shareObject moves a prefix that every field has into the reading position,
// so webhook.id and webhook.url read one webhook.
func (p *program) shareObject() {
	fields := p.c.Read.Fields
	if p.c.Read.Kind != "object" || len(fields) == 0 {
		return
	}
	first, _, dotted := strings.Cut(fields[0], ".")
	if !dotted || slices.ContainsFunc(fields, func(f string) bool { return !strings.HasPrefix(f, first+".") }) {
		return
	}
	rest := make([]string, len(fields))
	for i, f := range fields {
		rest[i] = strings.TrimPrefix(f, first+".")
	}
	p.c.Read.At, p.c.Read.Fields = p.c.Read.At+"."+first, rest
}

// present stops the program when the response leaves out an object it reads.
func (p *program) present(base string, t types.Type) string {
	if _, ok := types.Unalias(t).(*types.Pointer); !ok || !strings.Contains(base, ".") {
		return base
	}
	name := p.reserve(p.noun(t))
	p.line("%s := %s\nif %s == nil {\nfmt.Println(\"The response has no %s.\")\nreturn\n}", name, base, name, label(name, false))
	return name
}

func selector(f field) string {
	// Promoted fields need no path. Only the name matters.
	return "." + f.v.Name()
}

// asyncResult handles writes that Polymorfa can finish later.
func (p *program) asyncResult(base string, t types.Type) (string, types.Type) {
	f, _ := findField(t, "value")
	p.line("result := %s\nif result.Accepted != nil {\nfmt.Println(\"Accepted. Request ID:\", result.Accepted.RequestID)\nreturn\n}", base)
	p.names["result"] = true
	return "result.Value", f.v.Type().(*types.Pointer).Elem()
}

// fields resolves the case's fields on t and drops what the model lacks.
func (p *program) fields(t types.Type) []shown {
	resolve := func(names []string) []shown {
		var out []shown
		for _, name := range names {
			f, ok := p.resolve(t, name)
			if !ok || secret.MatchString(name) || name == "success" && len(names) > 1 {
				continue
			}
			out = append(out, f)
		}
		return out
	}
	if out := resolve(p.c.Read.Fields); len(out) > 0 {
		return out
	}
	names := slices.Clone(readable)
	for _, f := range fieldsOf(t) {
		if f.tagged && !slices.Contains(names, f.json) {
			names = append(names, f.json)
		}
	}
	out := resolve(names)
	return out[:min(3, len(out))]
}

// resolve follows a dotted path through the SDK's types.
func (p *program) resolve(t types.Type, path string) (shown, bool) {
	out := shown{json: path, t: t}
	for _, step := range strings.Split(path, ".") {
		if _, ok := types.Unalias(out.t).(*types.Pointer); ok && out.expr != "" {
			out.guards = append(out.guards, out.expr)
		}
		f, ok := findField(out.t, step)
		if !ok {
			return out, false
		}
		out.expr, out.t = out.expr+selector(f), f.v.Type()
		if name := p.s.named(out.t); name == "Nullable" || name == "NullableString" {
			if _, ok := types.Unalias(out.t).(*types.Pointer); ok {
				out.guards = append(out.guards, out.expr)
			}
			value, _ := findField(out.t, "value")
			out.expr, out.t = out.expr+".Value", value.v.Type()
		}
	}
	return out, printable(out.t)
}

func printable(t types.Type) bool {
	if p, ok := types.Unalias(t).(*types.Pointer); ok {
		t = p.Elem()
	}
	if t.String() == "encoding/json.RawMessage" || t.String() == "time.Time" {
		return true
	}
	switch u := t.Underlying().(type) {
	case *types.Basic:
		return true
	case *types.Slice:
		_, ok := u.Elem().Underlying().(*types.Basic)
		return ok
	}
	return false
}

func (p *program) object(base string, t types.Type) {
	if _, ok := t.Underlying().(*types.Map); ok {
		p.payload(base)
		return
	}
	fields := p.fields(t)
	if len(fields) == 0 {
		fields, base = p.nested(base, t)
	}
	if len(fields) == 0 {
		p.succeeded()
		return
	}
	if len(fields) > 1 && strings.Contains(base, ".") {
		name := p.reserve(p.noun(t))
		p.line("%s := %s", name, base)
		base = name
	}
	p.printAll(base, fields, "", true)
	p.keepSecret(base, t)
}

// nested looks one level down when the response only groups other objects.
func (p *program) nested(base string, t types.Type) ([]shown, string) {
	var out []shown
	for _, f := range fieldsOf(t) {
		if !f.tagged || structOf(f.v.Type()) == nil {
			continue
		}
		if _, ok := types.Unalias(f.v.Type()).(*types.Pointer); ok {
			continue
		}
		for i, inner := range p.fields(f.v.Type()) {
			if i == 2 {
				break
			}
			for i := range inner.guards {
				inner.guards[i] = selector(f) + inner.guards[i]
			}
			out = append(out, shown{f.json + "." + inner.json, selector(f) + inner.expr, inner.t, inner.guards})
		}
	}
	return out[:min(len(out), 6)], base
}

// payload prints fields of a response the SDK types as an open JSON object. When
// the API describes none, it can hold a signed URL, so nothing is printed.
func (p *program) payload(base string) {
	fields := slices.DeleteFunc(slices.Clone(p.c.Read.Fields), func(f string) bool {
		return secret.MatchString(f) || strings.Contains(f, ".")
	})
	if len(fields) == 0 {
		if p.c.Method == "GET" {
			p.line("// %s holds each field as raw JSON.", base)
		}
		p.succeeded()
		return
	}
	name := p.reserve("result")
	p.line("%s := %s", name, base)
	for _, f := range fields {
		p.line("fmt.Printf(%q, %s[%q])", label(f, true)+": %s\n", name, f)
	}
}

func (p *program) succeeded() {
	text := "Request succeeded."
	if p.c.Method == "DELETE" {
		text = "Deleted."
	}
	p.line("fmt.Println(\"%s HTTP status:\", response.Metadata.Status)", text)
}

// printAll writes a labelled line for each field. Fields the API can leave out
// get a guard, shared by neighbours that need the same one.
func (p *program) printAll(base string, fields []shown, prefix string, first bool) {
	open := ""
	for _, f := range fields {
		expr, t := base+f.expr, f.t
		var guards []string
		for _, guard := range f.guards {
			guards = append(guards, base+guard+" != nil")
		}
		if ptr, ok := types.Unalias(t).(*types.Pointer); ok {
			guards = append(guards, expr+" != nil")
			expr, t = "*"+expr, ptr.Elem()
		}
		guard := strings.Join(guards, " && ")
		if guard != open {
			if open != "" {
				p.line("}")
			}
			if guard != "" {
				p.line("if %s {", guard)
			}
			open = guard
		}
		text := prefix + label(f.json, first) + ":"
		if t.String() == "encoding/json.RawMessage" {
			p.line("fmt.Printf(%q, %s)", text+" %s\n", expr)
		} else {
			gap := " "
			if len(text)+len(expr) > 74 {
				gap = "\n"
			}
			p.line("fmt.Println(%q,%s%s)", text, gap, expr)
		}
	}
	if open != "" {
		p.line("}")
	}
}

// keepSecret tells the reader about a value this response gives them.
func (p *program) keepSecret(base string, t types.Type) {
	if p.c.Method == "GET" {
		return
	}
	for _, f := range fieldsOf(t) {
		if f.tagged && secret.MatchString(f.json) && printable(f.v.Type()) {
			name := base + selector(f)
			if shortLived.MatchString(f.json) {
				p.line("// Pass %s to the client that needs it. Do not log it.", name)
			} else {
				p.line("// Save %s in your secret store. Do not log it.", name)
			}
			return
		}
	}
}

func (p *program) list(base string, t types.Type) error {
	item := p.reserve(p.noun(t))
	if _, ok := t.Underlying().(*types.Map); ok {
		p.line("for _, %s := range %s {", item, base)
		var verbs, args []string
		for _, f := range p.c.Read.Fields {
			if !secret.MatchString(f) && !strings.Contains(f, ".") {
				verbs = append(verbs, label(f, len(verbs) == 0)+": %s")
				args = append(args, fmt.Sprintf("%s[%q]", item, f))
			}
		}
		if len(args) == 0 {
			p.line("for field, value := range %s {\nfmt.Printf(\"%%s: %%s\\n\", field, value)\n}\n}", item)
			return nil
		}
		p.line("fmt.Printf(%q, %s)\n}", strings.Join(verbs, ", ")+"\n", strings.Join(args, ", "))
		return nil
	}
	if _, ok := t.Underlying().(*types.Basic); ok {
		p.line("for _, %s := range %s {\nfmt.Println(%s)\n}", item, base, item)
		return nil
	}
	fields := p.fields(t)
	if len(fields) == 0 {
		nested, _ := p.nested(item, t)
		fields = nested
	}
	if len(fields) == 0 {
		p.line("fmt.Println(\"Items:\", len(%s))", base)
		return nil
	}
	p.line("for _, %s := range %s {", item, base)
	var always, optional []shown
	for _, f := range fields {
		if _, ok := types.Unalias(f.t).(*types.Pointer); ok || len(f.guards) > 0 {
			optional = append(optional, f)
		} else {
			always = append(always, f)
		}
	}
	if len(always) == 1 {
		p.printAll(item, always, "", true)
	} else if len(always) > 1 {
		var verbs, args []string
		for i, f := range always {
			verbs = append(verbs, label(f.json, i == 0)+": "+verb(f.t))
			args = append(args, item+f.expr)
		}
		text := fmt.Sprintf("fmt.Printf(%q, %s)", strings.Join(verbs, ", ")+"\n", strings.Join(args, ", "))
		if len(text) > 90 {
			text = fmt.Sprintf("fmt.Printf(%q,\n%s)", strings.Join(verbs, ", ")+"\n", wrap(args))
		}
		p.line("%s", text)
	}
	prefix := "  "
	if len(always) == 0 {
		prefix = ""
	}
	p.printAll(item, optional, prefix, prefix == "")
	p.line("}")
	return nil
}

// wrap breaks arguments inside a loop before they pass 100 columns.
func wrap(args []string) string {
	var b strings.Builder
	used := 12
	for i, arg := range args {
		switch {
		case i == 0:
		case used+len(arg)+2 > 98:
			b.WriteString(",\n")
			used = 12
		default:
			b.WriteString(", ")
			used += 2
		}
		b.WriteString(arg)
		used += len(arg)
	}
	return b.String()
}

func verb(t types.Type) string {
	if t.String() == "encoding/json.RawMessage" {
		return "%s"
	}
	b, ok := t.Underlying().(*types.Basic)
	switch {
	case !ok:
		return "%v"
	case b.Info()&types.IsString != 0:
		return "%s"
	case b.Info()&types.IsInteger != 0:
		return "%d"
	case b.Info()&types.IsBoolean != 0:
		return "%t"
	}
	return "%g"
}

var cursorNames = []string{"nextCursor", "nextOffset", "cursor", "nextBefore"}

// cursor shows where the next page starts when the response says so.
func (p *program) cursor(base string, t types.Type) {
	switch p.s.named(t) {
	case "CursorPage", "RequestLogPage":
		if p.s.named(t) == "CursorPage" {
			p.line("// To read every page, range over page.All(ctx) instead.")
		}
		f, _ := findField(t, "nextCursor")
		p.printCursor(base+".NextCursor", f.v.Type())
		return
	}
	if p.c.Read.Next == "" {
		return
	}
	var search func(base string, t types.Type, depth int) bool
	search = func(base string, t types.Type, depth int) bool {
		for _, name := range cursorNames {
			if f, ok := findField(t, name); ok {
				if b, isBasic := elem(f.v.Type()).Underlying().(*types.Basic); isBasic && b.Info()&types.IsString != 0 {
					p.printCursor(base+selector(f), f.v.Type())
					return true
				}
			}
		}
		if depth == 0 {
			return false
		}
		for _, name := range []string{"page", "pagination", "paging", "data"} {
			f, ok := findField(t, name)
			if !ok || structOf(f.v.Type()) == nil {
				continue
			}
			if _, pointer := types.Unalias(f.v.Type()).(*types.Pointer); pointer {
				continue
			}
			if search(base+selector(f), f.v.Type(), depth-1) {
				return true
			}
		}
		return false
	}
	search(base, t, 2)
}

func elem(t types.Type) types.Type {
	if p, ok := types.Unalias(t).(*types.Pointer); ok {
		return p.Elem()
	}
	return t
}

func (p *program) printCursor(expr string, t types.Type) {
	if _, ok := types.Unalias(t).(*types.Pointer); ok {
		p.line("if %s != nil {\nfmt.Println(\"Next page cursor:\", *%s)\n}", expr, expr)
		return
	}
	p.line("if %s != \"\" {\nfmt.Println(\"Next page cursor:\", %s)\n}", expr, expr)
}

func (p *program) saveFile(result, data, name string) error {
	p.use("os")
	write := fmt.Sprintf("os.WriteFile(%q, %s, 0o600)", name, data)
	if len(write) < 70 {
		p.line("if err := %s; err != nil {\nlog.Fatal(err)\n}", write)
	} else {
		p.line("err = %s\nif err != nil {\nlog.Fatal(err)\n}", write)
	}
	size := strings.TrimSuffix(strings.TrimPrefix(data, "[]byte("), ")")
	p.line("fmt.Printf(\"Saved %s (%%d bytes)\\n\", len(%s))", name, size)
	return nil
}

func (p *program) fileName(extension string) string {
	words := splitWords(strings.ReplaceAll(p.c.OperationID, "WhatsApp", ""))
	for len(words) > 1 && slices.Contains([]string{"get", "download", "export", "list", "project"}, strings.ToLower(words[0])) {
		words = words[1:]
	}
	return strings.ToLower(strings.Join(words, "-")) + extension
}

// prefixes of SDK type names that add nothing to a variable name.
var nounPrefixes = []string{"Platform", "BanSafe", "WhatsApp", "Messaging", "TestingCloud", "Testing", "CloudCatalog"}
var nounSuffixes = []string{"Result", "Receipt", "Record", "Summary", "Data", "View", "Info", "Detail", "WithStats", "Definition"}

// noun names one value of t, such as project for ProjectWithStats.
func (p *program) noun(t types.Type) string {
	name := p.s.named(t)
	if name == "" || name == "PlatformPayload" {
		return "item"
	}
	for _, prefix := range nounPrefixes {
		if rest := strings.TrimPrefix(name, prefix); rest != "" && rest != name {
			name = rest
			break
		}
	}
	for _, suffix := range nounSuffixes {
		if rest := strings.TrimSuffix(name, suffix); rest != "" && rest != name {
			name = rest
			break
		}
	}
	words := splitWords(strings.ReplaceAll(name, "OptOut", "Optout"))
	last := words[len(words)-1]
	if name, ok := outcomes[last]; ok {
		return name
	}
	if last == "Optout" {
		return "optOut"
	}
	// One word is enough unless the program already uses it, as with log.
	if short := goName(last); !p.names[short] {
		return short
	}
	return goName(strings.Join(words[max(0, len(words)-2):], "_"))
}

// outcomes names a response by its last word when the type describes what
// happened, or a group of settings, instead of a thing.
var outcomes = map[string]string{
	"Settings": "settings", "Policy": "policy", "Status": "status", "Metrics": "metrics",
	"Analytics": "analytics", "Configuration": "configuration", "Controls": "controls",
	"Default": "result", "Import": "result", "Send": "result",
	"Compliance": "compliance", "Credentials": "credentials", "Assignment": "assignment",
	"Accepted": "result", "Acknowledgement": "result", "Cancellation": "result", "Change": "result",
	"Claim": "claim", "Command": "result", "Confirmation": "result", "Control": "result",
	"Deleted": "result", "Deletion": "result", "Enablement": "result", "Mode": "result",
	"Paused": "result", "Remove": "result", "Replay": "result", "Response": "result",
	"Retry": "result", "Rotation": "result", "Set": "result", "Start": "result",
	"State": "state", "Stop": "result", "Created": "result", "Draft": "result",
	"Reauthorization": "result", "Acceptance": "acceptance", "Evidence": "evidence",
}

// label turns a JSON field name into words for people. A nested field also gets
// the name of the object it is in.
func label(name string, first bool) string {
	steps := strings.Split(name, ".")
	var words []string
	for _, step := range steps[max(0, len(steps)-2):] {
		next := splitWords(step)
		// conversation.conversationId needs the name once.
		if n := len(words); n > 0 && strings.EqualFold(words[n-1], next[0]) {
			words = words[:n-1]
		}
		words = append(words, next...)
	}
	for i, w := range words {
		w = strings.ToLower(w)
		switch w {
		case "quicklink":
			w = "QuickLink"
		case "eu", "br", "ok", "ws", "qr", "rp", "mime", "id", "url", "uri", "api", "sip", "csv", "jid", "waba", "ux", "crm", "ip", "sha256", "dns", "cpf", "bsuid":
			w = strings.ToUpper(w)
		case "ids":
			w = "IDs"
		}
		if i == 0 && first && w != "" && w != "IDs" {
			w = strings.ToUpper(w[:1]) + w[1:]
		}
		words[i] = w
	}
	return strings.Join(words, " ")
}
