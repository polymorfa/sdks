<?php

declare(strict_types=1);

namespace Polymorfa;

use GuzzleHttp\ClientInterface;

final readonly class BridgeClient
{
    public Resources\BridgeRoutes $routes;
    /**
     * @param 'eu'|'br' $region Region of the Connections this client works with.
     * @param ?string $baseUrl Sends every request to one origin, such as a local server or a proxy.
     * @param ?string $platformBaseUrl Replaces the Platform API origin.
     * @param ?string $messagingBaseUrl Replaces the Messaging API origin.
     */
    public function __construct(Credential $credential, string $region = 'eu', ?string $baseUrl = null, ?string $platformBaseUrl = null, ?string $messagingBaseUrl = null, string $apiVersion = HttpTransport::API_VERSION, float $timeout = 30, int $maxNetworkRetries = 2, ?string $proxy = null, ?ClientInterface $http = null)
    {
        if ($credential->kind !== 'project_token') {
            throw new ConfigurationException('credential');
        } $this->routes = new Resources\BridgeRoutes(new HttpTransport($credential, $region, $baseUrl, $platformBaseUrl, $messagingBaseUrl, $apiVersion, $timeout, $maxNetworkRetries, $proxy, $http));
    }
}
