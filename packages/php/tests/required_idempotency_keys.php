<?php

declare(strict_types=1);

/** Every operation whose API description requires an Idempotency-Key header. */
$required = [];
foreach (['messaging','platform'] as $name) {
    $spec = json_decode(file_get_contents(dirname(__DIR__, 3)."/contracts/openapi.$name.json"), true, flags:JSON_THROW_ON_ERROR);
    foreach ($spec['paths'] as $path => $item) {
        foreach (['get','post','put','patch','delete'] as $method) {
            if (!isset($item[$method])) {
                continue;
            }
            foreach ([...($item['parameters'] ?? []),...($item[$method]['parameters'] ?? [])] as $parameter) {
                if (isset($parameter['$ref'])) {
                    $parameter = $spec['components']['parameters'][basename($parameter['$ref'])];
                }
                if ($parameter['in'] === 'header' && strtolower($parameter['name']) === 'idempotency-key' && ($parameter['required'] ?? false)) {
                    $required[] = strtoupper($method).' '.$path;
                }
            }
        }
    }
    unset($spec);
}

$id = '00000000-0000-4000-8000-000000000001';
$owner = '00000000-0000-4000-8000-000000000002';
$hookInput = ['url' => 'https://example.com/webhooks','eventTypes' => ['message.received']];
$invocation = ['request' => ['method' => 'GET','path' => '/','headers' => []]];
$project = ['projectId' => $owner];
$calls = [
    'POST /platform/functions/{functionId}/invocations' => fn ($c, $o) => $c->project($owner)->functions->invocations->create($id, $invocation, $o),
    'POST /platform/bansafe/incidents' => fn ($c, $o) => $c->banSafe->createIncident(['connection' => 'support'], $o),
    'POST /platform/projects/{projectId}/customers/enable' => fn ($c, $o) => $c->customers->enable($owner, $o),
    'POST /platform/customers' => fn ($c, $o) => $c->customers->create($project, $o),
    'POST /platform/customers/{customerId}/archive' => fn ($c, $o) => $c->customers->archive($id, $project, $o),
    'POST /platform/customers/{customerId}/restore' => fn ($c, $o) => $c->customers->restore($id, $project, $o),
    'POST /platform/customers/{customerId}/pairing-links' => fn ($c, $o) => $c->customers->createPairingLink($id, $project, $o),
    'POST /platform/customers/{customerId}/connections/{connectionId}/transfer' => fn ($c, $o) => $c->customers->transferConnection($id, 'connection', $project + ['sourceCustomerId' => $id,'confirm' => true], $o),
];
foreach (['/platform' => fn ($c) => $c,'/platform/projects/{projectId}' => fn ($c) => $c->project($owner)] as $prefix => $on) {
    $calls += [
        "POST $prefix/webhooks" => fn ($c, $o) => $on($c)->webhooks->create($hookInput, $o),
        "PATCH $prefix/webhooks/{webhookId}" => fn ($c, $o) => $on($c)->webhooks->update($id, ['enabled' => true], $o),
        "DELETE $prefix/webhooks/{webhookId}" => fn ($c, $o) => $on($c)->webhooks->delete($id, $o),
        "POST $prefix/webhooks/{webhookId}/secret-rotations" => fn ($c, $o) => $on($c)->webhooks->rotateSecret($id, options:$o),
        "POST $prefix/webhooks/{webhookId}/tests" => fn ($c, $o) => $on($c)->webhooks->test($id, options:$o),
        "POST $prefix/events/{eventId}/replays" => fn ($c, $o) => $on($c)->events->replay($id, ['webhookId' => $id], $o),
        "POST $prefix/webhook-deliveries/{deliveryId}/retry" => fn ($c, $o) => $on($c)->webhookDeliveries->retry($id, $o),
        "POST $prefix/operations/{operationId}/cancel" => fn ($c, $o) => $on($c)->operations->cancel($id, $o),
    ];
}
$named = array_keys($calls);
sort($named);
sort($required);
check($named === $required, 'The API description and this test name the same operations: '.implode(', ', [...array_diff($named, $required),...array_diff($required, $named)]));

foreach ($calls as $operation => $call) {
    [$method,$template] = explode(' ', $operation);
    $pattern = '#^'.preg_replace('/\\\\\{[^}]+\\\\\}/', '[^/]+', preg_quote($template, '#')).'$#D';
    // A function invocation is never retried: its code may have run.
    $retried = !str_ends_with($operation, '/invocations');
    $history = [];
    $failure = jsonResponse([], 503, ['retry-after' => '0']);
    $client = new Polymorfa\Client($credential, http:mocked([...($retried ? [$failure] : []),jsonResponse(['data' => []]),jsonResponse(['data' => []])], $history));
    $call($client, null);
    check(count($history) === ($retried ? 2 : 1), 'Attempts of '.$operation);
    $first = $history[0]['request'];
    check($first->getMethod() === $method && preg_match($pattern, $first->getUri()->getPath()) === 1, 'Route of '.$operation.': '.$first->getUri()->getPath());
    $generated = $first->getHeaderLine('Idempotency-Key');
    check(strlen($generated) >= 32 && end($history)['request']->getHeaderLine('Idempotency-Key') === $generated, 'One generated key for every attempt of '.$operation);
    $call($client, new Polymorfa\RequestOptions(idempotencyKey:'caller-key'));
    check(end($history)['request']->getHeaderLine('Idempotency-Key') === 'caller-key', 'Supplied key of '.$operation);
}
echo count($calls)." operations send the idempotency key they require.\n";
