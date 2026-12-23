<?php

declare(strict_types=1);

$hash = str_repeat('A', 43).'=';
$stickerDescriptor = ['directPath' => '/v/sticker','mediaKey' => $hash,'fileSha256' => $hash,'fileEncSha256' => $hash,'mimeType' => 'application/was','stickerType' => 'lottie'];
$stored = ['fileSha256' => $hash,'favorite' => true,'lastStickerSentTs' => 10,'descriptor' => $stickerDescriptor,'stickerType' => 'lottie','emojis' => ['+1']];
$envelope = static fn (array $data): array => ['success' => true,'data' => $data];
$stickerSent = $envelope(['id' => 'message','whatsapp_ids' => ['linked_devices' => 'provider'],'conversation' => ['id' => 'chat'],'content' => ['sticker' => ['url' => 'https://example.com/a.webp']],'status' => 'sent']);
$pack = ['id' => 'pack','name' => 'Pack','publisher' => 'Example','items' => [['url' => 'https://example.com/a.webp','emojis' => ['+1']]],'trayIcon' => ['url' => 'https://example.com/tray.png']];
nativeCases([
 ['GET','/messaging/support/stickers?collection=favorite&limit=10&cursor=c1',null,$envelope([$stored]) + ['nextCursor' => 'c2'],fn ($c) => $c->stickers->list('support', ['collection' => 'favorite','limit' => 10,'cursor' => 'c1'])],
 ['PUT','/messaging/support/stickers/favorite',['fileSha256' => $hash,'favorite' => true,'descriptor' => $stickerDescriptor],$envelope(['status' => 'applied']),fn ($c) => $c->stickers->setFavorite('support', ['fileSha256' => $hash,'favorite' => true,'descriptor' => $stickerDescriptor])],
 ['POST','/messaging/support/stickers/recents/remove',['fileSha256' => $hash,'lastStickerSentTs' => 10],$envelope(['status' => 'applied']),fn ($c) => $c->stickers->removeRecent('support', ['fileSha256' => $hash,'lastStickerSentTs' => 10])],
 ['POST','/messaging/support/stickers/reuploads',['fileSha256s' => [$hash]],$envelope(['status' => 'requested','requestId' => 'request']),fn ($c) => $c->stickers->requestReupload('support', [$hash])],
 ['POST','/messaging/support/stickers/recents/bootstrap',null,$envelope(['status' => 'requested','requestId' => 'request']),fn ($c) => $c->stickers->requestRecents('support')],
 ['POST','/messaging/support/messages/send',['conversation' => ['id' => 'chat'],'content' => ['sticker' => ['url' => 'https://example.com/a.webp','emojis' => ['+1'],'accessibilityLabel' => 'Wave']]],$stickerSent,fn ($c) => $c->messages->send('support', ['conversation' => ['id' => 'chat'],'content' => ['sticker' => ['url' => 'https://example.com/a.webp','emojis' => ['+1'],'accessibilityLabel' => 'Wave']]])],
 ['POST','/messaging/support/messages/send',['conversation' => ['id' => 'chat'],'content' => ['sticker' => ['base64' => 'YWJj']]],$stickerSent,fn ($c) => $c->messages->send('support', ['conversation' => ['id' => 'chat'],'content' => ['sticker' => ['base64' => 'YWJj']]])],
 ['POST','/messaging/support/messages/send',['conversation' => ['id' => 'chat'],'content' => ['stickerPack' => $pack]],$envelope(['requestId' => 'accepted']),fn ($c) => $c->messages->send('support', ['conversation' => ['id' => 'chat'],'content' => ['stickerPack' => $pack]])],
], fn ($credential, $url) => new Polymorfa\MessagingClient($credential, baseUrl:$url));

$scope = ['kind' => 'connection','id' => 'connection'];
$acceptance = ['id' => 'acceptance','action' => 'accept','version' => '1','acceptedAt' => '2026-12-01T00:00:00Z','withdrawnAt' => null,'evidence' => 'explicit'];
$terms = ['key' => 'voip.cloud-sip','title' => 'Cloud API calls','scope' => $scope,'allowedScopes' => ['connection'],'waiver' => ['type' => 'ban_credit','trigger' => 'while_on','days' => 30],'termsUrl' => 'https://polymorfa.com/feature-terms','publication' => 'published','current' => null,'accepted' => false,'acceptance' => null];
$accept = ['scope' => $scope,'version' => '1','textDigest' => str_repeat('a', 64),'locale' => 'en'];
nativeCases([
 ['GET','/platform/feature-terms?scopeKind=connection&scopeId=connection&locale=pt-BR',null,['data' => ['items' => [$terms]]],fn ($c) => $c->featureTerms->list(['scopeKind' => 'connection','scopeId' => 'connection','locale' => 'pt-BR']),['items' => [$terms]]],
 ['POST','/platform/feature-terms/voip.cloud-sip/accept',$accept,['data' => $acceptance],fn ($c) => $c->featureTerms->accept('voip.cloud-sip', $accept),$acceptance],
 ['POST','/platform/feature-terms/voip.cloud-sip/withdraw',['scope' => $scope],['data' => ['action' => 'withdraw'] + $acceptance],fn ($c) => $c->featureTerms->withdraw('voip.cloud-sip', ['scope' => $scope]),['action' => 'withdraw'] + $acceptance],
 ['POST','/platform/connections/support%20%2Fa/inspector/claim/release',['expectedClaimedAt' => '2026-12-01T00:00:00Z'],['data' => ['released' => true]],fn ($c) => $c->connections->releaseInspectorClaim('support /a', ['expectedClaimedAt' => '2026-12-01T00:00:00Z'])],
], fn ($credential, $url) => new Polymorfa\Client($credential, baseUrl:$url));
$history = [];
$client = new Polymorfa\Client($credential, http:mocked([jsonResponse(['data' => null]),jsonResponse(['data' => ['released' => false]])], $history));
check($client->featureTerms->withdraw('voip.cloud-sip', ['scope' => $scope])->data === null, 'Nothing was accepted');
$client->connections->releaseInspectorClaim('support');
check((string)$history[1]['request']->getBody() === '{}', 'An empty release sends an object');
echo "Stickers, feature terms and Inspector claims passed.\n";
