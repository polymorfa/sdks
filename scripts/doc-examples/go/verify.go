package main

import (
	"crypto/sha256"
	"encoding/base64"
	"encoding/binary"
	"encoding/json"
	"fmt"
	"go/types"
	"hash/crc32"
	"maps"
	"net/url"
	"os"
	"os/exec"
	"path/filepath"
	"regexp"
	"slices"
	"strings"
	"time"

	"docexamples/harness"
)

// result is the request a program made, or why it does not stand for its case.
type result struct {
	request request
	problem string
	output  string
}

const buildDir = "build"

var placeholder = regexp.MustCompile(`\{\{([A-Za-z0-9_]+)\}\}`)

// verify compiles every program, runs go vet on it and runs it against a
// recording server.
func verify(s *sdk, contracts string, cases []requestCase, programs map[string]string, resultTypes map[string]types.Type) (map[string]result, error) {
	sample, err := loadSampler(contracts)
	if err != nil {
		return nil, err
	}
	routes, err := loadRouter(contracts)
	if err != nil {
		return nil, err
	}
	if err := os.RemoveAll(buildDir); err != nil {
		return nil, err
	}
	var replies []harness.Reply
	var imports, entries strings.Builder
	for i, c := range cases {
		code, ok := programs[c.ID]
		if !ok {
			continue
		}
		name := fmt.Sprintf("p%03d", i)
		// The exact text readers copy, for go vet.
		if err := writeFile(filepath.Join(buildDir, "programs", name, "main.go"), code); err != nil {
			return nil, err
		}
		// The same text as a function, with a value for each placeholder.
		runnable := strings.Replace(fill(code, c), "package main", "package "+name, 1)
		runnable = strings.Replace(runnable, "\nfunc main() {", "\nfunc Main() {", 1)
		runnable = strings.Replace(runnable, "\n\t\"log\"\n", "\n\t\"docexamples/harness/log\"\n", 1)
		if err := writeFile(filepath.Join(buildDir, "run", name, "main.go"), runnable); err != nil {
			return nil, err
		}
		fmt.Fprintf(&imports, "\t%q\n", "docbuild/run/"+name)
		fmt.Fprintf(&entries, "\t\t%q: %s.Main,\n", c.ID, name)
		reply, err := sample.reply(c, echoes(c, cases), s, resultTypes[c.ID])
		if err != nil {
			return nil, err
		}
		replies = append(replies, reply)
	}
	main := fmt.Sprintf("package main\n\nimport (\n\t\"docexamples/harness\"\n%s)\n\nfunc main() {\n\tharness.Main(map[string]func(){\n%s\t})\n}\n", imports.String(), entries.String())
	if err := writeFile(filepath.Join(buildDir, "main.go"), main); err != nil {
		return nil, err
	}
	if err := module(); err != nil {
		return nil, err
	}
	// Files that programs read from their working directory.
	for name, content := range map[string]string{"photo.enc": strings.Repeat("x", 64), "group.jpg": "\xff\xd8\xff example"} {
		if err := writeFile(filepath.Join(buildDir, "work", name), content); err != nil {
			return nil, err
		}
	}
	input, err := json.Marshal(replies)
	if err != nil {
		return nil, err
	}
	if err := writeFile(filepath.Join(buildDir, "work", "replies"), string(input)); err != nil {
		return nil, err
	}
	for _, step := range [][]string{
		{buildDir, "go", "vet", "./programs/..."},
		{buildDir, "go", "build", "-o", "work/runner", "."},
		{filepath.Join(buildDir, "work"), "./runner", "replies", "outcomes"},
	} {
		started := time.Now()
		cmd := exec.Command(step[1], step[2:]...)
		cmd.Dir, cmd.Stdout, cmd.Stderr = step[0], os.Stderr, os.Stderr
		if err := cmd.Run(); err != nil {
			return nil, fmt.Errorf("%s: %w", strings.Join(step[1:], " "), err)
		}
		fmt.Fprintf(os.Stderr, "%s: %.1fs\n", strings.Join(step[1:3], " "), time.Since(started).Seconds())
	}
	b, err := os.ReadFile(filepath.Join(buildDir, "work", "outcomes"))
	if err != nil {
		return nil, err
	}
	var outcomes []harness.Outcome
	if err := json.Unmarshal(b, &outcomes); err != nil {
		return nil, err
	}
	results := map[string]result{}
	for _, o := range outcomes {
		c := cases[slices.IndexFunc(cases, func(c requestCase) bool { return c.ID == o.ID })]
		results[o.ID] = judge(routes, c, o)
	}
	return results, nil
}

