package polymorfa

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
)

const fixtureUsernameKey = "AB12CD"

var keyedConversation = ConversationReference{Username: "example", UsernameKey: fixtureUsernameKey}

const keyedBody = `{"username":"example","usernameKey":"AB12CD"}`

var usernameFixtures = []operationFixture{
	{"MessagingClient.Profile.Get", "GET", "/messaging/s/profile", "", "", `{"success":true,"data":{"name":"Acme","status":"Open","username":"acme"}}`, "data.username", func(ctx context.Context, m *MessagingClient, o *TeamClient, p *ProjectClient) (any, error) {
		return wireData(m.Profile().Get(ctx, "s"))
	}},
	{"MessagingClient.Profile.GetUsername", "GET", "/messaging/s/profile/username", "", "", `{"success":true,"data":{"username":"acme","state":"ACTIVE","hasKey":true}}`, "data.hasKey", func(ctx context.Context, m *MessagingClient, o *TeamClient, p *ProjectClient) (any, error) {
		return wireData(m.Profile().GetUsername(ctx, "s"))
	}},
	{"MessagingClient.Profile.CheckUsername", "GET", "/messaging/s/profile/username/availability", "username=acme", "", `{"success":true,"data":{"available":false,"suggestions":["acme_shop"]}}`, "data.suggestions.0", func(ctx context.Context, m *MessagingClient, o *TeamClient, p *ProjectClient) (any, error) {
		return wireData(m.Profile().CheckUsername(ctx, "s", "acme"))
	}},
	{"MessagingClient.Profile.SetUsername", "PUT", "/messaging/s/profile/username", "", `{"username":"acme"}`, `{"success":true}`, "success", func(ctx context.Context, m *MessagingClient, o *TeamClient, p *ProjectClient) (any, error) {
		return wireData(m.Profile().SetUsername(ctx, "s", "acme"))
	}},
	{"MessagingClient.Profile.DeleteUsername", "DELETE", "/messaging/s/profile/username", "", "", `{"success":true}`, "success", func(ctx context.Context, m *MessagingClient, o *TeamClient, p *ProjectClient) (any, error) {
		return wireData(m.Profile().DeleteUsername(ctx, "s"))
	}},
	{"MessagingClient.Profile.SetUsernameKey", "PUT", "/messaging/s/profile/username/key", "", `{"key":"0042"}`, `{"success":true}`, "success", func(ctx context.Context, m *MessagingClient, o *TeamClient, p *ProjectClient) (any, error) {
		return wireData(m.Profile().SetUsernameKey(ctx, "s", "0042"))
	}},
	{"MessagingClient.Profile.DeleteUsernameKey", "DELETE", "/messaging/s/profile/username/key", "", "", `{"success":true}`, "success", func(ctx context.Context, m *MessagingClient, o *TeamClient, p *ProjectClient) (any, error) {
		return wireData(m.Profile().DeleteUsernameKey(ctx, "s"))
	}},
	{"MessagingClient.Identities.Resolve", "GET", "/messaging/s/identities/resolve", "username=example&usernameKey=AB12CD", "", `{"success":true,"data":{"id":"42","username":"example"}}`, "data.id", func(ctx context.Context, m *MessagingClient, o *TeamClient, p *ProjectClient) (any, error) {
		return wireData(m.Identities().Resolve(ctx, "s", IdentityParams{Username: "example", UsernameKey: fixtureUsernameKey}))
	}},
	{"MessagingClient.Messages.Send", "POST", "/messaging/s/messages/send", "", `{"conversation":{"username":"example"},"content":{"text":"Hello"}}`, `{"success":true,"data":{"id":"1"}}`, "data.id", func(ctx context.Context, m *MessagingClient, o *TeamClient, p *ProjectClient) (any, error) {
		text := "Hello"
		return wireData(m.Messages().Send(ctx, "s", SendMessageRequest{Conversation: ConversationReference{Username: "example"}, Content: MessageContent{Text: &text}}))
	}},
	{"MessagingClient.Messages.Send", "POST", "/messaging/s/messages/send", "", `{"conversation":` + keyedBody + `,"content":{"text":"Hello"}}`, `{"success":true,"data":{"id":"1"}}`, "data.id", func(ctx context.Context, m *MessagingClient, o *TeamClient, p *ProjectClient) (any, error) {
		text := "Hello"
		return wireData(m.Messages().Send(ctx, "s", SendMessageRequest{Conversation: keyedConversation, Content: MessageContent{Text: &text}}))
	}},
	{"MessagingClient.Messages.MarkSeen", "POST", "/messaging/s/messages/seen", "", `{"conversation":` + keyedBody + `,"id":"1"}`, `{"success":true,"data":{"status":"ok"}}`, "data.status", func(ctx context.Context, m *MessagingClient, o *TeamClient, p *ProjectClient) (any, error) {
		return wireData(m.Messages().MarkSeen(ctx, "s", SeenRequest{Conversation: keyedConversation, ID: "1"}))
	}},
	{"MessagingClient.Messages.SetTyping", "POST", "/messaging/s/messages/typing", "", `{"conversation":` + keyedBody + `,"state":"typing"}`, `{"success":true,"data":{"status":"ok"}}`, "data.status", func(ctx context.Context, m *MessagingClient, o *TeamClient, p *ProjectClient) (any, error) {
		return wireData(m.Messages().SetTyping(ctx, "s", TypingRequest{Conversation: keyedConversation, State: "typing"}))
	}},
	{"MessagingClient.Messages.React", "POST", "/messaging/s/messages/react", "", `{"conversation":` + keyedBody + `,"id":"1","reaction":"+"}`, `{"success":true,"data":{"id":"1"}}`, "data.id", func(ctx context.Context, m *MessagingClient, o *TeamClient, p *ProjectClient) (any, error) {
		return wireData(m.Messages().React(ctx, "s", ReactionRequest{Conversation: keyedConversation, ID: "1", Reaction: "+"}))
	}},
	{"MessagingClient.Messages.Star", "POST", "/messaging/s/messages/star", "", `{"conversation":` + keyedBody + `,"id":"1","star":true}`, `{"success":true,"data":{"status":"ok"}}`, "data.status", func(ctx context.Context, m *MessagingClient, o *TeamClient, p *ProjectClient) (any, error) {
		return wireData(m.Messages().Star(ctx, "s", StarRequest{Conversation: keyedConversation, ID: "1", Star: true}))
	}},
}

