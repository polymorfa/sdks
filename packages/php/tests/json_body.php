<?php

declare(strict_types=1);

// Every JSON request body in the API is an object. An empty PHP array must reach the wire as {}, never [].
$history = [];
$envelope = ['success' => true, 'data' => ['id' => 'x']];
$calls = [
    'templates.preview default' => fn (Polymorfa\MessagingClient $m, Polymorfa\Client $t) => $m->templates->preview('project', 'template'),
    'templates.update' => fn (Polymorfa\MessagingClient $m, Polymorfa\Client $t) => $m->templates->update('project', 'template', []),
    'labels.update' => fn (Polymorfa\MessagingClient $m, Polymorfa\Client $t) => $m->labels->update('support', 'label', []),
    'webhooks.test' => fn (Polymorfa\MessagingClient $m, Polymorfa\Client $t) => $t->webhooks->test('hook_1'),
    'connections.start' => fn (Polymorfa\MessagingClient $m, Polymorfa\Client $t) => $t->connections->start('support'),
    'raw POST' => fn (Polymorfa\MessagingClient $m, Polymorfa\Client $t) => $t->raw->request('POST', '/platform/custom', body: []),
];
foreach ($calls as $name => $call) {
    $history = [];
    $http = mocked([jsonResponse($envelope), jsonResponse($envelope)], $history);
    try {
        $call(new Polymorfa\MessagingClient($credential, http: $http), new Polymorfa\Client($credential, http: $http));
    } catch (Polymorfa\PolymorfaException) {
        // Only the request body matters here.
    }
    $sent = (string) $history[0]['request']->getBody();
    check($sent === '{}', 'Empty object body for '.$name.' was sent as '.$sent);
    check($history[0]['request']->getHeaderLine('Content-Type') === 'application/json', 'JSON content type for '.$name);
}
// Non-empty bodies and lists inside them are unchanged.
$history = [];
(new Polymorfa\MessagingClient($credential, http: mocked([jsonResponse($envelope)], $history)))->labels->replaceForChat('support', 'chat', []);
check((string) $history[0]['request']->getBody() === '{"labels":[]}', 'Nested list stays a list');
// Captured contract bodies use the same rule.
check(Polymorfa\HttpTransport::jsonBody([]) instanceof stdClass && Polymorfa\HttpTransport::jsonBody(['a' => 1]) === ['a' => 1], 'Shared JSON body rule');
echo count($calls)." empty object request bodies encode as {}.\n";
