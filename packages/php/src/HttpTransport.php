<?php

declare(strict_types=1);

namespace Polymorfa;

use GuzzleHttp\Client;
use GuzzleHttp\ClientInterface;
use GuzzleHttp\Exception\ConnectException;
use GuzzleHttp\Exception\RequestException;
use GuzzleHttp\Exception\TransferException;
use Psr\Http\Message\ResponseInterface;

final class HttpTransport
{
    public const SDK_VERSION = '0.1.0-dev.0';
    public const API_VERSION = '2026-09-22';
    private readonly ClientInterface $http;
    private readonly ApiHosts $hosts;

    public function __construct(
        private readonly ?Credential $credential,
        string $region = 'eu',
        ?string $baseUrl = null,
        ?string $platformBaseUrl = null,
        ?string $messagingBaseUrl = null,
        private readonly string $apiVersion = self::API_VERSION,
        private readonly float $timeout = 30,
        private readonly int $maxNetworkRetries = 2,
        ?string $proxy = null,
        ?ClientInterface $http = null,
    ) {
        new RequestOptions($timeout, $maxNetworkRetries, $apiVersion);
        $this->hosts = ApiHosts::resolve($region, $baseUrl, $platformBaseUrl, $messagingBaseUrl, $credential !== null);
        $this->http = $http ?? new Client(['proxy' => $proxy ?? '', 'allow_redirects' => false]);
    }

    public function credentialKind(): string
    {
        return $this->credential === null ? 'none' : $this->credential->kind;
    }

