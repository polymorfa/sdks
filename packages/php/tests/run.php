<?php

declare(strict_types=1);

require dirname(__DIR__) . '/vendor/autoload.php';

use GuzzleHttp\Client as HttpClient;
use GuzzleHttp\Handler\MockHandler;
use GuzzleHttp\HandlerStack;
use GuzzleHttp\Middleware;
use GuzzleHttp\Psr7\Response;
use Polymorfa\{Client, Credential, MessagingClient, RequestOptions, ConfigurationException,
    ServerException, AuthenticationException, CancellationToken, CancelledException, Webhooks, WebhookSignatureException};

function check(bool $value, string $message): void
{
    if (!$value) {
        throw new RuntimeException($message);
    }
}
function raises(callable $run, string $type): Throwable
{
    try {
        $run();
    } catch (Throwable $error) {
        check($error instanceof $type, 'Expected ' . $type . ', got ' . $error::class);
        return $error;
    }
    throw new RuntimeException('Expected exception: ' . $type);
}
function jsonResponse(array $data, int $status = 200, array $headers = []): Response
{
    return new Response($status, $headers + ['content-type' => 'application/json', 'x-request-id' => 'req_test'], json_encode($data, JSON_THROW_ON_ERROR));
}
function mocked(array $responses, array &$history): HttpClient
{
    $stack = HandlerStack::create(new MockHandler($responses));
    $stack->push(Middleware::history($history));
    return new HttpClient(['handler' => $stack]);
}

require __DIR__.'/credential_opaque.php';
$credential = Credential::teamApiKey('pmfa_AAECAwQFBgcICQoLDA0ODxAREhM73f-k');
foreach (['pt', 'ct', 'ls', 'at', 'wst', 'sd'] as $prefix) {
    raises(fn () => Credential::teamApiKey('pmfa_' . $prefix . '_' . str_repeat('a', 72 - strlen($prefix) - 1)), ConfigurationException::class);
}
check(!str_contains(var_export($credential->__debugInfo(), true), str_repeat('a', 72)), 'Credential redaction');
$receipt = ['success' => true, 'data' => ['id' => 'msg_1', 'whatsapp_ids' => ['linked_devices' => 'provider_1'],
    'conversation' => ['id' => 'user_1'], 'timestamp' => '2026-09-22T00:00:00Z', 'status' => 'sent', 'type' => 'text']];
$link = ['success' => true, 'data' => ['id' => 'link_1', 'url' => 'https://link.polymorfa.com/link_1', 'connection' => 'support',
    'purpose' => 'initial', 'connectionGoal' => 'single', 'expiresAt' => null]];
$hook = ['success' => true, 'data' => ['id' => 'hook_1', 'tenantId' => 'team_1', 'url' => 'https://example.com/hook', 'events' => ['message.received'],
    'retries' => ['attempts' => 1, 'delaySeconds' => 1, 'policy' => 'constant'], 'headers' => [], 'enabled' => true, 'createdAt' => '2026-09-22T00:00:00Z']];
