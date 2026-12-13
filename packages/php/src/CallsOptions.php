<?php

declare(strict_types=1);

namespace Polymorfa;

final readonly class CallsOptions
{
    /** @param 'eu'|'br' $region Region of the Connection that carries the calls. */
    public function __construct(
        public ?string $connection = null,
        public ?string $participant = null,
        public string $region = 'eu',
        public ?string $baseUrl = null,
        public float $connectTimeout = 10,
        public float $controlTimeout = 5,
        public float $heartbeat = 15,
        public float $refreshBeforeExpiry = 60,
        public float $minBackoff = 1,
        public float $maxBackoff = 30,
        public int $maxMediaReattach = 3,
        public bool $diagnostics = true,
        public float $mediaHeartbeat = 5
    ) {
        $this->origin();
        foreach ([$connectTimeout,$controlTimeout,$minBackoff,$maxBackoff] as $seconds) {
            if (!is_finite($seconds) || $seconds <= 0) {
                throw new ConfigurationException('callsTimeout');
            }
        }
        foreach ([$heartbeat,$refreshBeforeExpiry,$mediaHeartbeat] as $seconds) {
            if (!is_finite($seconds) || $seconds < 0) {
                throw new ConfigurationException('callsTimeout');
            }
        }
        if ($maxBackoff < $minBackoff || $maxMediaReattach < 0 || $maxMediaReattach > 10 || ($connection !== null && trim($connection) === '')
            || ($participant !== null && !preg_match('/^[A-Za-z0-9._:@-]{1,128}$/D', $participant))) {
            throw new ConfigurationException('callsOptions');
        }
    }

    /** @internal Origin of the Messaging service that carries calls. */
    public function origin(): string
    {
        return ApiHosts::resolve($this->region, $this->baseUrl)->messaging;
    }
}
