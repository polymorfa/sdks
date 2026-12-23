package main

import (
	"bytes"
	"encoding/json"
	"fmt"
	"strconv"
	"strings"
)

// object is a JSON object that keeps the key order of cases.json, so a program
// sets fields in the order the request documents them.
type object struct {
	keys   []string
	values map[string]any
}

func (o *object) get(key string) (any, bool) {
	if o == nil {
		return nil, false
	}
	v, ok := o.values[key]
	return v, ok
}

func (o *object) set(key string, v any) {
	if _, ok := o.values[key]; !ok {
		o.keys = append(o.keys, key)
	}
	o.values[key] = v
}

// without returns a copy of o that lacks the given keys.
func (o *object) without(drop map[string]bool) *object {
	out := &object{values: map[string]any{}}
	for _, k := range o.keys {
		if !drop[k] {
			out.set(k, o.values[k])
		}
	}
	return out
}

func (o *object) UnmarshalJSON(b []byte) error {
	v, err := parseJSON(b)
	if err != nil {
		return err
	}
	parsed, ok := v.(*object)
	if !ok {
		return fmt.Errorf("expected a JSON object, got %.40s", b)
	}
	*o = *parsed
	return nil
}

func (o *object) MarshalJSON() ([]byte, error) {
	var b bytes.Buffer
	b.WriteByte('{')
	for i, k := range o.keys {
		if i > 0 {
			b.WriteByte(',')
		}
		b.Write(encodeJSON(k))
		b.WriteByte(':')
		b.Write(encodeJSON(o.values[k]))
	}
	b.WriteByte('}')
	return b.Bytes(), nil
}

// anyJSON decodes a value of any JSON type and tells null from absent.
type anyJSON struct {
	present bool
	value   any
}

func (a *anyJSON) UnmarshalJSON(b []byte) (err error) {
	a.present = true
	a.value, err = parseJSON(b)
	return err
}

// parseJSON decodes to string, json.Number, bool, nil, []any or *object.
func parseJSON(b []byte) (any, error) {
	d := json.NewDecoder(bytes.NewReader(b))
	d.UseNumber()
	return parseValue(d)
}

func parseValue(d *json.Decoder) (any, error) {
	token, err := d.Token()
	if err != nil {
		return nil, err
	}
	delim, ok := token.(json.Delim)
	if !ok {
		return token, nil
	}
	if delim == '[' {
		list := []any{}
		for d.More() {
			v, err := parseValue(d)
			if err != nil {
				return nil, err
			}
			list = append(list, v)
		}
		_, err = d.Token()
		return list, err
	}
	o := &object{values: map[string]any{}}
	for d.More() {
		key, err := d.Token()
		if err != nil {
			return nil, err
		}
		v, err := parseValue(d)
		if err != nil {
			return nil, err
		}
		o.set(key.(string), v)
	}
	_, err = d.Token()
	return o, err
}

func encodeJSON(v any) []byte {
	var b bytes.Buffer
	e := json.NewEncoder(&b)
	e.SetEscapeHTML(false)
	if err := e.Encode(v); err != nil {
		panic(err)
	}
	return bytes.TrimRight(b.Bytes(), "\n")
}

// equalJSON compares two decoded values. Object key order does not matter and
// numbers compare by value.
func equalJSON(a, b any) bool {
	switch a := a.(type) {
	case *object:
		b, ok := b.(*object)
		if !ok || len(a.keys) != len(b.keys) {
			return false
		}
		for _, k := range a.keys {
			other, ok := b.values[k]
			if !ok || !equalJSON(a.values[k], other) {
				return false
			}
		}
		return true
	case []any:
		b, ok := b.([]any)
		if !ok || len(a) != len(b) {
			return false
		}
		for i := range a {
			if !equalJSON(a[i], b[i]) {
				return false
			}
		}
		return true
	case json.Number:
		b, ok := b.(json.Number)
		if !ok {
			return false
		}
		if a == b {
			return true
		}
		x, errX := a.Float64()
		y, errY := b.Float64()
		return errX == nil && errY == nil && x == y
	default:
		return a == b
	}
}

// mapStrings returns v with f applied to every string, including object keys.
func mapStrings(v any, f func(string) string) any {
	switch v := v.(type) {
	case string:
		return f(v)
	case []any:
		out := make([]any, len(v))
		for i := range v {
			out[i] = mapStrings(v[i], f)
		}
		return out
	case *object:
		out := &object{values: map[string]any{}}
		for _, k := range v.keys {
			out.set(f(k), mapStrings(v.values[k], f))
		}
		return out
	}
	return v
}

// queryText is the text a scalar has in a query string.
func queryText(v any) string {
	switch v := v.(type) {
	case string:
		return v
	case bool:
		return strconv.FormatBool(v)
	case json.Number:
		return v.String()
	case []any:
		parts := make([]string, len(v))
		for i := range v {
			parts[i] = queryText(v[i])
		}
		return strings.Join(parts, ",")
	}
	return string(encodeJSON(v))
}
