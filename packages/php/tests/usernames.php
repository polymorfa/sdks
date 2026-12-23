<?php

declare(strict_types=1);

use GuzzleHttp\Client as HttpClient;
use GuzzleHttp\Exception\ConnectException;
use GuzzleHttp\Psr7\Request;
use Polymorfa\{AuthorizationException, ConflictException, ConnectionException, ErrorCodes, MessagingClient, NotFoundException, RateLimitException, RequestOptions, ValidationException};

$key = 'AB12CD';
$keyed = ['username' => 'example', 'usernameKey' => $key];
$own = ['success' => true, 'data' => ['username' => 'acme', 'state' => 'ACTIVE', 'hasKey' => true]];
$ok = ['success' => true];
$once = new RequestOptions(maxNetworkRetries: 0);
// Only SDK frames: the closures in this file hold the key themselves.
$sdkTrace = fn (Throwable $error): string => print_r(array_filter($error->getTrace(), fn (array $frame): bool => str_starts_with($frame['class'] ?? '', 'Polymorfa\\')), true);
$cases = [
    ['GET', '/profile/username', null, $own, fn ($c) => $c->profile->getUsername('s')],
    ['GET', '/profile/username/availability?username=acme', null, ['success' => true, 'data' => ['available' => false, 'suggestions' => ['acme_shop']]], fn ($c) => $c->profile->checkUsername('s', 'acme')],
    ['PUT', '/profile/username', ['username' => 'acme'], $ok, fn ($c) => $c->profile->setUsername('s', ['username' => 'acme'])],
    ['DELETE', '/profile/username', null, $ok, fn ($c) => $c->profile->deleteUsername('s')],
    ['PUT', '/profile/username/key', ['key' => $key], $ok, fn ($c) => $c->profile->setUsernameKey('s', ['key' => $key])],
    ['PUT', '/profile/username/key', ['key' => '0042'], $ok, fn ($c) => $c->profile->setUsernameKey('s', ['key' => '0042'])],
    ['DELETE', '/profile/username/key', null, $ok, fn ($c) => $c->profile->deleteUsernameKey('s')],
    ['GET', '/identities/resolve?username=example&usernameKey=AB12CD', null, ['success' => true, 'data' => ['id' => '42']], fn ($c) => $c->identities->resolve('s', $keyed)],
    ['POST', '/messages/send', ['conversation' => ['username' => 'example'], 'content' => ['text' => 'Hello']], $ok, fn ($c) => $c->messages->send('s', ['conversation' => ['username' => 'example'], 'content' => ['text' => 'Hello']])],
    ['POST', '/messages/send', ['conversation' => $keyed, 'content' => ['text' => 'Hello']], $ok, fn ($c) => $c->messages->send('s', ['conversation' => $keyed, 'content' => ['text' => 'Hello']])],
    ['POST', '/messages/seen', ['conversation' => $keyed, 'id' => '1'], $ok, fn ($c) => $c->messages->markSeen('s', ['conversation' => $keyed, 'id' => '1'])],
    ['POST', '/messages/typing', ['conversation' => $keyed, 'state' => 'typing'], $ok, fn ($c) => $c->messages->setTyping('s', ['conversation' => $keyed, 'state' => 'typing'])],
    ['POST', '/messages/react', ['conversation' => $keyed, 'id' => '1', 'reaction' => '+'], $ok, fn ($c) => $c->messages->react('s', ['conversation' => $keyed, 'id' => '1', 'reaction' => '+'])],
    ['POST', '/messages/star', ['conversation' => $keyed, 'id' => '1', 'star' => true], $ok, fn ($c) => $c->messages->star('s', ['conversation' => $keyed, 'id' => '1', 'star' => true])],
    // Beside another selector the username is only information, so its length is not checked.
    ['POST', '/messages/star', ['conversation' => ['id' => '42', 'username' => 'x'], 'id' => '1', 'star' => true], $ok, fn ($c) => $c->messages->star('s', ['conversation' => ['id' => '42', 'username' => 'x'], 'id' => '1', 'star' => true])],
];
foreach ($cases as [$method, $path, $body, $fixture, $invoke]) {
    $history = [];
    $result = $invoke(new MessagingClient($credential, http: mocked([jsonResponse($fixture)], $history)));
    $request = $history[0]['request'];
    check($request->getMethod() === $method && $request->getRequestTarget() === '/messaging/s'.$path, 'Username request: '.$path);
    check(json_decode((string) $request->getBody(), true) === $body && $result->data === $fixture, 'Username body: '.$path);
}