$cases = [
    ['POST', '/messaging/support/messages/send', ['conversation' => ['phoneNumber' => '+15551234567'], 'content' => ['text' => 'Hello']], $receipt,
        fn ($c) => $c->messages->send('support', ['conversation' => ['phoneNumber' => '+15551234567'], 'content' => ['text' => 'Hello']], new RequestOptions(idempotencyKey: 'send_1'))],
    ['POST', '/messaging/support/messages/react', ['conversation' => ['id' => 'user_1'], 'id' => 'msg_1', 'reaction' => '👍'], $receipt,
        fn ($c) => $c->messages->react('support', ['conversation' => ['id' => 'user_1'], 'id' => 'msg_1', 'reaction' => '👍'])],
    ['POST', '/messaging/support/messages/seen', ['conversation' => ['id' => 'user_1'], 'id' => 'msg_1'], ['success' => true,'data' => ['status' => 'OK']],
        fn ($c) => $c->messages->markSeen('support', ['conversation' => ['id' => 'user_1'], 'id' => 'msg_1'])],
    ['POST', '/messaging/support/messages/typing', ['conversation' => ['id' => 'user_1'], 'state' => 'typing'], ['success' => true,'data' => ['status' => 'OK']],
        fn ($c) => $c->messages->setTyping('support', ['conversation' => ['id' => 'user_1'], 'state' => 'typing'])],
    ['POST', '/messaging/support/messages/star', ['conversation' => ['id' => 'user_1'], 'id' => 'msg_1', 'star' => true], ['success' => true,'data' => ['status' => 'OK']],
        fn ($c) => $c->messages->star('support', ['conversation' => ['id' => 'user_1'], 'id' => 'msg_1', 'star' => true])],
    ['GET', '/messaging/support/operations/op_1', null, ['success' => true, 'data' => ['operationId' => 'op_1', 'status' => 'pending']], fn ($c) => $c->messages->operationStatus('support', 'op_1')],
    ['GET', '/messaging/support/pair/qr?format=json', null, ['success' => true, 'data' => ['qr' => 'qr_1']], fn ($c) => $c->connections->qr('support')],
    ['POST', '/messaging/support/pair/code', ['phone' => '+15551234567'], ['success' => true, 'data' => ['code' => '123']], fn ($c) => $c->connections->requestPairingCode('support', ['phone' => '+15551234567'])],
    ['POST', '/platform/quicklinks', ['projectId' => 'project_1'], $link, fn ($c) => $c->quickLinks->create(['projectId' => 'project_1'])],
    ['GET', '/platform/quicklinks/link_1', null, ['success' => true, 'data' => ['id' => 'link_1', 'status' => 'pending', 'connection' => 'support', 'purpose' => 'initial', 'connectionGoal' => 'single', 'hybridPhase' => null,
        'expiresAt' => null, 'openedAt' => null, 'connectedAt' => null, 'errorCode' => null]], fn ($c) => $c->quickLinks->retrieve('link_1')],
    ['DELETE', '/platform/quicklinks/link_1', null, ['success' => true, 'message' => 'Cancelled'], fn ($c) => $c->quickLinks->cancel('link_1')],
    ['POST', '/messaging/webhooks', ['url' => 'https://example.com/hook'], $hook, fn ($c) => $c->webhooks->create(['url' => 'https://example.com/hook'])],
    ['GET', '/messaging/webhooks/hook_1', null, $hook, fn ($c) => $c->webhooks->retrieve('hook_1')],
    ['PUT', '/messaging/webhooks/hook_1', ['enabled' => false], $hook, fn ($c) => $c->webhooks->update('hook_1', ['enabled' => false])],
    ['DELETE', '/messaging/webhooks/hook_1', null, ['success' => true], fn ($c) => $c->webhooks->delete('hook_1')],
];
foreach ($cases as [$method, $path, $body, $fixture, $invoke]) {
    $history = [];
    $client = new MessagingClient($credential, http: mocked([jsonResponse($fixture)], $history));
    $result = $invoke($client);
    $request = $history[0]['request'];
    check($request->getMethod() === $method, 'Request method');
    check($request->getUri()->getPath() . ($request->getUri()->getQuery() === '' ? '' : '?' . $request->getUri()->getQuery()) === $path, 'Request path');
    check(json_decode((string) $request->getBody(), true) === $body, 'Request body');
    check($request->getHeaderLine('Authorization') === $credential->authorization(), 'Authorization header');
    check($request->getHeaderLine('Polymorfa-Version') === '2026-09-22', 'API version');
    check($result->data === $fixture, 'Typed response fixture');
    check($result->metadata->requestId === 'req_test' && $result->metadata->status === 200, 'Response metadata');
}
$history = [];
$client = new MessagingClient($credential, http: mocked([jsonResponse(['error' => ['code' => 'service_unavailable']], 503, ['retry-after' => '0']), jsonResponse(['data' => []])], $history));
check($client->connections->list()->metadata->attempts === 2, 'Safe retry');
$history = [];
$client = new MessagingClient($credential, http: mocked([jsonResponse(['error' => ['code' => 'regional_storage_not_configured']], 501, ['retry-after' => '0']), jsonResponse(['data' => []])], $history));
raises(fn () => $client->connections->list(), ServerException::class);
check(count($history) === 1, 'A request the server does not offer is sent once');
$history = [];
$client = new MessagingClient($credential, http: mocked([jsonResponse(['error' => ['code' => 'service_unavailable']], 503)], $history));
raises(fn () => $client->quickLinks->create(), ServerException::class);
check(count($history) === 1, 'Unsafe no retry');
$history = [];
$client = new MessagingClient($credential, http: mocked([jsonResponse(['error' => ['code' => 'service_unavailable']], 503, ['idempotent-replayed' => 'true'])], $history));
raises(fn () => $client->messages->send('support', ['conversation' => ['id' => 'user_1'], 'content' => ['text' => 'Hello']]), ServerException::class);
check(count($history) === 1, 'Replayed result final');
$history = [];
$client = new MessagingClient($credential, maxNetworkRetries: 0, http: mocked([jsonResponse(['error' => ['code' => 'invalid_credential', 'message' => 'Expired', 'request_id' => 'body_req']], 401)], $history));
$error = raises(fn () => $client->connections->list(), AuthenticationException::class);
check($error->requestId === 'body_req', 'Body request ID');
$token = new CancellationToken();
$token->cancel();
raises(fn () => $client->connections->list(new RequestOptions(cancellation: $token)), CancelledException::class);
$history = [];
$client = new Client($credential, http: mocked([jsonResponse(['data' => [['id' => 'event_1']], 'page' => ['nextCursor' => 'next']]), jsonResponse(['data' => [['id' => 'event_2']], 'page' => ['nextCursor' => null]])], $history));
check(array_column(iterator_to_array($client->events->list()), 'id') === ['event_1', 'event_2'], 'Pagination');
$project = $client->project('project_1');
raises(fn () => $project->project('project_2'), ConfigurationException::class);
foreach (['/../events', '/%2e%2e/events', '//other-host', '/platform/projects/project_2/events'] as $path) {
    raises(fn () => $project->raw->request('GET', $path), Polymorfa\ValidationException::class);
}
$raw = '{"id":"event_1","connection":"","timestamp":"2026-10-11T00:00:00Z","event":"future.event","payload":{"x":1}}';
$signature = hash_hmac('sha256', $raw, 'secret');
$event = Webhooks::constructEvent($raw, 'sha256=' . $signature, 'secret');
check(!$event->known && $event->payload === ['x' => 1], 'Unknown webhook event');
check(!Webhooks::verifySignature($raw . ' ', $signature, 'secret'), 'Exact bytes');
raises(fn () => Webhooks::constructEvent('invalid JSON', $signature, 'secret'), WebhookSignatureException::class);
echo count($cases) . " typed operation fixtures and client behavior checks passed.\n";
require __DIR__ . '/wire.php';
require __DIR__ . '/native.php';
require __DIR__ . '/accounts.php';
require __DIR__ . '/contacts.php';
require __DIR__ . '/media.php';
require __DIR__ . '/groups.php';
require __DIR__ . '/connections.php';
require __DIR__ . '/integrations_calls.php';