// module gives the programs their own module with the same dependencies.
func module() error {
	b, err := os.ReadFile("go.mod")
	if err != nil {
		return err
	}
	mod := strings.Replace(string(b), "module docexamples", "module docbuild", 1) +
		"\nrequire docexamples v0.0.0\n\nreplace docexamples => ../\n"
	if err := writeFile(filepath.Join(buildDir, "go.mod"), mod); err != nil {
		return err
	}
	sum, err := os.ReadFile("go.sum")
	if err != nil {
		return err
	}
	return writeFile(filepath.Join(buildDir, "go.sum"), string(sum))
}

func writeFile(path, content string) error {
	if err := os.MkdirAll(filepath.Dir(path), 0o755); err != nil {
		return err
	}
	return os.WriteFile(path, []byte(content), 0o644)
}

// judge compares what the server received with the case.
func judge(routes router, c requestCase, o harness.Outcome) result {
	r := result{output: o.Output}
	fail := func(format string, args ...any) result {
		r.problem = fmt.Sprintf(format, args...)
		return r
	}
	if len(o.Requests) == 0 {
		return fail("the SDK refuses the request before sending it: %s", o.Failure)
	}
	if len(o.Requests) != 1 {
		return fail("the SDK method makes %d requests", len(o.Requests))
	}
	got := o.Requests[0]
	if got.Method != c.Method {
		return fail("the SDK sends %s, not %s", got.Method, c.Method)
	}
	if want := routes.host(c); got.Host != want {
		return fail("the SDK sends the request to %s, not %s", got.Host, want)
	}
	path := pathParam.ReplaceAllStringFunc(c.Path, func(m string) string {
		v, _ := c.PathParams.get(strings.Trim(m, "{}"))
		return queryText(v)
	})
	wantPath := fill(pathParam.ReplaceAllStringFunc(c.Path, func(m string) string {
		v, _ := c.PathParams.get(strings.Trim(m, "{}"))
		return url.PathEscape(fill(queryText(v), c))
	}), c)
	if !samePath(got.Path, wantPath) {
		return fail("the SDK sends the path %s, not %s", got.Path, wantPath)
	}
	if problem := compareQuery(c, got.Query); problem != "" {
		return fail("%s", problem)
	}
	var body any
	if c.Body.present {
		sent, err := parseJSON(got.Body)
		if err != nil {
			return fail("the SDK sends no JSON body")
		}
		want := mapStrings(c.Body.value, func(s string) string { return fill(s, c) })
		if !equalJSON(unpadded(want), unpadded(sent)) {
			return fail("the SDK sends the body %s, not %s", encodeJSON(sent), encodeJSON(want))
		}
		body = c.Body.value
		if o, ok := body.(*object); ok && o.values["fileEncSha256"] != nil {
			o = o.without(nil)
			o.values["fileEncSha256"] = child(sent, "fileEncSha256")
			body = o
		}
	} else if len(got.Body) > 0 && string(got.Body) != "{}" && !isBinary(c.ContentType) {
		// The API reads an empty object as no body.
		return fail("the SDK sends the body %s and the case has none", got.Body)
	}
	if c.Key != "" && got.IdempotencyKey != fill(c.Key, c) {
		return fail("the SDK sends the idempotency key %q", got.IdempotencyKey)
	}
	if c.Key == "" && c.Accepts != (got.IdempotencyKey != "") {
		return fail("idempotency key sent: %t, accepted: %t", got.IdempotencyKey != "", c.Accepts)
	}
	if strings.Contains(o.Failure, "returned invalid JSON") {
		return fail("the SDK decodes data as a JSON object and the API returns another type, so the call always fails: %s", o.Failure)
	}
	if o.Failure != "" {
		return fail("the program cannot read the documented response: %s", o.Failure)
	}
	if strings.TrimSpace(o.Output) == "" {
		return fail("the program prints nothing")
	}
	if !strings.Contains(o.Refused, "HTTP 404") || !strings.Contains(o.Refused, "resource_not_found") || !strings.Contains(o.Refused, "req_docs") {
		return fail("the program does not report an API error: %q", o.Refused)
	}
	query := c.Query.without(nil)
	if query.values["fileEncSha256"] != nil {
		query.values["fileEncSha256"] = got.Query.Get("fileEncSha256")
	}
	r.request = request{Method: got.Method, Path: path, Query: query, Body: body, IdempotencyKey: got.IdempotencyKey != ""}
	return r
}

func isBinary(contentType string) bool {
	return contentType != "" && contentType != "application/json"
}

// router names the API that serves a route. contracts/routes.json lists the
// routes of the Platform API, and Messaging serves every other one.
type router [][2]string

func loadRouter(contracts string) (router, error) {
	b, err := os.ReadFile(filepath.Join(contracts, "routes.json"))
	if err != nil {
		return nil, err
	}
	var routes struct{ Platform router }
	if err := json.Unmarshal(b, &routes); err != nil {
		return nil, err
	}
	return routes.Platform, nil
}

