<?php

declare(strict_types=1);

namespace DocExamples;

/** Writes PHP literals and names the way PSR-12 code has them. */
final class Code
{
    public const WIDTH = 100;

    /** Words kept in capitals in printed labels. */
    private const ACRONYMS = ['id' => 'ID', 'ids' => 'IDs', 'url' => 'URL', 'qr' => 'QR', 'ip' => 'IP', 'sip' => 'SIP', 'waba' => 'WABA', 'mime' => 'MIME', 'whatsapp' => 'WhatsApp', 'api' => 'API', 'sha256' => 'SHA-256', 'ws' => 'WebSocket', 'uri' => 'URI', 'hms' => 'HMS', 'mps' => 'MPS'];

    /**
     * A PHP literal. Continuation lines are indented for a statement at $indent.
     *
     * @param list<array<string, mixed>> $type the SDK's type for the value
     */
    public static function literal(mixed $value, array $type, int $indent, int $column): string
    {
        if (is_string($value)) {
            return substr_count($value, "\n") > 1 ? self::nowdoc($value, $indent + 4) : self::string($value);
        }
        if ($value === null || is_bool($value)) {
            return $value === null ? 'null' : ($value ? 'true' : 'false');
        }
        if (is_int($value) || is_float($value)) {
            return (string) json_encode($value, JSON_PRESERVE_ZERO_FRACTION);
        }
        $items = $value instanceof \stdClass ? get_object_vars($value) : (array) $value;
        if ($items === []) {
            // An empty array is sent as a JSON list where the SDK does not know that it is an object.
            return $value instanceof \stdClass && !Types::has($type, 'shape') && !Types::has($type, 'map') ? 'new stdClass()' : '[]';
        }
        $list = is_array($value);
        $types = array_map(static fn (int|string $key): array => $list ? array_merge(...array_column($type, 'item')) : (Types::field($type, (string) $key)['type'] ?: array_merge(...array_column($type, 'item'))), array_keys($items));
        $inline = '[' . implode(', ', array_map(
            static fn (int|string $key, mixed $item, array $itemType): string => ($list ? '' : self::string((string) $key) . ' => ') . self::literal($item, $itemType, 0, 0),
            array_keys($items),
            $items,
            $types,
        )) . ']';
        if (!str_contains($inline, "\n") && $column + strlen($inline) <= self::WIDTH - 10 && self::depth($items) <= 1 && ($list || count($items) <= 3)) {
            return $inline;
        }
        $pad = str_repeat(' ', $indent + 4);
        $lines = [];
        foreach ($items as $key => $item) {
            $prefix = $pad . ($list ? '' : self::string((string) $key) . ' => ');
            $lines[] = $prefix . self::literal($item, $types[count($lines)], $indent + 4, strlen($prefix)) . ',';
        }

        return "[\n" . implode("\n", $lines) . "\n" . str_repeat(' ', $indent) . ']';
    }

    public static function string(string $value): string
    {
        if (preg_match('/[\x00-\x1f]/', $value) === 1) {
            return '"' . strtr($value, ['\\' => '\\\\', '"' => '\\"', '$' => '\\$', "\n" => '\\n', "\r" => '\\r', "\t" => '\\t']) . '"';
        }

        return "'" . preg_replace("/\\\\(?=\\\\|'|$)|'/", '\\\\$0', $value) . "'";
    }

    /** A text of several lines, such as source code, written as it is. */
    private static function nowdoc(string $value, int $indent): string
    {
        $pad = str_repeat(' ', $indent);
        $lines = array_map(static fn (string $line): string => $line === '' ? '' : $pad . $line, explode("\n", $value));

        return "<<<'TEXT'\n" . implode("\n", $lines) . "\n{$pad}TEXT";
    }

    /** The array access for a field, or for a nested field written `a.b`. */
    public static function access(string $expression, string $path): string
    {
        return $expression . implode('', array_map(static fn (string $step): string => "['{$step}']", explode('.', $path)));
    }

    /** "phoneNumberId" becomes "Phone number ID", or "phone number ID" inside a sentence. */
    public static function label(string $name, bool $first = true): string
    {
        // "totals.missed" reads better as "Missed".
        $name = (string) preg_replace('/^(?:totals|summary|effective)\.(?=.)/', '', $name);
        $words = preg_split('/(?<=[a-z0-9])(?=[A-Z])|[_.]/', ltrim($name, '_')) ?: [$name];
        $words = array_map(static fn (string $word): string => self::ACRONYMS[strtolower($word)] ?? strtolower($word), $words);
        $label = (string) preg_replace('/\bopt (?=(?:in|out)s?\b)/', 'opt-', implode(' ', $words));

        return $first ? ucfirst($label) : $label;
    }

    public static function singular(string $name): string
    {
        return match (true) {
            str_ends_with($name, 'ies') => substr($name, 0, -3) . 'y',
            preg_match('/(ch|sh|ss|x)es$/', $name) === 1 => substr($name, 0, -2),
            str_ends_with($name, 's') && preg_match('/(ss|us|is)$/', $name) !== 1 => substr($name, 0, -1),
            default => $name,
        };
    }

    /** @param array<array-key, mixed> $items */
    private static function depth(array $items): int
    {
        $depth = 0;
        foreach ($items as $item) {
            if (is_array($item) || $item instanceof \stdClass) {
                $depth = max($depth, 1 + self::depth((array) $item));
            }
        }

        return $depth;
    }
}
