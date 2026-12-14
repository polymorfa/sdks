// Package harness runs the generated programs in one process against a local
// recording server. The programs are unchanged: requests reach the server
// because the process replaces http.DefaultTransport, which the SDK uses.
package harness

import (
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"net/http/httptest"
	"net/url"
	"os"
	"time"

	"docexamples/harness/log"
)

// Reply is the response the server gives to one program.
type Reply struct {
	ID          string            `json:"id"`
	Status      int               `json:"status"`
	ContentType string            `json:"contentType"`
	Headers     map[string]string `json:"headers"`
	Body        []byte            `json:"body"`
}

// Recorded is a request the server received.
type Recorded struct {
	Host           string     `json:"host"`
	Method         string     `json:"method"`
	Path           string     `json:"path"`
	Query          url.Values `json:"query"`
	ContentType    string     `json:"contentType"`
	IdempotencyKey string     `json:"idempotencyKey"`
	Authorization  string     `json:"authorization"`
	Body           []byte     `json:"body"`
}

// Outcome is what one program did: once with the reply, once with an API error.
type Outcome struct {
	ID       string     `json:"id"`
	Requests []Recorded `json:"requests"`
	Output   string     `json:"output"`
	Failure  string     `json:"failure"`
	// Refused is the fatal log after the server answered with an error.
	Refused string `json:"refused"`
}

// ErrorBody is the API error every program must report.
const ErrorBody = `{"success":false,"error":{"code":"resource_not_found","message":"No such resource.","request_id":"req_docs"}}`

type redirect struct {
	target *url.URL
	next   http.RoundTripper
}

func (r redirect) RoundTrip(req *http.Request) (*http.Response, error) {
	out := req.Clone(req.Context())
	out.Header.Set("X-Original-Host", req.URL.Host)
	out.URL.Scheme, out.URL.Host = r.target.Scheme, r.target.Host
	return r.next.RoundTrip(out)
}

// Main reads replies from the first argument and writes outcomes to the second.
func Main(programs map[string]func()) {
	var replies []Reply
	b, err := os.ReadFile(os.Args[1])
	if err == nil {
		err = json.Unmarshal(b, &replies)
	}
	if err != nil {
		panic(err)
	}
	var reply Reply
	var requests []Recorded
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		body, _ := io.ReadAll(r.Body)
		requests = append(requests, Recorded{
			r.Header.Get("X-Original-Host"), r.Method, r.URL.EscapedPath(), r.URL.Query(),
			r.Header.Get("Content-Type"), r.Header.Get("Idempotency-Key"), r.Header.Get("Authorization"), body,
		})
		w.Header().Set("Content-Type", reply.ContentType)
		w.Header().Set("X-Request-Id", "req_docs")
		for name, value := range reply.Headers {
			w.Header().Set(name, value)
		}
		w.WriteHeader(reply.Status)
		w.Write(reply.Body)
	}))
	defer server.Close()
	target, _ := url.Parse(server.URL)
	http.DefaultTransport = redirect{target, &http.Transport{}}
	outcomes := make([]Outcome, 0, len(replies))
	for _, r := range replies {
		reply, requests = r, nil
		o := Outcome{ID: r.ID}
		o.Output, o.Failure = execute(programs[r.ID])
		o.Requests = requests
		reply = Reply{Status: http.StatusNotFound, ContentType: "application/json", Body: []byte(ErrorBody)}
		_, o.Refused = execute(programs[r.ID])
		outcomes = append(outcomes, o)
	}
	b, err = json.Marshal(outcomes)
	if err == nil {
		err = os.WriteFile(os.Args[2], b, 0o644)
	}
	if err != nil {
		panic(err)
	}
}

// execute runs one program and returns what it printed and its fatal log.
func execute(program func()) (output, failure string) {
	read, write, err := os.Pipe()
	if err != nil {
		panic(err)
	}
	stdout := os.Stdout
	os.Stdout = write
	printed := make(chan string)
	go func() {
		b, _ := io.ReadAll(read)
		printed <- string(b)
	}()
	done := make(chan string, 1)
	go func() {
		defer func() {
			switch exit := recover().(type) {
			case nil:
				done <- ""
			case log.Exit:
				done <- exit.Message
			default:
				done <- fmt.Sprint("panic: ", exit)
			}
		}()
		program()
	}()
	select {
	case failure = <-done:
	case <-time.After(20 * time.Second):
		failure = "timed out"
	}
	os.Stdout = stdout
	write.Close()
	return <-printed, failure
}
