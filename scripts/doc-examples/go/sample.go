package main

import (
	"encoding/base64"
	"encoding/json"
	"fmt"
	"go/types"
	"maps"
	"os"
	"path/filepath"
	"slices"
	"strings"

	"docexamples/harness"
)

// sampler builds a response from the API specification, so each program also
// decodes and prints a realistic reply.
type sampler struct {
	specs map[string]*object
	// grouped is set when the case reads a list inside the data, for responses
	// that can also return the list alone.
	grouped bool
}

func loadSampler(contracts string) (*sampler, error) {
	s := &sampler{specs: map[string]*object{}}
	for _, family := range []string{"messaging", "platform"} {
		b, err := os.ReadFile(filepath.Join(contracts, "openapi."+family+".json"))
		if err != nil {
			return nil, err
		}
		v, err := parseJSON(b)
		if err != nil {
			return nil, err
		}
		s.specs[family] = v.(*object)
	}
	return s, nil
}

func child(v any, keys ...string) any {
	for _, key := range keys {
		o, ok := v.(*object)
		if !ok {
			return nil
		}
		v = o.values[key]
	}
	return v
}

func text(v any) string { s, _ := v.(string); return s }

// echo holds request values. A response that repeats one of these names must
// repeat the value too, because the SDK checks some of them.
type echo map[string]any

func (s *sampler) reply(c requestCase, request echo, lib *sdk, result types.Type) (harness.Reply, error) {
	r := harness.Reply{ID: c.ID, Status: 200, ContentType: "application/json", Headers: map[string]string{}}
	root := s.specs[c.Family]
	s.grouped = strings.HasPrefix(c.Read.At, "data.")
	responses, ok := child(root, "paths", c.Path, strings.ToLower(c.Method), "responses").(*object)
	if !ok {
		return r, fmt.Errorf("%s: the specification has no %s %s", c.ID, c.Method, c.Path)
	}
	var content *object
	for _, status := range responses.keys {
		if strings.HasPrefix(status, "2") {
			fmt.Sscan(status, &r.Status)
			content, _ = child(deref(root, responses.values[status]), "content").(*object)
			break
		}
	}
	if content == nil {
		if c.Read.Kind == "empty" && r.Status == 204 {
			return r, nil
		}
		r.ContentType, r.Body = "application/octet-stream", []byte("example")
		return r, nil
	}
	if media, ok := content.get("application/json"); ok {
		v := s.sample(root, child(media, "schema"), request, "", 0)
		if undescribed(v) {
			v = wire(lib, result, 0)
			// An open JSON object in the SDK says nothing about the shape.
			if o, ok := v.(*object); ok && strings.Contains(lib.typeName(result), "PlatformPayload") {
				data := o.values["data"]
				_, list := data.([]any)
				switch {
				case c.Read.Kind == "list" && c.Read.At == "data" && !list:
					o.set("data", []any{data})
				case c.OperationID == "getMediaUrl":
					// The API returns the address itself.
					o.set("data", "https://example.com/media")
				}
			}
		}
		r.Body = encodeJSON(v)
		return r, nil
	}
	r.ContentType = content.keys[0]
	if format, _ := c.Query.get("format"); format == "openmetrics" {
		r.ContentType = "application/openmetrics-text"
	}
	switch r.ContentType {
	case "text/event-stream":
		var b strings.Builder
		for i := range 4 {
			frame := fmt.Sprintf(`{"type":"event","streamId":"stream_1","sequence":%d,"cursor":"cursor_%d","event":{"id":"evt_%d","type":"message.received","createdAt":"2027-01-15T09:00:00Z"}}`, i+1, i+1, i+1)
			b.WriteString("data: " + frame + "\n\n")
		}
		r.Body = []byte(b.String())
	case "text/plain", "application/openmetrics-text":
		r.Body = []byte("# TYPE polymorfa_analytics_enabled gauge\npolymorfa_analytics_enabled 1\n# EOF\n")
	case "text/csv":
		r.Body = []byte("id,phone,status\n1,+14155550100,sent\n")
		r.Headers["Polymorfa-Next-Cursor"] = "cursor_2"
		r.Headers["Content-Disposition"] = `attachment; filename="recipients.csv"`
	default:
		if strings.Contains(r.ContentType, "*") {
			r.ContentType = "application/octet-stream"
		}
		r.Body = []byte("example")
	}
	return r, nil
}