    /**
     * @param array<string,mixed> $query
     * @param 'platform'|'messaging'|null $service Overrides the generated route table.
     * @return array{ResponseInterface,ResponseMetadata}
     */
    public function openStream(
        string $method,
        string $path,
        array $query = [],
        mixed $body = null,
        ?RequestOptions $options = null,
        string $accept = 'application/json',
        ?float $readTimeout = null,
        ?string $service = null
    ): array {
        $options ??= new RequestOptions();
        if ($readTimeout !== null && ($readTimeout <= 0 || !is_finite($readTimeout))) {
            throw new ConfigurationException('readTimeout');
        }
        // The path picks the service, so a dot segment that a client would rewrite is refused.
        if (!str_starts_with($path, '/') || str_starts_with($path, '//') || strpbrk($path, "\\#?") !== false
            || array_intersect(['.', '..'], explode('/', rawurldecode($path))) !== [] || str_contains(rawurldecode($path), '\\')) {
            throw new ConfigurationException('path');
        }
        $headers = $options->headers;
        foreach ($headers as $name => $value) {
            if (in_array(strtolower($name), ['authorization', 'host', 'cookie', 'user-agent', 'polymorfa-version', 'idempotency-key', 'content-length'], true)) {
                throw new ConfigurationException('headers');
            }
        }
        if ($this->credential !== null) {
            $headers['Authorization'] = $this->credential->authorization();
        }
        $headers['Polymorfa-Version'] = $options->apiVersion ?? $this->apiVersion;
        $headers['User-Agent'] = 'polymorfa-php/' . self::SDK_VERSION . ' PHP/' . PHP_VERSION;
        $headers['Accept'] ??= $accept;
        if ($options->idempotencyKey !== null) {
            $headers['Idempotency-Key'] = $options->idempotencyKey;
        }
        $queryString = self::encodeQuery($query);
        $url = $this->hosts->forRequest($method, $path, $service) . $path . ($queryString === '' ? '' : '?' . $queryString);
        $safe = in_array($method, ['GET', 'HEAD', 'OPTIONS'], true) || $options->idempotencyKey !== null;
        $retries = $options->maxNetworkRetries ?? $this->maxNetworkRetries;
        for ($attempt = 1; $attempt <= $retries + 1; ++$attempt) {
            $options->cancellation?->throwIfCancelled();
            $receivedMetadata = null;
            $request = ['on_headers' => static function (ResponseInterface $received) use (&$receivedMetadata, $attempt): void {
                $receivedMetadata = ResponseMetadata::fromResponse($received, $attempt);
            }, 'headers' => $headers, 'http_errors' => false, 'allow_redirects' => false,
                'timeout' => $options->timeout ?? $this->timeout, 'read_timeout' => $readTimeout ?? $options->timeout ?? $this->timeout,
                'stream' => $accept !== 'application/json'];
            $binaryStream = null;
            if ($body instanceof BinaryRequestBody) {
                foreach (array_keys($request['headers']) as $name) {
                    if (strtolower($name) === 'content-type') {
                        unset($request['headers'][$name]);
                    }
                }
                $binaryStream = ($body->open)($options->cancellation);
                $request['body'] = $binaryStream;
                $request['headers']['Content-Type'] = $body->contentType;
                $request['headers']['Content-Length'] = (string) $body->length;
            } elseif ($body instanceof ContractJsonBody) {
                $request['body'] = $body->json;
                $hasContentType = false;
                foreach (array_keys($request['headers']) as $name) {
                    $hasContentType = $hasContentType || strtolower($name) === 'content-type';
                }
                if (!$hasContentType) {
                    $request['headers']['Content-Type'] = 'application/json';
                }
            } elseif ($body !== null) {
                $request['json'] = self::jsonBody($body);
            }
            if ($options->cancellation !== null) {
                $request['progress'] = static function () use ($options): void {
                    $options->cancellation->throwIfCancelled();
                };
            }
            try {
                $response = $this->http->request($method, $url, $request);
            } catch (ConnectException $error) {
                if ($binaryStream instanceof EncryptedUploadStream && $binaryStream->failure() !== null) {
                    throw $binaryStream->failure();
                }
                $options->cancellation?->throwIfCancelled();
                if ($receivedMetadata !== null && isset($receivedMetadata->headers['x-polymorfa-operation-id'])) {
                    $context = $error->getHandlerContext();
                    $type = ($context['errno'] ?? null) === 28 ? TimeoutException::class : ConnectionException::class;
                    throw new $type('The response body could not be read. Query operation status before retrying.', $type === TimeoutException::class ? 'request_timeout' : 'connection_error', status: $receivedMetadata->status, requestId: $receivedMetadata->requestId, metadata: $receivedMetadata);
                }
                if ($safe && $attempt <= $retries) {
                    self::sleep(self::retryDelay(null, $attempt), $options);
                    continue;
                }
                $context = $error->getHandlerContext();
                if (($context['errno'] ?? null) === 28) {
                    throw new TimeoutException('Request timed out.', 'request_timeout');
                }
                throw new ConnectionException('Could not reach Polymorfa.', 'connection_error');
            } catch (TransferException $error) {
                if ($binaryStream instanceof EncryptedUploadStream && $binaryStream->failure() !== null) {
                    throw $binaryStream->failure();
                }
                $options->cancellation?->throwIfCancelled();
                if ($receivedMetadata !== null && isset($receivedMetadata->headers['x-polymorfa-operation-id'])) {
                    $context = $error instanceof RequestException ? $error->getHandlerContext() : [];
                    $type = ($context['errno'] ?? null) === 28 ? TimeoutException::class : ConnectionException::class;
                    throw new $type('The response body could not be read. Query operation status before retrying.', $type === TimeoutException::class ? 'request_timeout' : 'connection_error', status: $receivedMetadata->status, requestId: $receivedMetadata->requestId, metadata: $receivedMetadata);
                }
                if ($safe && $attempt <= $retries) {
                    self::sleep(self::retryDelay(null, $attempt), $options);
                    continue;
                }
                throw new ConnectionException('Could not reach Polymorfa.', 'connection_error');
            } finally {
                $binaryStream?->close();
            }
            if ($binaryStream instanceof EncryptedUploadStream && $response->getStatusCode() >= 200 && $response->getStatusCode() < 300) {
                $binaryStream->complete();
            }
            $status = $response->getStatusCode();
            $metadata = ResponseMetadata::fromResponse($response, $attempt);
            if ($safe && $attempt <= $retries && !$response->hasHeader('x-polymorfa-operation-id') && $response->getHeaderLine('Idempotent-Replayed') !== 'true'
                && self::isRetryableStatus($status, trim($response->getHeaderLine('Retry-After')) !== '')) {
                $response->getBody()->close();
                self::sleep(self::retryDelay($response, $attempt), $options);
                continue;
            }
            if ($status >= 400) {
                $this->raiseError($response, $metadata);
            }
            return [$response, $metadata];
        }
        throw new \LogicException('Unreachable retry state.');
    }

