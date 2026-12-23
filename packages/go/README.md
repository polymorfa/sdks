# Polymorfa Go SDK

Use the Polymorfa API from a Go server: send and receive WhatsApp messages, link
Connections, run campaigns and handle calls.

Go 1.24.11 or newer is required.

```sh
go get github.com/polymorfa/sdks/packages/go@v0.1.0
```

The package name is `polymorfa`:

```go
import polymorfa "github.com/polymorfa/sdks/packages/go"
```

## Send a message

```go
package main

import (
	"context"
	"fmt"
	"log"
	"os"

	polymorfa "github.com/polymorfa/sdks/packages/go"
)

func main() {
	messaging, err := polymorfa.NewMessagingClient(polymorfa.Config{
		Credential: polymorfa.Credential{
			Kind:  polymorfa.TeamAPIKey,
			Value: os.Getenv("POLYMORFA_API_KEY"),
		},
	})
	if err != nil {
		log.Fatal(err)
	}

	text := "Your order has shipped."
	sent, err := messaging.Messages().Send(context.Background(), "support", polymorfa.SendMessageRequest{
		Conversation: polymorfa.ConversationReference{PhoneNumber: "+447700900123"},
		Content:      polymorfa.MessageContent{Text: &text},
	})
	if err != nil {
		log.Fatal(err)
	}
	fmt.Println(sent.Data.Data.ID, sent.Data.Data.Status)
}
```

`"support"` is the name or ID of your Connection. A successful send means
Polymorfa accepted the message. Delivery and read updates arrive as webhooks and
events.

## Clients and credentials

| Constructor | Use it for | Credential |
| --- | --- | --- |
| `NewMessagingClient` | Messages, Connections, contacts, groups, media, calls | Team API key, project token or client token |
| `NewTeamClient` | Projects, Customers, billing, members, campaigns, webhooks | Team API key |
| `NewProjectClient` | The same resources, limited to one project | Team API key or project token |
| `NewCallsClient` | Live call audio and video | Team API key, project token or client token |
| `NewTeamCallRetentionClient` | Call data retention | Team API key or project token |
| `NewBridgeClient` | Finding the regional Bridge socket for a project | Project token |
| `NewSystemClient` | Health and version checks | None |

`team.Project(id)` returns a project client that shares the team client's
configuration.

```go
team, err := polymorfa.NewTeamClient(polymorfa.Config{
	Credential: polymorfa.Credential{
		Kind:  polymorfa.TeamAPIKey,
		Value: os.Getenv("POLYMORFA_API_KEY"),
	},
})
if err != nil {
	return err
}
project, err := team.Project("project_123")
if err != nil {
	return err
}
events, err := project.Events().List(ctx, polymorfa.ListEventsParams{})
if err != nil {
	return err
}
fmt.Println(len(events.Items))
```

Keep API keys and project tokens on your server. Treat every credential as an
opaque string: pass the complete value, never parse it, and store it in a field
that holds at least 512 characters.

The SDK sends a credential only to the configured API hosts. It does not follow
API redirects. Plain HTTP is allowed only for a server on your own machine.

## Regions

Each Connection belongs to one region and answers only in that region. Set
`Region` to the region of the Connections you work with. The default is
`polymorfa.RegionEU`; `polymorfa.RegionBR` selects Brazil. Use one client per
region. This applies to team and project clients too: events, webhooks and
campaigns are read from the region you set.

```go
brazil, err := polymorfa.NewMessagingClient(polymorfa.Config{
	Credential: credential,
	Region:     polymorfa.RegionBR,
})
```

| Requests | Host |
| --- | --- |
| Projects, Customers, billing, usage, members, operations, QuickLinks | `https://eu.platform.polymorfa.com` |
| Everything else, for Connections in Europe | `https://eu.messaging.polymorfa.com` |
| Everything else, for Connections in Brazil | `https://br.messaging.polymorfa.com` |

The SDK selects the host for every method. A request to the wrong region returns
an error with status 421. The SDK does not resend it to another region.

To use a proxy or a local test server, set `BaseURL`. `PlatformBaseURL` and
`MessagingBaseURL` replace one host each and take precedence over `BaseURL`.

## Configuration and requests

