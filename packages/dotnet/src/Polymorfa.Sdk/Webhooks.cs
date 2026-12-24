using System.Security.Cryptography;
using System.Collections.Frozen;
using System.Text;
using System.Text.Json;
using System.Text.Json.Nodes;

namespace Polymorfa.Sdk;

public sealed record WebhookEnvelope(string Id, string Connection, string Timestamp, string Event, JsonElement Payload, string? ExternalId = null)
{
    public override string ToString() => Event == "history.sync" && Payload.ValueKind == JsonValueKind.Object && Payload.TryGetProperty("delivery", out _)
        ? "WebhookEnvelope(descriptor history redacted)"
        : $"WebhookEnvelope {{ Id = {Id}, Connection = {Connection}, Timestamp = {Timestamp}, Event = {Event}, Payload = {Payload}, ExternalId = {ExternalId} }}";
}
public abstract record WebhookEvent(WebhookEnvelope Envelope);
public sealed record UnknownWebhookEvent(WebhookEnvelope Envelope) : WebhookEvent(Envelope);
public sealed record WebhookFixture(byte[] Body, string ContentType, string Signature, IReadOnlyDictionary<string, string> Headers);
public static partial class Webhooks
{
    // Read projection only. EventRecord.Payload retains original encoded bytes.
    internal static WebhookEvent ParseRetainedStreamEvent(byte[] raw)
    {
        var node = JsonNode.Parse(raw);
        if (node is JsonObject obj && obj.ContainsKey("session"))
        {
            if (obj.ContainsKey("connection") || obj["session"] is not JsonValue value || !value.TryGetValue<string>(out var selector))
                throw new PolymorfaValidationException("Ambiguous retained event selector.", "invalid_webhook_event");
            obj.Remove("session");
            obj["connection"] = selector;
            return Webhooks.ParseVerifiedEvent(Encoding.UTF8.GetBytes(obj.ToJsonString()));
        }
        return Webhooks.ParseVerifiedEvent(raw);
    }