    /**
 * @param array<string,mixed> $query
 *
 * @return ApiResponse<array<string,mixed>|null> */
    public function request(
        string $method,
        string $path,
        array $query = [],
        mixed $body = null,
        ?RequestOptions $options = null
    ): ApiResponse {
        /** @var ApiResponse<array<string,mixed>|null> */
        return $this->decodeJsonResponse($method, $path, $query, $body, $options, true);
    }

    /** @param array<string,mixed> $query
     * @param 'platform'|'messaging'|null $service
     * @return ApiResponse<mixed> */
    public function requestJson(string $method, string $path, array $query = [], mixed $body = null, ?RequestOptions $options = null, ?string $service = null): ApiResponse
    {
        return $this->decodeJsonResponse($method, $path, $query, $body, $options, false, service: $service);
    }

    /** @internal
     * @param array<string,mixed> $query
     * @return ApiResponse<mixed> */
    public function requestJsonTree(string $method, string $path, array $query = [], mixed $body = null, ?RequestOptions $options = null): ApiResponse
    {
        return $this->decodeJsonResponse($method, $path, $query, $body, $options, false, false);
    }

    /** @param array<string,mixed> $query
     * @param 'platform'|'messaging'|null $service
     * @return ApiResponse<mixed> */
    private function decodeJsonResponse(string $method, string $path, array $query, mixed $body, ?RequestOptions $options, bool $objectOnly, bool $associative = true, ?string $service = null): ApiResponse
    {
        [$response, $metadata] = $this->openStream($method, $path, $query, $body, $options, service: $service);
        try {
            if ($metadata->status < 200 || $metadata->status >= 300) {
                throw new ServerException('Unexpected HTTP response status.', 'invalid_response', status:$metadata->status, requestId:$metadata->requestId, metadata:$metadata);
            }
            $raw = $response->getBody()->getContents();
            if ($metadata->status === 204 || $raw === '') {
                return new ApiResponse(null, $metadata);
            }
            if (!str_contains(strtolower($response->getHeaderLine('Content-Type')), 'json')) {
                throw new ServerException('Unexpected response content type.', 'invalid_response', metadata: $metadata);
            }
            try {
                $value = json_decode($raw, $associative, 512, JSON_THROW_ON_ERROR);
            } catch (\JsonException) {
                throw new ServerException('Invalid JSON response.', 'invalid_response', metadata: $metadata);
            }
            if ($objectOnly && (!is_array($value) || !str_starts_with(ltrim($raw), '{'))) {
                throw new ServerException('Expected an object response.', 'invalid_response', metadata: $metadata);
            }
            return new ApiResponse($value, $metadata);
        } finally {
            $response->getBody()->close();
        }
    }