// undescribed reports whether the specification leaves the data open.
func undescribed(v any) bool {
	switch data := child(v, "data").(type) {
	case nil:
		o, ok := v.(*object)
		_, has := o.get("data")
		return !ok || has || len(o.keys) == 0
	case *object:
		return len(data.keys) == 0 || len(data.keys) == 1 && data.keys[0] == "example"
	}
	return false
}

// wire builds the JSON that the SDK decodes into t, for a response that only
// the SDK describes.
func wire(lib *sdk, t types.Type, depth int) any {
	envelope := func(data any) any {
		o := &object{values: map[string]any{}}
		o.set("success", true)
		o.set("data", data)
		return o
	}
	switch lib.named(t) {
	case "Response":
		if inner := typeArg(t); lib.named(inner) == "Envelope" {
			return wire(lib, inner, depth)
		}
		return envelope(wire(lib, typeArg(t), depth))
	case "Envelope":
		return envelope(wire(lib, typeArg(t), depth))
	case "CursorPage":
		o := envelope([]any{wire(lib, typeArg(elem(t)), depth)}).(*object)
		page := &object{values: map[string]any{}}
		page.set("nextCursor", "cursor_2")
		o.set("page", page)
		return o
	}
	return goSample(lib, t, "", depth)
}

func goSample(lib *sdk, t types.Type, name string, depth int) any {
	if depth > 6 {
		return nil
	}
	t = elem(t)
	if lib.named(t) == "Nullable" {
		return goSample(lib, typeArg(t), name, depth)
	}
	if lib.typeName(t) == "json.RawMessage" {
		return "example"
	}
	if values := lib.constants[lib.named(t)]; len(values) > 0 {
		return slices.Sorted(maps.Keys(values))[0]
	}
	switch u := t.Underlying().(type) {
	case *types.Basic:
		switch {
		case u.Info()&types.IsString != 0:
			return sampleString(&object{values: map[string]any{}}, name)
		case u.Info()&types.IsBoolean != 0:
			return true
		}
		return json.Number("1")
	case *types.Slice:
		if v := goSample(lib, u.Elem(), "", depth+1); v != nil {
			return []any{v}
		}
		return []any{}
	case *types.Map:
		o := &object{values: map[string]any{}}
		o.set("id", "3f2b6c1e-8d47-4a52-9c0b-6f1e2d7a9b35")
		return o
	case *types.Struct:
		o := &object{values: map[string]any{}}
		for _, f := range fieldsOf(t) {
			if f.tagged {
				if v := goSample(lib, f.v.Type(), f.json, depth+1); v != nil {
					o.set(f.json, v)
				}
			}
		}
		return o
	}
	return nil
}

func deref(root *object, v any) any {
	for {
		ref := text(child(v, "$ref"))
		if ref == "" {
			return v
		}
		v = root
		for _, key := range strings.Split(strings.TrimPrefix(ref, "#/"), "/") {
			v = child(v, strings.NewReplacer("~1", "/", "~0", "~").Replace(key))
		}
	}
}