```go
timeout := 10 * time.Second
retries := 3
messaging, err := polymorfa.NewMessagingClient(polymorfa.Config{
	Credential:        credential,
	Timeout:           &timeout,
	MaxNetworkRetries: &retries,
	HTTPClient:        &http.Client{Transport: http.DefaultTransport},
})
```

The default timeout is 30 seconds and the default retry count is 2. Every method
takes a `context.Context`. Cancelling it stops the request.

Pass `RequestOptions` as the last argument to change one request:

```go
account, err := messaging.Connections().Retrieve(ctx, "support", polymorfa.RequestOptions{
	Timeout: 5 * time.Second,
})
if err != nil {
	return err
}
fmt.Println(account.Data.Data.Status, account.Metadata.RequestID)
```

Methods return `Response[T]`. `Data` is the typed result. `Metadata` has the
status, request ID, API version, number of attempts and response headers. Many
responses wrap their result in an envelope, so you read `response.Data.Data`.

Optional request fields are pointers or empty values and are left out when
unset. A `*Nullable[T]` field has three states: `nil` leaves the value
unchanged, `&Nullable[T]{}` sends `null`, and `&Nullable[T]{Value: &v}` sets a
value.

### API version

Each method selects the API version it was built for. Leave `APIVersion` empty
unless Polymorfa support asks you to set it.

### Routes without a method

`Raw` sends an authenticated JSON request to any API path:

```go
raw, err := messaging.Raw(ctx, polymorfa.RawRequest{
	Method: "GET",
	Path:   "/platform/connections/support",
})
if err != nil {
	return err
}
fmt.Println(string(raw.Data))
```

For a route added after your SDK version, also set `Service` to
`polymorfa.ServicePlatform` or `polymorfa.ServiceMessaging`.

## Errors

Every SDK error is a `*polymorfa.Error`:

```go
_, err := messaging.Connections().Retrieve(ctx, "support")
var apiError *polymorfa.Error
if errors.As(err, &apiError) {
	switch apiError.Kind {
	case polymorfa.NotFoundError:
		fmt.Println("No such Connection.")
	case polymorfa.RateLimitError:
		fmt.Println("Slow down:", apiError.RateLimitReason)
	default:
		fmt.Println(apiError.Code, apiError.Message, apiError.RequestID)
	}
}
```

| Kind | Meaning |
| --- | --- |
| `ConfigurationError` | The client configuration is invalid. Nothing was sent. |
| `ValidationError` | A request value is invalid, or the API rejected it. `Field` names it when known. |
| `AuthenticationError` | The credential is missing, invalid or revoked. |
| `AuthorizationError` | The credential lacks the scope or feature access. |
| `PaymentRequiredError` | The team needs more credit. |
| `NotFoundError` | The resource does not exist or is not visible to this credential. |
| `ConflictError` | The state changed. Read the resource again, then decide. |
| `RateLimitError` | Too many requests. |
| `ServerError` | The API failed. |
| `ConnectionError`, `TimeoutError` | No complete response arrived. |
| `CancelledError` | Your context was cancelled. |

Branch on `Code` for a specific case. `KnownErrorCodes()` lists the codes known
to this version. The API can add codes, so keep a default branch. Include
`RequestID` when you contact support.

A feature your team cannot use yet returns an `AuthorizationError`, often with
code `feature_unavailable`. Installing the SDK does not enroll a team in a beta.

## Retries, idempotency and uncertain outcomes

Reads are retried after network failures and retryable status codes. Writes are
retried only with an idempotency key. The SDK waits between attempts and follows
`Retry-After`.

`Messages().Send` creates a key for each call, so its own retries cannot send a
message twice. If your program can run the same job again, supply your own key
and reuse it:

```go
text := "Your order has shipped."
_, err := messaging.Messages().Send(ctx, "support", polymorfa.SendMessageRequest{
	Conversation: polymorfa.ConversationReference{PhoneNumber: "+447700900123"},
	Content:      polymorfa.MessageContent{Text: &text},
}, polymorfa.RequestOptions{IdempotencyKey: "order-1842-shipped"})
```

A timeout or connection error on a write does not tell you whether it took
effect. Retry with the same idempotency key, or read the resource first. Do not
send the write again with a new key.

Some changes finish later. Their response has an operation ID, which you can
wait for:

```go
operation, err := project.Operations().Wait(ctx, operationID, polymorfa.RetrieveOperationParams{}, time.Minute)
if err != nil {
	return err
}
fmt.Println(operation.Data.Status)
```

