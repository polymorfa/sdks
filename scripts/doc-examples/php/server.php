<?php

declare(strict_types=1);

// Router for `php -S`: records the request, then answers with the prepared response.

$directory = (string) getenv('RECORD_DIRECTORY');
$path = (string) parse_url($_SERVER['REQUEST_URI'], PHP_URL_PATH);
$raw = (string) file_get_contents('php://input');
$record = [
    'method' => $_SERVER['REQUEST_METHOD'],
    'path' => rawurldecode($path),
    'segments' => array_map(rawurldecode(...), explode('/', $path)),
    'query' => (string) parse_url($_SERVER['REQUEST_URI'], PHP_URL_QUERY),
    'contentType' => $_SERVER['CONTENT_TYPE'] ?? '',
    'idempotencyKey' => $_SERVER['HTTP_IDEMPOTENCY_KEY'] ?? null,
    'bodyHash' => rtrim(strtr(base64_encode(hash('sha256', $raw, true)), '+/', '-_'), '='),
];
if (str_starts_with($record['contentType'], 'application/json') && $raw !== '') {
    $record['body'] = json_decode($raw, flags: JSON_THROW_ON_ERROR);
}
// PHP has already read a multipart body into $_FILES.
$record['files'] = array_column($_FILES, 'size', 'name');
file_put_contents("{$directory}/requests.jsonl", json_encode($record, JSON_THROW_ON_ERROR | JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE | JSON_PRESERVE_ZERO_FRACTION) . "\n", FILE_APPEND);

/** @var array{status: int, type: string, body: string} $response */
$response = json_decode((string) file_get_contents("{$directory}/response.json"), true, flags: JSON_THROW_ON_ERROR);
http_response_code($response['status']);
header('X-Request-Id: req_example');
header($response['type'] === '' ? 'X-Empty: 1' : "Content-Type: {$response['type']}");
echo $response['body'];
