using System.Text.Json;

namespace DocExamples;

/// <summary>One entry of contracts/doc-examples/cases.json.</summary>
internal sealed record Case(string Id, string OperationId, string Family, string Method, string Path, string Summary, Dictionary<string, string> Sdk,
    Dictionary<string, JsonElement> PathParams, Dictionary<string, JsonElement> Query, bool AcceptsIdempotencyKey, Read Read, JsonElement? Body = null, string? ContentType = null, string? IdempotencyKey = null)
{
    public string SdkMethod => Sdk["dotnet"];

    public string FilledPath => System.Text.RegularExpressions.Regex.Replace(Path, @"\{(\w+)\}", match => PathParams[match.Groups[1].Value].ToString());

    public static Case[] Load(string file) => JsonSerializer.Deserialize<Case[]>(File.ReadAllText(file), new JsonSerializerOptions(JsonSerializerDefaults.Web))!;
}

internal sealed record Read(string Status, string Kind, string? At = null, string[]? Fields = null, string? Next = null);

/// <summary>A request as it goes on the wire, with placeholders decoded.</summary>
internal sealed record SentRequest(string Method, string Path, SortedDictionary<string, JsonElement> Query, JsonElement? Body, JsonElement? IdempotencyKey);
