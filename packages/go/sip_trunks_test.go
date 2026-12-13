package polymorfa

import (
	"context"
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
)

var sipFixtures = []operationFixture{
	{"TeamClient.SIPTrunks.List", "GET", "/platform/sip-trunks", "projectId=p", "", `{"data":[{"id":"t","projectId":"p","name":"PBX","enabled":true,"direction":"outbound","outbound":{"targetUri":"sip:pbx.example","transport":"tls","authUsername":null,"hasPassword":false,"fromUser":null},"inbound":null,"codecs":["opus"],"maxConcurrentCalls":2,"revision":1,"createdAt":"today","updatedAt":"today"}]}`, "0.outbound.transport", func(ctx context.Context, m *MessagingClient, o *TeamClient, p *ProjectClient) (any, error) {
		return wireData(o.SIPTrunks().List(ctx, "p"))
	}},
	{"ProjectClient.SIPTrunks.List", "GET", "/platform/sip-trunks", "projectId=p", "", `{"data":[{"id":"t","projectId":"p","name":"PBX","enabled":true,"direction":"outbound","outbound":null,"inbound":null,"codecs":["opus"],"maxConcurrentCalls":2,"revision":1}]}`, "0.projectId", func(ctx context.Context, m *MessagingClient, o *TeamClient, p *ProjectClient) (any, error) {
		return wireData(p.SIPTrunks().List(ctx))
	}},
	{"TeamClient.SIPTrunks.Create", "POST", "/platform/sip-trunks", "", `{"name":"PBX","direction":"inbound","inbound":{"connection":null,"allowedAddresses":[]},"projectId":"p"}`, `{"data":{"trunk":{"id":"t","projectId":"p","name":"PBX","enabled":true,"direction":"inbound","outbound":null,"inbound":{"username":"user","realm":"realm","connection":null,"allowedAddresses":[],"allowedDestinations":[]},"codecs":["opus"],"maxConcurrentCalls":2,"revision":1},"inboundCredentials":{"username":"user","password":"fixture-password","realm":"realm"}}}`, "inboundCredentials.password", func(ctx context.Context, m *MessagingClient, o *TeamClient, p *ProjectClient) (any, error) {
		return wireData(o.SIPTrunks().Create(ctx, "p", CreateSIPTrunkRequest{Name: "PBX", Direction: "inbound", Inbound: &SIPInboundInput{Connection: &Nullable[string]{}, AllowedAddresses: []string{}}}))
	}},
	{"ProjectClient.SIPTrunks.Create", "POST", "/platform/sip-trunks", "", `{"name":"PBX","enabled":false,"direction":"outbound","outbound":{"targetUri":"sip:pbx.example","transport":"tls"},"projectId":"p"}`, `{"data":{"trunk":{"id":"t","projectId":"p","name":"PBX","enabled":false,"direction":"outbound","outbound":{"targetUri":"sip:pbx.example","transport":"tls","authUsername":null,"hasPassword":false,"fromUser":null},"inbound":null,"codecs":["opus"],"maxConcurrentCalls":2,"revision":1}}}`, "trunk.enabled", func(ctx context.Context, m *MessagingClient, o *TeamClient, p *ProjectClient) (any, error) {
		v := false
		return wireData(p.SIPTrunks().Create(ctx, CreateSIPTrunkRequest{Name: "PBX", Enabled: &v, Direction: "outbound", Outbound: &SIPOutboundInput{TargetURI: "sip:pbx.example", Transport: "tls"}}))
	}},
	{"TeamClient.SIPTrunks.Retrieve", "GET", "/platform/sip-trunks/t", "", "", `{"data":{"id":"t","projectId":"p","name":"PBX","enabled":true,"direction":"inbound","outbound":null,"inbound":{"username":"user","realm":"realm","connection":null,"allowedAddresses":[],"allowedDestinations":[]},"codecs":["opus"],"maxConcurrentCalls":2,"revision":1}}`, "inbound.username", func(ctx context.Context, m *MessagingClient, o *TeamClient, p *ProjectClient) (any, error) {
		return wireData(o.SIPTrunks().Retrieve(ctx, "t"))
	}},
	{"TeamClient.SIPTrunks.Update", "PATCH", "/platform/sip-trunks/t", "", `{"expectedRevision":1,"enabled":false,"outbound":{"authUsername":null,"fromUser":null}}`, `{"data":{"id":"t","projectId":"p","name":"PBX","enabled":false,"direction":"outbound","outbound":{"targetUri":"sip:pbx.example","transport":"tls","authUsername":null,"hasPassword":false,"fromUser":null},"inbound":null,"codecs":["opus"],"maxConcurrentCalls":2,"revision":2}}`, "revision", func(ctx context.Context, m *MessagingClient, o *TeamClient, p *ProjectClient) (any, error) {
		v := false
		revision := int64(1)
		return wireData(o.SIPTrunks().Update(ctx, "t", UpdateSIPTrunkRequest{ExpectedRevision: &revision, Enabled: &v, Outbound: &SIPOutboundPatch{AuthUsername: &Nullable[string]{}, FromUser: &Nullable[string]{}}}))
	}},
	{"TeamClient.SIPTrunks.Delete", "DELETE", "/platform/sip-trunks/t", "", "", `{"data":{"id":"t","deleted":true}}`, "deleted", func(ctx context.Context, m *MessagingClient, o *TeamClient, p *ProjectClient) (any, error) {
		return wireData(o.SIPTrunks().Delete(ctx, "t"))
	}},
	{"TeamClient.SIPTrunks.RotateCredentials", "POST", "/platform/sip-trunks/t/credentials", "", "", `{"data":{"username":"user","password":"fixture-password","realm":"realm"}}`, "password", func(ctx context.Context, m *MessagingClient, o *TeamClient, p *ProjectClient) (any, error) {
		return wireData(o.SIPTrunks().RotateCredentials(ctx, "t"))
	}},
	{"TeamClient.SIPTrunks.Endpoint", "GET", "/platform/sip/endpoint", "", "", `{"data":{"eu":{"status":"hosted","host":"sip.example","transports":[{"transport":"tls","port":5061,"srtp":"required"}],"rtp":{"protocol":"udp","portMin":10000,"portMax":20000}},"br":{"status":"sip_not_hosted","host":null,"transports":[],"rtp":null}}}`, "eu.transports.0.srtp", func(ctx context.Context, m *MessagingClient, o *TeamClient, p *ProjectClient) (any, error) {
		return wireData(o.SIPTrunks().Endpoint(ctx))
	}},
	{"TeamClient.SIPTrunks.Endpoint", "GET", "/platform/sip/endpoint", "", "", `{"data":{"eu":{"status":"hosted","host":"sip.example","transports":[{"transport":"tls","port":5061,"srtp":"required"}],"rtp":{"protocol":"udp","portMin":10000,"portMax":20000}},"br":{"status":"sip_not_hosted","host":null,"transports":[],"rtp":null}}}`, "br.status", func(ctx context.Context, m *MessagingClient, o *TeamClient, p *ProjectClient) (any, error) {
		return wireData(o.SIPTrunks().Endpoint(ctx))
	}},
	{"ProjectClient.SIPTrunks.Endpoint", "GET", "/platform/sip/endpoint", "", "", `{"data":{"eu":{"status":"hosted","host":"sip.example","transports":[{"transport":"udp","port":5060,"srtp":"not_supported"}],"rtp":{"protocol":"udp","portMin":10000,"portMax":20000}},"br":{"status":"hosted","host":"sip-br.example","transports":[{"transport":"tls","port":5061,"srtp":"required"}],"rtp":{"protocol":"udp","portMin":30000,"portMax":30999}}}}`, "br.host", func(ctx context.Context, m *MessagingClient, o *TeamClient, p *ProjectClient) (any, error) {
		return wireData(p.SIPTrunks().Endpoint(ctx))
	}},
}

