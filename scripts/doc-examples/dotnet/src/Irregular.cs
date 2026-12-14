using Polymorfa.Sdk;

namespace DocExamples;

/// <summary>Every place where the package does not follow its own pattern, or checks more than the contract says.</summary>
internal static class Irregular
{
    /// <summary>Parameters the package names differently from the field they send.</summary>
    public static readonly Dictionary<(string Method, string Parameter), string> Renames = new()
    {
        [("MessagingClient.Contacts.CheckAsync", "phones")] = "phone",
        [("MessagingClient.Business.GetProductAsync", "businessId")] = "id",
        [("MessagingClient.WhatsAppMedia.CreateUploadGrantAsync", "kind")] = "type",
        [("MessagingClient.WhatsAppMedia.RelayUploadAsync", "kind")] = "type",
    };

    /// <summary>Constant request fields that the package adds and has no property for.</summary>
    public static readonly HashSet<(Type Type, string Field)> Tags = [(typeof(WaitingRoomControl), "type")];

    /// <summary>List methods that take a stream position live next to the cursor list.</summary>
    public static readonly Dictionary<(string Field, string Method), string> Siblings = new() { [("afterOffset", "ListAsync")] = "ListIndexedAsync" };

    /// <summary>Placeholders the package checks for a shape other than a UUID or a phone number.</summary>
    public static readonly Dictionary<string, string> StandIns = new()
    {
        ["{{confirmationCode}}"] = "ABCD-1234",
        ["{{catalogId}}"] = "908172635445362",
        ["{{offset}}"] = "908172",
        ["{{participantId}}"] = "908172",
    };

    /// <summary>Response schemas whose values the package checks beyond what the contract describes.</summary>
    public static readonly Dictionary<string, string> Responses = new()
    {
        ["PlatformCampaignReplyFlowDefinition"] = """
            {
              "entryNodeId": "start",
              "nodes": [
                { "id": "start", "edges": [{ "match": { "kind": "keyword", "value": "menu" }, "to": "menu" }] },
                { "id": "menu", "send": { "kind": "text", "text": "Here is the menu." }, "edges": [] }
              ]
            }
            """,
        ["IndexedEventPageMetadata"] = """{ "hasMore": false, "highWatermark": "908180", "nextOffset": null, "nextCursor": null }""",
        ["MediaUploadGrant"] = """
            {
              "host": "media.example.whatsapp.net",
              "uploadUrl": "https://media.example.whatsapp.net/mms/{type}/{fileEncSha256}?auth=example",
              "expiresAt": 1800003600
            }
            """,
    };

    /// <summary>Operations that the cases call a list and that return one object. The contract does not describe their response.</summary>
    public static readonly HashSet<string> Objects = ["listUsageMeters"];

    /// <summary>The first line the package looks for in a metrics export.</summary>
    public const string Metrics = "# TYPE polymorfa_analytics_enabled gauge\npolymorfa_analytics_enabled 1\n# EOF\n";
}
