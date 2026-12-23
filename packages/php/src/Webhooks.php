<?php

declare(strict_types=1);

namespace Polymorfa;

final class Webhooks
{
    public const KNOWN_TYPES = [
        'bansafe.action', 'bansafe.claim', 'bansafe.health_threshold', 'bansafe.incident', 'blocklist.update',
        'business.quick_reply.update', 'call.accepted', 'call.connection_joined', 'call.connection_left', 'call.ended',
        'call.missed', 'call.participant_joined', 'call.participant_left', 'call.participant_state', 'call.permission_changed',
        'call.received', 'call.rejected', 'call.telemetry', 'campaign.cap_reached', 'campaign.cold_blocked',
        'campaign.completed', 'campaign.failed', 'campaign.launched', 'campaign.paused', 'campaign.recipient_delivered',
        'campaign.recipient_failed', 'campaign.recipient_link_opened', 'campaign.recipient_read', 'campaign.recipient_replied',
        'campaign.recipient_sent', 'campaign.recipient_skipped', 'campaign.rescheduled', 'campaign.resumed', 'campaign.stopped',
        'campaign.throttled', 'chat.archive', 'chat.clear', 'chat.delete', 'chat.mute', 'chat.read', 'command.result',
        'contact.opted_in', 'contact.opted_out', 'contact.sync', 'contact.update', 'contact.username_updated', 'profile.username_updated', 'customer.archived', 'customer.archiving',
        'customer.created', 'customer.enabled', 'customer.connection.attached', 'customer.connection.disconnected', 'customer.connection.transferred',
        'customer.pairing_link.connected', 'customer.pairing_link.created', 'customer.pairing_link.expired', 'customer.pairing_link.failed',
        'customer.pairing_link.opened', 'customer.pairing_link.revoked', 'customer.restored', 'customer.updated', 'group.participant',
        'group.update', 'history.sync', 'labels.update', 'message.ack', 'message.delete', 'message.echo', 'message.edited',
        'message.failed', 'message.reaction', 'message.received', 'message.revoked', 'message.sent', 'message.update', 'message.vote',
        'newsletter.update', 'order.payment_updated', 'presence.update', 'connection.capabilities_updated', 'connection.connected',
        'connection.logged_out', 'connection.phone_offline', 'connection.restriction_updated', 'connection.status', 'sticker.update', 'template.status',
        'marketing.onboarding_updated', 'contact.marketing_preference_updated', 'usage.recorded', 'voice.asset_failed', 'voice.asset_ready',
    ];
    public static function verifySignature(string $rawBody, string $signature, #[\SensitiveParameter] string $secret): bool
    {
        $normalized = str_starts_with($signature, 'sha256=') ? substr($signature, 7) : $signature;
        if ($secret === '' || !preg_match('/^[a-fA-F0-9]{64}$/D', $normalized)) {
            return false;
        }
        return hash_equals(hash_hmac('sha256', $rawBody, $secret), strtolower($normalized));
    }
    public static function constructDelivery(string $rawBody, string $signature, #[\SensitiveParameter] string $secret): WebhookEvent|WebhookEventBatch
    {
        if (!self::verifySignature($rawBody, $signature, $secret)) {
            throw new WebhookSignatureException('Webhook signature verification failed.', 'invalid_webhook_signature');
        }
        return self::parseVerifiedDelivery($rawBody);
    }
    public static function parseVerifiedDelivery(string $rawBody): WebhookEvent|WebhookEventBatch
    {
        try {
            $value = json_decode($rawBody, true, 512, JSON_THROW_ON_ERROR);
        } catch (\JsonException) {
            throw new ValidationException('Invalid webhook JSON.', 'invalid_webhook_json');
        }
        if (!is_array($value) || ($value['object'] ?? null) !== 'event_batch') {
            return self::parseVerifiedEvent($rawBody);
        }
        $tree = json_decode($rawBody, false, 512, JSON_THROW_ON_ERROR);
        if (!$tree instanceof \stdClass || !is_array($tree->events ?? null)) {
            throw new ValidationException('Invalid event batch array.', 'invalid_webhook_batch');
        }
        if (count($value) !== 4 || ($value['version'] ?? null) !== 1 || !is_string($value['id'] ?? null) || !preg_match('/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/iD', $value['id']) || !is_array($value['events'] ?? null) || !array_is_list($value['events']) || count($value['events']) < 1 || count($value['events']) > 100) {
            throw new ValidationException('Invalid version 1 event batch.', 'invalid_webhook_batch');
        }
        $events = [];
        foreach ($value['events'] as $member) {
            if (!is_array($member) || array_key_exists('object', $member)) {
                throw new ValidationException('Nested or invalid event batch.', 'invalid_webhook_batch');
            }
            $events[] = self::parseVerifiedEvent(json_encode($member, JSON_THROW_ON_ERROR));
        }
        return new WebhookEventBatch($value['id'], $events);
    }
    public static function constructEvent(string $rawBody, string $signature, #[\SensitiveParameter] string $secret): WebhookEvent
    {
        if (!self::verifySignature($rawBody, $signature, $secret)) {
            throw new WebhookSignatureException('Webhook signature verification failed.', 'invalid_webhook_signature');
        }
        return self::parseVerifiedEvent($rawBody);
    }
    public static function verifyFlowForwardSignature(string $rawBody, ?string $signature, #[\SensitiveParameter] string $secret, float $toleranceSeconds = 300, ?float $nowUnixSeconds = null): bool
    {
        if ($signature === null || $secret === '' || !is_finite($toleranceSeconds) || $toleranceSeconds < 0 || !preg_match('/^t=(\d{1,12}),v1=([a-fA-F0-9]{64})$/D', trim($signature), $match)) {
            return false;
        }
        $now = $nowUnixSeconds ?? microtime(true);
        if (!is_finite($now) || abs($now - (float)$match[1]) > $toleranceSeconds) {
            return false;
        }
        return hash_equals(hash_hmac('sha256', $match[1].'.'.$rawBody, $secret), strtolower($match[2]));
    }
    public static function verifyLocal(string $rawBody, string $signature, #[\SensitiveParameter] string $secret, int $toleranceSeconds = 300, ?float $nowUnixSeconds = null): WebhookEvent
    {
        if (!preg_match('/^[A-Za-z0-9_-]{43}$/D', $secret) || !preg_match('/^t=(\d+),v1=([a-f0-9]{64})$/D', $signature, $match) || $toleranceSeconds < 0) {
            throw new WebhookSignatureException('Local webhook signature verification failed.', 'invalid_webhook_signature');
        }
        $key = base64_decode(strtr($secret, '-_', '+/').'=', true);
        $timestamp = (float)$match[1];
        $now = $nowUnixSeconds ?? floor(microtime(true));
        if ($key === false || strlen($key) !== 32 || $timestamp > 9007199254740991 || !is_finite($now) || abs($now - $timestamp) > $toleranceSeconds || !hash_equals(hash_hmac('sha256', sprintf('%.0f', $timestamp).'.'.$rawBody, $key), $match[2])) {
            throw new WebhookSignatureException('Local webhook signature verification failed.', 'invalid_webhook_signature');
        }
        return self::parseRetainedStreamEvent($rawBody);
    }
    /** @return array{body:string,contentType:'application/json',signature:string,headers:array{'content-type':'application/json','x-webhook-signature':string}} */
    public static function createFixture(WebhookEvent $event, #[\SensitiveParameter] string $secret): array
    {
        $body = json_encode($event->raw, JSON_THROW_ON_ERROR | JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE);
        $signature = hash_hmac('sha256', $body, $secret);
        return ['body' => $body,'contentType' => 'application/json','signature' => $signature,'headers' => ['content-type' => 'application/json','x-webhook-signature' => $signature]];
    }
    public static function parseVerifiedEvent(string $rawBody): WebhookEvent
    {
        try {
            $value = json_decode($rawBody, true, 512, JSON_THROW_ON_ERROR);
        } catch (\JsonException) {
            throw new ValidationException('Webhook body must be valid UTF-8 JSON.', 'invalid_webhook_json');
        }
        if (!is_array($value) || !isset($value['id'], $value['connection'], $value['timestamp'], $value['event'])
            || !is_string($value['connection']) || !array_key_exists('payload', $value)) {
            throw new ValidationException('Invalid webhook envelope.', 'invalid_webhook_event');
        }
        foreach (['id', 'timestamp', 'event'] as $key) {
            if (!is_string($value[$key]) || $value[$key] === '') {
                throw new ValidationException('Invalid webhook envelope.', 'invalid_webhook_event');
            }
        }
        if ($value['event'] === 'history.sync' && is_array($value['payload']) && ($value['payload']['delivery'] ?? null) === 'descriptor') {
            $tree = json_decode($rawBody, false, 512, JSON_THROW_ON_ERROR);
            ProjectedHistory::validate($tree->payload);
        }
        /** @var array<string,mixed> $value */
        return new WebhookEvent($value['id'], $value['connection'], $value['timestamp'], $value['event'], $value['payload'], $value, in_array($value['event'], self::KNOWN_TYPES, true), is_string($value['externalId'] ?? null) ? $value['externalId'] : null);
    }
    /** @internal Read projection only; the event retains its exact encoded payload. */
    public static function parseRetainedStreamEvent(string $raw): WebhookEvent
    {
        $tree = json_decode($raw, false, 512, JSON_THROW_ON_ERROR);
        if ($tree instanceof \stdClass && property_exists($tree, 'session')) {
            if (property_exists($tree, 'connection') || !is_string($tree->session)) {
                throw new ValidationException('Ambiguous retained event selector.', 'invalid_webhook_event');
            }
            $tree->connection = $tree->session;
            unset($tree->session);
            return Webhooks::parseVerifiedEvent(json_encode($tree, JSON_THROW_ON_ERROR));
        }
        return Webhooks::parseVerifiedEvent($raw);
    }

}
