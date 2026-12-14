<?php

declare(strict_types=1);

return (new PhpCsFixer\Config())
    ->setUnsupportedPhpVersionAllowed(true)
    ->setRules(['@PSR12' => true, 'ordered_imports' => true, 'no_unused_imports' => true, 'trailing_comma_in_multiline' => ['elements' => ['arguments', 'arrays']]])
    ->setFinder(PhpCsFixer\Finder::create()->in([__DIR__ . '/.work/programs', __DIR__ . '/src'])->append([__DIR__ . '/generate.php', __DIR__ . '/server.php']))
    ->setCacheFile(__DIR__ . '/.work/php-cs-fixer.cache');
