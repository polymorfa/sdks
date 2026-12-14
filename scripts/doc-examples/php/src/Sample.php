<?php

declare(strict_types=1);

namespace DocExamples;

/** Builds a successful response for an operation from the API specification. */
final class Sample
{
    /** @var array<string, \stdClass> */
    private array $specs = [];

    public function __construct(private readonly string $contracts)
    {
    }

    /** @return array{status: int, type: string, body: string} */
    public function response(\stdClass $case): array
    {
        $spec = $this->specs[$case->family] ??= json_decode((string) file_get_contents("{$this->contracts}/openapi.{$case->family}.json"), flags: JSON_THROW_ON_ERROR);
        $operation = $spec->paths->{$case->path}->{strtolower($case->method)};
        foreach (get_object_vars($operation->responses) as $status => $response) {
            if ((int) $status < 200 || (int) $status > 299) {
                continue;
            }
            $content = get_object_vars($this->follow($spec, $response)->content ?? new \stdClass());
            if (isset($content['application/json'])) {
                $body = $this->value($spec, $content['application/json']->schema ?? new \stdClass(), '', 0);

                return ['status' => (int) $status, 'type' => 'application/json', 'body' => (string) json_encode($body, JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE)];
            }

            return match ((string) array_key_first($content)) {
                'text/event-stream' => ['status' => 200, 'type' => 'text/event-stream', 'body' => self::events()],
                'text/plain' => ['status' => 200, 'type' => 'text/plain', 'body' => "# TYPE polymorfa_analytics_enabled gauge\npolymorfa_analytics_enabled 1\n"],
                'text/csv' => ['status' => 200, 'type' => 'text/csv', 'body' => "id,status\nexample,sent\n"],
                '' => ['status' => (int) $status, 'type' => (int) $status === 204 ? '' : 'application/octet-stream', 'body' => (int) $status === 204 ? '' : 'media bytes'],
                default => ['status' => (int) $status, 'type' => 'application/octet-stream', 'body' => 'media bytes'],
            };
        }
        throw new \LogicException("{$case->operationId} documents no successful response");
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

    private function value(\stdClass $spec, \stdClass $schema, string $name, int $depth): mixed
    {
        $node = $this->follow($spec, $schema);
        if (isset($node->allOf)) {
            $merged = new \stdClass();
            $properties = [];
            foreach ([...$node->allOf, $node] as $part) {
                $part = $this->follow($spec, $part);
                foreach (get_object_vars($part) as $key => $value) {
                    $merged->{$key} = $value;
                }
                $properties = [...$properties, ...get_object_vars($part->properties ?? new \stdClass())];
            }
            unset($merged->allOf);
            if ($properties !== []) {
                $merged->properties = (object) $properties;
            }
            $node = $merged;
        }
        // One page is enough, so every list says that it is the last.
        if (in_array($name, ['nextCursor', 'nextOffset'], true)) {
            return null;
        }
        if ($name === 'hasMore') {
            return false;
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
        $type = is_array($node->type ?? null) ? $node->type[0] : ($node->type ?? (isset($node->properties) ? 'object' : 'string'));
        if ($type === 'object') {
            $object = new \stdClass();
            $required = $node->required ?? [];
            foreach (get_object_vars($node->properties ?? new \stdClass()) as $key => $property) {
                if ($depth < 12 || in_array($key, $required, true)) {
                    $object->{$key} = $this->value($spec, $property, $key, $depth + 1);
                }
            }
            if (!isset($node->properties) && ($node->additionalProperties ?? false) instanceof \stdClass) {
                $object->example = $this->value($spec, $node->additionalProperties, '', $depth + 1);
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