`Wait` returns the latest state when the time runs out, so check `Status`.

## Pagination

Cursor lists return the first page. `All` loads later pages as you read:

```go
page, err := project.Events().List(ctx, polymorfa.ListEventsParams{
	ListParams: polymorfa.ListParams{Limit: 100},
})
if err != nil {
	return err
}
for event, err := range page.All(ctx) {
	if err != nil {
		return err
	}
	fmt.Println(event.ID)
}
```

Use `page.NextPage(ctx)` to load one page at a time. `PaginateRaw` does the same
for a `Raw` request with your own decoder.

## Connections

List Connections, read one, and request a QR code to link a phone:

```go
connections, err := team.Connections().List(ctx, projectID)
if err != nil {
	return err
}
for _, item := range connections.Data.Data {
	fmt.Println(item.ConnectionID, item.Status)
}
qr, err := messaging.Connections().QR(ctx, "support")
if err != nil {
	return err
}
_ = qr.Data.Data
```

`RequestPairingCode` links with a code instead of a QR code. `Start`, `Stop`,
`Restart`, `Logout` and `Delete` manage the Connection.

### QuickLinks

A QuickLink is a page where someone links their own WhatsApp number:

```go
link, err := messaging.QuickLinks().Create(ctx, polymorfa.CreateQuickLinkRequest{
	Connection: "customer-42",
	ProjectID:  projectID,
	Region:     polymorfa.QuickLinkRegionAuto,
})
if err != nil {
	return err
}
fmt.Println(link.Data.Data.URL)
```

`Region` chooses where the new Connection is stored. `QuickLinkRegionAuto` picks
the closest eligible region when the person opens the link. Leave it empty to
use the default of the Customer, project or team. Read the result with
`QuickLinks().Retrieve`.

## Messages

Set exactly one field of `MessageContent`:

```go
quality := "hd"
_, err := messaging.Messages().Send(ctx, "support", polymorfa.SendMessageRequest{
	Conversation: polymorfa.ConversationReference{PhoneNumber: "+447700900123"},
	Content: polymorfa.MessageContent{Image: &polymorfa.MediaContent{
		URL:     "https://example.com/menu.jpg",
		Caption: "This week's menu",
		Quality: quality,
	}},
})
if err != nil {
	return err
}
_, err = messaging.Messages().Send(ctx, "support", polymorfa.SendMessageRequest{
	Transport:    polymorfa.TransportOfficialAPI,
	Conversation: polymorfa.ConversationReference{PhoneNumber: "+447700900123"},
	Content: polymorfa.MessageContent{Template: &polymorfa.TemplateContent{
		Name:     "order_update",
		Language: "en",
	}},
})
```

Other fields send video, files, voice notes, stickers, sticker packs, polls,
locations, contacts, buttons, lists, carousels, products and Flows. Support
depends on the Connection type; the API returns an error when a Connection
cannot send a kind of message. A conversation can be a phone number, a chat ID,
a business-scoped user ID or a username.

`Chats()` lists conversations, edits and deletes messages, and reads history.
Message history needs hosted message storage on the Connection.

### Usernames

```go
text := "Hello"
_, err := messaging.Messages().Send(ctx, "support", polymorfa.SendMessageRequest{
	Conversation: polymorfa.ConversationReference{Username: "example", UsernameKey: "AB12CD"},
	Content:      polymorfa.MessageContent{Text: &text},
})
```

`Username` works on Linked Devices Connections with usernames turned on. Send
`UsernameKey` only when the person protects their username with a key: 4 digits,
or 6 uppercase letters and digits. A username can move to another person, so
store the `id` from the response and use it for later messages.

Manage the Connection's own username through `Profile()`:

```go
check, err := messaging.Profile().CheckUsername(ctx, "support", "acme")
if err != nil {
	return err
}
if check.Data.Data.Available {
	if _, err := messaging.Profile().SetUsername(ctx, "support", "acme"); err != nil {
		return err
	}
}
_, err = messaging.Profile().SetUsernameKey(ctx, "support", "0042")
```

`GetUsername` reads the username and whether it has a key. `DeleteUsernameKey`
removes the key. `DeleteUsername` removes both.

