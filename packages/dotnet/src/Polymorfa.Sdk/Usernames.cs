using System.Text.Json;
using System.Text.RegularExpressions;

namespace Polymorfa.Sdk;

/// <summary>The Connection's own username. The key itself is never returned.</summary>
/// <param name="State">State reported by WhatsApp, such as <c>ACTIVE</c> or <c>RESERVED</c>.</param>
/// <param name="HasKey">Whether people need a username key to find this Connection.</param>
public sealed record OwnUsername(string? Username, string? State, bool HasKey);
/// <param name="Suggestions">Available alternatives suggested by WhatsApp.</param>
public sealed record UsernameAvailability(bool Available, IReadOnlyList<string> Suggestions);
/// <param name="Username">3 to 35 characters.</param>
public sealed record SetProfileUsernameRequest(string Username);
/// <param name="Key">4 digits, or 6 uppercase letters and digits. No method returns it.</param>
public sealed record SetProfileUsernameKeyRequest(string Key)
{
    public override string ToString() => "SetProfileUsernameKeyRequest(redacted)";
}

/// <summary>WhatsApp username rules. Errors name the parameter and never the value.</summary>
internal static class UsernameValidation
{
    internal static void Username(string? value, string param)
    {
        if (value is null || value.Length is < 3 or > 35) throw Invalid(param, "A username has 3 to 35 characters.");
    }
    /// <summary>Lowercase is refused because WhatsApp never uppercases a key.</summary>
    internal static void Key(string? value, string param)
    {
        if (value is null || !Regex.IsMatch(value, @"\A(?:[0-9]{4}|[A-Z0-9]{6})\z")) throw Invalid(param, "A username key is 4 digits, or 6 uppercase letters and digits.");
    }
    internal static void Lookup(ResolveIdentityParameters parameters)
    {
        if (parameters.Username is not null) Username(parameters.Username, "username");
        if (parameters.UsernameKey is null) return;
        if (parameters.Username is null) throw Invalid("usernameKey", "usernameKey requires username.");
        Key(parameters.UsernameKey, "usernameKey");
    }
    /// <summary>Applies the API's rules for selecting a conversation.</summary>
    internal static void Conversation(ConversationReference conversation)
    {
        if (conversation.UsernameKey is not null)
        {
            if (conversation.Username is null) throw Invalid("conversation.usernameKey", "usernameKey requires username.");
            Key(conversation.UsernameKey, "conversation.usernameKey");
        }
        if (!string.IsNullOrEmpty(conversation.Id) || !string.IsNullOrEmpty(conversation.PhoneNumber) || !string.IsNullOrEmpty(conversation.Bsuid)) return;
        if (conversation.Username is null) throw Invalid("conversation", "Supply id, phoneNumber, bsuid or username.");
        Username(conversation.Username, "conversation.username");
    }
    private static PolymorfaValidationException Invalid(string param, string message) => new(message, "invalid_parameter", details: JsonSerializer.SerializeToElement(new { param }));
}
