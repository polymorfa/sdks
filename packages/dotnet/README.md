# Polymorfa .NET SDK

Use the Polymorfa API from a .NET server: send and receive WhatsApp messages,
link Connections, run campaigns and handle calls.

.NET 8 or newer is required.

```sh
dotnet add package Polymorfa.Sdk
```

## Send a message

```csharp
using Polymorfa.Sdk;

using var messaging = new MessagingClient(
    Credential.TeamApiKey(Environment.GetEnvironmentVariable("POLYMORFA_API_KEY")!));

var sent = await messaging.Messages.SendAsync("support", new SendMessageRequest(
    new ConversationReference(PhoneNumber: "+447700900123"),
    new TextContent("Your order has shipped.")));

Console.WriteLine($"{sent.Data.Data.Id} {sent.Data.Data.Status}");
```

`"support"` is the name or ID of your Connection. A successful send means
Polymorfa accepted the message. Delivery and read updates arrive as webhooks and
events.

## Clients and credentials

| Client | Use it for | Credential |
| --- | --- | --- |
| `MessagingClient` | Messages, Connections, contacts, groups, media, calls | Team API key, project token or client token |
| `TeamClient` | Projects, Customers, billing, members, campaigns, webhooks | Team API key |
| `ProjectClient` | The same resources, limited to one project | Team API key or project token |
| `CallsClient` | Live call audio and video | Team API key, project token or client token |
| `TeamCallRetentionClient` | Call data retention | Team API key or project token |
| `BridgeClient` | Finding the regional Bridge socket for a project | Project token |
| `SystemClient` | Health and version checks | None |

`team.Project(id)` returns a project client that shares the team client's
configuration and connection.

```csharp
using var team = new TeamClient(Credential.TeamApiKey(apiKey));
using var project = team.Project("project_123");
var events = await project.Events.ListAsync();
Console.WriteLine(events.Items.Count);
```

Create one client per credential and region, and share it. Clients are safe to
use from several threads. Dispose a client when your application stops.

Keep API keys and project tokens on your server. Treat every credential as an
opaque string: pass the complete value, never parse it, and store it in a field
that holds at least 512 characters.

The SDK sends a credential only to the configured API hosts. It does not follow
API redirects. Plain HTTP is allowed only for a server on your own machine.

## Regions

Each Connection belongs to one region and answers only in that region. Set
`Region` to the region of the Connections you work with. The default is
`MessagingRegions.Eu`; `MessagingRegions.Br` selects Brazil. Use one client per
region. This applies to team and project clients too: events, webhooks and
campaigns are read from the region you set.

```csharp
using var brazil = new MessagingClient(
    Credential.TeamApiKey(apiKey),
    new ClientOptions { Region = MessagingRegions.Br });
```

| Requests | Host |
| --- | --- |
| Projects, Customers, billing, usage, members, operations, QuickLinks | `https://eu.platform.polymorfa.com` |
| Everything else, for Connections in Europe | `https://eu.messaging.polymorfa.com` |
| Everything else, for Connections in Brazil | `https://br.messaging.polymorfa.com` |

The SDK selects the host for every method. A request to the wrong region throws
an error with status 421. The SDK does not resend it to another region.

To use a proxy or a local test server, set `BaseUrl`. `PlatformBaseUrl` and
`MessagingBaseUrl` replace one host each and take precedence over `BaseUrl`.

## Configuration and requests

```csharp
using var configured = new MessagingClient(
    Credential.TeamApiKey(apiKey),
    new ClientOptions
    {
        Timeout = TimeSpan.FromSeconds(10),
        MaxNetworkRetries = 3,
        Proxy = new System.Net.WebProxy("http://proxy.internal:8080"),
    });
```

The default timeout is 30 seconds and the default retry count is 2. Set
`TransportHandler` to supply your own `HttpMessageHandler`. Turn off redirects on
it.

Pass `RequestOptions` as the last argument to change one request or to cancel it:

```csharp
var account = await messaging.Connections.RetrieveAsync("support", new RequestOptions
{
    Timeout = TimeSpan.FromSeconds(5),
    CancellationToken = cancellationToken,
});
Console.WriteLine($"{account.Data.Data.Status} {account.Metadata.RequestId}");
```

