<?php

declare(strict_types=1);

namespace DocExamples;

use PHPStan\PhpDocParser\Ast\ConstExpr\ConstExprFalseNode;
use PHPStan\PhpDocParser\Ast\ConstExpr\ConstExprNullNode;
use PHPStan\PhpDocParser\Ast\ConstExpr\ConstExprStringNode;
use PHPStan\PhpDocParser\Ast\ConstExpr\ConstExprTrueNode;
use PHPStan\PhpDocParser\Ast\PhpDoc\PhpDocNode;
use PHPStan\PhpDocParser\Ast\PhpDoc\TypeAliasImportTagValueNode;
use PHPStan\PhpDocParser\Ast\PhpDoc\TypeAliasTagValueNode;
use PHPStan\PhpDocParser\Ast\Type\ArrayShapeNode;
use PHPStan\PhpDocParser\Ast\Type\ArrayTypeNode;
use PHPStan\PhpDocParser\Ast\Type\ConditionalTypeForParameterNode;
use PHPStan\PhpDocParser\Ast\Type\ConstTypeNode;
use PHPStan\PhpDocParser\Ast\Type\GenericTypeNode;
use PHPStan\PhpDocParser\Ast\Type\IdentifierTypeNode;
use PHPStan\PhpDocParser\Ast\Type\IntersectionTypeNode;
use PHPStan\PhpDocParser\Ast\Type\NullableTypeNode;
use PHPStan\PhpDocParser\Ast\Type\TypeNode;
use PHPStan\PhpDocParser\Ast\Type\UnionTypeNode;
use PHPStan\PhpDocParser\Lexer\Lexer;
use PHPStan\PhpDocParser\Parser\ConstExprParser;
use PHPStan\PhpDocParser\Parser\PhpDocParser;
use PHPStan\PhpDocParser\Parser\TokenIterator;
use PHPStan\PhpDocParser\Parser\TypeParser;
use PHPStan\PhpDocParser\ParserConfig;

/**
 * Reads the PHPStan types of the installed SDK and resolves their aliases.
 *
 * A resolved type is a union, held as a list of members. A member has a `kind`:
 * shape (fields), list (item), class (name, args), or a scalar name such as string, true or null.
 *
 * @phpstan-type Member array{kind: string, fields?: array<string, array{optional: bool, type: list<array<string, mixed>>}>, item?: list<array<string, mixed>>, name?: string, args?: list<list<array<string, mixed>>>}
 */
final class Types
{
    private readonly Lexer $lexer;
    private readonly PhpDocParser $parser;

    /** @var array<string, array<string, TypeNode|array{string, string}>> */
    private array $aliases = [];

    public function __construct()
    {
        $config = new ParserConfig([]);
        $this->lexer = new Lexer($config);
        $constants = new ConstExprParser($config);
        $this->parser = new PhpDocParser($config, new TypeParser($config, $constants), $constants);
    }

    /**
     * The resolved return type. A type that depends on a parameter, such as
     * `($includeObservation is true ? A : B)`, takes the branch the given value selects.
     *
     * @param  array<string, mixed>       $values the arguments the call passes, by name
     * @return list<array<string, mixed>>
     */
    public function returns(\ReflectionMethod $method, array $values = []): array
    {
        $tag = $this->doc($method->getDocComment())?->getReturnTagValues()[0] ?? null;
        $node = $tag->type ?? new IdentifierTypeNode((string) $method->getReturnType());
        while ($node instanceof ConditionalTypeForParameterNode) {
            $target = $node->targetType instanceof IdentifierTypeNode ? $node->targetType->name : '';
            $value = $values[ltrim($node->parameterName, '$')] ?? null;
            $matches = match ($target) {
                'true' => $value === true || $value === 'true',
                'false' => $value === false || $value === 'false',
                'null' => $value === null,
                default => throw new \LogicException("No rule for a return type conditional on {$target}"),
            };
            $node = $matches !== $node->negated ? $node->if : $node->else;
        }

        return $this->resolve($node, $method->getDeclaringClass()->getName());
    }