func TestSIPRegionalEndpoints(t *testing.T) {
	serve := func(body string) (*TeamClient, func()) {
		s := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			if r.Method != "GET" || r.URL.Path != "/platform/sip/endpoint" || r.URL.RawQuery != "" {
				t.Error("request", r.Method, r.URL)
			}
			w.Header().Set("Content-Type", "application/json")
			io.WriteString(w, body)
		}))
		team, err := NewTeamClient(teamConfig(s.URL))
		if err != nil {
			t.Fatal(err)
		}
		return team, s.Close
	}
	team, done := serve(`{"data":{"eu":{"status":"hosted","host":"sip.example","transports":[{"transport":"tls","port":5061,"srtp":"required"}],"rtp":{"protocol":"udp","portMin":10000,"portMax":20000}},"br":{"status":"sip_not_hosted","host":null,"transports":[],"rtp":null}}}`)
	got, err := team.SIPTrunks().Endpoint(context.Background())
	done()
	if err != nil {
		t.Fatal(err)
	}
	eu, br := got.Data.EU, got.Data.BR
	if eu.Status != "hosted" || eu.Host == nil || *eu.Host != "sip.example" || eu.RTP == nil || eu.RTP.PortMax != 20000 || len(eu.Transports) != 1 || eu.Transports[0].SRTP != "required" {
		t.Fatalf("eu %#v", eu)
	}
	if br.Status != "sip_not_hosted" || br.Host != nil || br.RTP != nil || len(br.Transports) != 0 {
		t.Fatalf("br %#v", br)
	}
	for name, body := range map[string]string{
		"missing br":      `{"data":{"eu":{"status":"sip_not_hosted","host":null,"transports":[],"rtp":null}}}`,
		"null eu":         `{"data":{"eu":null,"br":{"status":"sip_not_hosted","host":null,"transports":[],"rtp":null}}}`,
		"single endpoint": `{"data":{"status":"sip_not_hosted","host":null,"transports":[],"rtp":null}}`,
	} {
		t.Run(name, func(t *testing.T) {
			team, done := serve(body)
			defer done()
			_, err := team.SIPTrunks().Endpoint(context.Background())
			e, ok := err.(*Error)
			if !ok || e.Kind != ServerError || e.Code != "invalid_response" {
				t.Fatalf("%#v", err)
			}
		})
	}
}

