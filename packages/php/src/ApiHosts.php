<?php

declare(strict_types=1);

namespace Polymorfa;

/** @internal Regional API origins and the service that answers each route. */
final readonly class ApiHosts
{
    public const REGIONS = ['eu', 'br'];
    public const PLATFORM = 'https://eu.platform.polymorfa.com';

    private function __construct(public string $platform, public string $messaging)
    {
    }

    public static function resolve(string $region = 'eu', ?string $baseUrl = null, ?string $platformBaseUrl = null, ?string $messagingBaseUrl = null, bool $credentialed = true): self
    {
        $messaging = self::messagingOrigin($region);
        $shared = $baseUrl === null ? null : self::origin($baseUrl, 'baseUrl', $credentialed);
        return new self(
            $platformBaseUrl === null ? $shared ?? self::PLATFORM : self::origin($platformBaseUrl, 'platformBaseUrl', $credentialed),
            $messagingBaseUrl === null ? $shared ?? $messaging : self::origin($messagingBaseUrl, 'messagingBaseUrl', $credentialed),
        );
    }

    public static function messagingOrigin(string $region): string
    {
        if (!in_array($region, self::REGIONS, true)) {
            throw new ConfigurationException('region', 'region must be one of: eu, br.');
        }
        return "https://{$region}.messaging.polymorfa.com";
    }

    /** Accepts an HTTPS origin without credentials or a path. A request with a credential may use HTTP only on loopback. */
    public static function origin(string $value, string $field, bool $credentialed = true): string
    {
        $url = parse_url($value);
        if ($url === false || !isset($url['host'], $url['scheme'])
            || !($url['scheme'] === 'https' || ($url['scheme'] === 'http' && (!$credentialed || in_array($url['host'], ['localhost', '127.0.0.1', '[::1]'], true))))
            || isset($url['user']) || isset($url['pass']) || isset($url['query']) || isset($url['fragment'])
            || trim($url['path'] ?? '', '/') !== '') {
            throw new ConfigurationException($field);
        }
        return rtrim($value, '/');
    }

    public function forRequest(string $method, string $path, ?string $service = null): string
    {
        return match ($service ?? self::service($method, $path)) {
            'platform' => $this->platform,
            'messaging' => $this->messaging,
            default => throw new ConfigurationException('service'),
        };
    }

    /** Classifies a URL path. A route outside the Platform table belongs to Messaging.
     * @return 'platform'|'messaging' */
    public static function service(string $method, string $path): string
    {
        $verb = strtoupper($method) === 'HEAD' ? 'GET' : strtoupper($method);
        $segments = array_map(rawurldecode(...), explode('/', $path));
        foreach (PlatformRoutes::ROUTES as [$routeMethod, $route]) {
            if ($routeMethod !== $verb) {
                continue;
            }
            $expected = explode('/', $route);
            if (count($expected) !== count($segments)) {
                continue;
            }
            foreach ($expected as $index => $part) {
                if ($part === '{}' ? $segments[$index] === '' : $part !== $segments[$index]) {
                    continue 2;
                }
            }
            return 'platform';
        }
        return 'messaging';
    }
}
