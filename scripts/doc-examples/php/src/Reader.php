<?php

declare(strict_types=1);

namespace DocExamples;

/** Writes the code that reads and prints a typed response. */
final class Reader
{
    /** Fields printed when the case names none that the type has. */
    private const PREFERRED = ['id', 'name', 'status', 'state', 'operationId', 'createdAt', 'total', 'count', 'enabled'];
    private const SECRET = '/token$|secret(?!Metadata)|password|apikey|mediakey|privatekey/i';

    public function __construct(private readonly string $noun)
    {
    }

    /**
     * @param  list<array<string, mixed>>                              $type
     * @param  list<string>                                            $wanted
     * @return array{lines: list<string>, list: bool, block: bool}|null null when the type has nothing to print
     */
    public function read(string $expression, array $type, array $wanted): ?array
    {
        $value = Types::withoutNull($type);
        if (Types::only($value, 'list')) {
            return ['lines' => $this->loop($expression, $type, $wanted, $this->noun), 'list' => true, 'block' => true];
        }
        if (Types::only($value, 'map')) {
            return $this->map($expression, $value);
        }
        if (!Types::only($value, 'shape')) {
            return self::printable($value) ? ['lines' => [self::line($this->noun, $expression, $type, 'always')], 'list' => false, 'block' => false] : null;
        }
        $fields = $this->fields($value, $wanted);
        if ($fields === []) {
            return $this->nested($expression, $value);
        }
        if (count($fields) === 1 && count($value) === 1) {
            $field = Types::at($value, $fields[0]);

            return ['lines' => [self::line($fields[0], Code::access($expression, $fields[0]), $field['type'], $field['presence'])], 'list' => false, 'block' => false];
        }
        $variable = '$' . $this->noun;
        $lines = ["{$variable} = {$expression};"];
        if ($value !== $type) {
            $inner = array_map(static fn (string $line): string => '    ' . str_replace("\n", "\n    ", $line), self::lines($variable, $value, $fields));

            return ['lines' => [...$lines, "if ({$variable} !== null) {", ...$inner, '} else {', '    echo "No ' . Code::label($this->noun, false) . ' found\n";', '}'], 'list' => false, 'block' => true];
        }
        [$with, $without] = self::split($value, $fields);
        if ($without === []) {
            return ['lines' => [...$lines, ...self::lines($variable, $with, $fields)], 'list' => false, 'block' => true];
        }
        $inner = self::lines($variable, $with, $fields);
        $lines = [...$lines, 'if (isset(' . Code::access($variable, $fields[0]) . ')) {', ...array_map(static fn (string $line): string => '    ' . str_replace("\n", "\n    ", $line), $inner)];
        $other = $this->fields($without, $wanted);
        if ($other !== []) {
            $lines = [...$lines, '} else {', ...array_map(static fn (string $line): string => '    ' . str_replace("\n", "\n    ", $line), self::lines($variable, $without, $other))];
        }

        return ['lines' => [...$lines, '}'], 'list' => false, 'block' => true];
    }

    /**
     * One line of output for an item of a list.
     *
     * @param list<array<string, mixed>> $type
     * @param list<string>               $wanted
     */
    public function row(string $variable, array $type, array $wanted, int $indent = 8): string
    {
        $value = Types::withoutNull($type);
        if (!Types::only($value, 'shape')) {
            return self::printable($value) ? "echo \"{{$variable}}\\n\";" : "echo json_encode({$variable}), \"\\n\";";
        }
        $parts = [];
        foreach ($this->fields($value, $wanted) as $name) {
            $field = Types::at($value, $name);
            $parts[] = ['label' => $name, 'expression' => Code::access($variable, $name), 'type' => $field['type'], 'presence' => $field['presence']];
        }
        if ($parts === []) {
            $parts = $this->inner($variable, $value);
        }
        if ($parts === []) {
            return "echo json_encode({$variable}), \"\\n\";";
        }
        $labels = array_map(static fn (array $part, int $index): string => Code::label($part['label'], $index === 0), $parts, array_keys($parts));
        $plain = array_filter($parts, static fn (array $part): bool => !self::interpolates($part['type'], $part['presence'])) === [];
        if ($plain) {
            $line = 'echo "' . implode(', ', array_map(static fn (array $part, string $label): string => "{$label}: {{$part['expression']}}", $parts, $labels)) . '\n";';
            if (strlen($line) <= Code::WIDTH - $indent) {
                return $line;
            }
        }
        if (count($parts) === 1) {
            return self::line($parts[0]['label'], $parts[0]['expression'], $parts[0]['type'], $parts[0]['presence']);
        }
        $format = '"' . implode(', ', array_map(static fn (string $label): string => "{$label}: %s", $labels)) . '\n"';
        $values = array_map(static fn (array $part): string => self::value($part['expression'], $part['type'], $part['presence']), $parts);
        $line = "printf({$format}, " . implode(', ', $values) . ');';

        return strlen($line) <= Code::WIDTH - $indent ? $line : "printf(\n    {$format},\n    " . implode(",\n    ", $values) . ",\n);";
    }