Methods return `ApiResponse<T>`. `Data` is the typed result. `Metadata` has the
status, request ID, API version, number of attempts and response headers. Many
responses wrap their result in an envelope, so you read `response.Data.Data`.

Optional request values are `null` by default and are left out of the request. A
`PatchValue<T>` property has three states: unset leaves the value unchanged,
`PatchValue<T>.Set(null)` sends `null`, and any other value replaces it.

Values that the API can extend, such as `CallStatus`, are small types with named
members, not C# enums. Compare them with those members. A value that is newer
than your SDK version keeps its text in `Value`, so add a default branch.

### API version

Each method selects the API version it was built for. Leave `ApiVersion` unset
unless Polymorfa support asks you to set it.

### Routes without a method

`RawAsync` sends an authenticated JSON request to any API path:

```csharp
var raw = await messaging.RawAsync<JsonElement>(HttpMethod.Get, "/messaging/support/chats");
Console.WriteLine(raw.Data.GetRawText());
```

For a route added after your SDK version, also set `service` to
`ApiService.Platform` or `ApiService.Messaging`.

## Errors

Every SDK error is a `PolymorfaException`:

```csharp
try
{
    await messaging.Connections.RetrieveAsync("support");
}
catch (PolymorfaNotFoundException)
{
    Console.WriteLine("No such Connection.");
}
catch (PolymorfaRateLimitException error)
{
    Console.WriteLine($"Slow down: {error.RateLimitReason}");
}
catch (PolymorfaException error)
{
    Console.WriteLine($"{error.Code} {error.Message} {error.RequestId}");
}
```

| Exception | Meaning |
| --- | --- |
| `PolymorfaConfigurationException` | The client configuration or a request is invalid. Nothing was sent. |
| `PolymorfaValidationException` | A request value is invalid, or the API rejected it. `Param` names it when known. |
| `PolymorfaAuthenticationException` | The credential is missing, invalid or revoked. |
| `PolymorfaAuthorizationException` | The credential lacks the scope or feature access. |
| `PolymorfaPaymentRequiredException` | The team needs more credit. |
| `PolymorfaNotFoundException` | The resource does not exist or is not visible to this credential. |
| `PolymorfaConflictException` | The state changed. Read the resource again, then decide. |
| `PolymorfaRateLimitException` | Too many requests. |
| `PolymorfaServerException` | The API failed or sent an incomplete response. |
| `PolymorfaConnectionException`, `PolymorfaTimeoutException` | No complete response arrived. |
| `PolymorfaCancelledException` | Your cancellation token was cancelled. |

Branch on `Code` for a specific case. `PolymorfaErrorCodes.Known` lists the codes
known to this version. The API can add codes, so keep a default branch. Include
`RequestId` when you contact support.

A feature your team cannot use yet throws a `PolymorfaAuthorizationException`,
often with code `feature_unavailable`. Installing the SDK does not enroll a team
in a beta.

## Retries, idempotency and uncertain outcomes

Reads are retried after network failures and retryable status codes. Writes are
retried only with an idempotency key. The SDK waits between attempts and follows
`Retry-After`.

`Messages.SendAsync` creates a key for each call, so its own retries cannot send
a message twice. If your program can run the same job again, supply your own key
and reuse it:

```csharp
await messaging.Messages.SendAsync("support", new SendMessageRequest(
    new ConversationReference(PhoneNumber: "+447700900123"),
    new TextContent("Your order has shipped.")),
    new RequestOptions { IdempotencyKey = "order-1842-shipped" });
```

A timeout or connection error on a write does not tell you whether it took
effect. Retry with the same idempotency key, or read the resource first. Do not
send the write again with a new key.

Some changes finish later. Their response has an operation ID, which you can
wait for:

```csharp
var operation = await project.Operations.WaitAsync(operationId, new WaitForOperationOptions
{
    MaximumWait = TimeSpan.FromMinutes(1),
});
Console.WriteLine(operation.Data.Status);
```

`WaitAsync` returns the latest state when the time runs out, so check `Status`.

## Pagination

Cursor lists return the first page. `await foreach` loads later pages as you
read:

```csharp
var page = await project.Events.ListAsync(new ListEventsParameters(Limit: 100));
await foreach (var item in page)
{
    Console.WriteLine(item.Id);
}
```

