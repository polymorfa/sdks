<?php

declare(strict_types=1);

$platformHost = 'https://eu.platform.polymorfa.com';
$euHost = 'https://eu.messaging.polymorfa.com';
$brHost = 'https://br.messaging.polymorfa.com';
$origin = static function (array $entry): string {
    $uri = $entry['request']->getUri();
    return $uri->getScheme().'://'.$uri->getAuthority();
};

// Every route in the shared routing fixture, for both regions. No connection is opened.
$routing = json_decode(file_get_contents(dirname(__DIR__, 3).'/contracts/fixtures/regional-routing.v1.json'), true, flags:JSON_THROW_ON_ERROR);
check($routing['hosts'] === ['platform' => $platformHost,'messaging' => ['eu' => $euHost,'br' => $brHost]], 'Published hosts');
check(count($routing['cases']) > 500, 'Routing fixture is present');
foreach (['eu' => $euHost,'br' => $brHost] as $region => $messagingHost) {
    $history = [];
    $client = new Polymorfa\Client($credential, region:$region, http:mocked(array_map(static fn () => jsonResponse(['data' => []]), $routing['cases']), $history));
    foreach ($routing['cases'] as $index => $case) {
        $client->raw->request($case['method'], $case['path'], options:new Polymorfa\RequestOptions(maxNetworkRetries:0));
        $sent = $history[$index]['request'];
        check($origin($history[$index]) === ($case['service'] === 'platform' ? $platformHost : $messagingHost), $region.' '.$case['method'].' '.$case['path']);
        check($sent->getUri()->getPath() === $case['path'] && $sent->getHeaderLine('Authorization') === $credential->authorization(), 'Path and credential '.$case['path']);
    }
}
check(Polymorfa\ApiHosts::service('HEAD', '/platform/projects') === Polymorfa\ApiHosts::service('GET', '/platform/projects'), 'HEAD follows GET');
check(Polymorfa\ApiHosts::service('GET', '/platform/not-a-known-route') === 'messaging', 'An unknown route belongs to Messaging');

$error = raises(fn () => new Polymorfa\Client($credential, region:'us'), Polymorfa\ConfigurationException::class);
check(str_contains($error->getMessage(), 'eu, br'), 'An invalid region names the valid ones');
raises(fn () => new Polymorfa\CallsOptions(region:'us'), Polymorfa\ConfigurationException::class);

// One override covers both services. A service override is more specific.
$send = static function (array $arguments, callable $call) use ($credential, $origin): string {
    $history = [];
    $client = new Polymorfa\Client($credential, ...$arguments, http:mocked([jsonResponse(['data' => []])], $history));
    $call($client);
    return $origin($history[0]);
};
$platformCall = static fn (Polymorfa\Client $client) => $client->raw->request('GET', '/platform/projects');
$messagingCall = static fn (Polymorfa\Client $client) => $client->raw->request('GET', '/messaging/webhooks');
check($send(['baseUrl' => 'https://api.example'], $platformCall) === 'https://api.example' && $send(['baseUrl' => 'https://api.example'], $messagingCall) === 'https://api.example', 'baseUrl covers both services');
$split = ['baseUrl' => 'https://api.example','platformBaseUrl' => 'https://platform.example','messagingBaseUrl' => 'https://messaging.example'];
check($send($split, $platformCall) === 'https://platform.example' && $send($split, $messagingCall) === 'https://messaging.example', 'Service overrides win');
check($send(['region' => 'br','platformBaseUrl' => 'https://platform.example'], $messagingCall) === $brHost, 'An override of one service keeps the other');
foreach (['http://api.example','https://user:secret@api.example','https://api.example/v1','https://api.example?x=1','api.example'] as $bad) {
    foreach (['baseUrl','platformBaseUrl','messagingBaseUrl'] as $name) {
        raises(fn () => new Polymorfa\Client($credential, ...[$name => $bad]), Polymorfa\ConfigurationException::class);
    }
}
check($send(['baseUrl' => 'http://127.0.0.1:9'], $platformCall) === 'http://127.0.0.1:9', 'Loopback HTTP is allowed');