func usernameClient(t *testing.T, handler http.HandlerFunc) (*MessagingClient, *httptest.Server) {
	t.Helper()
	server := httptest.NewServer(handler)
	t.Cleanup(server.Close)
	none := 0
	config := teamConfig(server.URL)
	config.MaxNetworkRetries = &none
	client, err := NewMessagingClient(config)
	if err != nil {
		t.Fatal(err)
	}
	return client, server
}

func TestUsernameValidationMatchesTheAPI(t *testing.T) {
	client, _ := usernameClient(t, func(http.ResponseWriter, *http.Request) { t.Error("invalid request was sent") })
	ctx := context.Background()
	seen := func(c ConversationReference) error {
		_, err := client.Messages().MarkSeen(ctx, "s", SeenRequest{Conversation: c, ID: "1"})
		return err
	}
	fields := map[string]error{
		"conversation.usernameKey": seen(ConversationReference{ID: "42", UsernameKey: "1234"}),
		"conversation.username":    seen(ConversationReference{Username: "ab"}),
		"":                         seen(ConversationReference{}),
	}
	_, fields["username"] = client.Profile().SetUsername(ctx, "s", strings.Repeat("a", 36))
	_, fields["key"] = client.Profile().SetUsernameKey(ctx, "s", "ab12cd")
	_, fields["usernameKey"] = client.Identities().Resolve(ctx, "s", IdentityParams{Username: "example", UsernameKey: "ab12cd"})
	for field, err := range fields {
		var failure *Error
		if !errors.As(err, &failure) || failure.Kind != ValidationError || failure.Field != field {
			t.Errorf("%q: %v", field, err)
		}
		if err != nil && strings.Contains(fmt.Sprintf("%+v %#v", err, err), "ab12cd") {
			t.Errorf("%q: the error contains the key", field)
		}
	}
	for _, key := range []string{"12345", "AB12C", "AB12CD\n", "ab12cd"} {
		if seen(ConversationReference{Username: "example", UsernameKey: UsernameKey(key)}) == nil {
			t.Errorf("accepted %q", key)
		}
	}
	if err := validateConversation(ConversationReference{ID: "42", Username: "x"}); err != nil {
		t.Error("a username beside an ID is informational", err)
	}
}

