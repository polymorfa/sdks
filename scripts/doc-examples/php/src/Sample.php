<?php

declare(strict_types=1);

namespace DocExamples;

/**
 * Builds a successful response for an operation from the API specification. Where the specification
 * leaves a value untyped, the SDK's return type fills it in.
 */
final class Sample
{
    /** Marks an object that the specification says has more fields than it lists. */
    private const OPEN = '~open';

    /** Values with a format that the specification gives only in words. */
    private const FORMATS = [
        'createMediaUploadGrant' => ['uploadUrl' => 'https://mmg.whatsapp.net/v/t62.1/example?auth=example', 'host' => 'mmg.whatsapp.net'],
    ];

    /** @var array<string, \stdClass> */
    private array $specs = [];
    private string $wanted = '';

    public function __construct(private readonly string $contracts)
    {
    }

    /**
     * @param  list<array<string, mixed>>                     $returned the SDK method's return type
     * @return array{status: int, type: string, body: string}
     */
    public function response(\stdClass $case, array $returned): array
    {
        $spec = $this->specs[$case->family] ??= json_decode((string) file_get_contents("{$this->contracts}/openapi.{$case->family}.json"), flags: JSON_THROW_ON_ERROR);
        $this->wanted = substr((string) strrchr('.' . ($case->read->at ?? ''), '.'), 1) ?: '-';
        $operation = $spec->paths->{$case->path}->{strtolower($case->method)};
        foreach (get_object_vars($operation->responses) as $status => $response) {
            if ((int) $status < 200 || (int) $status > 299) {
                continue;
            }
            $content = get_object_vars($this->follow($spec, $response)->content ?? new \stdClass());
            if (isset($content['application/json'])) {
                $body = $this->value($spec, $content['application/json']->schema ?? new \stdClass(), '', 0);
                $body = self::fill($body, self::envelope($returned));
                foreach (self::FORMATS[$case->operationId] ?? [] as $name => $value) {
                    $body->data->{$name} = $value;
                }

                return ['status' => (int) $status, 'type' => 'application/json', 'body' => (string) json_encode($body, JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE)];
            }

            return match ((string) array_key_first($content)) {
                'text/event-stream' => ['status' => 200, 'type' => 'text/event-stream', 'body' => self::events()],
                'text/plain' => ($case->query->format ?? '') === 'openmetrics'
                    ? ['status' => 200, 'type' => 'application/openmetrics-text', 'body' => "# TYPE polymorfa_analytics_enabled gauge\npolymorfa_analytics_enabled 1\n# EOF\n"]
                    : ['status' => 200, 'type' => 'text/plain', 'body' => "# TYPE polymorfa_analytics_enabled gauge\npolymorfa_analytics_enabled 1\n"],
                'text/csv' => ['status' => 200, 'type' => 'text/csv', 'body' => "id,status\nexample,sent\n"],
                '' => ['status' => (int) $status, 'type' => (int) $status === 204 ? '' : 'application/octet-stream', 'body' => (int) $status === 204 ? '' : 'media bytes'],
                default => ['status' => (int) $status, 'type' => 'application/octet-stream', 'body' => 'media bytes'],
            };
        }
        throw new \LogicException("{$case->operationId} documents no successful response");
    }

    /**
     * The type of the whole JSON body behind a return type.
     *
     * @param  list<array<string, mixed>> $returned
     * @return list<array<string, mixed>>
     */
    private static function envelope(array $returned): array
    {
        $name = substr((string) strrchr('\\' . ($returned[0]['name'] ?? ''), '\\'), 1);
        $type = $returned[0]['args'][0] ?? [['kind' => 'mixed']];
        if ($name === 'CursorPage') {
            $type = [['kind' => 'list', 'item' => $type]];
        } elseif ($name !== 'ApiResponse' || Types::field($type, 'data')['presence'] !== 'never') {
            return $type;
        }

        return [...$type, ['kind' => 'shape', 'fields' => ['data' => ['optional' => false, 'type' => $type]]]];
    }

    /** @param list<array<string, mixed>> $type */
    private static function fill(mixed $value, array $type): mixed
    {
        if ($value instanceof Untyped) {
            return self::fromType(Types::withoutNull($type)[0] ?? ['kind' => 'mixed'], 0);
        }
        if ($value instanceof \stdClass) {
            if (isset($value->{self::OPEN})) {
                unset($value->{self::OPEN});
                foreach (Types::withoutNull($type)[0]['fields'] ?? [] as $name => $field) {
                    if (!isset($value->{$name}) && !$field['optional']) {
                        $value->{$name} = new Untyped();
                    }
                }
            }
            foreach (get_object_vars($value) as $name => $item) {
                $value->{$name} = self::fill($item, Types::field($type, (string) $name)['type']);
            }
        } elseif (is_array($value)) {
            $value = array_map(static fn (mixed $item): mixed => self::fill($item, array_merge(...array_column($type, 'item'))), $value);
        }

        return $value;
    }

    /** @param array<string, mixed> $member */
    private static function fromType(array $member, int $depth): mixed
    {
        $first = static fn (array $type): mixed => self::fromType(Types::withoutNull($type)[0] ?? ['kind' => 'null'], $depth + 1);

        return match ($depth > 12 ? 'null' : $member['kind']) {
            'shape' => (object) array_map(static fn (array $field): mixed => $first($field['type']), $member['fields']),
            'list' => [$first($member['item'])],
            'map' => (object) ['example' => $first($member['item'])],
            'int', 'float' => 1,
            'bool', 'true' => true,
            'false' => false,
            'null' => null,
            default => 'example',
        };
    }