// Raw requests can name the service of a route this version does not know.
check($send([], fn ($client) => $client->raw->request('GET', '/platform/future', service:'platform')) === $platformHost, 'Explicit Platform service');
check($send(['region' => 'br'], fn ($client) => $client->raw->request('GET', '/platform/projects', service:'messaging')) === $brHost, 'Explicit Messaging service');
raises(fn () => $send([], fn ($client) => $client->raw->request('GET', '/platform/projects', service:'other')), Polymorfa\ConfigurationException::class);
check($send([], fn ($client) => $client->raw->paginate('GET', '/platform/future', static fn ($data) => ['items' => $data['data']], service:'platform')) === $platformHost, 'Explicit service on a page');
foreach (['/messaging/../platform/projects','/platform/%2e%2e/projects','/platform/./projects','//other.example/platform','/platform/projects?x=1','platform/projects'] as $path) {
    $history = [];
    $client = new Polymorfa\Client($credential, http:mocked([], $history));
    raises(fn () => $client->raw->request('GET', $path), Polymorfa\PolymorfaException::class);
    check($history === [], 'A rewritten path is refused before it is sent');
}

// A wrong host answers 421. Trying it again cannot help, and no other host is tried.
$history = [];
$client = new Polymorfa\Client($credential, http:mocked([jsonResponse(['error' => ['code' => 'misdirected_request']], 421)], $history));
$error = raises(fn () => $client->raw->request('GET', '/platform/projects'), Polymorfa\PolymorfaException::class);
check($error->status === 421 && count($history) === 1, '421 is not retried');

// The other clients follow the same rules.
$history = [];
(new Polymorfa\SystemClient(region:'br', http:mocked([jsonResponse(['status' => 'ok','checks' => []]),jsonResponse(['status' => 'ok'])], $history)))->health();
check($origin($history[0]) === $platformHost && $history[0]['request']->getHeaderLine('Authorization') === '', 'Health uses Platform without a credential');
$history = [];
$project = (new Polymorfa\Client($credential, region:'br', http:mocked([jsonResponse(['data' => []]),jsonResponse(['data' => []])], $history)))->project('00000000-0000-4000-8000-000000000001');
$project->raw->request('GET', '/events');
$project->functions->list();
check($origin($history[0]) === $brHost && $origin($history[1]) === (Polymorfa\ApiHosts::service('GET', '/platform/functions') === 'platform' ? $platformHost : $brHost), 'A project client keeps the region');
$history = [];
$messaging = new Polymorfa\MessagingClient($credential, region:'br', http:mocked([jsonResponse(['success' => true,'data' => []]),jsonResponse(['success' => true,'data' => []]),new GuzzleHttp\Psr7\Response(302, ['location' => '/media/file'])], $history));
$messaging->webhooks->list();
$messaging->quickLinks->retrieve('link');
check($origin($history[0]) === $brHost && $origin($history[1]) === (Polymorfa\ApiHosts::service('GET', '/platform/quicklinks/link') === 'platform' ? $platformHost : $brHost), 'A Messaging client routes QuickLinks');
check($messaging->media->downloadUrl('media')->url === $brHost.'/media/file', 'A relative media URL belongs to Messaging');

foreach (['eu' => $euHost,'br' => $brHost] as $region => $host) {
    $socketUrl = null;
    $socket = new Polymorfa\MediaSocket(Polymorfa\Credential::clientToken('pmfa_ct_Zml4dHVyZQ'), 'call', 'connection_1', region:$region, connector:static function (string $url) use (&$socketUrl): never {
        $socketUrl = $url;
        throw new Polymorfa\ConnectionException('stopped');
    });
    raises(fn () => $socket->connect(), Polymorfa\PolymorfaException::class);
    check($socketUrl === 'wss'.substr($host, 5).'/voip/calls/call/media', 'Call media uses the '.$region.' Messaging host');
    check((new Polymorfa\CallsOptions(region:$region))->origin() === $host, 'Calls use the '.$region.' Messaging host');
}

foreach (new RecursiveIteratorIterator(new RecursiveDirectoryIterator(__DIR__.'/../src', FilesystemIterator::SKIP_DOTS)) as $file) {
    check(!str_contains(file_get_contents($file->getPathname()), 'api.polymorfa.com'), 'No reference to the retired host: '.$file->getFilename());
}
echo count($routing['cases'])." routes on two regional Messaging hosts and the Platform host passed.\n";
