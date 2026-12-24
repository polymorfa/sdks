<?php

declare(strict_types=1);

namespace Polymorfa;

/**
 * WhatsApp username rules. Exceptions name the field and never the value.
 * @internal
 */
final class UsernameValidation
{
    private function __construct()
    {
    }

    /** @param array<string,mixed> $source */
    public static function username(#[\SensitiveParameter] array $source, string $param = 'username'): void
    {
        $value = $source['username'] ?? null;
        // The API counts UTF-16 units, so a character outside the basic plane counts twice.
        $length = is_string($value) ? (int) preg_match_all('/./su', $value) + (int) preg_match_all('/[\x{10000}-\x{10FFFF}]/u', $value) : 0;
        if ($length < 3 || $length > 35) {
            throw self::invalid($param, 'A username has 3 to 35 characters.');
        }
    }

    /**
     * Lowercase is refused because WhatsApp never uppercases a key.
     * @param array<string,mixed> $source
     */
    public static function key(#[\SensitiveParameter] array $source, string $name, string $param): void
    {
        $value = $source[$name] ?? null;
        if (!is_string($value) || preg_match('/\A(?:[0-9]{4}|[A-Z0-9]{6})\z/', $value) !== 1) {
            throw self::invalid($param, 'A username key is 4 digits, or 6 uppercase letters and digits.');
        }
    }

    /**
     * Applies the API's rules for looking up a username.
     * @param array<string,mixed> $params
     */
    public static function lookup(#[\SensitiveParameter] array $params): void
    {
        if (array_key_exists('username', $params)) {
            self::username($params);
        }
        if (array_key_exists('usernameKey', $params)) {
            if (!isset($params['username'])) {
                throw self::invalid('usernameKey', 'usernameKey requires username.');
            }
            self::key($params, 'usernameKey', 'usernameKey');
        }
    }

    /**
     * Applies the API's rules for selecting a conversation.
     * @param array<string,mixed> $body
     */
    public static function conversation(#[\SensitiveParameter] array $body): void
    {
        $conversation = $body['conversation'] ?? null;
        if (!is_array($conversation)) {
            return;
        }
        if (array_key_exists('usernameKey', $conversation)) {
            if (!isset($conversation['username'])) {
                throw self::invalid('conversation.usernameKey', 'usernameKey requires username.');
            }
            self::key($conversation, 'usernameKey', 'conversation.usernameKey');
        }
        foreach (['id', 'phoneNumber', 'bsuid'] as $selector) {
            if (($conversation[$selector] ?? '') !== '') {
                return;
            }
        }
        if (!isset($conversation['username'])) {
            throw self::invalid('conversation', 'Supply id, phoneNumber, bsuid or username.');
        }
        self::username($conversation, 'conversation.username');
    }

    private static function invalid(string $param, string $message): ValidationException
    {
        return new ValidationException($message, 'invalid_parameter', param: $param);
    }
}
