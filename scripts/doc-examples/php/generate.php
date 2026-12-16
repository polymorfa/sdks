<?php

declare(strict_types=1);

// Writes, checks or verifies contracts/doc-examples/php.json. Run it through generate.mjs.

use DocExamples\Expectation;
use DocExamples\Recorder;
use DocExamples\Renderer;
use DocExamples\Sample;
use DocExamples\Sdk;
use DocExamples\Types;

require __DIR__ . '/vendor/autoload.php';

const VERSION = '0.2.0';

// Requests the published package sends differently. Any other difference fails the run.
const KNOWN_DIFFERENCES = [
    'createMediaUploadGrant' => 'createUploadGrant() always sends fileEncSha256 as unpadded base64url, '
        . 'and the case has padded standard base64. The API accepts both.',
];

// Console-only operations whose SDK methods are being removed. They get no program.
const CONSOLE_ONLY = [
    'createTeamDataExport',
    'createTeamDataRightsRequest',
    'downloadTeamDataExportPart',
    'getTeamDataExport',
    'getTeamDataInventory',
    'issueTeamDataExportDownloadLink',
    'listTeamDataExports',
    'listTeamDataRightsRequests',
];

$mode = $argv[1] ?? '--write';
$contracts = dirname(__DIR__, 3) . '/contracts';
$output = "{$contracts}/doc-examples/php.json";
$work = __DIR__ . '/.work';

$installed = ltrim((string) Composer\InstalledVersions::getPrettyVersion('polymorfa/sdk'), 'v');
if ($installed !== VERSION) {
    throw new RuntimeException("polymorfa/sdk {$installed} is installed, expected " . VERSION);
}

/** @var list<stdClass> $cases */
$cases = json_decode((string) file_get_contents("{$contracts}/doc-examples/cases.json"), flags: JSON_THROW_ON_ERROR);
$types = new Types();
$sdk = new Sdk($types);
$renderer = new Renderer($types, $sdk);
$programs = $omitted = [];
foreach ($cases as $case) {
    if (in_array($case->id, CONSOLE_ONLY, true)) {
        $omitted[$case->id] = 'Console-only operation. Its SDK method is being removed, so the docs show no program.';
        continue;
    }
    try {
        $programs[$case->id] = ['case' => $case, 'code' => $renderer->render($case), 'returns' => $types->returns($sdk->choose($case)['method'], Sdk::named($case))];
    } catch (DomainException|ReflectionException $error) {
        $omitted[$case->id] = $error->getMessage();
    }
}

$encode = static fn (mixed $value): string => json_encode($value, JSON_THROW_ON_ERROR | JSON_PRETTY_PRINT | JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE) . "\n";
$committed = is_file($output) ? json_decode((string) file_get_contents($output), flags: JSON_THROW_ON_ERROR) : null;

if ($mode === '--check') {
    $stale = [];
    foreach ($programs as $id => $program) {
        if (($committed->examples->{$id}->code ?? null) !== $program['code']) {
            // A case the SDK cannot send is found only by running it, so the reason is kept.
            if (!isset($committed->omitted->{$id})) {
                $stale[] = $id;
            }
        }
    }
    $known = [...array_keys(get_object_vars($committed->examples ?? new stdClass())), ...array_keys(get_object_vars($committed->omitted ?? new stdClass()))];
    $stale = [...$stale, ...array_diff($known, array_column($cases, 'id')), ...array_diff(array_keys($omitted), $known)];
    echo $stale === [] ? count($programs) . " programs are current\n" : 'php.json is stale: ' . implode(', ', $stale) . "\n";
    exit($stale === [] ? 0 : 1);
}

// PHPStan and the formatter read the programs exactly as they are shown.
$shown = "{$work}/programs";
if (!is_dir($shown)) {
    mkdir($shown, 0o755, true);
    symlink(__DIR__ . '/vendor', "{$shown}/vendor");
}
array_map(unlink(...), glob("{$shown}/*.php") ?: []);
foreach ($programs as $id => $program) {
    file_put_contents("{$shown}/{$id}.php", $program['code']);
}

$started = microtime(true);
$results = (new Recorder($work, new Sample($contracts)))->run($programs, max(2, min(8, (int) (getenv('WORKERS') ?: 4))));
$examples = $failed = [];
foreach ($programs as $id => $program) {
    ['request' => $sent, 'errors' => $errors] = $results[$id];
    $errors = [...$errors, ...($sent === null ? [] : Expectation::differences($program['case'], $sent))];
    if ($errors !== [] && isset(KNOWN_DIFFERENCES[$id])) {
        $omitted[$id] = KNOWN_DIFFERENCES[$id];
        continue;
    }
    if ($errors !== []) {
        $failed[$id] = implode('; ', $errors);
        continue;
    }
    $examples[$id] = ['code' => $program['code'], 'request' => Expectation::request($program['case'], $sent)];
}
printf("%d programs sent the request of their case in %.1f s\n", count($examples), microtime(true) - $started);

foreach ($examples as &$example) {
    $example['request']['query'] = (object) $example['request']['query'];
}
unset($example);

ksort($examples);
ksort($omitted);
$document = [
    'language' => 'php',
    'package' => 'polymorfa/sdk',
    'version' => VERSION,
    'install' => 'composer require polymorfa/sdk:^' . VERSION,
    'examples' => (object) $examples,
    'omitted' => (object) $omitted,
];
foreach ($failed as $id => $reason) {
    echo "{$id}: {$reason}\n";
}
foreach ($omitted as $id => $reason) {
    echo "omitted {$id}: {$reason}\n";
}
if ($mode === '--verify') {
    // The committed file is formatted by Prettier, so the values are compared.
    $current = $failed === [] && $encode($document) === $encode($committed);
    echo $current ? "php.json matches\n" : "php.json does not match\n";
    exit($current ? 0 : 1);
}
file_put_contents($output, $encode($document));
exit($failed === [] ? 0 : 1);