`Identities().Resolve` finds the ID behind a username. A missing key returns
`username_key_required`, and too many wrong keys return
`username_key_rate_limited`. Stop trying when you see that code.

A username key works like a password. `UsernameKey` prints as redacted. Do not
log it or put it in an error report. The API never returns it, so store the key
you set.

## Receive webhooks

`WebhookHandler` checks the signature before it calls your function:

```go
handler := polymorfa.WebhookHandler(secret, 1<<20, func(r *http.Request, event polymorfa.WebhookEvent) error {
	payload, known, err := event.TypedPayload()
	if err != nil {
		return err
	}
	if !known {
		return nil
	}
	switch message := payload.(type) {
	case *polymorfa.LinkedDeviceMessagePayload:
		fmt.Println(event.ID, message.ID, message.Text)
	case *polymorfa.CloudMessagePayload:
		fmt.Println(event.ID, message.ID)
	}
	return nil
})
http.Handle("POST /webhooks/polymorfa", handler)
```

The second argument limits the body size in bytes. Returning an error makes the
handler answer with a failure, so Polymorfa delivers the event again. A delivery
can arrive more than once. Store `event.ID` and skip events you already handled.

With another framework, read the raw body and call `ConstructWebhookEvent` with
the `X-Webhook-Signature` header. Verify the exact bytes you received; parsing
and re-encoding the JSON changes them. If the endpoint uses batching, call
`ConstructWebhookDelivery`, which returns one event or a batch.

`message.received` has the type `LinkedDeviceMessagePayload` on a linked-device
Connection and `CloudMessagePayload` on the Official API.

New event names and payload fields can appear at any time. `TypedPayload`
returns `known == false` for an event this version does not model, and
`event.Payload` keeps the original JSON.

Create an endpoint with the API:

```go
endpoint, err := project.Webhooks().Create(ctx, polymorfa.CreateWebhookRequest{
	URL:        "https://example.com/webhooks/polymorfa",
	EventTypes: []string{"message.received", "message.ack"},
})
if err != nil {
	return err
}
if endpoint.Data.SecretAvailable {
	saveSecret(*endpoint.Data.Secret)
}
```

Store the signing secret from this response. It is not shown again. If you lose
it, rotate it with `Webhooks().RotateSecret`.

### Event streams

Event streams are a beta. Your team must be enrolled, and the credential needs
the `events:listen` scope. A stream delivers events without a public URL:

```go
stream, err := project.Events().Stream(polymorfa.EventStreamParams{
	Types: []string{"message.received"},
	Since: savedCursor,
	OnGap: func(gap polymorfa.EventStreamGap) {
		fmt.Println("missed events:", gap.MissedEvents)
	},
})
if err != nil {
	return err
}
for item, err := range stream.Items(ctx) {
	if err != nil {
		return err
	}
	handle(item)
	saveCursor(stream.Cursor())
}
```

The stream reconnects and continues from the last event you received. Save the
cursor to continue after a restart. Read a stream from one goroutine.

## Media

Download a file from a received message:

```go
file, err := messaging.Media().DownloadToFile(ctx, mediaID, "invoice.pdf", polymorfa.MediaFileOptions{
	MaxBytes: 25 << 20,
})
if err != nil {
	return err
}
_ = file
```

The file appears only after the whole download succeeds. An existing file is
replaced unless `Overwrite` points to `false`. `DownloadStream` returns a reader
instead; close its `Body`.

To send a file, give `MediaContent` a `URL` or `Base64` value. You can also
encrypt the file on your server and upload only the encrypted bytes:

```go
uploaded, err := messaging.WhatsAppMedia().UploadBytes(ctx, "support", pdf, polymorfa.UploadWhatsAppMediaOptions{
	EncryptMediaOptions: polymorfa.EncryptMediaOptions{
		MediaType: polymorfa.UploadDocument,
		MimeType:  "application/pdf",
	},
})
if err != nil {
	return err
}
descriptor, err := polymorfa.ToWhatsAppMediaSendDescriptor(uploaded)
if err != nil {
	return err
}
_, err = messaging.Messages().Send(ctx, "support", polymorfa.SendMessageRequest{
	Conversation: polymorfa.ConversationReference{PhoneNumber: "+447700900123"},
	Content: polymorfa.MessageContent{File: &polymorfa.MediaContent{
		Descriptor: &descriptor,
		Filename:   "invoice.pdf",
	}},
})
```