    private static function events(): string
    {
        $events = '';
        for ($sequence = 1; $sequence <= 6; ++$sequence) {
            $cursor = "cursor-{$sequence}";
            $data = ['id' => "event-{$sequence}", 'projectId' => '3f2b6c1e-8d47-4a52-9c0b-6f1e2d7a9b35', 'type' => 'message.received', 'payload' => null, 'createdAt' => '2027-01-15T09:00:00Z'];
            $events .= "id: {$cursor}\nevent: event\ndata: " . json_encode(['type' => 'event', 'streamId' => 'stream-1', 'sequence' => $sequence, 'cursor' => $cursor, 'event' => $data]) . "\n\n";
        }

        return $events;
    }

    private function follow(\stdClass $spec, \stdClass $node): \stdClass
    {
        while (isset($node->{'$ref'})) {
            $target = $spec;
            foreach (explode('/', substr($node->{'$ref'}, 2)) as $step) {
                $target = $target->{strtr($step, ['~1' => '/', '~0' => '~'])};
            }
            $node = $target;
        }

        return $node;
    }

    /** The schema with its `allOf` parts joined. */
    private function merged(\stdClass $spec, \stdClass $schema): \stdClass
    {
        $node = $this->follow($spec, $schema);
        if (!isset($node->allOf)) {
            return $node;
        }
        $merged = $properties = [];
        $own = clone $node;
        unset($own->allOf);
        foreach ([...$node->allOf, $own] as $part) {
            $fields = get_object_vars($this->merged($spec, $part));
            $merged = [...$merged, ...$fields];
            $properties = [...$properties, ...get_object_vars($fields['properties'] ?? new \stdClass())];
        }
        if ($properties !== []) {
            $merged['properties'] = (object) $properties;
        }

        return (object) $merged;
    }

    private function value(\stdClass $spec, \stdClass $schema, string $name, int $depth): mixed
    {
        $node = $this->merged($spec, $schema);
        // One page is enough, so every list says that it is the last.
        if (in_array($name, ['nextCursor', 'nextOffset'], true)) {
            return null;
        }
        if ($name === 'hasMore') {
            return false;
        }
        if ($name === 'highWatermark') {
            return '1';
        }
        if (property_exists($node, 'const')) {
            return $node->const;
        }
        if (isset($node->enum)) {
            return $node->enum[0];
        }
        if (isset($node->example) && !is_object($node->example) && !is_array($node->example)) {
            return $node->example;
        }
        $branches = $node->oneOf ?? $node->anyOf ?? null;
        if ($branches !== null) {
            // The request decides which shape comes back, and `read.at` names a field of that shape.
            usort($branches, fn (\stdClass $a, \stdClass $b): int => (int) isset($this->merged($spec, $b)->properties->{$this->wanted}) <=> (int) isset($this->merged($spec, $a)->properties->{$this->wanted}));
            foreach ($branches as $branch) {
                if (($this->follow($spec, $branch)->type ?? '') !== 'null') {
                    $value = $this->value($spec, $branch, $name, $depth + 1);
                    if ($value instanceof \stdClass && isset($node->properties)) {
                        $shared = clone $node;
                        unset($shared->oneOf, $shared->anyOf);
                        $value = (object) [...get_object_vars($this->value($spec, $shared, $name, $depth)), ...get_object_vars($value)];
                    }

                    return $value;
                }
            }
        }
        if (!isset($node->type) && !isset($node->properties)) {
            return new Untyped();
        }
        $type = is_array($node->type ?? null) ? $node->type[0] : ($node->type ?? (isset($node->properties) ? 'object' : 'string'));
        $extra = $node->additionalProperties ?? false;
        if ($type === 'object' && !isset($node->properties) && (!$extra instanceof \stdClass || get_object_vars($extra) === [])) {
            return new Untyped();
        }
        if ($type === 'object') {
            $object = new \stdClass();
            $required = $node->required ?? [];
            foreach (get_object_vars($node->properties ?? new \stdClass()) as $key => $property) {
                if ($depth < 12 || in_array($key, $required, true)) {
                    $object->{$key} = $this->value($spec, $property, $key, $depth + 1);
                }
            }
            if (!isset($node->properties)) {
                $object->example = $this->value($spec, $extra, '', $depth + 1);
            } elseif ($extra === true) {
                $object->{self::OPEN} = true;
            }

            return $object;
        }

        return match ($type) {
            'array' => array_fill(0, max(1, $node->minItems ?? 1), $this->value($spec, $node->items ?? new \stdClass(), $name, $depth + 1)),
            'integer', 'number' => $node->minimum ?? 1,
            'boolean' => true,
            default => match ($node->format ?? '') {
                'uuid' => '3f2b6c1e-8d47-4a52-9c0b-6f1e2d7a9b35',
                'date-time' => '2027-01-15T09:00:00Z',
                'date' => '2027-01-15',
                'uri' => 'https://example.com/file',
                default => str_pad('example', $node->minLength ?? 0, 'x'),
            },
        };
    }
}
