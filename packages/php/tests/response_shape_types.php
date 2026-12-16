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
        $seen[] = ($messaging->identities->resolve('s', ['username' => 'ada'])->data['data']['keyRequired'] ?? false) ? 'key' : 'no key';
        foreach ($messaging->labels->list('s')->data['data'] as $label) {
            $seen[] = self::color($label['color']);
        }
        $observed = $messaging->labels->listForChat('s', 'chat', true)->data['data'];
        $seen[] = $observed['policy'];
        foreach ($observed['labels'] as $label) {
            $seen[] = self::color($label['color']);
        }
        $submission = $messaging->templates->submit('project', 'template', ['connection' => 's'])->data['data']['submission'];
        $seen[] = match ($submission['status']) {
            'PENDING' => 'sent to Meta',
            'APPROVED' => $submission['autoApproved'] ? 'approved without review' : 'approved',
        };
        return $seen;
    }
    private static function color(int $color): string
    {
        return 'color '.$color;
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
