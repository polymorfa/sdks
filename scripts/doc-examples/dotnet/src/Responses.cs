using System.Text.Json;
using System.Text.Json.Nodes;

namespace DocExamples;

/// <summary>Builds a response for an operation from the published OpenAPI contract.</summary>
internal sealed class Responses(string contracts)
{
    private readonly (string Method, string[] Segments)[] platformRoutes = JsonDocument.Parse(File.ReadAllText(System.IO.Path.Combine(contracts, "routes.json"))).RootElement.GetProperty("platform")
        .EnumerateArray().Select(route => (route[0].GetString()!, route[1].GetString()!.Split('/'))).ToArray();

    /// <summary>The service that owns the route, from the published route table.</summary>
    public string Host(Case item)
    {
        var path = item.Path.Split('/');
        return platformRoutes.Any(route => route.Method == item.Method && route.Segments.Length == path.Length && route.Segments.Zip(path).All(pair => pair.First == "{}" ? pair.Second.Length > 0 : pair.First == pair.Second)) ? "platform" : "messaging";
    }

    private readonly Dictionary<string, JsonElement> specs = new[] { "messaging", "platform" }.ToDictionary(
        family => family, family => JsonDocument.Parse(File.ReadAllText(System.IO.Path.Combine(contracts, $"openapi.{family}.json"))).RootElement);

    /// <summary>Stands where the contract describes no type.</summary>
    public const string Open = "\u0001";

    public (string ContentType, byte[] Body) For(Case item)
    {
        var spec = specs[item.Family];
        var response = Resolve(spec, spec.GetProperty("paths").GetProperty(item.Path).GetProperty(item.Method.ToLowerInvariant()).GetProperty("responses").GetProperty(item.Read.Status));
        if (!response.TryGetProperty("content", out var content)) return ("application/octet-stream", item.Read.Status == "204" ? [] : "file bytes"u8.ToArray());
        if (content.TryGetProperty("application/json", out var json)) return ("application/json", Encode(Models.Fill(item, Value(spec, json.GetProperty("schema"), "", [])), item));
        var type = content.EnumerateObject().First().Name;
        if (item.Query.TryGetValue("format", out var format) && content.EnumerateObject().Select(entry => entry.Name).FirstOrDefault(name => name.Contains(format.ToString(), StringComparison.Ordinal)) is { } named) type = named;
        return type switch
        {
            "text/event-stream" => (type, Events(spec)),
            "text/plain" or "application/openmetrics-text" => (type, System.Text.Encoding.UTF8.GetBytes(Irregular.Metrics)),
            "*/*" => ("application/octet-stream", "file bytes"u8.ToArray()),
            _ => (type, "phone,status\n+447700900123,delivered\n"u8.ToArray()),
        };
    }

    /// <summary>A sample response may repeat a field of the request, written <c>{field}</c>.</summary>
    private static byte[] Encode(JsonNode? response, Case item)
    {
        var text = response?.ToJsonString() ?? "null";
        if (item.Body is { ValueKind: JsonValueKind.Object } body)
            foreach (var field in body.EnumerateObject().Where(field => field.Value.ValueKind == JsonValueKind.String)) text = text.Replace($"{{{field.Name}}}", field.Value.GetString()!.TrimEnd('='));
        return System.Text.Encoding.UTF8.GetBytes(text);
    }

    private static byte[] Events(JsonElement spec)
    {
        var text = new System.Text.StringBuilder();
        for (var index = 1; index <= 3; index++)
        {
            var record = new JsonObject
            {
                ["id"] = $"evt_{index}", ["teamId"] = "team_1", ["projectId"] = "project_1", ["type"] = "message.received", ["source"] = "connection", ["environment"] = "production",
                ["createdAt"] = "2027-01-15T09:00:00Z", ["payloadAvailability"] = "not_retained", ["payload"] = null, ["replayableUntil"] = null, ["metadataExpiresAt"] = "2027-02-15T09:00:00Z",
            };
            text.Append("data: ").Append(new JsonObject { ["type"] = "event", ["event"] = record, ["cursor"] = $"cursor_{index}", ["streamId"] = "stream_1", ["sequence"] = index }.ToJsonString()).Append("\n\n");
        }
        return System.Text.Encoding.UTF8.GetBytes(text.ToString());
    }

    private static JsonElement Resolve(JsonElement spec, JsonElement node)
    {
        while (node.ValueKind == JsonValueKind.Object && node.TryGetProperty("$ref", out var reference))
        {
            var target = spec;
            foreach (var key in reference.GetString()![2..].Split('/')) target = target.GetProperty(key.Replace("~1", "/"));
            node = target;
        }
        return node;
    }