require __DIR__.'/regional_hosts.php';
require __DIR__.'/testing_methods.php';
require __DIR__.'/stickers_terms.php';
require __DIR__.'/project_delete.php';
require __DIR__.'/json_body.php';
require __DIR__.'/required_idempotency_keys.php';

require __DIR__."/client_tokens.php";

require __DIR__."/chats.php";
require __DIR__.'/history_media_stream.php';

require __DIR__."/business.php";

require __DIR__."/business_catalog.php";

require __DIR__."/quick_replies_users.php";

require __DIR__."/cloud_connections.php";

require __DIR__."/channels.php";

require __DIR__."/voip.php";

require __DIR__."/bansafe.php";

require __DIR__.'/platform_connections.php';

require __DIR__.'/security.php';

require __DIR__.'/billing.php';

require __DIR__.'/usage.php';

require __DIR__.'/customers.php';

require __DIR__.'/sip.php';

require __DIR__.'/settings.php';

require __DIR__.'/functions.php';

require __DIR__.'/developer.php';

require __DIR__.'/request_logs.php';

require __DIR__.'/official_groups.php';

require __DIR__.'/onboarding.php';
require __DIR__.'/business_account_modes.php';

require __DIR__.'/templates.php';

require __DIR__.'/campaigns.php';
require __DIR__.'/open_responses.php';
require __DIR__.'/campaign_followups.php';
require __DIR__.'/campaign_segments_drip.php';
require __DIR__.'/raw_parity.php';
require __DIR__.'/audiences.php';

