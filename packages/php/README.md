# Polymorfa PHP SDK

The PHP client for the Polymorfa API. Use it on your server to send and receive WhatsApp messages, take calls, run campaigns and manage your team.

It needs PHP 8.2 or newer with the `ctype`, `curl`, `json`, `openssl` and `zlib` extensions.

- [API documentation](https://docs.polymorfa.com)
- [Runnable examples](https://github.com/polymorfa/sdks/tree/main/examples/php)

## Install

```sh
composer require polymorfa/sdk
```

Some features need another package. Install only what you use:

| Package                                                                            | What it adds                                            |
| ---------------------------------------------------------------------------------- | ------------------------------------------------------- |
| `phrity/websocket`                                                                 | Call audio and video (`CallsClient`)                    |
| `symfony/http-foundation`, `illuminate/http`                                       | The web frameworks used with the webhook helpers        |
| `aws/aws-sdk-php`                                                                  | Moving media to and from an S3 bucket, and DynamoDB     |
| `mongodb/mongodb`, `google/cloud-firestore`, `illuminate/database`, `turso/libsql` | The driver for storing messages in your own database    |

## Send a message

```php
use Polymorfa\{Credential, MessagingClient};

$messaging = new MessagingClient(Credential::teamApiKey((string) getenv('POLYMORFA_API_KEY')));

$sent = $messaging->messages->send('support', [
    'conversation' => ['phoneNumber' => '+15551234567'],
    'content' => ['text' => 'Your order has shipped'],
]);
echo $sent->data['data']['id'] ?? '', ' ', $sent->metadata->requestId;
```

`support` is the Connection, the WhatsApp account that sends the message.

## Clients

| Client            | Use it for                                                                  |
| ----------------- | --------------------------------------------------------------------------- |
| `MessagingClient` | Messages, chats, contacts, groups, media, calls and everything on WhatsApp  |
| `Client`          | Team resources: projects, Customers, campaigns, webhooks, billing and usage |
| `ProjectClient`   | The same kind of resources, limited to one project                          |
| `CallsClient`     | Live calls with audio and video                                             |
| `SystemClient`    | Service status and health. It needs no credential                           |
| `BridgeClient`    | Finding the regional Bridge socket for a project                            |

`$client->project($projectId)` returns a project view of a team client. Every path the view calls stays inside that project.

```php
use Polymorfa\{Client, Credential};

$client = new Client(Credential::teamApiKey((string) getenv('POLYMORFA_API_KEY')));
$project = $client->project('00000000-0000-4000-8000-000000000001');

foreach ($project->events->list(['limit' => 25]) as $event) {
    echo $event['id'], ' ', $event['type'], "\n";
}
```

## Credentials

Pass the complete value from the Console. Do not parse it or assume a fixed length.

| Constructor                  | Where it works                                                            |
| ---------------------------- | ------------------------------------------------------------------------- |
| `Credential::teamApiKey()`   | Your server. It reaches every project in the team                         |
| `Credential::projectToken()` | Your server. It reaches one project                                       |
| `Credential::clientToken()`  | A short-lived token for a browser or app. It can do only what you allowed |

Keep team keys and project tokens on your server. To let a browser or mobile app send messages, mint a client token and return it to your signed-in user:

```php
$minted = $messaging->clientTokens->mint([
    'ephemeralId' => 'user-42',
    'connection' => 'support',
    'allow' => ['send_message', 'chats_read'],
    'ttlSeconds' => 900,
]);
$token = $minted->data['data']['token'];
```

`clientTokens->updateRules()` limits what client tokens can do on a Connection. It replaces the stored rules, so always send `enabled` and `recipientMode`.

## Regions

Each WhatsApp account lives in one region. Set `region` to match it. The default is `eu`.

```php
$messaging = new MessagingClient($credential, region: 'br');
```

| Host                                       | What it serves                                                                                                                             |
| ------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------ |
| `https://{region}.messaging.polymorfa.com` | Connections, messages, media, calls and Testing, with the webhooks, events, campaigns, call records and other data that stay in the region |
| `https://eu.platform.polymorfa.com`        | Account data: projects, Customers, QuickLinks, client tokens, members, billing and feature terms                                           |

If you work in more than one region, create one client for each. A team client with `region: 'br'` lists the webhooks and events of the Brazil region.

The client picks the host for each request. It never sends your credential to another host and does not follow API redirects.

For a proxy or a local test server, set `baseUrl` to send everything to one origin, or set `platformBaseUrl` and `messagingBaseUrl` separately. Hosts must use HTTPS unless they are on localhost.

## Requests and responses

Request bodies and responses are arrays that use the field names of the API. Every method has PHPStan types for both. Methods return an `ApiResponse` with two properties:

- `data` is the response body. Messaging methods, and some team methods, keep the API envelope, so the result is in `$response->data['data']`. The types show which shape each method returns.
- `metadata` holds `status`, `requestId`, `attempts`, `headers` and `operationId`.

The API can add fields and values at any time. The SDK keeps fields it does not know and accepts new values in fields such as `status`, so handle values you do not recognize. `var_dump` hides `data`, because it can hold secrets and signed URLs.

Set client options when you create the client:

```php
$client = new Client($credential, timeout: 10, maxNetworkRetries: 3);
```

| Option              | Default      | Meaning                                          |
| ------------------- | ------------ | ------------------------------------------------ |
| `region`            | `eu`         | Region of the WhatsApp accounts you work with    |
| `timeout`           | `30`         | Seconds allowed for one attempt                  |
| `maxNetworkRetries` | `2`          | Extra attempts for requests that can be retried  |
| `apiVersion`        | `2026-09-22` | API version sent with each request               |
| `proxy`             | none         | Proxy URL                                        |
| `http`              | a new client | Your own Guzzle client, for example in tests     |

Change them for one call with `RequestOptions`:

```php
use Polymorfa\RequestOptions;

$options = new RequestOptions(timeout: 5, maxNetworkRetries: 0, headers: ['X-Trace' => 'order-981']);
$connection = $messaging->connections->retrieve('support', $options);
```

A few newer methods need a later API version and select it for you. An `apiVersion` you set in `RequestOptions` always wins.

To stop a request early, pass a `CancellationToken` as `cancellation` and call its `cancel()` method. `CancellationToken::after(5)` cancels by itself after five seconds. Cancelling does not undo work the API has already accepted.

### Routes without a method

`raw->request` calls a route directly and returns its JSON. `raw->paginate` does the same for a list with its own page shape.

```php
$result = $client->raw->request('GET', '/platform/projects');
```

A route newer than your SDK version goes to the Messaging host. Pass `service: 'platform'` if it belongs to the Platform host.

## Retries and idempotency

The SDK retries after a connection failure, a timeout, or status 408, 409, 429 or 5xx. It waits between attempts and follows `Retry-After`. Only two kinds of request are retried:

- Reads.
- Writes that carry an idempotency key.

The API runs a write once for each key. It might not return the first response again, so save the message ID when you receive it. The SDK creates a key for message sends, reactions and other writes that need one. Pass your own key to stay safe across process restarts:

```php
$messaging->messages->send('support', [
    'conversation' => ['phoneNumber' => '+15551234567'],
    'content' => ['text' => 'Your order has shipped'],
], new RequestOptions(idempotencyKey: 'order-981-shipped'));
```

Some writes are sent once even with a key, because WhatsApp, Meta or your own code could act twice. Examples are call reactions, Official API templates, passkey steps and Function invocations. Call links do not accept a key.

### When the outcome is unknown

A `TimeoutException` or `ConnectionException` on a write does not tell you whether the API acted. Send the same request with the same idempotency key, or read the current state before you write again.

Some writes finish in the background. When `metadata->operationId` is set, follow that operation instead of sending the request again:

```php
$started = $client->connections->start('connection_123');
if ($started->metadata->operationId !== null) {
    $finished = $client->operations->wait($started->metadata->operationId, maxWaitSeconds: 120);
    echo $finished->data['status'];
}
```

## Pagination

Some lists return a `CursorPage`. Iterate over it to read every page, or use `items` and `nextPage()` to read one page at a time.

```php
foreach ($client->webhooks->list(['limit' => 50]) as $webhook) {
    echo $webhook['id'], "\n";
}
```

Other lists return the API page with a cursor to pass to the next call:

```php
$page = $messaging->chats->list('support', ['limit' => 50]);
$cursor = $page->data['nextCursor'];
if ($cursor !== null) {
    $page = $messaging->chats->list('support', ['limit' => 50, 'cursor' => $cursor]);
}
```

## Errors

API requests, webhook checks, media downloads and calls throw subclasses of `Polymorfa\PolymorfaException`. Classes in `Polymorfa\Storage` throw `StorageException`, which is not one of them.

| Exception                   | When                                                   |
| --------------------------- | ------------------------------------------------------ |
| `ConfigurationException`    | A client option or argument is invalid                 |
| `ValidationException`       | The request is invalid. Some checks run before sending |
| `AuthenticationException`   | The credential is missing, wrong or revoked            |
| `AuthorizationException`    | The credential lacks permission, or the feature is off |
| `PaymentRequiredException`  | The team has no credit for the request                 |
| `NotFoundException`         | The resource does not exist                            |
| `ConflictException`         | The resource changed, or its state does not allow this |
| `RateLimitException`        | Too many requests                                      |
| `ServerException`           | The API failed, or its response was not valid          |
| `ConnectionException`       | The API could not be reached                           |
| `TimeoutException`          | The request took too long                              |
| `CancelledException`        | Your `CancellationToken` was cancelled                 |
| `MediaIntegrityException`   | Downloaded media did not match its hashes              |
| `WebhookSignatureException` | A webhook signature did not match                      |

```php
use Polymorfa\{PolymorfaException, RateLimitException};

try {
    $messaging->contacts->check('support', '+15551234567');
} catch (RateLimitException $error) {
    echo 'Slow down: ', $error->rateLimitReason;
} catch (PolymorfaException $error) {
    echo $error->errorCode, ' ', $error->param, ' ', $error->status, ' ', $error->requestId, ' ', $error->docUrl;
}
```

Branch on `errorCode`, not on the message. `ErrorCodes::isKnown($code)` tells you whether this version knows a code. New codes can appear at any time. Include `requestId` when you contact support.

## Messages

```php
$sent = $messaging->messages->send('support', [
    'conversation' => ['phoneNumber' => '+15551234567'],
    'content' => ['image' => ['url' => 'https://example.com/receipt.jpg', 'caption' => 'Your receipt']],
]);
$messaging->messages->react('support', [
    'conversation' => ['phoneNumber' => '+15551234567'],
    'id' => '739182640518203',
    'reaction' => '👍',
]);
$messaging->messages->markSeen('support', [
    'conversation' => ['phoneNumber' => '+15551234567'],
    'id' => '739182640518203',
]);
```

Content can be text, an image, a video, a voice note, a file, a sticker, a location, a contact, a poll, products, buttons, a carousel, a list, a Flow, a template or a payment order. Some kinds work only on linked devices or only on the Official API. The API returns an error when the account cannot send one.

A conversation is named by `id`, `phoneNumber`, `bsuid` or `username`.

`$messaging->stickers` lists saved stickers, changes favorites and recents, and asks the phone to upload a missing sticker again. `stickerPack` content sends a whole sticker pack.

### Usernames

```php
$messaging->messages->send('support', [
    'conversation' => ['username' => 'example', 'usernameKey' => 'AB12CD'],
    'content' => ['text' => 'Hello'],
]);
```

`username` works on Linked Devices Connections with usernames turned on. Send `usernameKey` only when the person protects their username with a key: 4 digits, or 6 uppercase letters and digits. A username can move to another person, so store the `id` from the response and use it for later messages.

Manage the Connection's own username through `profile`:

```php
$check = $messaging->profile->checkUsername('support', 'acme');
if ($check->data['data']['available']) {
    $messaging->profile->setUsername('support', ['username' => 'acme']);
}
$messaging->profile->setUsernameKey('support', ['key' => '0042']);
$own = $messaging->profile->getUsername('support');
echo $own->data['data']['username'];
```

`deleteUsernameKey` removes the key. `deleteUsername` removes both.

`identities->resolve` finds the ID behind a username. A missing key returns `username_key_required`, and too many wrong keys return `username_key_rate_limited`. Stop trying when you see that code.

A username key works like a password. The SDK hides it in stack traces. Do not log it or put it in an error report. The API never returns it, so store the key you set.

### Chats and history

`$messaging->chats` reads stored chats and messages, edits and deletes messages, and archives chats. Stored chats need hosted message history turned on for the project.

```php
$messages = $messaging->chats->listMessages('support', 'conversation_123', ['limit' => 20]);
foreach ($messages->data['data'] as $message) {
    echo $message['id'], "\n";
}
```

## Media

Download media from a received message by its ID:

```php
$messaging->media->downloadToFile('media_123', __DIR__.'/receipt.jpg');
```

`media->download` returns the bytes, `media->downloadStream` streams them, and `media->downloadUrl` returns a signed URL.

To keep a file out of the API request, encrypt and upload it yourself, then send the reference:

```php
use Polymorfa\{UploadWhatsAppMediaOptions, WhatsAppMediaSendDescriptor};

$upload = $messaging->whatsappMedia->uploadBytes(
    'support',
    (string) file_get_contents('photo.jpg'),
    new UploadWhatsAppMediaOptions('image', mimeType: 'image/jpeg'),
);
$messaging->messages->send('support', [
    'conversation' => ['phoneNumber' => '+15551234567'],
    'content' => ['image' => ['descriptor' => WhatsAppMediaSendDescriptor::fromUpload($upload)]],
]);
```

The upload goes through Polymorfa as ciphertext. Set `egress: 'direct'` to upload from your server to WhatsApp. For a large file, call `upload()` with a closure that returns a new PSR-7 stream each time. Stickers must be WebP or Lottie.

`media->downloadFromWhatsApp` and `media->downloadFromWhatsAppToFile` fetch and decrypt media straight from WhatsApp when a webhook carries its key and hashes. They check the hashes before they return any bytes.

`S3MediaStore` moves media between WhatsApp and your own S3-compatible bucket without saving the decrypted file in your application.

## Connections

```php
$connections = $messaging->connections->list();
$messaging->connections->start('support');
$qr = $messaging->connections->qr('support');
$account = $messaging->connections->account('support');
```

`start`, `stop`, `restart` and `logout` change the WhatsApp session. `update` changes its settings. `$client->connections` also starts, stops and updates Connections, and has tier changes and Inspector claims.

### QuickLinks

A QuickLink is a page where your customer connects a WhatsApp account. Choose the region when you create it.

```php
$link = $messaging->quickLinks->create([
    'projectId' => '00000000-0000-4000-8000-000000000001',
    'externalId' => 'customer-42',
    'region' => 'br',
]);
echo $link->data['data']['url'];
```

## Webhooks

Create an endpoint and keep its signing secret. The API shows the secret once.

```php
$created = $client->webhooks->create([
    'url' => 'https://example.com/webhooks/polymorfa',
    'eventTypes' => ['message.received'],
]);
$secret = $created->data['secret'];
```

Verify the original request body before you parse it. With Laravel:

```php
use Illuminate\Http\Request;
use Polymorfa\{ValidationException, WebhookRequest, WebhookSignatureException};

Route::post('/webhooks/polymorfa', function (Request $request) {
    try {
        $event = WebhookRequest::fromLaravel($request, config('services.polymorfa.webhook_secret'));
    } catch (WebhookSignatureException | ValidationException) {
        abort(400);
    }
    $known = $event->knownEvent();
    if ($known !== null && $known['event'] === 'message.received') {
        logger()->info('Message', ['connection' => $event->connection, 'id' => $known['payload']['id']]);
    }

    return response()->noContent();
});
```

`WebhookRequest::fromSymfony()` and `WebhookRequest::fromPsr()` do the same for Symfony and PSR-7. They refuse a body over 1 MiB unless you pass a larger `maxBodyBytes`. In any other framework, call `Webhooks::constructEvent($rawBody, $signature, $secret)` with the `x-webhook-signature` header. If you turned on batching for the endpoint, use `Webhooks::constructDelivery()`, which returns one event or a batch.

Polymorfa can deliver an event more than once, and the signature has no timestamp. Save `$event->id` and skip the ones you have handled. Event types newer than your SDK arrive with `known` set to `false` and their payload intact.

`Webhooks::createFixture($event, $secret)` builds a signed body for your tests. `Webhooks::verifyLocal()` verifies events that the Polymorfa CLI forwards to your machine.

### Event stream

Read events over a connection instead of a webhook. Your key needs the `events:listen` permission.

```php
foreach ($project->events->stream(types: ['message.received']) as $item) {
    echo $item['cursor'], "\n";
}
```

The stream reconnects from the last event it gave you. Save the cursor and pass it as `since` to continue after a restart.

## Calls

Calls are on by default for a Connection. Some call features need you to accept terms first, which `$client->featureTerms` lists:

```php
$terms = $client->featureTerms->list(['scopeKind' => 'connection', 'scopeId' => 'connection_123']);
$settings = $messaging->voip->retrieveCallSettings('support');
$messaging->voip->updateCallSettings('support', ['callsEnabled' => false]);
```

Install `phrity/websocket` to answer and place calls from PHP:

```php
use Polymorfa\{CallsClient, CallsOptions, CallsTokenSource};

$calls = new CallsClient(
    new CallsTokenSource($credential),
    new CallsOptions(connection: 'support', participant: 'voice-worker', region: 'eu'),
);
$calls->connect();
try {
    while (true) {
        foreach ($calls->poll(0.05) as $event) {
            if ($event->type === 'incoming') {
                $event->call?->answer(exclusive: true);
            }
        }
    }
} finally {
    $calls->disconnect();
}
```

`region` must match the region of the Connection. Your process must keep calling `poll()` while calls are active. `placePhone('+15551234567')` starts a call, and `placeGroup($groupId)` calls a group. The [Calls guide](calls.md) covers audio, video, participants and reconnection.

`$messaging->voip` has the same controls over HTTP, with call links, call permissions and waiting rooms. `$client->calls` reads call records, statistics and exports. `$messaging->calls` lists the calls of one Connection.

## Customers

A Customer is one of your own customers inside a project.

```php
$projectId = '00000000-0000-4000-8000-000000000001';
$customer = $client->customers->create([
    'projectId' => $projectId,
    'name' => 'Acme',
    'externalCustomerId' => 'acme-42',
]);
$link = $client->customers->createPairingLink($customer->data['data']['id'], [
    'projectId' => $projectId,
    'methods' => ['qr', 'phone'],
]);
echo $link->data['data']['url'];
```

The pairing link URL appears only in the first response.

## Campaigns

```php
$campaign = $messaging->campaigns->create('my-project', [
    'name' => 'October offer',
    'templateId' => 'template_123',
    'recipients' => [['phone' => '+15551234567']],
]);
$messaging->campaigns->launch('my-project', $campaign->data['data']['id']);
```

`$client->campaigns`, `$client->audiences`, `$client->audienceProfiles`, `$client->audienceSegments` and `$client->optOuts` manage campaigns for the whole team. Campaign actions there take the `projectId` of the campaign:

```php
$client->campaigns->pause('campaign_123', ['projectId' => '00000000-0000-4000-8000-000000000001']);
```

Follow-ups, segments, drips, frequency caps, reply flows and A/B tests are betas. They throw `AuthorizationException` with code `feature_unavailable` when your team does not have access.

Updates to segments need the `revision` you last read, sent as `expectedRevision`. A `ConflictException` means someone changed them first, so read again before you retry.

Adding recipients or audience members runs once, even with an idempotency key. If the outcome is unknown, read the campaign or audience before you add them again.

## Testing

Test Connections behave like WhatsApp accounts without a phone. Testing methods need a team key or project token and take the project ID first.

```php
$messaging->testing->triggerEvent($projectId, 'demo', [
    'event' => 'call.missed',
    'fromConnection' => 'sales',
]);
$messaging->testing->sendPhoneMessage($projectId, 'demo', [
    'to' => '+15551234567',
    'text' => 'Hello from the test phone',
]);
$phone = $messaging->testing->getPhone($projectId, 'demo');
```

`getConnection` lists the actions a Test Connection allows. `setAccountMode` switches it between `whatsapp_app`, `business_app`, `meta_cloud` and `meta_coexistence`. The change unlinks its companion devices. `sendCloudInbound`, `listCloudMessages`, `setCloudOutboundStatus` and `createCloudDeliveryOverride` simulate the Official API. These methods never act on a real WhatsApp account.

In your own unit tests, pass a Guzzle client with a `MockHandler` as `http` to answer requests without a network.

## More resources

Messaging client:

| Resource                                                              | What it does                                                   |
| --------------------------------------------------------------------- | -------------------------------------------------------------- |
| `contacts`, `users`, `identities`                                     | Look up people, check numbers, block and unblock               |
| `groups`, `officialGroups`                                            | Manage groups, members and invites                             |
| `channels`                                                            | Create, follow, read and react in WhatsApp Channels            |
| `labels`, `quickReplies`                                              | Organize chats and saved replies                               |
| `profile`, `privacy`, `presence`                                      | Change how the account appears                                 |
| `business`, `catalogs`                                                | Business profile, catalog, products and orders                 |
| `templates`, `cloudTemplates`                                         | Project templates and Official API templates                   |
| `cloudCatalogs`, `cloudMarketing`, `cloudOnboarding`, `flowEncryption` | Other Official API tools                                       |
| `hybridLink`                                                          | Choose how an account uses linked devices and the Official API |
| `banSafe`, `observationPolicies`                                      | Safety limits and what Polymorfa observes                      |
| `historySync`, `passkeys`                                             | History chunks and passkey pairing                             |

Team client:

| Resource                                                    | What it does                                           |
| ----------------------------------------------------------- | ------------------------------------------------------ |
| `projects`, `connectionConfiguration`, `quickLinkSettings`  | Projects and their defaults                            |
| `featureTerms`                                              | Read, accept and withdraw the terms of a feature       |
| `webhooks`, `webhookDeliveries`, `events`                   | Endpoints, delivery attempts, stored events and replay |
| `operations`, `requestLogs`, `auditLogs`                    | Background work, API requests and team changes         |
| `billing`, `usage`, `analytics`                             | Credit, limits, metered usage and charts               |
| `calls`, `callPolicy`, `callRetention`, `callOptOuts`       | Call records and calling rules                         |
| `sipTrunks`, `voice`                                        | SIP trunks, uploaded audio and text to speech          |
| `banSafe`, `connectionBans`, `securityIncidents`            | Account health, incidents and Ban Credit claims        |
| `teams`, `members`                                          | Team details and members                               |

Project client: `functions`, `flows` and `signalCustody`, with the project's own events, webhooks, operations, usage and settings.

`sipTrunks->endpoint()` returns the SIP address of each region:

```php
$endpoints = $client->sipTrunks->endpoint()->data;
if ($endpoints['eu']['status'] === 'hosted') {
    echo $endpoints['eu']['host'];
}
```

## Store messages in your database

`Polymorfa\Storage` writes messages, chats, contacts and receipts to a database you own. It removes duplicates and applies edits and deletions in order.

```php
use Polymorfa\Storage\{Engine, SqlAdapter, WebhookHandler};

$adapter = SqlAdapter::pdo(new PDO('sqlite:messages.sqlite'));
$adapter->setup();
$save = new WebhookHandler(new Engine($adapter));
$save($event);
```

`Storage\Sync` fills the same tables from the event stream. There are adapters for SQLite, PostgreSQL, MySQL, libSQL, MongoDB (replica set), DynamoDB, Firestore and Cloudflare D1. Your application owns the database client, its credentials and its retention rules.

The history sync decoder is yours too. `WebhookHandler` takes a `decodeHistory` closure for archived history and `decodeHistoryDescriptor` for history your server downloads itself. `HistorySyncCodec` downloads and verifies a chunk and gives your decoder the original protobuf bytes.

## Versions

The package follows semantic versioning. Before 1.0, a minor version can change the public API. Require the minor version, for example `"polymorfa/sdk": "~0.1.0"`, and read the [changelog](https://docs.polymorfa.com/changelog) before you upgrade.

## License

MIT
