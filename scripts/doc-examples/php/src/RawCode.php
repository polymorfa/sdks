<?php

declare(strict_types=1);

namespace DocExamples;

/** An argument that is already PHP code, not a value to write as a literal. */
final readonly class RawCode
{
    public function __construct(public string $code)
    {
    }
}
