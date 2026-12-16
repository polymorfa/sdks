<?php

declare(strict_types=1);

namespace Polymorfa\Tests;

use Polymorfa\{Client, MessagingClient};

/** PHPStan reads these consumers to check documented response shapes against the API contract. */
final class ResponseShapeTypes
{
    /** @return list<string> */
    public static function consumer(Client $team, MessagingClient $messaging): array
    {
        $seen = [];
        foreach ($team->connections->list()->data['data'] as $connection) {
            $seen[] = self::region($connection['homeRegion']);
        }
        return $seen;
    }
    /** @param 'eu'|'br'|null $region */
    private static function region(?string $region): string
    {
        return match ($region) {
            'eu' => 'European Union',
            'br' => 'Brazil',
            null => 'not placed',
        };
    }
}