    /// <summary>Creates exact JSON bytes and their native webhook signature for application tests.</summary>
    public static WebhookFixture CreateFixture(WebhookEvent webhookEvent, string secret)
    {
        var body = JsonSerializer.SerializeToUtf8Bytes(webhookEvent.Envelope, HttpTransport.Json);
        var signature = Convert.ToHexString(HMACSHA256.HashData(Encoding.UTF8.GetBytes(secret), body)).ToLowerInvariant();
        var headers = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase)
        {
            ["content-type"] = "application/json",
            ["x-webhook-signature"] = signature
        }.ToFrozenDictionary(StringComparer.OrdinalIgnoreCase);
        return new(body, "application/json", signature, headers);
    }
    public const string FlowForwardSignatureHeader = "x-polymorfa-flow-signature";
    /// <summary>Verifies the exact raw decrypted Flow request using the endpoint signing secret.</summary>
    public static bool VerifyFlowForwardSignature(ReadOnlySpan<byte> rawBody, string? signature, string secret, double toleranceSeconds = 300, DateTimeOffset? now = null)
    {
        if (signature is null || secret.Length == 0 || !double.IsFinite(toleranceSeconds) || toleranceSeconds < 0) return false;
        var match = System.Text.RegularExpressions.Regex.Match(signature.Trim(), @"\At=([0-9]{1,12}),v1=([a-fA-F0-9]{64})\z");
        if (!match.Success) return false;
        var timestamp = long.Parse(match.Groups[1].Value, System.Globalization.CultureInfo.InvariantCulture);
        if (Math.Abs((now ?? DateTimeOffset.UtcNow).ToUnixTimeMilliseconds() / 1000.0 - timestamp) > toleranceSeconds) return false;
        var prefix = Encoding.UTF8.GetBytes(match.Groups[1].Value + ".");
        var signed = new byte[prefix.Length + rawBody.Length]; prefix.CopyTo(signed, 0); rawBody.CopyTo(signed.AsSpan(prefix.Length));
        return Verify(signed, match.Groups[2].Value, Encoding.UTF8.GetBytes(secret));
    }
    public static bool VerifySignature(ReadOnlySpan<byte> rawBody, string signature, string secret)
    {
        if (secret.Length == 0) return false;
        return Verify(rawBody, signature.StartsWith("sha256=", StringComparison.Ordinal) ? signature[7..] : signature, Encoding.UTF8.GetBytes(secret));
    }
    private static bool Verify(ReadOnlySpan<byte> body, string signature, ReadOnlySpan<byte> secret)
    {
        if (signature.Length != 64) return false;
        byte[] expected;
        try { expected = Convert.FromHexString(signature); } catch (FormatException) { return false; }
        var actual = HMACSHA256.HashData(secret, body);
        return CryptographicOperations.FixedTimeEquals(actual, expected);
    }
    public static WebhookEvent ConstructEvent(ReadOnlySpan<byte> rawBody, string signature, string secret)
    {
        if (!VerifySignature(rawBody, signature, secret)) throw new WebhookSignatureException();
        return ParseVerifiedEvent(rawBody);
    }
    public static WebhookEvent ParseVerifiedEvent(ReadOnlySpan<byte> rawBody)
    {
        try
        {
            _ = new UTF8Encoding(false, true).GetString(rawBody);
            var envelope = JsonSerializer.Deserialize<WebhookEnvelope>(rawBody, HttpTransport.Json);
            if (envelope is null || string.IsNullOrEmpty(envelope.Id) || envelope.Connection is null || string.IsNullOrEmpty(envelope.Timestamp) || string.IsNullOrEmpty(envelope.Event) || envelope.Payload.ValueKind == JsonValueKind.Undefined) throw new PolymorfaValidationException("Invalid event envelope.", "invalid_webhook_event");
            return ParsePayload(envelope);
        }
        catch (DecoderFallbackException) { throw new PolymorfaValidationException("Webhook body must contain valid UTF-8.", "invalid_webhook_body"); }
        catch (JsonException) { throw new PolymorfaValidationException("Webhook body must contain valid JSON.", "invalid_webhook_json"); }
    }
    /// <summary>Verifies a CLI local-forward timestamp signature. Applications still deduplicate event IDs.</summary>
    public static WebhookEvent ConstructLocalEvent(ReadOnlySpan<byte> rawBody, string signature, string secret, long? nowUnixSeconds = null, long toleranceSeconds = 300)
    {
        var parts = signature.Split(",v1=", StringSplitOptions.None);
        if (parts.Length != 2 || !parts[0].StartsWith("t=", StringComparison.Ordinal) || !long.TryParse(parts[0].AsSpan(2), out var timestamp) || timestamp < 0 || timestamp > 9_007_199_254_740_991 || toleranceSeconds < 0 || parts[1].Any(c => !char.IsAsciiDigit(c) && c is not (>= 'a' and <= 'f'))) throw new WebhookSignatureException();
        var now = nowUnixSeconds ?? DateTimeOffset.UtcNow.ToUnixTimeSeconds();
        if (Math.Abs((decimal)now - timestamp) > toleranceSeconds || secret.Length != 43 || secret.Any(c => !char.IsAsciiLetterOrDigit(c) && c is not ('-' or '_'))) throw new WebhookSignatureException();
        byte[] key;
        try { key = Convert.FromBase64String(secret.Replace('-', '+').Replace('_', '/') + "="); }
        catch (FormatException) { throw new WebhookSignatureException(); }
        if (key.Length != 32) throw new WebhookSignatureException();
        var prefix = Encoding.UTF8.GetBytes($"{timestamp}.");
        var signed = new byte[prefix.Length + rawBody.Length]; prefix.CopyTo(signed, 0); rawBody.CopyTo(signed.AsSpan(prefix.Length));
        if (!Verify(signed, parts[1], key)) throw new WebhookSignatureException();
        return ParseRetainedStreamEvent(rawBody.ToArray());
    }
    public static IReadOnlySet<string> KnownEventTypes { get; } = new[]
    {
        "bansafe.action","bansafe.claim","bansafe.health_threshold","bansafe.incident","blocklist.update","business.quick_reply.update",
        "call.accepted","call.connection_joined","call.connection_left","call.ended","call.missed","call.participant_joined","call.participant_left","call.participant_state","call.permission_changed","call.received","call.rejected","call.telemetry",
        "campaign.cap_reached","campaign.cold_blocked","campaign.completed","campaign.failed","campaign.launched","campaign.paused","campaign.recipient_delivered","campaign.recipient_failed","campaign.recipient_link_opened","campaign.recipient_read","campaign.recipient_replied","campaign.recipient_sent","campaign.recipient_skipped","campaign.rescheduled","campaign.resumed","campaign.stopped","campaign.throttled",
        "chat.archive","chat.clear","chat.delete","chat.mute","chat.read","command.result","contact.opted_in","contact.opted_out","contact.sync","contact.update","contact.username_updated","profile.username_updated", "marketing.onboarding_updated", "contact.marketing_preference_updated",
        "customer.archived","customer.archiving","customer.created","customer.enabled","customer.connection.attached","customer.connection.disconnected","customer.connection.transferred","customer.pairing_link.connected","customer.pairing_link.created","customer.pairing_link.expired","customer.pairing_link.failed","customer.pairing_link.opened","customer.pairing_link.revoked","customer.restored","customer.updated",
        "group.participant","group.update","history.sync","labels.update","message.ack","message.delete","message.echo","message.edited","message.failed","message.reaction","message.received","message.revoked","message.sent","message.update","message.vote","newsletter.update","order.payment_updated","presence.update","connection.capabilities_updated","connection.connected","connection.logged_out","connection.phone_offline","connection.restriction_updated","connection.status","sticker.update","template.status","usage.recorded","voice.asset_failed","voice.asset_ready"
    }.ToFrozenSet(StringComparer.Ordinal);
}
