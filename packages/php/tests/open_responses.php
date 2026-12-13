<?php

declare(strict_types=1);

// New enum values and fields reach the caller unchanged. Older SDKs must keep working as the API grows.
$future = ['status' => 'future_status','pauseReason' => 'future_reason','experimentOutcome' => ['state' => 'future_state','detail' => 1],'futureField' => ['x' => 1]] + $campaign;
$history = [];
$client = new Polymorfa\Client($credential, http:mocked([jsonResponse(['data' => $future]),jsonResponse(['data' => [$future]])], $history));
check($client->campaigns->retrieve('campaign', ['projectId' => 'project'])->data['data'] === $future, 'Unknown campaign values');
check($client->campaigns->list(['projectId' => 'project'])->data['data'] === [$future], 'Unknown campaign values in a list');
$history = [];
$futureRecipient = ['status' => 'future_status','failureReason' => 'future_reason','futureField' => true] + $recipient;
$messaging = new Polymorfa\MessagingClient($credential, http:mocked([
    jsonResponse(['success' => true,'data' => [$futureRecipient],'page' => ['nextCursor' => null,'hasMore' => false]]),
    jsonResponse(['success' => true,'data' => ['connectionId' => 'connection','name' => 'support','tenantId' => 'team','testMode' => false,'type' => 'whatsapp','method' => 'future_method','status' => 'FUTURE','createdAt' => 'now','updatedAt' => 'now','connections' => [],'futureField' => 1]]),
], $history));
check($messaging->campaigns->listRecipients('project', 'campaign')->data['data'] === [$futureRecipient], 'Unknown recipient values');
check($messaging->connections->retrieve('support')->data['data']['method'] === 'future_method', 'Unknown connection method');

// The phone offline start day is accepted by every webhook create and update.
$hook = ['url' => 'https://example.com/webhooks','phoneOfflineStartDay' => 9];
$sent = static function (array $history): array {
    $request = end($history)['request'];
    return [$request->getMethod().' '.$request->getUri()->getPath(),json_decode((string)$request->getBody(), true)];
};
$history = [];
$client = new Polymorfa\Client($credential, http:mocked(array_map(static fn () => jsonResponse(['data' => []]), range(1, 4)), $history));
foreach (['/platform' => $client,'/platform/projects/project' => $client->project('project')] as $prefix => $owner) {
    $owner->webhooks->create($hook + ['eventTypes' => []]);
    check($sent($history) === ['POST '.$prefix.'/webhooks',$hook + ['eventTypes' => []]], 'Webhook create '.$prefix);
    $owner->webhooks->update('webhook', ['phoneOfflineStartDay' => 13]);
    check($sent($history) === ['PATCH '.$prefix.'/webhooks/webhook',['phoneOfflineStartDay' => 13]], 'Webhook update '.$prefix);
}
$history = [];
$messaging = new Polymorfa\MessagingClient($credential, region:'br', http:mocked(array_map(static fn () => jsonResponse(['success' => true,'data' => []]), range(1, 4)), $history));
$messaging->webhooks->create($hook);
check($sent($history) === ['POST /messaging/webhooks',$hook], 'Messaging webhook create');
$messaging->webhooks->update('webhook', ['phoneOfflineStartDay' => 7]);
check($sent($history) === ['PUT /messaging/webhooks/webhook',['phoneOfflineStartDay' => 7]], 'Messaging webhook update');

// Terms can be accepted with the call setting that needs them.
$callSettings = ['hostCloudApiCalls' => true,'acceptTerms' => '2026-12-01','termsLocale' => 'pt-BR'];
$messaging->voip->updateCallSettings('support', $callSettings);
check($sent($history) === ['PUT /platform/connections/support/call-settings',$callSettings], 'Call settings accept terms');

$quickLink = ['projectId' => 'project','region' => 'auto','autoRegionTarget' => 'customer'];
$messaging->quickLinks->create($quickLink);
check($sent($history) === ['POST /platform/quicklinks',$quickLink], 'QuickLink region');

// Client rules replace the stored rules, so both required fields must be present.
$history = [];
$messaging = new Polymorfa\MessagingClient($credential, http:mocked([], $history));
foreach ([[],['enabled' => true],['recipientMode' => 'conversation'],['enabled' => null,'recipientMode' => 'none']] as $rules) {
    raises(fn () => $messaging->clientTokens->updateRules('support', $rules), Polymorfa\ConfigurationException::class);
}
check($history === [], 'Incomplete client rules are not sent');
foreach ([['url' => ''],['url' => 'https://example.com/a','emojis' => array_fill(0, 11, '+1')],['base64' => 'YQ==','accessibilityLabel' => 1],['forwardMedia' => 'x']] as $sticker) {
    raises(fn () => $messaging->messages->send('support', ['conversation' => ['id' => 'chat'],'content' => ['sticker' => $sticker]]), Polymorfa\ConfigurationException::class);
}
check($history === [], 'An invalid sticker is not sent');
echo "Open responses and current request fields passed.\n";