func (s *sampler) sample(root *object, schema any, request echo, name string, depth int) any {
	node, _ := deref(root, schema).(*object)
	if node == nil || depth > 14 {
		return nil
	}
	if v, ok := request[name].(*object); ok && name != "" {
		return v
	}
	if v, ok := node.get("const"); ok {
		return v
	}
	if list, ok := child(node, "enum").([]any); ok {
		for _, v := range list {
			if v != nil {
				return v
			}
		}
		return nil
	}
	merged := &object{values: map[string]any{}}
	isObject := false
	if parts, ok := child(node, "allOf").([]any); ok {
		for _, part := range parts {
			v := s.sample(root, part, request, name, depth+1)
			if o, ok := v.(*object); ok {
				isObject = true
				for _, k := range o.keys {
					merged.set(k, o.values[k])
				}
			} else if v != nil {
				return v
			}
		}
	}
	for _, key := range []string{"oneOf", "anyOf"} {
		branches, _ := child(node, key).([]any)
		for _, branch := range branches {
			v := s.sample(root, branch, request, name, depth+1)
			if v == nil {
				continue
			}
			o, ok := v.(*object)
			if !ok {
				if _, list := v.([]any); list && name == "data" && s.grouped {
					continue
				}
				return v
			}
			isObject = true
			for _, k := range o.keys {
				merged.set(k, o.values[k])
			}
			break
		}
	}
	kind := text(child(node, "type"))
	if kinds, ok := child(node, "type").([]any); ok {
		for _, k := range kinds {
			if text(k) != "null" {
				kind = text(k)
				break
			}
		}
	}
	if properties, ok := child(node, "properties").(*object); ok {
		isObject = true
		required := map[string]bool{}
		list, _ := child(node, "required").([]any)
		for _, k := range list {
			required[text(k)] = true
		}
		for _, k := range properties.keys {
			// Deep optional parts add nothing and can recurse forever.
			if depth > 8 && !required[k] {
				continue
			}
			if v := s.sample(root, properties.values[k], request, k, depth+1); v != nil || required[k] {
				merged.set(k, v)
			}
		}
	}
	if isObject {
		return merged
	}
	if v, ok := request[name]; ok && name != "" {
		if jsonKind(v) == map[string]string{"string": "a string", "integer": "a number", "number": "a number", "boolean": "a boolean"}[kind] {
			return v
		}
	}
	if v, ok := node.get("example"); ok && v != nil {
		return v
	}
	switch kind {
	case "object":
		if values, ok := node.get("additionalProperties"); ok {
			if v := s.sample(root, values, request, "", depth+1); v != nil {
				merged.set("example", v)
			}
		}
		return merged
	case "array":
		item := s.sample(root, child(node, "items"), request, "", depth+1)
		if item == nil {
			return []any{}
		}
		return []any{item}
	case "integer", "number":
		if strings.HasSuffix(name, "At") {
			return json.Number("1800000000000")
		}
		for _, key := range []string{"minimum", "maximum"} {
			if v, ok := child(node, key).(json.Number); ok && v != "0" {
				return v
			}
		}
		return json.Number("1")
	case "boolean":
		return true
	case "string":
		return sampleString(node, name)
	}
	return nil
}

func sampleString(node *object, name string) string {
	switch text(child(node, "format")) {
	case "uuid":
		return "3f2b6c1e-8d47-4a52-9c0b-6f1e2d7a9b35"
	case "date-time":
		return "2027-01-15T09:00:00Z"
	case "date":
		return "2027-01-15"
	case "uri", "url":
		return "https://example.com/" + name
	case "byte":
		return base64.StdEncoding.EncodeToString([]byte("example"))
	case "email":
		return "ada@example.com"
	}
	if strings.HasSuffix(name, "At") {
		return "2027-01-15T09:00:00Z"
	}
	switch name {
	// The SDK accepts an upload grant only for a WhatsApp media server.
	case "host":
		return "mmg.whatsapp.net"
	case "uploadUrl":
		return "https://mmg.whatsapp.net/mms/image/example?auth=example"
	}
	lower := strings.ToLower(name)
	switch {
	case strings.Contains(lower, "offset"), strings.HasSuffix(lower, "watermark"):
		return "184468"
	case strings.Contains(lower, "cursor"):
		return "cursor_2"
	case strings.Contains(lower, "phone"):
		return "+14155550100"
	case strings.HasSuffix(lower, "url"):
		return "https://example.com/" + name
	case strings.HasSuffix(lower, "id"):
		return "3f2b6c1e-8d47-4a52-9c0b-6f1e2d7a9b35"
	case strings.Contains(lower, "sha256"):
		return base64.StdEncoding.EncodeToString(make([]byte, 32))
	}
	if name == "" {
		return "example"
	}
	return name + "_example"
}
