<?php

declare(strict_types=1);

// Runs `php -l` on every shown program, a batch per process.

$programs = glob(__DIR__ . '/.work/programs/*.php') ?: [];
$failed = false;
foreach (array_chunk($programs, 100) as $batch) {
    exec('php -l ' . implode(' ', array_map(escapeshellarg(...), $batch)) . ' 2>&1', $output, $status);
    if ($status !== 0) {
        $failed = true;
        echo implode("\n", array_filter($output, static fn (string $line): bool => !str_starts_with($line, 'No syntax'))), "\n";
    }
    $output = [];
}
echo count($programs), $failed ? " programs checked, with syntax errors\n" : " programs have valid syntax\n";
exit($failed ? 1 : 0);