    private static JsonNode? Value(JsonElement spec, JsonElement schema, string name, HashSet<string> open)
    {
        if (schema.ValueKind != JsonValueKind.Object) return Open;
        if (schema.TryGetProperty("$ref", out var reference))
        {
            var key = reference.GetString()!;
            if (Irregular.Responses.TryGetValue(key[(key.LastIndexOf('/') + 1)..], out var sample)) return JsonNode.Parse(sample);
            if (!open.Add(key)) throw new Recursive();
            try { return Value(spec, Resolve(spec, schema), name, open); }
            finally { open.Remove(key); }
        }
        if (name is "nextCursor" or "next_cursor" or "previousCursor" && Nullable(schema)) return null;
        if (name == "hasMore") return false;
        if (schema.TryGetProperty("allOf", out var all)) return Merge(spec, schema, all, name, open);
        if (schema.TryGetProperty("const", out var constant)) return JsonNode.Parse(constant.GetRawText());
        if (schema.TryGetProperty("enum", out var values)) return JsonNode.Parse(values.EnumerateArray().OrderBy(value => value.ValueKind == JsonValueKind.Null).First().GetRawText());
        foreach (var keyword in new[] { "oneOf", "anyOf" })
        {
            if (!schema.TryGetProperty(keyword, out var branches)) continue;
            foreach (var branch in branches.EnumerateArray())
            {
                if (Type(Resolve(spec, branch)) == "null") continue;
                var value = Value(spec, branch, name, open);
                if (value is JsonObject result && schema.TryGetProperty("properties", out _)) Properties(spec, schema, result, open);
                return value;
            }
        }
        if (schema.TryGetProperty("example", out var example) && example.ValueKind is not (JsonValueKind.Object or JsonValueKind.Array or JsonValueKind.Null)) return JsonNode.Parse(example.GetRawText());
        switch (Type(schema))
        {
            case "object": var made = new JsonObject(); Properties(spec, schema, made, open); return made;
            case "array":
                var array = new JsonArray();
                try { if (schema.TryGetProperty("items", out var items)) array.Add(Value(spec, items, name, open)); } catch (Recursive) { }
                return array;
            case "integer": case "number": return schema.TryGetProperty("minimum", out var minimum) && minimum.GetDouble() > 1 ? JsonNode.Parse(minimum.GetRawText()) : 1;
            case "boolean": return true;
            case "string": return Text(schema, name);
            default: return schema.TryGetProperty("properties", out _) || schema.TryGetProperty("additionalProperties", out _) ? Value(spec, With(schema, "type", "object"), name, open) : Open;
        }
    }

    private static JsonNode? Merge(JsonElement spec, JsonElement schema, JsonElement all, string name, HashSet<string> open)
    {
        JsonNode? merged = null;
        foreach (var part in all.EnumerateArray())
        {
            var value = Value(spec, part, name, open);
            if (merged is JsonObject target && value is JsonObject source) foreach (var (key, child) in source.ToArray()) target[key] = child?.DeepClone();
            else merged ??= value;
        }
        if (merged is JsonObject result) Properties(spec, schema, result, open);
        return merged;
    }

    private static void Properties(JsonElement spec, JsonElement schema, JsonObject result, HashSet<string> open)
    {
        var required = schema.TryGetProperty("required", out var names) ? names.EnumerateArray().Select(entry => entry.GetString()).ToHashSet() : [];
        if (schema.TryGetProperty("properties", out var properties))
            foreach (var property in properties.EnumerateObject())
            {
                try { result[property.Name] = Value(spec, property.Value, property.Name, open); }
                catch (Recursive) when (!required.Contains(property.Name)) { }
                catch (Recursive) when (Nullable(property.Value)) { result[property.Name] = null; }
            }
        else if (schema.TryGetProperty("additionalProperties", out var extra) && extra.ValueKind == JsonValueKind.Object)
            try { result["first_name"] = Value(spec, extra, "", open); } catch (Recursive) { }
    }

    private static string Text(JsonElement schema, string name) => (schema.TryGetProperty("format", out var format) ? format.GetString() : null) switch
    {
        "uuid" => "3f2b6c1e-8d47-4a52-9c0b-6f1e2d7a9b35",
        "date-time" => "2027-01-15T09:00:00Z",
        "date" => "2027-01-15",
        "uri" => "https://example.com/resource",
        "email" => "ada@example.com",
        _ when schema.TryGetProperty("pattern", out var pattern) && System.Text.RegularExpressions.Regex.IsMatch("1", pattern.GetString()!) => "1",
        _ => name.Length == 0 ? "text" : name,
    };

    private static string? Type(JsonElement schema) => !schema.TryGetProperty("type", out var type) ? null
        : type.ValueKind == JsonValueKind.String ? type.GetString() : type.EnumerateArray().Select(entry => entry.GetString()).First(entry => entry != "null");

    private static bool Nullable(JsonElement schema) => schema.TryGetProperty("nullable", out var nullable) && nullable.GetBoolean()
        || schema.TryGetProperty("type", out var type) && type.ValueKind == JsonValueKind.Array && type.EnumerateArray().Any(entry => entry.GetString() == "null");

    private static JsonElement With(JsonElement schema, string name, string value)
    {
        var copy = JsonNode.Parse(schema.GetRawText())!.AsObject();
        copy[name] = value;
        return JsonSerializer.SerializeToElement(copy);
    }

    private sealed class Recursive : Exception;
}