Use `page.NextPageAsync()` to load one page at a time. `PaginateRawAsync` does
the same for a raw request with your own decoder.

## Connections

List Connections, read one, and request a QR code to link a phone:

```csharp
var connections = await team.Connections.ListAsync(new ListPlatformConnectionsParameters(projectId));
foreach (var item in connections.Data.Data)
{
    Console.WriteLine($"{item.ConnectionId} {item.Status}");
}
var qr = await messaging.Connections.QrAsync("support");
```

`RequestPairingCodeAsync` links with a code instead of a QR code. `StartAsync`,
`StopAsync`, `RestartAsync`, `LogoutAsync` and `DeleteAsync` manage the
Connection.

### QuickLinks

A QuickLink is a page where someone links their own WhatsApp number:

```csharp
var link = await messaging.QuickLinks.CreateAsync(new CreateQuickLinkRequest(
    ProjectId: projectId,
    ExternalId: "customer-42")
{
    Region = "auto",
});
Console.WriteLine(link.Data.Data.Url);
```

`Region` chooses where the new Connection is stored: `"eu"`, `"br"` or `"auto"`.
With `"auto"`, the link picks the closest eligible region when the person opens
it. Leave it unset to use the default of the Customer, project or team. Read the
result with `QuickLinks.RetrieveAsync`.

## Messages

The type of `Content` selects the kind of message:

```csharp
await messaging.Messages.SendAsync("support", new SendMessageRequest(
    new ConversationReference(PhoneNumber: "+447700900123"),
    new ImageContent(new ImageMediaContent(
        Url: "https://example.com/menu.jpg",
        Caption: "This week's menu",
        Quality: "hd"))));

await messaging.Messages.SendAsync("support", new SendMessageRequest(
    new ConversationReference(PhoneNumber: "+447700900123"),
    new TemplateContent(new MessageTemplateSend("order_update", "en")),
    Transport: "official_api"));
```

Other content types send video, files, voice notes, stickers, sticker packs,
polls, locations, contacts, buttons, lists, carousels, products and Flows.
Support depends on the Connection type; the API returns an error when a
Connection cannot send a kind of message. A conversation can be a phone number, a
chat ID, a business-scoped user ID or a username.

`Chats` lists conversations, edits and deletes messages, and reads history.
Message history needs hosted message storage on the Connection.

### Usernames

```csharp
await messaging.Messages.SendAsync("support", new SendMessageRequest(
    new ConversationReference(Username: "example", UsernameKey: "AB12CD"),
    new TextContent("Hello")));
```

`Username` works on Linked Devices Connections with usernames turned on. Send
`UsernameKey` only when the person protects their username with a key: 4 digits,
or 6 uppercase letters and digits. A username can move to another person, so
store the `id` from the response and use it for later messages.

Manage the Connection's own username through `Profile`:

```csharp
var check = await messaging.Profile.CheckUsernameAsync("support", "acme");
if (check.Data.Data.Available)
    await messaging.Profile.SetUsernameAsync("support", new("acme"));
await messaging.Profile.SetUsernameKeyAsync("support", new("0042"));
var own = await messaging.Profile.GetUsernameAsync("support");
Console.WriteLine($"{own.Data.Data.Username} {own.Data.Data.HasKey}");
```

`DeleteUsernameKeyAsync` removes the key. `DeleteUsernameAsync` removes both.

`Identities.ResolveAsync` finds the ID behind a username. A missing key returns
`username_key_required`, and too many wrong keys return
`username_key_rate_limited`. Stop trying when you see that code.

A username key works like a password. `ToString` hides it. Do not log it or put
it in an error report. The API never returns it, so store the key you set.

## Receive webhooks

Verify the signature against the raw request body, then match the event type.
This is an ASP.NET Core endpoint:

```csharp
app.MapPost("/webhooks/polymorfa", async (HttpRequest request) =>
{
    using var body = new MemoryStream();
    await request.Body.CopyToAsync(body);
    WebhookEvent webhook;
    try
    {
        webhook = Webhooks.ConstructEvent(
            body.ToArray(), request.Headers["X-Webhook-Signature"].ToString(), secret);
    }
    catch (WebhookSignatureException)
    {
        return Results.Unauthorized();
    }
    switch (webhook)
    {
        case TypedWebhookEvent<LinkedDeviceMessagePayload> message:
            Console.WriteLine($"{webhook.Envelope.Id} {message.Payload.Id} {message.Payload.Text}");
            break;
        case TypedWebhookEvent<CloudMessagePayload> message:
            Console.WriteLine($"{webhook.Envelope.Id} {message.Payload.Id}");
            break;
    }
    return Results.NoContent();
});
```

