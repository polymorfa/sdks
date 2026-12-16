<?php

declare(strict_types=1);

namespace DocExamples;

/** Turns one case into a complete PHP program. */
final class Renderer
{
    /**
     * SDK methods whose result is not a JSON body. Each one is consumed in its own way:
     * `file` writes the bytes to that file, `echo` prints the text, the rest have a method below.
     */
    private const SPECIAL = [
        'calls.export' => ['file', 'calls.csv'],
        'campaigns.exportRecipients' => ['file', 'recipients.csv'],
        'chats.downloadMessageMedia' => ['file', 'media.jpg'],
        'media.download' => ['download', 'media.jpg'],
        'analytics.metrics' => ['echo', ''],
        'events.stream' => ['stream', ''],
        'officialGroups.setPicture' => ['picture', 'group.jpg'],
        'whatsappMedia.upload' => ['upload', 'photo.jpg'],
        'whatsappMedia.createUploadGrant' => ['grant', ''],
    ];

    private const CLIENTS = ['MessagingClient' => '$messaging', 'Client' => '$client', 'ProjectClient' => '$project', 'SystemClient' => '$system', 'BridgeClient' => '$bridge'];

    /** Operation name prefixes that say what the call does, not what it returns. */
    private const VERBS = 'get|list|create|update|delete|check|resolve|download|export|set|edit|appeal|reorder|reject|sync|follow|subscribe|react|mark|mute|unfollow|unmute|archive|unarchive|reauthorize|unblock|block|demote|promote|revoke|leave|add|remove|join|retry|upload|send|star|reset|approve|pin|request|submit|issue|confirm|bootstrap|enroll|launch|pause|requeue|reschedule|resume|stop|test|preview|trigger|unlink|control|cancel|stream|retract|import|record|duplicate|mint|release|logout|restart|start|quote|transfer|restore|replay|accept|withdraw|rotate|deprecate|discard|publish|acknowledge|enable|complete|synthesize|verify|put|place|ring|report';

    private const SECRET = '/token$|secret(?!Metadata)|password|apikey|mediakey|privatekey/i';

    /** @var list<string> */
    private array $uses = [];

    public function __construct(private readonly Types $types, private readonly Sdk $sdk)
    {
    }

    public function render(\stdClass $case): string
    {
        $found = $this->sdk->choose($case);
        $client = $found['client'];
        $variable = self::CLIENTS[$client];
        $this->uses = ['PolymorfaException'];
        $accessor = implode('.', [...$found['path'], $found['method']->getName()]);
        $special = self::SPECIAL[$accessor] ?? ['json', ''];
        $arguments = in_array($special[0], ['upload', 'grant'], true) ? [] : $this->sdk->arguments($accessor, $found['method'], $case, $client === 'ProjectClient');

        $setup = $this->setup($client, $case);
        $target = $variable . implode('', array_map(static fn (string $part): string => "->{$part}", [...$found['path'], $found['method']->getName()]));
        $body = match ($special[0]) {
            'json' => $this->json($case, $found['method'], $target, $arguments),
            'file' => [...$this->call('$response', $target, $arguments, $case), "file_put_contents('{$special[1]}', \$response->data);", '', "echo \"Saved {$special[1]}\\n\";"],
            'echo' => [...$this->call('$response', $target, $arguments, $case), '', 'echo $response->data;'],
            'download' => [...$this->call('$file', $variable . '->media->downloadToFile', [...$arguments, $this->argument('destination', $special[1], 1)], $case), '', "echo \"Saved {\$file->data['path']} ({\$file->data['bytes']} bytes)\\n\";"],
            'picture' => $this->picture($case, $target, $arguments, $special[1]),
            'stream' => $this->stream($case, $target, $arguments),
            'upload' => $this->upload($case, $special[1]),
            'grant' => $this->grant($case),
        };

        sort($this->uses);
        $lines = ['<?php', '', 'declare(strict_types=1);', ''];
        foreach (array_unique($this->uses) as $use) {
            $lines[] = "use Polymorfa\\{$use};";
        }
        $lines = [...$lines, '', "require __DIR__ . '/vendor/autoload.php';", '', ...$setup, '', 'try {'];
        foreach ($body as $line) {
            $lines[] = $line === '' ? '' : (string) preg_replace('/^ +$/m', '', '    ' . str_replace("\n", "\n    ", $line));
        }
        $lines = [...$lines,
            '} catch (PolymorfaException $error) {',
            '    fwrite(STDERR, "{$error->getMessage()}\n");',
            '    fwrite(STDERR, "HTTP status: {$error->status}, code: {$error->errorCode}\n");',
            '    fwrite(STDERR, "Request ID: {$error->requestId}\n");',
            '    exit(1);',
            '}',
            '',
        ];

        return implode("\n", $lines);
    }

