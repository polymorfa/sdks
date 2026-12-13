package polymorfa

import (
	"context"
	"encoding/json"
	"errors"
	"io"
	"net/http"
	"os"
	"reflect"
	"strings"
	"testing"
)

type roundTripper func(*http.Request) (*http.Response, error)

func (f roundTripper) RoundTrip(r *http.Request) (*http.Response, error) { return f(r) }

func recordingClient(urls *[]string, status int, body string) *http.Client {
	return &http.Client{Transport: roundTripper(func(r *http.Request) (*http.Response, error) {
		*urls = append(*urls, r.URL.String())
		return &http.Response{StatusCode: status, Header: http.Header{"Content-Type": {"application/json"}}, Body: io.NopCloser(strings.NewReader(body)), Request: r}, nil
	})}
}

func TestRegionalRoutingFixture(t *testing.T) {
	raw, err := os.ReadFile("../../contracts/fixtures/regional-routing.v1.json")
	if err != nil {
		t.Fatal(err)
	}
	var fixture struct {
		Hosts struct {
			Platform  string
			Messaging map[MessagingRegion]string
		}
		Cases []struct {
			Method, Path string
			Service      APIService
		}
	}
	if err := json.Unmarshal(raw, &fixture); err != nil || len(fixture.Cases) == 0 {
		t.Fatal("fixture", err)
	}
	for _, region := range []MessagingRegion{RegionEU, RegionBR} {
		var urls []string
		config := teamConfig("")
		config.Region, config.HTTPClient = region, recordingClient(&urls, 200, `{}`)
		client, err := NewMessagingClient(config)
		if err != nil {
			t.Fatal(err)
		}
		for i, test := range fixture.Cases {
			if _, err := client.Raw(context.Background(), RawRequest{Method: test.Method, Path: test.Path}); err != nil {
				t.Fatal(test, err)
			}
			host := fixture.Hosts.Messaging[region]
			if test.Service == ServicePlatform {
				host = fixture.Hosts.Platform
			}
			if urls[i] != host+test.Path {
				t.Errorf("%s %s went to %s", test.Method, test.Path, urls[i])
			}
		}
	}
}

func TestServiceClassification(t *testing.T) {
	for _, test := range []struct {
		method, path string
		want         APIService
	}{
		{"HEAD", "/platform/projects", ServicePlatform},
		{"GET", "/platform/%70rojects", ServicePlatform},
		{"GET", "/platform/customers/a%2Fb", ServicePlatform},
		{"GET", "/platform/customers/", ServiceMessaging},
		{"DELETE", "/platform/projects", ServiceMessaging},
		{"GET", "/platform/projects/", ServiceMessaging},
		{"GET", "/platform/new-route", ServiceMessaging},
	} {
		if got := serviceFor(test.method, test.path); got != test.want {
			t.Errorf("%s %s = %s", test.method, test.path, got)
		}
	}
}

func TestHostOverridesAndService(t *testing.T) {
	var urls []string
	config := teamConfig("http://localhost:8080/base/")
	config.MessagingBaseURL, config.HTTPClient = "https://messaging.example", recordingClient(&urls, 200, `{"data":[]}`)
	team, err := NewTeamClient(config)
	if err != nil {
		t.Fatal(err)
	}
	ctx := context.Background()
	team.Projects().List(ctx)
	team.Connections().List(ctx, "")
	team.Raw(ctx, RawRequest{Method: "GET", Path: "/platform/new-route", Service: ServicePlatform})
	project, _ := team.Project("p1")
	project.Raw(ctx, RawRequest{Method: "GET", Path: "/flows"})
	if _, err := team.Raw(ctx, RawRequest{Method: "GET", Path: "/x", Service: "other"}); err == nil {
		t.Error("unknown service accepted")
	}
	if _, err := team.Raw(ctx, RawRequest{Method: "GET", Path: "/messaging/%2e%2e/platform/projects"}); err == nil {
		t.Error("traversal accepted")
	}
	want := []string{"http://localhost:8080/base/platform/projects", "https://messaging.example/platform/connections", "http://localhost:8080/base/platform/new-route", "https://messaging.example/platform/projects/p1/flows"}
	if !reflect.DeepEqual(urls, want) {
		t.Fatal(urls)
	}
}

func TestHostConfigurationErrors(t *testing.T) {
	for field, change := range map[string]func(*Config){
		"region":           func(c *Config) { c.Region = "us" },
		"baseURL":          func(c *Config) { c.BaseURL = "ftp://example.com" },
		"platformBaseURL":  func(c *Config) { c.PlatformBaseURL = "http://example.com" },
		"messagingBaseURL": func(c *Config) { c.MessagingBaseURL = "nope" },
	} {
		config := teamConfig("")
		change(&config)
		_, err := NewTeamClient(config)
		var typed *Error
		if !errors.As(err, &typed) || typed.Kind != ConfigurationError || typed.Field != field {
			t.Errorf("%s: %v", field, err)
		}
		if field == "region" && typed.Message != "region must be one of: eu, br." {
			t.Error(typed.Message)
		}
	}
}

func TestSystemAndCallsHosts(t *testing.T) {
	var urls []string
	config := Config{Region: RegionBR, HTTPClient: recordingClient(&urls, 200, `{"status":"ok"}`)}
	system, err := NewSystemClient(config)
	if err != nil {
		t.Fatal(err)
	}
	system.Ping(context.Background())
	system.Status(context.Background())
	if !reflect.DeepEqual(urls, []string{"https://eu.platform.polymorfa.com/ping", "https://br.messaging.polymorfa.com/messaging/info/status"}) {
		t.Fatal(urls)
	}
	config.Credential = teamConfig("").Credential
	calls, err := NewCallsClient(CallsClientConfig{Config: config, Connection: "support"})
	if err != nil {
		t.Fatal(err)
	}
	if got := calls.socketURL("/voip/ws"); got != "wss://br.messaging.polymorfa.com/voip/ws" {
		t.Fatal(got)
	}
}

func TestMisdirectedRequestIsNotSentElsewhere(t *testing.T) {
	var urls []string
	config := teamConfig("")
	config.HTTPClient = recordingClient(&urls, 421, `{"error":{"code":"misdirected_request","message":"This route belongs to Messaging."}}`)
	team, err := NewTeamClient(config)
	if err != nil {
		t.Fatal(err)
	}
	_, err = team.Projects().List(context.Background())
	var typed *Error
	if !errors.As(err, &typed) || typed.Status != 421 || typed.Code != "misdirected_request" || len(urls) != 1 {
		t.Fatal(err, urls)
	}
}

func TestUploadURLsResolveOnMessaging(t *testing.T) {
	transport, err := newTransport(teamConfig(""), true)
	if err != nil {
		t.Fatal(err)
	}
	for value, want := range map[string]string{
		"/messaging/uploads/x?token=y":  "https://eu.messaging.polymorfa.com/messaging/uploads/x?token=y",
		"https://storage.example/x":     "https://storage.example/x",
		"http://localhost:9/x":          "http://localhost:9/x",
		"http://storage.example/x":      "",
		"//user:pass@storage.example/x": "",
		"":                              "",
	} {
		got, err := transport.uploadURL(value)
		if want == "" && err == nil || want != "" && (err != nil || got.String() != want) {
			t.Errorf("%q: %v %v", value, got, err)
		}
	}
}