    /** @return list<array<string, mixed>> the resolved type of one parameter */
    public function parameter(\ReflectionMethod $method, string $name): array
    {
        foreach ($this->doc($method->getDocComment())?->getParamTagValues() ?? [] as $tag) {
            if ($tag->parameterName === '$' . $name) {
                return $this->resolve($tag->type, $method->getDeclaringClass()->getName());
            }
        }
        foreach ($method->getParameters() as $parameter) {
            if ($parameter->getName() === $name) {
                return $this->resolve(new IdentifierTypeNode((string) $parameter->getType()), $method->getDeclaringClass()->getName());
            }
        }
        throw new \LogicException("{$method->getName()} has no parameter {$name}");
    }

    /** @return list<array<string, mixed>> the resolved type of a public property */
    public function property(string $class, string $name): array
    {
        $property = new \ReflectionProperty($class, $name);
        $tag = $this->doc($property->getDocComment())?->getVarTagValues()[0] ?? null;

        return $this->resolve($tag->type ?? new IdentifierTypeNode((string) $property->getType()), $class);
    }

    /**
     * What is known about a field of a union of shapes.
     *
     * @param  list<array<string, mixed>>                                          $type
     * @return array{presence: 'always'|'maybe'|'never', type: list<array<string, mixed>>}
     */
    public static function field(array $type, string $name): array
    {
        $found = [];
        $missing = false;
        foreach ($type as $member) {
            $field = $member['fields'][$name] ?? null;
            if ($field === null || self::only($field['type'], 'never')) {
                $missing = true;
                continue;
            }
            $missing = $missing || $field['optional'];
            array_push($found, ...$field['type']);
        }

        return ['presence' => $found === [] ? 'never' : ($missing ? 'maybe' : 'always'), 'type' => $found];
    }

    /**
     * A field, or a field of a nested object written `a.b`. Each step can be missing or null.
     *
     * @param  list<array<string, mixed>>                                          $type
     * @return array{presence: 'always'|'maybe'|'never', type: list<array<string, mixed>>}
     */
    public static function at(array $type, string $path): array
    {
        $presence = 'always';
        foreach (explode('.', $path) as $step) {
            $objects = self::withoutNull($type);
            $field = self::field($objects, $step);
            if ($field['presence'] === 'never') {
                return $field;
            }
            if ($field['presence'] === 'maybe' || $objects !== $type) {
                $presence = 'maybe';
            }
            $type = $field['type'];
        }

        return ['presence' => $presence, 'type' => $type];
    }

    /** @param list<array<string, mixed>> $type */
    public static function only(array $type, string ...$kinds): bool
    {
        return $type !== [] && array_filter($type, static fn (array $member): bool => !in_array($member['kind'], $kinds, true)) === [];
    }

    /** @param list<array<string, mixed>> $type */
    public static function has(array $type, string $kind): bool
    {
        return in_array($kind, array_column($type, 'kind'), true);
    }

    /**
     * @param  list<array<string, mixed>> $type
     * @return list<array<string, mixed>>
     */
    public static function withoutNull(array $type): array
    {
        return array_values(array_filter($type, static fn (array $member): bool => $member['kind'] !== 'null'));
    }

    private function doc(string|false $comment): ?PhpDocNode
    {
        return $comment === false ? null : $this->parser->parse(new TokenIterator($this->lexer->tokenize($comment)));
    }

    /** @return array<string, TypeNode|array{string, string}> */
    private function aliasesOf(string $class): array
    {
        if (isset($this->aliases[$class])) {
            return $this->aliases[$class];
        }
        $aliases = [];
        foreach ($this->doc((new \ReflectionClass($class))->getDocComment())?->getTags() ?? [] as $tag) {
            $value = $tag->value;
            if ($value instanceof TypeAliasTagValueNode) {
                $aliases[$value->alias] = $value->type;
            } elseif ($value instanceof TypeAliasImportTagValueNode) {
                $aliases[$value->importedAs ?? $value->importedAlias] = [$this->className($value->importedFrom->name, $class), $value->importedAlias];
            }
        }

        return $this->aliases[$class] = $aliases;
    }