    /** @return list<string> */
    private function setup(string $client, \stdClass $case): array
    {
        $this->uses[] = $client === 'ProjectClient' ? 'Client' : $client;
        if ($client === 'SystemClient') {
            return ["\$system = new SystemClient(region: 'eu');"];
        }
        $this->uses[] = 'Credential';
        $key = fn (string $kind): string => "Credential::{$kind}('{{POLYMORFA_API_KEY}}'), region: 'eu'";

        return match ($client) {
            'MessagingClient' => ['$messaging = new MessagingClient(' . $key('teamApiKey') . ');'],
            'BridgeClient' => ['// This route accepts a project token, not a team API key.', '$bridge = new BridgeClient(' . $key('projectToken') . ');'],
            'ProjectClient' => ['$client = new Client(' . $key('teamApiKey') . ');', '$project = $client->project(' . Code::string($this->sdk->project($case)) . ');'],
            default => ['$client = new Client(' . $key('teamApiKey') . ');'],
        };
    }

    /** @return array{name: string, value: mixed, type: list<array<string, mixed>>, position: int, optional: bool} */
    private function argument(string $name, mixed $value, int $position): array
    {
        return ['name' => $name, 'value' => $value, 'type' => [], 'position' => $position, 'optional' => false];
    }

    /**
     * @param  list<array{name: string, value: mixed, type: list<array<string, mixed>>, position: int, optional: bool}> $arguments
     * @return list<string>
     */
    private function call(string $variable, string $target, array $arguments, \stdClass $case): array
    {
        $start = "{$variable} = {$target}(";
        $written = [];
        $named = false;
        foreach ($arguments as $index => $argument) {
            // Optional values, numbers and booleans are clearer with a name at the call site.
            $named = $named || $argument['position'] !== $index || is_int($argument['value']) || is_bool($argument['value'])
                || ($argument['optional'] && !$argument['value'] instanceof \stdClass);
            $prefix = $named ? "{$argument['name']}: " : '';
            $column = strlen($start) + 4 + array_sum(array_map('strlen', $written));
            $written[] = $prefix . ($argument['value'] instanceof RawCode ? $argument['value']->code : Code::literal($argument['value'], $argument['type'], 0, $column));
        }
        if ($case->acceptsIdempotencyKey || isset($case->idempotencyKey)) {
            $this->uses[] = 'RequestOptions';
            $key = isset($case->idempotencyKey) ? Code::string($case->idempotencyKey) : 'bin2hex(random_bytes(16))';
            $written[] = ($named || $this->skipsOptions($target, $arguments) ? 'options: ' : '') . "new RequestOptions(idempotencyKey: {$key})";
        }
        $inline = $start . implode(', ', $written) . ');';
        $multiline = array_filter($written, static fn (string $argument): bool => str_contains($argument, "\n"));
        // A long single string cannot be broken, so it does not count.
        $widest = max(array_map(static fn (string $line): int => preg_match('/^ +(?:\'[^\']+\' => )?\'[^\']*\',$/', $line) === 1 ? 0 : strlen($line), explode("\n", $inline)));
        if ($widest <= Code::WIDTH - 4 && count($multiline) <= 1) {
            return [$inline];
        }

        return [$start . "\n" . implode('', array_map(static fn (string $argument): string => '    ' . str_replace("\n", "\n    ", $argument) . ",\n", $written)) . ');'];
    }

    /** @param list<array{name: string, value: mixed, type: list<array<string, mixed>>, position: int, optional: bool}> $arguments */
    private function skipsOptions(string $target, array $arguments): bool
    {
        $parts = explode('->', substr($target, 1));
        $client = array_search('$' . $parts[0], self::CLIENTS, true);
        $method = $this->sdk->locate($client . '.' . implode('.', array_slice($parts, 1)))['method'];
        foreach ($method->getParameters() as $position => $parameter) {
            if ($parameter->getName() === 'options') {
                return $position !== count($arguments);
            }
        }
        throw new \DomainException("The SDK method has no request options, so it cannot send an idempotency key.");
    }

