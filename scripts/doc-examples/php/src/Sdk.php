<?php

declare(strict_types=1);

namespace DocExamples;

/** Finds the SDK method for a case and maps the case's values to its parameters. */
final class Sdk
{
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
     * client, when that view has the method.
     *
     * @return array{client: string, path: list<string>, method: \ReflectionMethod}
     */
    public function choose(\stdClass $case): array
    {
        $found = $this->locate($case->sdk->php);
        if ($found['client'] !== 'Client' || !isset($case->pathParams->projectId)) {
            return $found;
        }
        try {
            return $this->locate(implode('.', ['ProjectClient', ...$found['path'], $found['method']->getName()]));
        } catch (\ReflectionException) {
            return $found;
        }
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
    public function arguments(\ReflectionMethod $method, \stdClass $case, bool $projectClient): array
    {
        [$path, $query, $body] = self::values($case);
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
                $arguments[] = ['name' => $name, 'value' => $values[$name], 'type' => $this->types->parameter($method, $name), 'position' => $position, 'optional' => $parameter->isOptional()];
            }
        }

        return $arguments;
    }
}