    /** @return ApiResponse<string> */
    public function binary(string $path, ?RequestOptions $options = null): ApiResponse
    {
        $options ??= new RequestOptions();
        $retries = $options->maxNetworkRetries ?? $this->maxNetworkRetries;
        $once = new RequestOptions($options->timeout, 0, $options->apiVersion, $options->idempotencyKey, $options->headers, $options->cancellation);
        for ($attempt = 1;$attempt <= $retries + 1;$attempt++) {
            $download = null;
            try {
                $download = $this->mediaStream($path, $once);
                $body = $download->body->getContents();
                $m = $download->metadata;
                $metadata = new ResponseMetadata($m->status, $attempt, $m->headers, $m->requestId, $m->apiVersion, $m->operationId, $m->transport, $m->routingReason);
                return new ApiResponse($body, $metadata);
            } catch (PolymorfaException $error) {
                $admitted = isset($error->metadata?->headers['x-polymorfa-operation-id']);
                $retryable = $error instanceof ConnectionException || $error instanceof TimeoutException || self::isRetryableStatus($error->status, trim($error->metadata?->headers['retry-after'] ?? '') !== '');
                if ($attempt <= $retries && !$admitted && $retryable) {
                    self::sleep(self::retryDelay(null, $attempt), $options);
                    continue;
                }
                throw self::errorWithAttempts($error, $attempt);
            } finally {
                $download?->close();
            }
        }
        throw new \LogicException('Unreachable buffered media retry state.');
    }

    public function mediaUrl(string $path, ?RequestOptions $options = null): MediaDownloadUrl
    {
        [$response, $metadata] = $this->openStream('GET', $path, options:$options, accept:'application/octet-stream');
        try {
            if (in_array($response->getStatusCode(), [301,302,303,307,308], true)) {
                $location = $this->mediaLocation($response->getHeaderLine('Location'), $metadata, $path);
                return new MediaDownloadUrl(false, $location, MediaFiles::signedUrlExpiry($location), $metadata);
            }
            return new MediaDownloadUrl(true, null, null, $metadata);
        } finally {
            $response->getBody()->close();
        }
    }

    public function mediaStream(string $path, ?RequestOptions $options = null): MediaDownloadStream
    {
        $options ??= new RequestOptions();
        $retries = $options->maxNetworkRetries ?? $this->maxNetworkRetries;
        $once = new RequestOptions($options->timeout, 0, $options->apiVersion, $options->idempotencyKey, $options->headers, $options->cancellation);
        for ($attempt = 1; $attempt <= $retries + 1; ++$attempt) {
            try {
                [$response, $metadata] = $this->openStream('GET', $path, options:$once, accept:'application/octet-stream');
            } catch (PolymorfaException $error) {
                if ($attempt <= $retries && !isset($error->metadata?->headers['x-polymorfa-operation-id']) && ($error instanceof ConnectionException || $error instanceof TimeoutException || self::isRetryableStatus($error->status, trim($error->metadata?->headers['retry-after'] ?? '') !== ''))) {
                    self::sleep(self::retryDelay(null, $attempt), $options);
                    continue;
                }
                throw $error;
            }
            $metadata = new ResponseMetadata($metadata->status, $attempt, $metadata->headers, $metadata->requestId, $metadata->apiVersion, $metadata->operationId, $metadata->transport, $metadata->routingReason);
            $redirected = in_array($response->getStatusCode(), [301,302,303,307,308], true);
            if ($redirected) {
                try {
                    $location = $this->mediaLocation($response->getHeaderLine('Location'), $metadata, $path);
                } finally {
                    $response->getBody()->close();
                }
                try {
                    for ($hop = 0; ; ++$hop) {
                        if ($hop >= 5) {
                            throw new ServerException('Media storage returned too many redirects.', 'invalid_redirect', metadata:$metadata, requestId:$metadata->requestId);
                        }
                        $options->cancellation?->throwIfCancelled();
                        $request = ['http_errors' => false,'allow_redirects' => false,'headers' => null,'auth' => null,'cookies' => false,'stream' => true,'timeout' => $options->timeout ?? $this->timeout,'read_timeout' => $options->timeout ?? $this->timeout];
                        if ($options->cancellation !== null) {
                            $request['progress'] = static function () use ($options): void {
                                $options->cancellation->throwIfCancelled();
                            };
                        }
                        $response = $this->http->send(new \GuzzleHttp\Psr7\Request('GET', $location, ['Accept' => 'application/octet-stream','User-Agent' => 'polymorfa-php/'.self::SDK_VERSION]), $request);
                        if (!in_array($response->getStatusCode(), [301,302,303,307,308], true)) {
                            break;
                        }
                        try {
                            $location = $this->mediaLocation($response->getHeaderLine('Location'), $metadata, $path, $location);
                        } finally {
                            $response->getBody()->close();
                        }
                    }
                } catch (TransferException) {
                    $options->cancellation?->throwIfCancelled();
                    if ($attempt <= $retries && !isset($metadata->headers['x-polymorfa-operation-id'])) {
                        self::sleep(self::retryDelay(null, $attempt), $options);
                        continue;
                    }
                    throw new ConnectionException('Storage download failed.', 'connection_error', metadata:$metadata, requestId:$metadata->requestId);
                }
                if ($response->getStatusCode() >= 300) {
                    $response->getBody()->close();
                    if ($attempt <= $retries && !isset($metadata->headers['x-polymorfa-operation-id']) && self::isRetryableStatus($response->getStatusCode(), trim($response->getHeaderLine('Retry-After')) !== '')) {
                        self::sleep(self::retryDelay($response, $attempt), $options);
                        continue;
                    }
                    throw new ServerException('Media storage download failed.', 'media_storage_error', status:$response->getStatusCode(), metadata:$metadata, requestId:$metadata->requestId);
                }
            }
            $options->cancellation?->throwIfCancelled();
            $length = $response->getHeaderLine('Content-Length');
            return new MediaDownloadStream(new MediaBodyStream($response->getBody(), $metadata, $options->cancellation), $metadata, $redirected, $response->getHeaderLine('Content-Type') ?: null, ctype_digit($length) ? (int)$length : null, MediaFiles::filename($response->getHeaderLine('Content-Disposition')));
        }
        throw new \LogicException('Unreachable media retry state.');
    }

