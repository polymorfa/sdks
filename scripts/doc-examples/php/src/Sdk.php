<?php

declare(strict_types=1);

namespace DocExamples;

/** Finds the SDK method for a case and maps the case's values to its parameters. */
final class Sdk
{
    /** Query values the SDK method always sends itself, so its caller cannot and need not set them. */
    private const IMPLIED = ['connections.qr' => ['format' => 'json']];

    /** Query values the SDK method takes under another name: [parameter, value]. */
    private const RENAMED = ['events.stream' => ['ack' => ['manual' => ['manualAck', true]]]];

    /** String parameters that take raw bytes where the API takes base64. */
    private const BINARY = ['historySync.deleteChunk' => ['fileEncSha256']];

    public function __construct(private readonly Types $types)
    {
    }

    /**
     * @return array{client: string, path: list<string>, method: \ReflectionMethod}
     */
    public function locate(string $name): array
    {
        $parts = preg_split('/::\$?|->|\./', $name) ?: [];
        $client = (string) array_shift($parts);
        $method = (string) array_pop($parts);
        $class = "Polymorfa\\{$client}";
        foreach ($parts as $property) {
            $class = (string) (new \ReflectionProperty($class, $property))->getType();
        }

        return ['client' => $client, 'path' => $parts, 'method' => new \ReflectionMethod($class, $method)];
    }

    /**
     * The client the program uses. A route under one project belongs to the project view of the team
     * client, when that view has the method. So does a route
     * with an optional project that the team client's method does not take.
     *
     * @return array{client: string, path: list<string>, method: \ReflectionMethod}
     */
    public function choose(\stdClass $case): array
    {
        $found = $this->locate($case->sdk->php);
        if ($found['client'] !== 'Client' || !$this->hasProject($case)) {
            return $found;
        }
        if (!isset($case->pathParams->projectId)) {
            foreach ($found['method']->getParameters() as $parameter) {
                $type = $this->types->parameter($found['method'], $parameter->getName());
                if ($parameter->getName() === 'projectId' || Types::field($type, 'projectId')['presence'] !== 'never') {
                    return $found;
                }
            }
        }
        try {
            return $this->locate(implode('.', ['ProjectClient', ...$found['path'], $found['method']->getName()]));
        } catch (\ReflectionException) {
            return $found;
        }
    }

    private function hasProject(\stdClass $case): bool
    {
        return array_filter(self::values($case), static fn (array $values): bool => isset($values['projectId'])) !== [];
    }

    /** The project a case reads or changes, from its path, query or body. */
    public function project(\stdClass $case): string
    {
        foreach (self::values($case) as $values) {
            if (is_string($values['projectId'] ?? null)) {
                return $values['projectId'];
            }
        }
        throw new \DomainException('The SDK needs a project ID, and the case has none.');
    }

    /** @return array<string, mixed> every path, query and body value of a case, by name */
    public static function named(\stdClass $case): array
    {
        return array_merge(...self::values($case));
    }

    /** @return array{array<string, mixed>, array<string, mixed>, array<string, mixed>} path, query and body */
    private static function values(\stdClass $case): array
    {
        $body = $case->body ?? new \stdClass();
        if (!$body instanceof \stdClass) {
            throw new \DomainException('The case body is not an object: ' . json_encode($body));
        }

        return [get_object_vars($case->pathParams), get_object_vars($case->query), get_object_vars($body)];
    }