func (r router) host(c requestCase) string {
	route := [2]string{c.Method, pathParam.ReplaceAllString(c.Path, "{}")}
	if slices.Contains(r, route) {
		return "eu.platform.polymorfa.com"
	}
	return "eu.messaging.polymorfa.com"
}

func samePath(got, want string) bool {
	a, b := strings.Split(got, "/"), strings.Split(want, "/")
	if len(a) != len(b) {
		return false
	}
	for i := range a {
		x, errX := url.PathUnescape(a[i])
		y, errY := url.PathUnescape(b[i])
		if errX != nil || errY != nil || x != y {
			return false
		}
	}
	return true
}

func compareQuery(c requestCase, got url.Values) string {
	for _, k := range c.Query.keys {
		want := fill(queryText(c.Query.values[k]), c)
		if sent := strings.Join(got[k], ","); sent != want && !sameBytes(k, sent, want) {
			if !got.Has(k) {
				return fmt.Sprintf("the SDK does not send the query field %s", k)
			}
			return fmt.Sprintf("the SDK sends %s=%s, not %s", k, sent, want)
		}
	}
	for _, k := range slices.Sorted(maps.Keys(got)) {
		if _, ok := c.Query.get(k); !ok {
			return fmt.Sprintf("the SDK adds the query field %s=%s", k, got.Get(k))
		}
	}
	return ""
}

// sameBytes allows the URL-safe alphabet for a hash. The API documents both.
func sameBytes(field, a, b string) bool {
	if field != "fileEncSha256" {
		return false
	}
	return plainBase64.Replace(a) == plainBase64.Replace(b)
}

var plainBase64 = strings.NewReplacer("-", "+", "_", "/", "=", "")

// unpadded writes the hash of a request body in one alphabet.
func unpadded(v any) any {
	o, ok := v.(*object)
	if !ok {
		return v
	}
	out := o.without(nil)
	if hash, ok := out.values["fileEncSha256"].(string); ok {
		out.values["fileEncSha256"] = plainBase64.Replace(hash)
	}
	return out
}

// fill replaces each {{placeholder}} with a valid value, as the docs do.
func fill(s string, c requestCase) string {
	return placeholder.ReplaceAllStringFunc(s, func(m string) string {
		return standIn(strings.Trim(m, "{}"), strings.HasPrefix(c.SDK["go"], "BridgeClient"))
	})
}

func standIn(name string, projectToken bool) string {
	sum := sha256.Sum256([]byte(name))
	lower := strings.ToLower(name)
	switch {
	case name == "POLYMORFA_API_KEY":
		// Keys carry a checksum that the SDK verifies before it sends them.
		raw := slices.Clone(sum[:24])
		raw = binary.BigEndian.AppendUint32(raw, crc32.ChecksumIEEE(raw))
		prefix := "pmfa_"
		if projectToken {
			prefix = "pmfa_pt_"
		}
		return prefix + base64.RawURLEncoding.EncodeToString(raw)
	case strings.Contains(lower, "phone"), name == "to":
		return fmt.Sprintf("+1415555%04d", binary.BigEndian.Uint16(sum[:])%10000)
	case strings.Contains(lower, "offset"):
		return "184467"
	case name == "scope":
		return "project"
	case name == "confirmationCode":
		return "K7QX-2M9P"
	case name == "catalogId", name == "participantId":
		return fmt.Sprint(1 + binary.BigEndian.Uint32(sum[:]))
	}
	sum[6], sum[8] = 0x40|sum[6]&0x0f, 0x80|sum[8]&0x3f
	return fmt.Sprintf("%x-%x-%x-%x-%x", sum[:4], sum[4:6], sum[6:8], sum[8:10], sum[10:16])
}

// saved names the case that creates what another case reads, so the reply holds
// a definition the SDK accepts.
var saved = map[string]string{"getPlatformCampaignReplyFlow": "createPlatformCampaignReplyFlow"}

func echoes(c requestCase, cases []requestCase) echo {
	e := echo{}
	for _, source := range cases {
		if source.ID != c.ID && source.ID != saved[c.ID] {
			continue
		}
		if v, ok := child(source.Body.value, "definition").(*object); ok {
			e["definition"] = mapStrings(v, func(s string) string { return fill(s, source) })
		}
	}
	add := func(o *object) {
		if o == nil {
			return
		}
		for _, k := range o.keys {
			switch o.values[k].(type) {
			case string, bool, json.Number:
				e[k] = mapStrings(o.values[k], func(s string) string { return fill(s, c) })
			}
		}
	}
	e["projectId"] = standIn("projectId", false)
	add(c.Query)
	if o, ok := c.Body.value.(*object); ok {
		add(o)
	}
	add(c.PathParams)
	return e
}