    private static function errorWithAttempts(PolymorfaException $error, int $attempt): PolymorfaException
    {
        $m = $error->metadata;
        if ($m === null || $m->attempts === $attempt) {
            return $error;
        }
        $metadata = new ResponseMetadata($m->status, $attempt, $m->headers, $m->requestId, $m->apiVersion, $m->operationId, $m->transport, $m->routingReason);
        $type = $error::class;
        return new $type($error->getMessage(), $error->errorCode, $error->status, $error->requestId, $metadata, $error->requestLogUrl, $error->docUrl, $error->rateLimitReason, $error->details, $error->param);
    }
    private function mediaLocation(string $location, ResponseMetadata $metadata, string $path, ?string $currentUrl = null): string
    {
        if ($location === '') {
            throw new ServerException('The API returned an empty media redirect.', 'invalid_redirect', metadata:$metadata);
        }
        try {
            $location = (string)\GuzzleHttp\Psr7\UriResolver::resolve(new \GuzzleHttp\Psr7\Uri($currentUrl ?? $this->hosts->messaging.$path), new \GuzzleHttp\Psr7\Uri($location));
        } catch (\InvalidArgumentException) {
            throw new ServerException('The API returned an invalid media redirect.', 'invalid_redirect', metadata:$metadata);
        }
        $url = parse_url($location);
        if ($url === false || !isset($url['scheme'],$url['host']) || isset($url['user']) || isset($url['pass']) || !($url['scheme'] === 'https' || ($url['scheme'] === 'http' && in_array($url['host'], ['localhost','127.0.0.1','[::1]'], true)))) {
            throw new ServerException('The API returned an invalid media redirect.', 'invalid_redirect', status:$metadata->status, metadata:$metadata, requestId:$metadata->requestId);
        }
        return $location;
    }