    /**
     * @param  list<array<string, mixed>> $type
     * @param  list<string>               $wanted
     * @return list<string>
     */
    private function loop(string $expression, array $type, array $wanted, string $noun): array
    {
        $value = Types::withoutNull($type);
        $one = Code::singular($noun);
        if ($one === $noun) {
            $one = preg_match("/\\['(\\w+)'\\]$/", $expression, $match) === 1 && $match[1] !== 'data' ? Code::singular($match[1]) : $noun;
        }
        $item = array_merge(...array_column($value, 'item'));
        $source = $value === $type ? $expression : "{$expression} ?? []";

        return ["foreach ({$source} as \${$one}) {", '    ' . str_replace("\n", "\n    ", $this->row("\${$one}", $item, $wanted)), '}'];
    }

    /**
     * @param  list<array<string, mixed>>                              $type
     * @return array{lines: list<string>, list: bool, block: bool}|null
     */
    private function map(string $expression, array $type): ?array
    {
        if (!self::printable($type[0]['item'])) {
            return null;
        }
        $value = self::value('$value', $type[0]['item'], 'always');
        $line = self::interpolates($type[0]['item'], 'always') ? 'echo "{$name}: {$value}\n";' : "echo \"{\$name}: \", {$value}, \"\\n\";";

        return ['lines' => ["foreach ({$expression} as \$name => \$value) {", "    {$line}", '}'], 'list' => false, 'block' => true];
    }

    /**
     * For an object without plain fields of its own: its first list, or the fields one level down.
     *
     * @param  list<array<string, mixed>>                              $type
     * @return array{lines: list<string>, list: bool, block: bool}|null
     */
    private function nested(string $expression, array $type): ?array
    {
        foreach ($type[0]['fields'] ?? [] as $name => $unused) {
            $field = Types::field($type, (string) $name);
            $value = Types::withoutNull($field['type']);
            if (Types::only($value, 'list')) {
                $missing = $field['presence'] === 'maybe' && $value === $field['type'] ? [['kind' => 'null']] : [];

                return ['lines' => $this->loop("{$expression}['{$name}']", [...$field['type'], ...$missing], [], (string) $name), 'list' => true, 'block' => true];
            }
        }
        $parts = $this->inner($expression, $type);
        if ($parts !== []) {
            return ['lines' => array_map(static fn (array $part): string => self::line($part['label'], $part['expression'], $part['type'], $part['presence']), $parts), 'list' => false, 'block' => true];
        }
        foreach ($type[0]['fields'] ?? [] as $name => $unused) {
            $field = Types::field($type, (string) $name);
            $read = Types::only($field['type'], 'shape') && $field['presence'] === 'always' ? $this->nested("{$expression}['{$name}']", $field['type']) : null;
            if ($read !== null) {
                return $read;
            }
        }

        return null;
    }

    /**
     * @param  list<array<string, mixed>>                                                                          $type
     * @return list<array{label: string, expression: string, type: list<array<string, mixed>>, presence: string}>
     */
    private function inner(string $expression, array $type): array
    {
        $parts = [];
        foreach ($type[0]['fields'] ?? [] as $name => $unused) {
            $field = Types::field($type, (string) $name);
            $value = Types::withoutNull($field['type']);
            if (!Types::only($value, 'shape')) {
                continue;
            }
            $certain = $field['presence'] === 'always' && $value === $field['type'];
            foreach (array_slice($this->fields($value, []), 0, 2) as $child) {
                $inner = Types::field($value, $child);
                $parts[] = ['label' => $name . ucfirst($child), 'expression' => "{$expression}['{$name}']['{$child}']", 'type' => $inner['type'], 'presence' => $certain ? $inner['presence'] : 'maybe'];
            }
            if (count($parts) >= 3) {
                break;
            }
        }

        return array_slice($parts, 0, 3);
    }

    /**
     * The wanted fields the type has, or a few useful ones.
     *
     * @param  list<array<string, mixed>> $type
     * @param  list<string>               $wanted
     * @return list<string>
     */
    private function fields(array $type, array $wanted): array
    {
        $readable = static function (string $name) use ($type): bool {
            $field = Types::at($type, $name);

            return $field['presence'] !== 'never' && preg_match(self::SECRET, $name) !== 1 && self::printable(Types::withoutNull($field['type']));
        };
        $found = array_values(array_filter($wanted, $readable));
        if ($found !== []) {
            return $found;
        }
        $names = array_map('strval', array_keys(array_merge(...array_map(static fn (array $member): array => $member['fields'] ?? [], $type))));
        $required = array_filter($names, static fn (string $name): bool => Types::field($type, $name)['presence'] === 'always');
        $ordered = array_unique([...array_intersect(self::PREFERRED, $names), ...$required, ...$names]);

        return array_slice(array_values(array_filter($ordered, static fn (string $name): bool => $readable($name) && preg_match('/url$/i', $name) !== 1)), 0, 3);
    }

