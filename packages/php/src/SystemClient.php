<?php

declare(strict_types=1);

namespace Polymorfa;

use GuzzleHttp\ClientInterface;

final readonly class SystemClient
{
    private HttpTransport $transport;
    /**
     * @param 'eu'|'br' $region Region of the Connections this client works with.
     * @param ?string $baseUrl Sends every request to one origin, such as a local server or a proxy.
     * @param ?string $platformBaseUrl Replaces the Platform API origin.
     * @param ?string $messagingBaseUrl Replaces the Messaging API origin.
     */
    public function __construct(string $region = 'eu', ?string $baseUrl = null, ?string $platformBaseUrl = null, ?string $messagingBaseUrl = null, string $apiVersion = HttpTransport::API_VERSION, float $timeout = 30, int $maxNetworkRetries = 2, ?string $proxy = null, ?ClientInterface $http = null)
    {
        $this->transport = new HttpTransport(null, $region, $baseUrl, $platformBaseUrl, $messagingBaseUrl, $apiVersion, $timeout, $maxNetworkRetries, $proxy, $http);
    }
    /** @return ApiResponse<array{status:string,uptime:string,version:string,env:string}> */
    public function status(?RequestOptions $options = null): ApiResponse
    { /** @var ApiResponse<array{status:string,uptime:string,version:string,env:string}> */ return $this->transport->request('GET', '/messaging/info/status', options:$options);
    }
    /** @return ApiResponse<array{version:string,buildTime:string,env:string,apiVersion:string,minSupportedVersion:string}> */
    public function version(?RequestOptions $options = null): ApiResponse
    { /** @var ApiResponse<array{version:string,buildTime:string,env:string,apiVersion:string,minSupportedVersion:string}> */ return $this->transport->request('GET', '/messaging/info/version', options:$options);
    }
    /** @return ApiResponse<array{status:string,checks:array<string,array{status:string,error?:string}>}> */
    public function health(?RequestOptions $options = null): ApiResponse
    { /** @var ApiResponse<array{status:string,checks:array<string,array{status:string,error?:string}>}> */ return $this->transport->request('GET', '/health', options:$options);
    }
    /** @return ApiResponse<array{status:string}> */
    public function ping(?RequestOptions $options = null): ApiResponse
    { /** @var ApiResponse<array{status:string}> */ return $this->transport->request('GET', '/ping', options:$options);
    }
}