require __DIR__.'/messaging_complete.php';

require __DIR__.'/media_stream.php';

require __DIR__.'/platform_bansafe.php';
require __DIR__.'/flows.php';
require __DIR__.'/voice.php';

require __DIR__.'/event_stream.php';
require __DIR__.'/calls_runtime.php';

require __DIR__.'/analytics.php';
require __DIR__.'/call-records.php';
require __DIR__.'/call-consent.php';

require __DIR__.'/graph.php';

require __DIR__.'/webhook_models.php';

// Media and streaming fixtures are independent. Keep their temporary bodies and
// HTTP-client closures local rather than retaining them for later native suites.
foreach ([
    'campaign_contracts.php',
    'existing_contracts.php',
    'whatsapp_stream.php',
    'webhook_bounds.php',
    'webhook_http.php',
    'json_status.php',
    'media_redirect_review.php',
    'media_encryption.php',
    'media_upload.php',
    'media_upload_transport.php',
    'media_send.php',
    'history_local.php',
    'strict_history.php',
    'storage_d1.php',
    'signal_sidecar.php',
    'signal_reserved_secret.php',
] as $mediaSuite) {
    (static function (string $suite): void {
        global $mediaVectors, $credential;
        require __DIR__.'/'.$suite;
    })($mediaSuite);
    gc_collect_cycles();
}

// Portable fixture data is shared explicitly by the storage proof functions.
require_once __DIR__.'/storage_engine.php';

// Release optional native client/fixture graphs after each complete suite. The
// shared portable fixtures remain explicit globals for their proof functions.
foreach ([
    'numeric_storage.php',
    'history_edit_guard.php',
    'descriptor_storage.php',
    'storage_engine_sync.php',
    'storage_engine_http.php',
    'storage_engine_d1.php',
    'storage_provider_sql.php',
    'connection_storage_upgrade.php',
    'storage_provider_supabase.php',
    'storage_provider_libsql.php',
    'storage_provider_documents.php',
    'storage_provider_dynamodb_negative.php',
    'storage_provider_eloquent.php',
    'storage_engine_renewal.php',
] as $storageSuite) {
    (static function (string $suite): void {
        global $fixture, $large;
        require_once __DIR__.'/'.$suite;
    })($storageSuite);
    gc_collect_cycles();
}

// S3 has independent native fixtures and a separate optional client graph.
// Preserve the configured per-process memory budget without retaining every
// storage provider's loaded runtime for its HTTP body assertions.
$s3Process = proc_open([
    PHP_BINARY,
    '-d', 'memory_limit='.ini_get('memory_limit'),
    '-d', 'error_reporting='.(string)error_reporting(),
    __DIR__.'/s3_media.php',
], [0 => STDIN, 1 => STDOUT, 2 => STDERR], $s3Pipes);
check(is_resource($s3Process), 'S3 suite process starts');
check(proc_close($s3Process) === 0, 'S3 suite process passes');

require __DIR__.'/unledgered_retry.php';

require __DIR__.'/official_round2.php';

require __DIR__.'/campaign_webhook_metadata.php';

require __DIR__.'/passkeys.php';