func TestSIPProjectConfinement(t *testing.T) {
	for _, mismatch := range []bool{false, true} {
		t.Run(map[bool]string{false: "owned", true: "foreign"}[mismatch], func(t *testing.T) {
			requests := []string{}
			s := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
				requests = append(requests, r.Method)
				w.Header().Set("Content-Type", "application/json")
				if r.Method == "GET" {
					if r.Header.Get("Idempotency-Key") != "" {
						t.Error("write identity on ownership read")
					}
					id := "p"
					if mismatch {
						id = "other"
					}
					io.WriteString(w, `{"data":{"id":"t","projectId":"`+id+`","revision":1}}`)
					return
				}
				if r.Method != "PATCH" || r.Header.Get("Idempotency-Key") != "stable" {
					t.Error("mutation", r.Method, r.Header)
				}
				io.WriteString(w, `{"data":{"id":"t","projectId":"p","revision":2}}`)
			}))
			defer s.Close()
			team, _ := NewTeamClient(teamConfig(s.URL))
			project, _ := team.Project("p")
			v := false
			_, err := project.SIPTrunks().Update(context.Background(), "t", UpdateSIPTrunkRequest{Enabled: &v}, RequestOptions{IdempotencyKey: "stable"})
			if mismatch {
				e, ok := err.(*Error)
				if !ok || e.Kind != NotFoundError || strings.Join(requests, ",") != "GET" {
					t.Fatal(err, requests)
				}
			} else if err != nil || strings.Join(requests, ",") != "GET,PATCH" {
				t.Fatal(err, requests)
			}
		})
	}
	credentials := SIPTrunkCredentials{Password: "fixture-password"}
	if strings.Contains(credentials.String(), credentials.Password) {
		t.Fatal("credentials formatting")
	}
}
