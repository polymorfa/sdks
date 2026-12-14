<?php

declare(strict_types=1);

namespace DocExamples;

/**
 * Runs each program in its own PHP process against a local recording server.
 *
 * The program on disk is the shown code with two changes: the client gets the local server's address,
 * and each placeholder that is a whole value becomes a valid value of its kind. The recorded request
 * is turned back, so it can be compared with the case.
 */
final class Recorder
{
    /** A well-formed key that belongs to nobody. */
    private readonly string $teamKey;
    private readonly string $projectToken;

    public function __construct(private readonly string $work, private readonly Sample $sample)
    {
        $random = str_repeat("\x2a", 24);
        $body = rtrim(strtr(base64_encode($random . pack('N', crc32($random))), '+/', '-_'), '=');
        $this->teamKey = "pmfa_{$body}";
        $this->projectToken = "pmfa_pt_{$body}";
    }

    /**
     * @param  array<string, array{case: \stdClass, code: string, returns: list<array<string, mixed>>}>                 $programs
     * @return array<string, array{request: ?\stdClass, errors: list<string>}>
     */
    public function run(array $programs, int $workers): array
    {
        $queue = array_keys($programs);
        $results = $active = [];
        for ($worker = 0; $worker < $workers; ++$worker) {
            $directory = "{$this->work}/run-{$worker}";
            self::prepare($directory);
            $active[$worker] = ['directory' => $directory, ...$this->serve($directory), 'id' => null, 'process' => null];
        }
        try {
            while (count($results) < count($programs)) {
                foreach ($active as $worker => $state) {
                    if ($state['process'] !== null) {
                        $status = proc_get_status($state['process']);
                        if ($status['running']) {
                            continue;
                        }
                        proc_close($state['process']);
                        $id = $state['id'];
                        $results[$id] = $this->result($state['directory'], $programs[$id]['case'], $status['exitcode']);
                        $active[$worker]['process'] = null;
                    }
                    $next = array_shift($queue);
                    if ($next !== null) {
                        $active[$worker]['id'] = $next;
                        $active[$worker]['process'] = $this->start($active[$worker]['directory'], $active[$worker]['port'], $programs[$next]);
                    }
                }
                usleep(1000);
            }
        } finally {
            foreach ($active as $state) {
                proc_terminate($state['server']);
                proc_close($state['server']);
            }
        }

        return $results;
    }

    private static function prepare(string $directory): void
    {
        if (!is_dir($directory)) {
            mkdir($directory, 0o755, true);
        }
        if (!is_link("{$directory}/vendor")) {
            symlink(dirname(__DIR__) . '/vendor', "{$directory}/vendor");
        }
        $picture = "\xff\xd8\xff\xe0" . str_repeat("\0", 64);
        file_put_contents("{$directory}/group.jpg", $picture);
        file_put_contents("{$directory}/photo.jpg", $picture);
    }

    /** @return array{server: resource, port: int} */
    private function serve(string $directory): array
    {
        $socket = stream_socket_server('tcp://127.0.0.1:0');
        if ($socket === false) {
            throw new \RuntimeException('No free port');
        }
        $port = (int) substr((string) strrchr((string) stream_socket_get_name($socket, false), ':'), 1);
        fclose($socket);
        $server = proc_open(
            [PHP_BINARY, '-S', "127.0.0.1:{$port}", dirname(__DIR__) . '/server.php'],
            [['file', '/dev/null', 'r'], ['file', "{$directory}/server.log", 'w'], ['file', "{$directory}/server.log", 'a']],
            $pipes,
            $directory,
            [...getenv(), 'RECORD_DIRECTORY' => $directory],
        );
        if ($server === false) {
            throw new \RuntimeException('The recording server did not start');
        }
        for ($attempt = 0; $attempt < 200; ++$attempt) {
            $connection = @fsockopen('127.0.0.1', $port);
            if ($connection !== false) {
                fclose($connection);

                return ['server' => $server, 'port' => $port];
            }
            usleep(25000);
        }
        throw new \RuntimeException('The recording server did not answer');
    }