Set a request size limit on the endpoint. A response other than 2xx makes
Polymorfa deliver the event again. A delivery can arrive more than once. Store
`Envelope.Id` and skip events you already handled.

Verify the exact bytes you received; parsing and re-encoding the JSON changes
them. If the endpoint uses batching, call `Webhooks.ConstructDelivery`, which
returns one event or a batch.

`message.received` has the type `LinkedDeviceMessagePayload` on a linked-device
Connection and `CloudMessagePayload` on the Official API.

New event names and payload fields can appear at any time. An event this version
does not model is an `UnknownWebhookEvent`, and `Envelope.Payload` keeps the
original JSON.

Create an endpoint with the API:

```csharp
var endpoint = await project.Webhooks.CreateAsync(new CreatePlatformWebhookInput(
    "https://example.com/webhooks/polymorfa",
    ["message.received", "message.ack"]));
if (endpoint.Data.Secret is { } signingSecret)
{
    SaveSecret(signingSecret);
}
```

Store the signing secret from this response. It is not shown again. If you lose
it, rotate it with `Webhooks.RotateSecretAsync`.

### Event streams

Event streams are a beta. Your team must be enrolled, and the credential needs
the `events:listen` scope. A stream delivers events without a public URL:

```csharp
var stream = project.Events.Stream(new EventStreamOptions
{
    Types = ["message.received"],
    Since = savedCursor,
    OnGap = gap => Console.WriteLine($"Missed events: {gap.MissedEvents}"),
    CancellationToken = cancellationToken,
});
await foreach (var item in stream)
{
    Handle(item.Event);
    SaveCursor(item.Cursor);
}
```

The stream reconnects and continues from the last event you received. Save the
cursor to continue after a restart.

## Media

Download a file from a received message:

```csharp
var file = await messaging.Media.DownloadToFileAsync(
    mediaId, "invoice.pdf", maxBytes: 25 * 1024 * 1024);
```

The file appears only after the whole download succeeds. An existing file is kept
unless you set `overwrite`. `DownloadStreamAsync` returns a stream instead;
dispose it when you finish.

To send a file, give the content a `Url` or `Base64` value. You can also encrypt
the file on your server and upload only the encrypted bytes:

```csharp
var prepared = await WhatsAppMedia.PrepareUploadAsync(
    pdf,
    new WhatsAppMediaEncryptionOptions(WhatsAppUploadMediaType.Document)
    {
        Mimetype = "application/pdf",
    });
var uploaded = await messaging.WhatsAppMedia.UploadRelayAsync("support", prepared);
var descriptor = WhatsAppMedia.ToSendDescriptor(uploaded.Info, uploaded.Location);
await messaging.Messages.SendAsync("support", new SendMessageRequest(
    new ConversationReference(PhoneNumber: "+447700900123"),
    new FileContent(new FileMediaContent(Descriptor: descriptor, Filename: "invoice.pdf"))));
```

A normal send includes the media key, so Polymorfa can read the file while it
sends the message. Keep descriptors and media keys out of your logs.

For large files, pass `PrepareUploadAsync` a function that opens the source. The
SDK opens it more than once, so it must return the same bytes each time.
`Polymorfa.Storage.S3` uploads from and archives to an S3-compatible bucket.

`WhatsAppMedia.DownloadToFileAsync` downloads and decrypts a file straight from
WhatsApp, using the descriptor in a linked-device message.

## Calls

Calls need a Connection with calling turned on. `CallsClient` keeps a live
session and reports incoming calls:

```csharp
await using var calls = new CallsClient(apiKey, new CallsClientOptions
{
    Connection = "support",
    Participant = "voice-agent",
});
await calls.ConnectAsync(cancellationToken);
await foreach (var item in calls.EventsAsync(cancellationToken))
{
    if (item is CallIncoming incoming)
    {
        _ = AnswerAsync(incoming.Call, cancellationToken);
    }
}
```