    /**
     * Maps path parameters, query and body to the method's parameters, in order.
     *
     * @return list<array{name: string, value: mixed, type: list<array<string, mixed>>, position: int, optional: bool}>
     */
    public function arguments(string $accessor, \ReflectionMethod $method, \stdClass $case, bool $projectClient): array
    {
        [$path, $query, $body] = self::values($case);
        foreach (self::IMPLIED[$accessor] ?? [] as $key => $value) {
            if (($query[$key] ?? null) === $value) {
                unset($query[$key]);
            }
        }
        foreach (self::RENAMED[$accessor] ?? [] as $key => $values) {
            if (isset($query[$key], $values[$query[$key]])) {
                [$parameter, $value] = $values[$query[$key]];
                unset($query[$key]);
                $query[$parameter] = $value;
            }
        }
        if ($projectClient) {
            // `$client->project()` carries the project, wherever the route puts it.
            foreach ([&$path, &$query, &$body] as &$values) {
                if (array_key_exists('projectId', $values)) {
                    unset($values['projectId']);
                    break;
                }
            }
            unset($values);
        }
        $parameters = array_filter($method->getParameters(), static fn (\ReflectionParameter $parameter): bool => $parameter->getName() !== 'options');

        /** @var array<string, mixed> $values */
        $values = [];
        $strings = array_filter($parameters, static fn (\ReflectionParameter $parameter): bool => !str_contains((string) $parameter->getType(), 'array'));
        foreach ($strings as $parameter) {
            $name = $parameter->getName();
            if (array_key_exists($name, $path)) {
                $values[$name] = $path[$name];
                unset($path[$name]);
            }
        }
        foreach ($strings as $parameter) {
            $name = $parameter->getName();
            if (array_key_exists($name, $values)) {
                continue;
            }
            if (array_key_exists($name, $body)) {
                $values[$name] = $body[$name];
                unset($body[$name]);
            } elseif (array_key_exists($name, $query)) {
                $values[$name] = $query[$name];
                unset($query[$name]);
            } elseif (!$parameter->isOptional() && $path !== []) {
                $values[$name] = array_shift($path);
            }
        }
        foreach ($parameters as $parameter) {
            $name = $parameter->getName();
            if (array_key_exists($name, $values)) {
                continue;
            }
            $type = $this->types->parameter($method, $name);
            if (Types::has($type, 'list') || (array_key_exists($name, $body) && !in_array($name, ['body', 'input'], true))) {
                if (array_key_exists($name, $body)) {
                    $values[$name] = $body[$name];
                    unset($body[$name]);
                } elseif (array_key_exists($name, $query)) {
                    $values[$name] = $query[$name];
                    unset($query[$name]);
                }
                continue;
            }
            if (!str_contains((string) $parameter->getType(), 'array')) {
                continue;
            }
            $isQuery = in_array($name, ['params', 'query', 'scope'], true);
            $value = $isQuery ? $query : $body;
            foreach ($path as $key => $item) {
                if (Types::field($type, $key)['presence'] !== 'never') {
                    $value = [$key => $item] + $value;
                    unset($path[$key]);
                }
            }
            if ($value !== [] || !$parameter->isOptional()) {
                $values[$name] = (object) $value;
            }
            if ($isQuery) {
                $query = [];
            } else {
                $body = [];
            }
        }
        $left = array_keys($path + $query + $body);
        if ($left !== []) {
            throw new \DomainException("The SDK method has no parameter for: " . implode(', ', $left) . '.');
        }
        $arguments = [];
        foreach ($method->getParameters() as $position => $parameter) {
            $name = $parameter->getName();
            if (array_key_exists($name, $values)) {
                $type = $this->types->parameter($method, $name);
                $value = in_array($name, self::BINARY[$accessor] ?? [], true)
                    ? new RawCode('(string) base64_decode(' . Code::string($values[$name]) . ')')
                    : self::coerce($values[$name], $type);
                $arguments[] = ['name' => $name, 'value' => $value, 'type' => $type, 'position' => $position, 'optional' => $parameter->isOptional()];
            }
        }

        return $arguments;
    }

    /**
     * A URL carries only text. Gives path and query values the types the SDK takes.
     *
     * @param list<array<string, mixed>> $type
     */
    private static function coerce(mixed $value, array $type): mixed
    {
        if ($value instanceof \stdClass) {
            $typed = new \stdClass();
            foreach (get_object_vars($value) as $key => $item) {
                $typed->{$key} = self::coerce($item, Types::field($type, (string) $key)['type']);
            }

            return $typed;
        }
        if (!is_string($value) || Types::has($type, 'string')) {
            return $value;
        }

        return match (true) {
            Types::has($type, 'bool') && in_array($value, ['true', 'false'], true) => $value === 'true',
            Types::has($type, 'int') && ctype_digit($value) => (int) $value,
            Types::has($type, 'list') => explode(',', $value),
            default => $value,
        };
    }
}