    /** @param mixed $value @return mixed */
    private static function redactError(mixed $value): mixed
    {
        if (is_string($value)) {
            return preg_replace('/pmfa_[A-Za-z0-9_-]+/', '[REDACTED]', $value);
        }
        if (is_array($value)) {
            foreach ($value as $key => $child) {
                $normalized = strtolower((string) preg_replace('/[^a-z0-9]/i', '', (string) $key));
                $value[$key] = in_array($normalized, ['authorization','apikey','projecttoken','clienttoken','credential','token','secret'], true) ? '[REDACTED]' : self::redactError($child);
            }
        }
        return $value;
    }

    private function raiseError(ResponseInterface $response, ResponseMetadata $metadata): never
    {
        $error = [];
        try {
            if (str_contains(strtolower($response->getHeaderLine('Content-Type')), 'json')) {
                $value = json_decode($response->getBody()->getContents(), true);
                if (is_array($value) && isset($value['error']) && is_array($value['error'])) {
                    $error = self::redactError($value['error']);
                }
            }
        } finally {
            $response->getBody()->close();
        }
        $type = match ($metadata->status) {
            400, 413, 422 => ValidationException::class, 401 => AuthenticationException::class,
            402 => PaymentRequiredException::class, 403 => AuthorizationException::class,
            404 => NotFoundException::class, 409 => ConflictException::class,
            429 => RateLimitException::class, default => $metadata->status >= 500 ? ServerException::class : PolymorfaException::class,
        };
        $text = static fn (string $name): ?string => isset($error[$name]) && is_string($error[$name]) ? $error[$name] : null;
        throw new $type(
            $text('message') ?? "Polymorfa request failed (HTTP {$metadata->status}).",
            $text('code'),
            $metadata->status,
            $text('request_id') ?? $metadata->requestId,
            $metadata,
            $text('request_log_url'),
            $text('docs'),
            $metadata->headers['polymorfa-ratelimit-reason'] ?? null,
            $error['details'] ?? null,
            $text('param')
        );
    }

    /**
     * Every JSON request body in the API is an object, so an empty PHP array is sent as `{}`, never `[]`.
     * @internal
     */
    public static function jsonBody(mixed $body): mixed
    {
        return $body === [] ? new \stdClass() : $body;
    }

    /**
 * @param array<string,mixed> $query */
    private static function encodeQuery(array $query): string
    {
        $pairs = [];
        foreach ($query as $name => $value) {
            if ($value === null) {
                continue;
            }
            foreach (is_array($value) ? $value : [$value] as $item) {
                if (!is_scalar($item)) {
                    throw new ConfigurationException('query');
                }
                $pairs[] = rawurlencode($name) . '=' . rawurlencode(is_bool($item) ? ($item ? 'true' : 'false') : (string) $item);
            }
        }
        return implode('&', $pairs);
    }

    private static function isRetryableStatus(?int $status, bool $hasRetryAfter): bool
    {
        return in_array($status, [408, 429], true) || ($status ?? 0) >= 500 || ($status === 409 && $hasRetryAfter);
    }

    public static function retryDelay(?ResponseInterface $response, int $attempt): float
    {
        $value = $response?->getHeaderLine('Retry-After') ?? '';
        if ($value !== '') {
            if (is_numeric($value) && (float) $value >= 0) {
                return min(60, (float) $value);
            }
            $date = strtotime($value);
            if ($date !== false) {
                return min(60, max(0, $date - time()));
            }
        }
        return min(0.5 * 2 ** min($attempt - 1, 20), 5) * (0.5 + random_int(0, 10000) / 20000);
    }

    public static function sleep(float $seconds, RequestOptions $options): void
    {
        $deadline = microtime(true) + $seconds;
        do {
            $options->cancellation?->throwIfCancelled();
            $remaining = $deadline - microtime(true);
            if ($remaining <= 0) {
                return;
            }
            usleep((int) (min($remaining, 0.05) * 1000000));
        } while (true);
    }
}