    /**
     * @param  array{case: \stdClass, code: string, returns: list<array<string, mixed>>} $program
     * @return resource
     */
    private function start(string $directory, int $port, array $program)
    {
        $code = str_replace("region: 'eu'", "region: 'eu', baseUrl: 'http://127.0.0.1:{$port}'", $program['code'], $clients);
        if ($clients !== 1) {
            throw new \LogicException('Each program creates one client for the region eu');
        }
        $code = (string) preg_replace_callback("/'\\{\\{(\\w+)\\}\\}'/", fn (array $match): string => "'" . $this->concrete($match[1], $program['code']) . "'", $code);
        file_put_contents("{$directory}/program.php", $code);
        file_put_contents("{$directory}/response.json", (string) json_encode($this->sample->response($program['case'], $program['returns']), JSON_THROW_ON_ERROR));
        file_put_contents("{$directory}/requests.jsonl", '');
        $process = proc_open(
            [PHP_BINARY, '-d', 'error_reporting=-1', '-d', 'display_errors=stderr', '-d', 'log_errors=0', 'program.php'],
            [['file', '/dev/null', 'r'], ['file', "{$directory}/stdout", 'w'], ['file', "{$directory}/stderr", 'w']],
            $pipes,
            $directory,
        );
        if ($process === false) {
            throw new \RuntimeException('PHP did not start');
        }

        return $process;
    }

    private function concrete(string $name, string $code): string
    {
        if ($name === 'POLYMORFA_API_KEY') {
            return str_contains($code, 'Credential::projectToken') ? $this->projectToken : $this->teamKey;
        }
        if (preg_match('/phone$|^to$/i', $name) === 1) {
            return '+1555' . substr((string) (1000000 + crc32($name) % 9000000), 0, 7);
        }
        if (preg_match('/^(?:offset|catalogId\d?|participantId)$/', $name) === 1) {
            return (string) (100000 + crc32($name) % 900000);
        }
        if ($name === 'confirmationCode') {
            return 'ABCD-EFGH';
        }
        $hash = md5($name);

        return sprintf('%s-%s-4%s-a%s-%s', substr($hash, 0, 8), substr($hash, 8, 4), substr($hash, 12, 3), substr($hash, 15, 3), substr($hash, 18, 12));
    }

    /** @return array{request: ?\stdClass, errors: list<string>} */
    private function result(string $directory, \stdClass $case, int $exit): array
    {
        $errors = [];
        $stderr = trim((string) file_get_contents("{$directory}/stderr"));
        if ($exit !== 0 || $stderr !== '') {
            $errors[] = "exit {$exit}: {$stderr}";
        }
        if (trim((string) file_get_contents("{$directory}/stdout")) === '') {
            $errors[] = 'the program printed nothing';
        }
        $recorded = array_values(array_filter(explode("\n", (string) file_get_contents("{$directory}/requests.jsonl"))));
        if ($case->read->kind === 'text/event-stream') {
            // Acknowledgements follow the stream request.
            $recorded = array_filter($recorded, static fn (string $line): bool => !str_contains($line, '/ack"'));
        }
        if (count($recorded) !== 1) {
            return ['request' => null, 'errors' => [...$errors, count($recorded) . ' requests were sent, expected 1']];
        }
        $names = [];
        preg_match_all('/\{\{(\w+)\}\}/', (string) json_encode($case), $matches);
        foreach (array_unique($matches[1]) as $name) {
            $names[$this->concrete($name, '')] = "{{{$name}}}";
        }
        /** @var \stdClass $sent */
        $sent = json_decode(strtr($recorded[0], $names), flags: JSON_THROW_ON_ERROR);

        return ['request' => $sent, 'errors' => $errors];
    }
}