Answer the call, then read and write 16-bit PCM audio:

```csharp
static async Task AnswerAsync(Call call, CancellationToken cancellationToken)
{
    await call.AnswerAsync(cancellationToken: cancellationToken);
    await foreach (var frame in call.MediaFramesAsync(cancellationToken))
    {
        if (frame is CallAudioFrame audio)
        {
            // Echo the caller. Call.SampleRate is the rate of the samples.
            await call.SendAudioAsync(audio.Pcm, cancellationToken);
        }
    }
}
```

`calls.PlaceAsync` starts a call. The session reconnects after a network
failure. For a Connection in Brazil, set `Http = new ClientOptions { Region =
MessagingRegions.Br }`. Pass a `CallsTokenSource` instead of the key to supply
short-lived client tokens.

`messaging.Calls` has the same call actions as single HTTP requests, plus call
settings, call links and permission checks. On a Connection that uses the
Official API, check that the person allowed calls before you place one:

```csharp
var check = await messaging.Calls.CheckAsync(
    new CheckCallRequest("support", "+447700900123"));
if (!check.Data.Data.Allowed)
{
    Console.WriteLine("This call is not allowed.");
}
```

`team.Calls` lists, exports and summarizes call records.

## Testing

Test Connections simulate a phone or the Official API, so you can test without a
WhatsApp account. Every method takes the project ID. A real Connection throws
`PolymorfaNotFoundException`.

```csharp
await messaging.Testing.TriggerEventAsync(projectId, "test-support",
    new TriggerTestEventRequest("message.received"));

await messaging.Testing.SendCloudInboundAsync(projectId, "test-cloud",
    new TestingCloudInboundRequest("+447700900123",
        new TestingCloudInboundContent("Is my order ready?")));

var messages = await messaging.Testing.ListCloudMessagesAsync(projectId, "test-cloud");
Console.WriteLine(messages.Data.Data.Count);
```

`ListEventFixturesAsync` lists the events you can trigger. `GetPhoneAsync` and
`SendPhoneMessageAsync` use the simulated phone. `SetCloudOutboundStatusAsync`
and `CreateCloudDeliveryOverrideAsync` simulate delivery updates and failed
sends.

For unit tests, set `TransportHandler` to a handler that returns your own
responses. `Webhooks.CreateFixture` signs an event for a webhook test.

## Resource examples

### Contacts and groups

```csharp
var found = await messaging.Contacts.CheckAsync("support", ["+447700900123"]);
Console.WriteLine(found.Data.Data.Count);

var group = await messaging.Groups.CreateAsync("support",
    new CreateGroupRequest("Delivery team", ["+447700900123"]));
Console.WriteLine(group.Data.Data.Id);
```

### Stickers

`Stickers` manages the recent and favorite stickers of a linked-device
Connection. `ListAsync` needs hosted message storage. A client token needs the
`stickers_manage` action.

```csharp
var stickers = await messaging.Stickers.ListAsync("support");
```

### Customers

A Customer represents one of your own customers and their Connections:

```csharp
var customer = await team.Customers.CreateAsync(new CreateCustomerRequest(
    ProjectId: projectId,
    Name: "Example Bakery",
    ExternalCustomerId: "customer-42"));
var pairing = await team.Customers.CreatePairingLinkAsync(
    customer.Data.Data.Id, new CreateCustomerPairingLinkRequest(ProjectId: projectId));
```

### Campaigns

Create a campaign from a template, then launch it. These methods take the
project slug:

```csharp
var campaign = await messaging.Campaigns.CreateAsync(projectSlug, new CreateCampaignRequest(
    "August offer",
    TemplateId: templateId,
    Recipients: [new CampaignRecipientInput("+447700900123")]));
await messaging.Campaigns.LaunchAsync(
    projectSlug, campaign.Data.Data.Id, new LaunchCampaignRequest());
```

`TestSendAsync` sends real messages to the numbers you name. A/B tests, weighted
variations, follow-ups, conversions, frequency caps, audience segments and drip
sequences are betas and need team enrollment.

### Client tokens

A client token lets a browser or app use one Connection without your API key.
Set the rules once, then mint a short-lived token for each signed-in user:

```csharp
await messaging.ClientTokens.UpdateRulesAsync("support",
    new SetClientRulesRequest(RecipientMode: "conversation", Enabled: true));
var token = await messaging.ClientTokens.MintAsync(
    new MintClientTokenRequest(userId, Connection: "support", TtlSeconds: 900));
```

`UpdateRulesAsync` replaces all rules. Setting `Enabled` to `false` turns client
tokens off. Tokens limited to a Customer are a beta and need team enrollment.

### Billing and usage

```csharp
var balance = await team.Billing.RetrieveAsync();
var usage = await team.Billing.UsageAsync();
```

### Feature terms

Some features need your team to accept terms first. `FeatureTerms.ListAsync`
shows the terms and whether they are accepted; `AcceptAsync` records acceptance.
Accepting does not turn the feature on.

```csharp
var terms = await team.FeatureTerms.ListAsync();
```

### Voice audio

```csharp
var synthesis = await team.Voice.Audio.SynthesizeAsync(new OpenAiVoiceAudioInput(
    "Greeting", "Hello", OpenAiTtsVoice.Alloy, OpenAiTtsModel.Gpt4oMiniTts), projectId);
```

`UploadAsync` uploads your own recording, up to 16 MiB.

### Passkeys

`messaging.Passkeys` handles passkey checks during linking. Your app must collect
the assertion and confirm it. These methods need access to passkey linking.

### SIP trunks

Each region has its own SIP address. Use the one for the Connection's region:

```csharp
var endpoints = await team.SipTrunks.EndpointAsync();
if (endpoints.Data.Eu is { Status: "hosted" } eu)
{
    Console.WriteLine($"{eu.Host} {string.Join(", ", eu.Transports)}");
}
```

Other resources follow the same pattern, including labels, channels, privacy,
presence, profiles, templates, Functions, request logs, audit logs and BanSafe.
Your editor shows the available methods and their documentation.

## Store chats in your own database

`Polymorfa.Sdk.Storage` writes events and message history to a database you run.
Install the package for your database:

| Package | Database |
| --- | --- |
| `Polymorfa.Storage.Sql` | PostgreSQL, MySQL and SQLite, with row security for Supabase |
| `Polymorfa.Storage.LibSql` | libSQL and Turso |
| `Polymorfa.Storage.EntityFrameworkCore` | Entity Framework Core model of the SQL tables, for your own migrations |
| `Polymorfa.Storage.MongoDb` | MongoDB |
| `Polymorfa.Storage.DynamoDb` | Amazon DynamoDB |
| `Polymorfa.Storage.Firestore` | Google Cloud Firestore |
| `Polymorfa.Storage.Cosmos` | Azure Cosmos DB |
| `Polymorfa.Storage.IndexedDb` | IndexedDB, in Blazor WebAssembly |
| `Polymorfa.Storage.S3` | Media files in an S3-compatible bucket |

The base package includes an adapter for Cloudflare D1 and
`MemoryStorageAdapter` for tests.

```csharp
using Polymorfa.Sdk.Storage;
using Polymorfa.Storage.Sql;

await using var adapter = SqlStorageAdapter.Postgres(
    databaseUrl, new SqlStorageOptions { TablePrefix = "app_" });
await adapter.SetupAsync();
var storage = new CustomerStorage(adapter);
await storage.ApplyEventAsync(webhook);
```

`SetupAsync` creates the tables. To create them in your own migration, run the
statements from `StorageSqlSchema.Statements` and set
`CreateTables = false`. A table prefix only names tables. It does not separate
the data of two customers.

`SyncToStorage` follows an event stream and saves its position after each event:

```csharp
await using var sync = project.Events.SyncToStorage(storage);
await sync.Completion;
```

Pass your own client to the MongoDB, DynamoDB, Firestore, Cosmos DB and S3
packages. They do not create or dispose it. Commits that lose a write conflict
throw an error and change nothing. After a timeout, apply the same event again;
events that were already saved are skipped.

## Examples

The [examples](https://github.com/polymorfa/sdks/tree/main/packages/dotnet/examples)
include an ASP.NET Core server with webhooks and client tokens, Blazor
WebAssembly and .NET MAUI hosts for the browser components, and an agent that
answers calls.

## Support

Read the [documentation](https://docs.polymorfa.com), or
[open an issue](https://github.com/polymorfa/sdks/issues). Never include a
credential in an issue.