$history = [];
$client = new MessagingClient($credential, http: mocked([], $history));
$invalid = [
    ['username', fn () => $client->profile->setUsername('s', ['username' => 'ab'])],
    ['username', fn () => $client->profile->checkUsername('s', str_repeat('a', 36))],
    ['username', fn () => $client->profile->checkUsername('s', str_repeat("\u{1F600}", 18))],
    ['username', fn () => $client->identities->resolve('s', ['username' => 'ab'])],
    ['usernameKey', fn () => $client->identities->resolve('s', ['id' => '42', 'usernameKey' => '1234'])],
    ['conversation.usernameKey', fn () => $client->messages->star('s', ['conversation' => ['id' => '42', 'usernameKey' => '1234'], 'id' => '1', 'star' => true])],
    ['conversation.username', fn () => $client->messages->setTyping('s', ['conversation' => ['username' => 'ab'], 'state' => 'typing'])],
    ['conversation', fn () => $client->messages->react('s', ['conversation' => [], 'id' => '1', 'reaction' => '+'])],
];
foreach (['ab12cd', '12345', 'AB12C', "AB12CD\n", ''] as $bad) {
    $invalid[] = ['key', fn () => $client->profile->setUsernameKey('s', ['key' => $bad])];
    $invalid[] = ['usernameKey', fn () => $client->identities->resolve('s', ['username' => 'example', 'usernameKey' => $bad])];
    $invalid[] = ['conversation.usernameKey', fn () => $client->messages->markSeen('s', ['conversation' => ['username' => 'example', 'usernameKey' => $bad], 'id' => '1'])];
}
foreach ($invalid as [$param, $invoke]) {
    $error = raises($invoke, ValidationException::class);
    check($error->param === $param && $error->errorCode === 'invalid_parameter', 'Username error field: '.$param);
    check(!str_contains($sdkTrace($error).$error->getMessage(), 'ab12cd'), 'Username key in a validation error');
}
check($history === [], 'An invalid username request was sent');

$codes = [
    [409, 'username_not_available', ConflictException::class], [429, 'username_change_limit', RateLimitException::class],
    [403, 'username_change_blocked', AuthorizationException::class], [404, 'username_not_found', NotFoundException::class],
    [400, 'username_key_required', ValidationException::class], [429, 'username_key_rate_limited', RateLimitException::class],
];
foreach ($codes as [$status, $code, $type]) {
    $history = [];
    $client = new MessagingClient($credential, http: mocked([jsonResponse(['error' => ['code' => $code, 'message' => 'Readable.', 'details' => ['usernameKey' => $key]]], $status)], $history));
    $error = raises(fn () => $client->identities->resolve('s', $keyed, $once), $type);
    check($error->errorCode === $code && ErrorCodes::isKnown($code), 'Username error code: '.$code);
    check(!str_contains(print_r($error->details, true).$sdkTrace($error), $key), 'Username key in an API error');
}

$client = new MessagingClient($credential, http: new HttpClient(['handler' => fn () => throw new ConnectException('No route to ?usernameKey='.$key, new Request('GET', 'https://example.com'))]));
$error = raises(fn () => $client->identities->resolve('s', $keyed, $once), ConnectionException::class);
check(!str_contains($error->getMessage().$sdkTrace($error), $key) && $error->getPrevious() === null, 'Username key in a connection error');
echo count($cases)." username operations, ".count($invalid)." refusals and ".count($codes)." error codes passed.\n";
