<?php

declare(strict_types=1);

namespace Polymorfa\Resources;

use Polymorfa\{ApiResponse, HttpTransport, RequestOptions};

final class DataRights extends PlatformResource
{
    public function __construct(HttpTransport $transport)
    {
        parent::__construct($transport, '/platform/data');
    }

    /** @return ApiResponse<array<string,mixed>> */
    public function getInventory(?string $locale = null, ?RequestOptions $options = null): ApiResponse
    {
        /** @var ApiResponse<array<string,mixed>> */
        return $this->request('GET', $this->prefix.'/inventory', query: $locale !== null ? ['locale' => $locale] : [], options: $options);
    }

    /** @return ApiResponse<array<string,mixed>> */
    public function listExports(?RequestOptions $options = null): ApiResponse
    {
        /** @var ApiResponse<array<string,mixed>> */
        return $this->request('GET', $this->prefix.'/exports', options: $options);
    }

    /**
     * @param array{locale?:string} $body
     * @return ApiResponse<array<string,mixed>>
     */
    public function createExport(array $body = [], ?RequestOptions $options = null): ApiResponse
    {
        /** @var ApiResponse<array<string,mixed>> */
        return $this->request('POST', $this->prefix.'/exports', $body === [] ? null : $body, options: $options);
    }

    /** @return ApiResponse<array<string,mixed>> */
    public function getExport(string $exportId, ?RequestOptions $options = null): ApiResponse
    {
        /** @var ApiResponse<array<string,mixed>> */
        return $this->request('GET', $this->prefix.'/exports/'.self::segment($exportId), options: $options);
    }

    /** @return ApiResponse<array<string,mixed>> */
    public function issueDownloadLink(string $exportId, string $partId, ?RequestOptions $options = null): ApiResponse
    {
        /** @var ApiResponse<array<string,mixed>> */
        return $this->request(
            'POST',
            $this->prefix.'/exports/'.self::segment($exportId).'/parts/'.self::segment($partId).'/download-link',
            options: $options,
        );
    }

    /** @return ApiResponse<string> */
    public function downloadPart(string $exportId, string $partId, string $token, ?RequestOptions $options = null): ApiResponse
    {
        [$response, $metadata] = $this->transport->openStream(
            'GET',
            $this->prefix.'/exports/'.self::segment($exportId).'/parts/'.self::segment($partId).'/download',
            query: ['token' => $token],
            options: $options,
            accept: 'application/zip, application/octet-stream',
        );
        try {
            $body = $response->getBody()->getContents();
        } finally {
            $response->getBody()->close();
        }
        return new ApiResponse($body, $metadata);
    }

    /** @return ApiResponse<array<string,mixed>> */
    public function listRequests(?RequestOptions $options = null): ApiResponse
    {
        /** @var ApiResponse<array<string,mixed>> */
        return $this->request('GET', $this->prefix.'/requests', options: $options);
    }

    /**
     * @param array{requestType:string,jurisdiction?:string,details:string,locale?:string} $body
     * @return ApiResponse<array<string,mixed>>
     */
    public function createRequest(array $body, ?RequestOptions $options = null): ApiResponse
    {
        /** @var ApiResponse<array<string,mixed>> */
        return $this->request('POST', $this->prefix.'/requests', $body, options: $options);
    }
}
