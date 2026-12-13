<?php

declare(strict_types=1);

$testingBase = '/messaging/testing/projects/project/connections/support%20%2Fa';
$outbound = ['messageId' => 'wamid/1','to' => '+15555550123','type' => 'text','text' => 'Hi','status' => 'held','handledBy' => 'cloud_api','overrideId' => 'override','createdAt' => '2026-12-01T00:00:00Z','updatedAt' => '2026-12-01T00:00:00Z'];
$override = ['overrideId' => 'override','to' => '+15555550123','outcome' => 'fail','error' => ['code' => 131026],'expiresAt' => '2026-12-01T00:01:00Z'];
$overrideInput = ['to' => '+15555550123','outcome' => 'fail','error' => ['code' => 131026],'expiresInSeconds' => 60];
$inbound = ['from' => '+15555550123','message' => ['type' => 'text','text' => 'Hello']];
$historyMessage = ['id' => 'message','senderPhone' => '+15555550123','text' => 'Earlier','timestamp' => 1,'fromMe' => false];
nativeCases([
 ['GET',$testingBase,null,['connection' => 'support /a','method' => 'hybrid','tier' => 'pro','actions' => ['cloud.read','a.future_action']],fn ($c) => $c->testing->getConnection('project', 'support /a')],
 ['GET',$testingBase.'/phone',null,['connection' => 'support /a','phone' => '+15555550123','online' => true,'devices' => [['deviceId' => 2]]],fn ($c) => $c->testing->getPhone('project', 'support /a')],
 ['POST',$testingBase.'/phone/messages',['to' => '+15555550124','text' => 'Hi'],['connection' => 'support /a','to' => '+15555550124','messageId' => 'message'],fn ($c) => $c->testing->sendPhoneMessage('project', 'support /a', ['to' => '+15555550124','text' => 'Hi']),null,['status' => 202]],
 ['POST',$testingBase.'/phone/devices/2/unlink',null,['connection' => 'support /a','deviceId' => 2,'unlinked' => true],fn ($c) => $c->testing->unlinkPhoneDevice('project', 'support /a', 2)],
 ['PUT',$testingBase.'/phone/account-mode',['accountType' => 'business_app'],['connection' => 'support /a','accountType' => 'business_app','primaryPlatform' => 'android','changed' => true,'unlinkedDevices' => [2]],fn ($c) => $c->testing->setAccountMode('project', 'support /a', ['accountType' => 'business_app'])],
 ['GET',$testingBase.'/cloud',null,['connection' => 'support /a','businessNumber' => '+15555550100','method' => 'hybrid','overrides' => [$override],'messages' => [$outbound],'failureCodes' => [['code' => 131026,'title' => 'Undeliverable']]],fn ($c) => $c->testing->getCloud('project', 'support /a')],
 ['GET',$testingBase.'/cloud/messages?after=cursor&limit=10&customer=%2B15555550123',null,['data' => [['direction' => 'outbound'] + $outbound],'nextCursor' => null],fn ($c) => $c->testing->listCloudMessages('project', 'support /a', ['after' => 'cursor','limit' => 10,'customer' => '+15555550123'])],
 ['GET',$testingBase.'/cloud/outbound?limit=1',null,['data' => [$outbound],'nextCursor' => 'next'],fn ($c) => $c->testing->listCloudOutbound('project', 'support /a', ['limit' => 1])],
 ['GET',$testingBase.'/cloud/outbound/wamid%2F1',null,$outbound,fn ($c) => $c->testing->getCloudOutbound('project', 'support /a', 'wamid/1')],
 ['POST',$testingBase.'/cloud/outbound/wamid%2F1/status',['status' => 'failed','error' => ['code' => 131047]],$outbound,fn ($c) => $c->testing->setCloudOutboundStatus('project', 'support /a', 'wamid/1', ['status' => 'failed','error' => ['code' => 131047]])],
 ['POST',$testingBase.'/cloud/inbound',$inbound,['messageId' => 'wamid/2','acceptedAt' => '2026-12-01T00:00:00Z'],fn ($c) => $c->testing->sendCloudInbound('project', 'support /a', $inbound),null,['status' => 202]],
 ['POST',$testingBase.'/cloud/delivery-overrides',$overrideInput,$override,fn ($c) => $c->testing->createCloudDeliveryOverride('project', 'support /a', $overrideInput),null,['status' => 201]],
 ['POST',$testingBase.'/events',['event' => 'message.received','overrides' => ['text' => 'Hi']],['event' => 'message.received','connection' => 'support /a','delivery' => 'simulated','eventId' => null,'source' => 'runtime'],fn ($c) => $c->testing->triggerEvent('project', 'support /a', ['event' => 'message.received','overrides' => ['text' => 'Hi']])],
 ['GET','/messaging/testing/projects/project/scenarios/event-fixtures',null,['fixtures' => [['name' => 'message.received','description' => 'A message','overrides' => ['text']]]],fn ($c) => $c->testing->listEventFixtures('project')],
 ['POST','/messaging/testing/projects/project/scenarios/history-fixtures',['messages' => [$historyMessage]],['fixtureId' => 'fixture'],fn ($c) => $c->testing->createHistoryFixture('project', ['messages' => [$historyMessage]])],
], fn ($credential, $url) => new Polymorfa\MessagingClient($credential, baseUrl:$url));

$history = [];
$client = new Polymorfa\MessagingClient($credential, region:'br', http:mocked([new GuzzleHttp\Psr7\Response(204, ['x-request-id' => 'req_test'])], $history));
$deleted = $client->testing->deleteCloudDeliveryOverride('project', 'support /a', 'override/1');
check($deleted->data === null && $deleted->metadata->requestId === 'req_test', 'A deleted override has no data');
check($history[0]['request']->getMethod() === 'DELETE' && (string)$history[0]['request']->getUri() === 'https://br.messaging.polymorfa.com'.$testingBase.'/cloud/delivery-overrides/override%2F1', 'Delete override route');

// A future value in a status field is returned as sent.
$history = [];
$client = new Polymorfa\MessagingClient($credential, http:mocked([jsonResponse(['connection' => 's','accountType' => 'future_app','primaryPlatform' => 'future_os','changed' => true,'unlinkedDevices' => [],'extra' => 1])], $history));
check($client->testing->setAccountMode('project', 's', ['accountType' => 'business_app'])->data['accountType'] === 'future_app', 'Unknown account type');

$browser = new Polymorfa\MessagingClient(Polymorfa\Credential::clientToken('pmfa_ct_Zml4dHVyZQ'));
raises(fn () => $browser->testing->getCloud('project', 's'), Polymorfa\ConfigurationException::class);
raises(fn () => $browser->testing->deleteCloudDeliveryOverride('project', 's', 'override'), Polymorfa\ConfigurationException::class);
echo "16 Testing methods passed.\n";