func TestUsernameKeyIsNotPrinted(t *testing.T) {
	send := SendMessageRequest{Conversation: keyedConversation}
	params := IdentityParams{Username: "example", UsernameKey: fixtureUsernameKey}
	for _, value := range []any{UsernameKey(fixtureUsernameKey), send, &send, params, &params} {
		for _, format := range []string{"%v", "%+v", "%#v", "%s", "%q", "%x", "%X", "%d"} {
			printed := fmt.Sprintf(format, value)
			if strings.Contains(printed, fixtureUsernameKey) || strings.Contains(strings.ToLower(printed), "414231324344") {
				t.Errorf("%s of %T prints the key: %s", format, value, printed)
			}
		}
	}
	var out bytes.Buffer
	slog.New(slog.NewTextHandler(&out, nil)).Info("send", "request", send, "key", UsernameKey(fixtureUsernameKey))
	if strings.Contains(out.String(), fixtureUsernameKey) {
		t.Error("slog text output contains the key")
	}
	contact := fmt.Sprintf("%+v", Contact{ConversationReference: ConversationReference{ID: "42"}, Name: "Ana"})
	if !strings.Contains(contact, "Ana") {
		t.Error("redaction hid the contact", contact)
	}
}

func TestUsernameKeyIsNotInConnectionErrors(t *testing.T) {
	client, server := usernameClient(t, func(http.ResponseWriter, *http.Request) {})
	server.Close()
	_, err := client.Identities().Resolve(context.Background(), "s", IdentityParams{Username: "example", UsernameKey: fixtureUsernameKey})
	cause := errors.Unwrap(err)
	if cause == nil || strings.Contains(cause.Error(), fixtureUsernameKey) || !strings.Contains(cause.Error(), "username=example") {
		t.Fatal(cause)
	}
}

func TestUsernameErrorCodes(t *testing.T) {
	for code, expected := range map[string]struct {
		status int
		kind   ErrorKind
	}{
		"username_not_available":    {409, ConflictError},
		"username_change_limit":     {429, RateLimitError},
		"username_change_blocked":   {403, AuthorizationError},
		"username_not_found":        {404, NotFoundError},
		"username_key_required":     {400, ValidationError},
		"username_key_rate_limited": {429, RateLimitError},
	} {
		client, _ := usernameClient(t, func(w http.ResponseWriter, _ *http.Request) {
			w.Header().Set("Content-Type", "application/json")
			w.WriteHeader(expected.status)
			io.WriteString(w, `{"error":{"code":"`+code+`","message":"Readable message.","details":{"usernameKey":"AB12CD"}},"data":null}`)
		})
		_, err := client.Profile().SetUsername(context.Background(), "s", "acme")
		var failure *Error
		if !errors.As(err, &failure) || failure.Code != code || failure.Kind != expected.kind || !IsKnownErrorCode(code) {
			t.Errorf("%s: %v", code, err)
			continue
		}
		if bytes.Contains(failure.Details, []byte(fixtureUsernameKey)) {
			t.Errorf("%s: details contain the key", code)
		}
	}
}

func TestUsernameEventsKeepNull(t *testing.T) {
	removed := WebhookEvent{Event: "contact.username_updated", Payload: json.RawMessage(`{"id":"42","username":null}`)}
	payload, known, err := removed.TypedPayload()
	contact, ok := payload.(*ContactUsernameUpdatedPayload)
	if err != nil || !known || !ok || contact.ID != "42" || contact.Username != nil {
		t.Fatal(payload, known, err)
	}
	revoked := WebhookEvent{Event: "profile.username_updated", Payload: json.RawMessage(`{"username":null,"state":null,"hasKey":false,"revoked":true}`)}
	payload, known, err = revoked.TypedPayload()
	profile, ok := payload.(*ProfileUsernameUpdatedPayload)
	if err != nil || !known || !ok || !profile.Revoked || profile.Username != nil || profile.HasKey {
		t.Fatal(payload, known, err)
	}
}