    /**
     * @param  list<array{name: string, value: mixed, type: list<array<string, mixed>>, position: int, optional: bool}> $arguments
     * @return list<string>
     */
    private function json(\stdClass $case, \ReflectionMethod $method, string $target, array $arguments): array
    {
        $noun = $this->noun($case->operationId);
        $returned = $this->types->returns($method, array_column($arguments, 'value', 'name'));
        $class = $returned[0]['name'] ?? '';
        $short = substr((string) strrchr('\\' . $class, '\\'), 1);
        $fields = array_values(array_filter($case->read->fields ?? [], static fn (string $field): bool => preg_match(self::SECRET, $field) !== 1));

        if ($short === 'CursorPage') {
            return $this->page($case, $noun, $target, $arguments, $returned[0]['args'][0], $fields, true);
        }
        if ($short === 'RequestLogPage') {
            return $this->page($case, $noun, $target, $arguments, $this->types->property($class, 'items')[0]['item'], $fields, false);
        }
        if ($short !== 'ApiResponse') {
            throw new \LogicException("No rendering for the return type {$class}");
        }
        $data = $returned[0]['args'][0];
        if (Types::only($data, 'null')) {
            return [...$this->discard($target, $arguments, $case), '', 'echo "' . $this->done($case) . '\n";'];
        }

        [$expression, $type, $guard] = $this->descend('$response->data', $data, $case->read->at ?? '');
        $call = $this->call('$response', $target, $arguments, $case);
        $reader = new Reader($noun);
        $read = $reader->read($expression, $type, $fields);
        if ($read === null && $case->read->kind === 'list' && Types::only($type, 'map')) {
            // The SDK has no model for the items, so each one is printed as JSON.
            $one = Code::singular($noun);
            $read = ['lines' => ["foreach ({$expression} as \${$one}) {", "    echo json_encode(\${$one}), \"\\n\";", '}']];
        }
        if ($read === null) {
            return [...$this->discard($target, $arguments, $case), '', 'echo "' . $this->done($case) . '\n";'];
        }
        if ($guard) {
            // PHPStan cannot keep `list<Label>|array{labels: list<Label>}` apart, so each step is checked.
            $one = Code::singular($noun);
            $row = str_replace("\n", "\n            ", $reader->row("\${$one}", array_merge(...array_column($type, 'item')), $fields, 16));
            $read['lines'] = ["\${$noun} = {$expression} ?? [];", "if (is_array(\${$noun})) {", "    foreach (\${$noun} as \${$one}) {", "        if (is_array(\${$one})) {", "            {$row}", '        }', '    }', '}'];
        }
        $cursor = isset($case->read->next) ? $this->cursor($data, $case->read->next) : null;

        return [...$call, '', ...$read['lines'], ...($cursor === null ? [] : ['', ...$cursor])];
    }

    /**
     * @param  list<array{name: string, value: mixed, type: list<array<string, mixed>>, position: int, optional: bool}> $arguments
     * @param  list<array<string, mixed>>                                                              $item
     * @param  list<string>                                                                            $fields
     * @return list<string>
     */
    private function page(\stdClass $case, string $noun, string $target, array $arguments, array $item, array $fields, bool $paginates): array
    {
        $one = Code::singular($noun);
        $many = $one === $noun ? '$page' : "\${$noun}";
        $reader = new Reader($one);
        $lines = [...$this->call($many, $target, $arguments, $case), ''];
        $row = $reader->row("\${$one}", $item, $fields);
        if ($paginates) {
            return [...$lines, '// The loop fetches the next pages as it reaches them.', "foreach ({$many} as \${$one}) {", '    ' . str_replace("\n", "\n    ", $row), '}'];
        }

        return [...$lines, "foreach ({$many}->items as \${$one}) {", '    ' . str_replace("\n", "\n    ", $row), '}', '', "if ({$many}->nextCursor !== null) {", "    echo \"Next page cursor: {{$many}->nextCursor}\\n\";", '}'];
    }

    /**
     * Follows `read.at`. Some SDK methods already unwrap the API's `data` envelope.
     *
     * @param  list<array<string, mixed>>                           $type
     * @return array{string, list<array<string, mixed>>, bool} the last one says that the value needs a check
     */
    private function descend(string $expression, array $type, string $at): array
    {
        $guard = false;
        foreach ($at === '' ? [] : explode('.', $at) as $index => $step) {
            $field = Types::field($type, $step);
            if ($field['presence'] === 'never') {
                if ($index === 0 && $step === 'data') {
                    continue;
                }
                break;
            }
            $expression .= "['{$step}']";
            // The request decides whether the API sends a list or an object that holds it.
            $guard = $guard || Types::has($type, 'list');
            $type = $field['type'];
        }

        return [$expression, $type, $guard];
    }

    /**
     * @param  list<array<string, mixed>> $data
     * @return list<string>|null
     */
    private function cursor(array $data, string $path): ?array
    {
        if (Types::at($data, $path)['presence'] === 'never') {
            // Some SDK methods already unwrap the API's `data` envelope.
            $path = (string) preg_replace('/^data\./', '', $path);
            if (Types::at($data, $path)['presence'] === 'never') {
                return null;
            }
        }
        $expression = Code::access('$response->data', $path);

        return ["if (isset({$expression})) {", "    echo \"Next page cursor: {{$expression}}\\n\";", '}'];
    }