    /**
     * Splits a union into the shapes that always have the first field and the ones that never do.
     *
     * @param  list<array<string, mixed>>                                          $type
     * @param  list<string>                                                        $fields
     * @return array{list<array<string, mixed>>, list<array<string, mixed>>}
     */
    private static function split(array $type, array $fields): array
    {
        $with = $without = [];
        foreach ($type as $member) {
            $presence = Types::at([$member], $fields[0])['presence'];
            if ($presence === 'never') {
                $without[] = $member;
            } else {
                $with[] = $member;
            }
        }
        if ($without === [] || Types::at($with, $fields[0])['presence'] !== 'always' || Types::has(Types::at($with, $fields[0])['type'], 'null')) {
            return [$type, []];
        }

        return [$with, $without];
    }

    /**
     * @param  list<array<string, mixed>> $type
     * @param  list<string>               $fields
     * @return list<string>
     */
    private static function lines(string $variable, array $type, array $fields): array
    {
        $lines = $groups = $objects = [];
        foreach ($fields as $name) {
            $group = strstr($name, '.', true);
            if ($group !== false) {
                $groups[$group][] = substr($name, strlen($group) + 1);
            }
        }
        foreach ($fields as $name) {
            $field = Types::at($type, $name);
            if ($field['presence'] === 'never') {
                continue;
            }
            $group = strstr($name, '.', true);
            $parent = $group === false ? null : Types::field($type, $group);
            if ($parent === null || count($groups[$group] ?? []) === 1 || ($parent['presence'] === 'always' && !Types::has($parent['type'], 'null'))) {
                $lines[] = self::line($name, Code::access($variable, $name), $field['type'], $field['presence']);
                continue;
            }
            // Several fields of an object that can be missing: check the object once.
            if (isset($groups[$group])) {
                $inner = self::lines("\${$group}", Types::withoutNull($parent['type']), $groups[$group]);
                $source = "{$variable}['{$group}']" . ($parent['presence'] === 'always' ? '' : ' ?? null');
                // Read before any check on the parent: PHPStan forgets the fields of a very large type after one.
                $objects[] = "\${$group} = {$source};";
                $lines = [...$lines, "if (\${$group} !== null) {", ...array_map(static fn (string $line): string => '    ' . str_replace("\n", "\n    ", $line), $inner), '}'];
                if (count($groups[$group]) === count($fields)) {
                    array_splice($lines, -1, 1, ['} else {', '    echo "No ' . Code::label($group, false) . ' found\n";', '}']);
                }
                unset($groups[$group]);
            }
        }

        return [...$objects, ...$lines];
    }

    /** @param list<array<string, mixed>> $type */
    private static function line(string $name, string $expression, array $type, string $presence): string
    {
        $label = Code::label($name);

        if (self::interpolates($type, $presence) && strlen($label . $expression) < Code::WIDTH - 24) {
            return "echo \"{$label}: {{$expression}}\\n\";";
        }
        $value = self::value($expression, $type, $presence);
        $line = "echo '{$label}: ', {$value}, \"\\n\";";

        return strlen($line) <= Code::WIDTH - 8 ? $line : "printf(\n    \"{$label}: %s\\n\",\n    {$value},\n);";
    }

    /** @param list<array<string, mixed>> $type */
    private static function value(string $expression, array $type, string $presence): string
    {
        $value = Types::withoutNull($type);
        $optional = $presence !== 'always' || $value !== $type;
        if (Types::only($value, 'true')) {
            return $optional ? "isset({$expression}) ? 'yes' : 'no'" : "var_export({$expression}, true)";
        }
        if (Types::only($value, 'bool', 'true', 'false')) {
            return $optional ? "({$expression} ?? false) ? 'yes' : 'no'" : "{$expression} ? 'yes' : 'no'";
        }

        return $optional ? "{$expression} ?? 'none'" : $expression;
    }

    /** @param list<array<string, mixed>> $type */
    private static function interpolates(array $type, string $presence): bool
    {
        return $presence === 'always' && Types::only($type, 'string', 'int', 'float');
    }

    /** @param list<array<string, mixed>> $type */
    private static function printable(array $type): bool
    {
        return Types::only($type, 'string', 'int', 'float') || Types::only($type, 'bool', 'true', 'false');
    }
}
