<?php

declare(strict_types=1);

namespace DocExamples;

/** Compares a recorded request with its case. */
final class Expectation
{
    /** @return list<string> every difference */
    public static function differences(\stdClass $case, \stdClass $sent): array
    {
        $errors = [];
        $check = static function (string $part, mixed $expected, mixed $actual) use (&$errors): void {
            if (self::canonical($expected) !== self::canonical($actual)) {
                $errors[] = "{$part} differs: expected " . self::canonical($expected) . ', sent ' . self::canonical($actual);
            }
        };
        $check('method', $case->method, $sent->method);
        $check('path', self::path($case), $sent->path);
        $query = self::query($case);
        $body = $case->body ?? null;
        if ($case->operationId === 'uploadEncryptedMedia') {
            // The SDK encrypts with a new key each time, so the hash must match the bytes sent.
            $query->fileEncSha256 = $sent->bodyHash;
        }
        $check('query', $query, self::parse($sent->query));
        if (($case->contentType ?? '') === 'multipart/form-data') {
            $check('files', 1, $sent->files);
        } else {
            // An empty object carries no field, so it means the same as no body.
            $check('body', self::empty($body) ? null : $body, self::empty($sent->body ?? null) ? null : $sent->body);
        }
        if (isset($case->idempotencyKey)) {
            $check('idempotency key', $case->idempotencyKey, $sent->idempotencyKey);
        } elseif ($case->acceptsIdempotencyKey !== ($sent->idempotencyKey !== null)) {
            $errors[] = $sent->idempotencyKey === null ? 'no idempotency key was sent' : 'an idempotency key was sent, and the API takes none';
        }

        return $errors;
    }

    /** @return array<string, mixed> the `request` entry of the output file */
    public static function request(\stdClass $case, \stdClass $sent): array
    {
        return array_filter([
            'method' => $sent->method,
            'path' => $sent->path,
            'query' => $case->operationId === 'uploadEncryptedMedia' ? $case->query : self::typed($case->query, self::parse($sent->query)),
            'body' => $sent->body ?? null,
            'idempotencyKey' => $sent->idempotencyKey === null ? null : true,
        ], static fn (mixed $value): bool => $value !== null);
    }

    private static function empty(mixed $body): bool
    {
        return $body === null || ($body instanceof \stdClass && get_object_vars($body) === []);
    }

    private static function path(\stdClass $case): string
    {
        return (string) preg_replace_callback('/\{(\w+)\}/', static fn (array $match): string => (string) $case->pathParams->{$match[1]}, $case->path);
    }

    /** The query as text, the way a URL carries it. */
    private static function query(\stdClass $case): \stdClass
    {
        return (object) array_map(
            static fn (mixed $value): mixed => is_array($value) ? implode(',', $value) : (is_string($value) ? $value : (string) json_encode($value)),
            get_object_vars($case->query),
        );
    }

    private static function parse(string $query): \stdClass
    {
        $values = new \stdClass();
        foreach ($query === '' ? [] : explode('&', $query) as $pair) {
            [$name, $value] = [...explode('=', $pair, 2), ''];
            $name = urldecode($name);
            $values->{$name} = isset($values->{$name}) ? "{$values->{$name}}," . urldecode($value) : urldecode($value);
        }

        return $values;
    }

    /** Gives the recorded text the types the case has. */
    private static function typed(\stdClass $expected, \stdClass $sent): \stdClass
    {
        foreach (get_object_vars($sent) as $name => $value) {
            $type = $expected->{$name} ?? '';
            $sent->{$name} = is_string($type) ? $value : (is_array($type) ? explode(',', $value) : json_decode($value));
        }

        return $sent;
    }

    private static function canonical(mixed $value): string
    {
        return (string) json_encode(self::sorted($value), JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE);
    }

    private static function sorted(mixed $value): mixed
    {
        if (is_array($value)) {
            return array_map(self::sorted(...), $value);
        }
        if (is_float($value) && floor($value) === $value) {
            return (int) $value;
        }
        if (!$value instanceof \stdClass) {
            return $value;
        }
        $fields = array_map(self::sorted(...), get_object_vars($value));
        ksort($fields);

        return (object) $fields;
    }
}