    /**
     * @param  list<array{name: string, value: mixed, type: list<array<string, mixed>>, position: int, optional: bool}> $arguments
     * @return list<string>
     */
    private function discard(string $target, array $arguments, \stdClass $case): array
    {
        return array_map(static fn (string $line): string => (string) preg_replace('/^\$response = /', '', $line), $this->call('$response', $target, $arguments, $case));
    }

    /**
     * @param  list<array{name: string, value: mixed, type: list<array<string, mixed>>, position: int, optional: bool}> $arguments
     * @return list<string>
     */
    private function picture(\stdClass $case, string $target, array $arguments, string $file): array
    {
        $arguments[2] = $this->argument('jpeg', new RawCode('$picture'), 2);

        return [
            '// A square JPEG, at least 192 pixels wide and up to 5 MB.',
            "\$picture = (string) file_get_contents('{$file}');",
            ...$this->call('$response', $target, $arguments, $case),
            '',
            "echo 'Accepted: ', var_export(\$response->data['data']['accepted'], true), \"\\n\";",
        ];
    }

    /**
     * @param  list<array{name: string, value: mixed, type: list<array<string, mixed>>, position: int, optional: bool}> $arguments
     * @return list<string>
     */
    private function stream(\stdClass $case, string $target, array $arguments): array
    {
        $manual = in_array('manualAck', array_column($arguments, 'name'), true);
        $acknowledge = str_replace('->stream', '->acknowledgeStream', $target);

        return [
            ...$this->call('$events', $target, $arguments, $case),
            '',
            'foreach ($events as $index => $item) {',
            '    echo "{$item[\'event\'][\'type\']}, cursor: {$item[\'cursor\']}\n";',
            ...($manual ? ["    {$acknowledge}(\$item['streamId'], \$item['cursor'], \$item['sequence']);"] : []),
            '    // The stream stays open. This example stops after five events.',
            '    if ($index === 4) {',
            '        break;',
            '    }',
            '}',
        ];
    }

    /** @return list<string> */
    private function upload(\stdClass $case, string $file): array
    {
        $this->uses[] = 'UploadWhatsAppMediaOptions';

        return [
            '// The SDK encrypts the file before it leaves your server.',
            '$upload = $messaging->whatsappMedia->uploadBytes(',
            '    ' . Code::string($case->pathParams->connection) . ',',
            "    (string) file_get_contents('{$file}'),",
            "    new UploadWhatsAppMediaOptions('image', mimeType: 'image/jpeg'),",
            ');',
            '',
            'echo "URL: {$upload->location->url}\n";',
            'echo "Direct path: {$upload->location->directPath}\n";',
        ];
    }

    /** @return list<string> */
    private function grant(\stdClass $case): array
    {
        $hash = strtr($case->body->fileEncSha256, '-_', '+/');

        return [
            '// The SHA-256 hash of the encrypted file, as 32 raw bytes.',
            '$hash = (string) base64_decode(' . Code::string($hash) . ');',
            '$grant = $messaging->whatsappMedia->createUploadGrant(' . implode(', ', array_map(Code::string(...), [$case->pathParams->connection, $case->body->type])) . ', $hash);',
            '',
            'echo "Upload host: {$grant->host}\n";',
            'echo "Expires at: {$grant->expiresAt}\n";',
        ];
    }

    private function noun(string $operation): string
    {
        $rest = (string) preg_replace('/^voip/', '', $operation);
        $rest = lcfirst($rest);
        $rest = (string) preg_replace('/^(?:downloadAndSave|reactTo|' . self::VERBS . ')(?=[A-Z])/', '', $rest);
        $rest = (string) preg_replace('/^(?:Platform|Project|Team|Testing|Own|Stored)(?=[A-Z])/', '', $rest);
        $rest = (string) preg_replace('/(?<=[a-z])(?:FromCampaign|ToMeta)$/', '', $rest);

        // "QRCode" becomes "qrCode".
        return lcfirst((string) preg_replace_callback('/^[A-Z]{2,}(?=[A-Z][a-z])/', static fn (array $match): string => strtolower($match[0]), $rest));
    }

    /** "Label deleted", for a call that returns nothing to read. */
    private function done(\stdClass $case): string
    {
        $verb = preg_match('/^(' . self::VERBS . ')(?=[A-Z])/', $case->operationId, $match) === 1 ? $match[1] : '';
        $past = ['set' => 'set', 'put' => 'saved', 'stop' => 'stopped', 'submit' => 'submitted', 'send' => 'sent', 'get' => 'found'][$verb]
            ?? ($verb === '' ? 'done' : (str_ends_with($verb, 'e') ? "{$verb}d" : "{$verb}ed"));

        return Code::label($this->noun($case->operationId)) . " {$past}";
    }
}