A normal send includes the media key, so Polymorfa can read the file while it
sends the message. Keep descriptors and media keys out of your logs.

Use `Upload` for large files. It takes a function that opens the source, and
opens it more than once, so it must return the same bytes each time.
`NewS3MediaStore` uploads from and archives to an S3-compatible bucket.

## Calls

Calls need a Connection with calling turned on. `Follow` keeps a live session
and reports incoming calls:

```go
calls, err := polymorfa.NewCallsClient(polymorfa.CallsClientConfig{
	Config:      polymorfa.Config{Credential: credential},
	Connection:  "support",
	Participant: "voice-agent",
})
if err != nil {
	return err
}
session, err := calls.Follow(ctx, polymorfa.CallsFollowOptions{})
if err != nil {
	return err
}
defer session.Close(context.Background())

for {
	select {
	case <-session.Done():
		return nil
	case event := <-session.Events():
		if event.Type == "incoming" && event.Call != nil {
			go answer(ctx, event.Call)
		}
	}
}
```

Answer the call, then read and write 16-bit PCM audio:

```go
func answer(ctx context.Context, call *polymorfa.Call) {
	if err := call.Answer(ctx, polymorfa.AcceptCallRequest{}); err != nil {
		return
	}
	for {
		select {
		case <-call.Done():
			return
		case event := <-call.Events():
			if event.Type == "audio" {
				_ = call.WriteAudio(ctx, event.Audio) // Echo the caller.
			}
		}
	}
}
```

Always select on `Done()`. The event channels stay open after a session or call
ends. `session.Place` starts a call. The session reconnects after a network
failure.

`messaging.VoIP()` has the same call actions as single HTTP requests, plus call
settings, call links and permission checks. On a Connection that uses the
Official API, check that the person allowed calls before you place one:

```go
check, err := messaging.VoIP().Check(ctx, polymorfa.CheckCallRequest{
	Connection: "support",
	To:         "+447700900123",
})
if err != nil {
	return err
}
if !check.Data.Data.Allowed {
	fmt.Println("This call is not allowed.")
}
```

`messaging.ConnectionCalls()` lists a Connection's calls and rejects an incoming
one. `team.Calls()` lists, exports and summarizes call records.

## Testing

Test Connections simulate a phone or the Official API, so you can test without a
WhatsApp account. Every method takes the project ID. A real Connection returns
`NotFoundError`.

```go
testing := messaging.Testing()
_, err := testing.TriggerEvent(ctx, projectID, "test-support", polymorfa.TriggerTestEventRequest{
	Event: "message.received",
})
if err != nil {
	return err
}
_, err = testing.SendCloudInbound(ctx, projectID, "test-cloud", polymorfa.TestingCloudInboundRequest{
	From:    "+447700900123",
	Message: polymorfa.TestingCloudTextMessage{Type: "text", Text: "Is my order ready?"},
})
if err != nil {
	return err
}
messages, err := testing.ListCloudMessages(ctx, projectID, "test-cloud", polymorfa.TestingCloudMessagesParams{})
if err != nil {
	return err
}
fmt.Println(len(messages.Data.Data))
```

`ListEventFixtures` lists the events you can trigger. `GetPhone` and
`SendPhoneMessage` use the simulated phone. `SetCloudOutboundStatus` and
`CreateCloudDeliveryOverride` simulate delivery updates and failed sends.

For unit tests, point `BaseURL` at an `httptest` server.

## Resource examples

### Contacts and groups

```go
found, err := messaging.Contacts().Check(ctx, "support", []string{"+447700900123"})
if err != nil {
	return err
}
fmt.Println(len(found.Data.Data))

group, err := messaging.Groups().Create(ctx, "support", polymorfa.CreateGroupRequest{
	Name:         "Delivery team",
	Participants: []string{"+447700900123"},
})
if err != nil {
	return err
}
fmt.Println(group.Data.Data.ID)
```

### Stickers

`Stickers()` manages the recent and favorite stickers of a linked-device
Connection. `List` needs hosted message storage.

```go
stickers, err := messaging.Stickers().List(ctx, "support", polymorfa.ListStickersParams{})
```

### Customers

A Customer represents one of your own customers and their Connections:

```go
customer, err := team.Customers().Create(ctx, polymorfa.CreateCustomerRequest{
	ProjectID:          projectID,
	Name:               &polymorfa.Nullable[string]{Value: &name},
	ExternalCustomerID: &polymorfa.Nullable[string]{Value: &yourID},
})
if err != nil {
	return err
}
link, err := team.Customers().CreatePairingLink(ctx, customer.Data.Data.ID, polymorfa.CreateCustomerPairingLinkRequest{
	ProjectID: projectID,
})
```

### Campaigns

Create a campaign from a template, then launch it. These methods take the
project slug:

```go
campaign, err := messaging.Campaigns().Create(ctx, projectSlug, polymorfa.CreateCampaignRequest{
	Name:       "August offer",
	TemplateID: templateID,
	Recipients: []polymorfa.CampaignRecipientInput{{Phone: "+447700900123"}},
})
if err != nil {
	return err
}
_, err = messaging.Campaigns().Launch(ctx, projectSlug, campaign.Data.Data.ID, polymorfa.LaunchCampaignRequest{})
```

`TestSend` sends real messages to the numbers you name. A/B tests, weighted
variations, follow-ups, conversions, frequency caps, audience segments and drip
sequences are betas and need team enrollment.

### Client tokens

A client token lets a browser or app use one Connection without your API key.
Set the rules once, then mint a short-lived token for each signed-in user:

```go
_, err := messaging.ClientTokens().UpdateRules(ctx, "support", polymorfa.SetClientRulesRequest{
	Enabled:       true,
	RecipientMode: "conversation",
})
if err != nil {
	return err
}
ttl := 900
token, err := messaging.ClientTokens().Mint(ctx, polymorfa.MintClientTokenRequest{
	EphemeralID: userID,
	Connection:  "support",
	TTLSeconds:  &ttl,
})
```

`UpdateRules` replaces all rules. Leaving `Enabled` false turns client tokens
off. Tokens limited to a Customer are a beta and need team enrollment.

### Billing and usage

```go
balance, err := team.Billing().Retrieve(ctx)
if err != nil {
	return err
}
usage, err := team.Billing().Usage(ctx)
```

### Feature terms

Some features need your team to accept terms first. `FeatureTerms().List` shows
the terms and whether they are accepted; `Accept` records acceptance. Accepting
does not turn the feature on.

```go
terms, err := team.FeatureTerms().List(ctx, polymorfa.ListFeatureTermsParams{})
```

### Passkeys

`messaging.Passkeys()` handles passkey checks during linking. Your app must
collect the assertion and confirm it. These methods need access to passkey
linking.

### SIP trunks

Each region has its own SIP address. Use the one for the Connection's region:

```go
endpoints, err := team.SIPTrunks().Endpoint(ctx)
if err != nil {
	return err
}
if eu := endpoints.Data.EU; eu.Status == "hosted" {
	fmt.Println(*eu.Host, eu.Transports)
}
```

Other resources follow the same pattern, including labels, channels, privacy,
presence, profiles, templates, Functions, request logs, audit logs, BanSafe and
voice audio.
[Browse every type and method](https://pkg.go.dev/github.com/polymorfa/sdks/packages/go).

## Store chats in your own database

The `storage` package writes events and message history to a database you run:

```go
adapter, err := storage.NewSQLAdapter(ctx, db, storage.PostgreSQL, storage.SQLOptions{})
if err != nil {
	return err
}
engine, err := storage.NewEngine(adapter, storage.EngineOptions{})
if err != nil {
	return err
}
_, err = engine.ApplyEvent(ctx, event, storage.ApplyEventOptions{})
```

Import it from `github.com/polymorfa/sdks/packages/go/storage`. It supports
PostgreSQL, MySQL, SQLite, libSQL, Cloudflare D1, MongoDB, DynamoDB, Firestore
and Cosmos DB, and includes schemas for GORM and Supabase. You pass your own
database client. `NewMemoryAdapter` is for tests. `SyncToStorage` follows an
event stream and saves its position after each event.

## Examples

Runnable programs are in
[`examples/go`](https://github.com/polymorfa/sdks/tree/main/examples/go): send a
message, receive webhooks, answer calls, and host the browser components.

## Support

Read the [documentation](https://docs.polymorfa.com), or
[open an issue](https://github.com/polymorfa/sdks/issues). Never include a
credential in an issue.