    private function className(string $name, string $scope): string
    {
        $base = substr((string) strrchr('\\' . $name, '\\'), 1);
        $near = substr($scope, 0, (int) strrpos($scope, '\\'));
        foreach ([ltrim($name, '\\'), "Polymorfa\\{$base}", "Polymorfa\\Resources\\{$base}", "{$near}\\{$base}"] as $candidate) {
            if (class_exists($candidate) || interface_exists($candidate)) {
                return $candidate;
            }
        }

        return $name;
    }

    /**
     * @param  list<string>               $open aliases being resolved, to stop at a recursive type
     * @return list<array<string, mixed>>
     */
    private function resolve(TypeNode $node, string $scope, array $open = []): array
    {
        if ($node instanceof NullableTypeNode) {
            return [...$this->resolve($node->type, $scope, $open), ['kind' => 'null']];
        }
        if ($node instanceof UnionTypeNode) {
            return array_merge(...array_map(fn (TypeNode $type): array => $this->resolve($type, $scope, $open), $node->types));
        }
        if ($node instanceof IntersectionTypeNode) {
            // PHPStan keeps only the last shape of `Identity & array{keyRequired?: bool}`, so a typed
            // program can read only that one.
            return $this->resolve($node->types[count($node->types) - 1], $scope, $open);
        }
        if ($node instanceof ArrayShapeNode) {
            $fields = [];
            foreach ($node->items as $item) {
                $key = trim((string) $item->keyName, '\'"');
                $fields[$key] = ['optional' => $item->optional, 'type' => $this->resolve($item->valueType, $scope, $open)];
            }

            return [['kind' => 'shape', 'fields' => $fields]];
        }
        if ($node instanceof ArrayTypeNode) {
            return [['kind' => 'list', 'item' => $this->resolve($node->type, $scope, $open)]];
        }
        if ($node instanceof GenericTypeNode) {
            $arguments = array_map(fn (TypeNode $type): array => $this->resolve($type, $scope, $open), $node->genericTypes);
            $name = $node->type->name;

            return [match (true) {
                in_array($name, ['list', 'non-empty-list'], true), $name === 'array' && count($arguments) === 1 => ['kind' => 'list', 'item' => $arguments[0]],
                $name === 'array' => ['kind' => 'map', 'item' => $arguments[1]],
                $name === 'int' => ['kind' => 'int'],
                default => ['kind' => 'class', 'name' => $this->className($name, $scope), 'args' => $arguments],
            }];
        }
        if ($node instanceof ConstTypeNode) {
            return [['kind' => match (true) {
                $node->constExpr instanceof ConstExprStringNode => 'string',
                $node->constExpr instanceof ConstExprTrueNode => 'true',
                $node->constExpr instanceof ConstExprFalseNode => 'false',
                $node->constExpr instanceof ConstExprNullNode => 'null',
                default => 'int',
            }]];
        }
        if (!$node instanceof IdentifierTypeNode) {
            return [['kind' => 'mixed']];
        }
        $name = $node->name;
        if (str_starts_with($name, '?')) {
            return [...$this->resolve(new IdentifierTypeNode(substr($name, 1)), $scope, $open), ['kind' => 'null']];
        }
        $alias = $this->aliasesOf($scope)[$name] ?? null;
        if ($alias !== null) {
            $id = "{$scope}::{$name}";
            if (in_array($id, $open, true)) {
                return [['kind' => 'mixed']];
            }

            return is_array($alias)
                ? $this->resolve(new IdentifierTypeNode($alias[1]), $alias[0], [...$open, $id])
                : $this->resolve($alias, $scope, [...$open, $id]);
        }
        if (in_array($name, ['string', 'int', 'float', 'bool', 'true', 'false', 'null', 'never', 'mixed', 'array'], true)) {
            return [['kind' => $name]];
        }
        if (str_ends_with($name, '-string')) {
            return [['kind' => 'string']];
        }

        return [['kind' => 'class', 'name' => $this->className($name, $scope), 'args' => []]];
    }
}
