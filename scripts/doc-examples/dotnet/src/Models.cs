using System.Reflection;
using System.Text.Json;
using System.Text.Json.Nodes;
using System.Text.Json.Serialization;
using Polymorfa.Sdk;

namespace DocExamples;

/// <summary>Finds the method behind a case, and says where a contract response does not fit its model.</summary>
internal static class Models
{
    public static MethodInfo Method(Case item)
    {
        var segments = item.SdkMethod.Split('.');
        var owner = typeof(Credential).Assembly.GetType("Polymorfa.Sdk." + segments[0], true)!;
        foreach (var segment in segments[1..^1]) owner = owner.GetProperty(segment)?.PropertyType ?? throw new CannotExpress($"The package has no {item.SdkMethod}.");
        return owner.GetMethods().Where(candidate => candidate.Name == segments[^1]).MaxBy(candidate => candidate.GetParameters().Length)
            ?? throw new CannotExpress($"The package has no {item.SdkMethod}.");
    }

    public static string Mismatch(Case item, Responses responses)
    {
        var type = Method(item).ReturnType;
        if (!type.IsGenericType) return "";
        type = type.GetGenericArguments()[0];
        if (type.IsGenericType && type.GetGenericTypeDefinition() == typeof(CursorPage<>)) type = typeof(CursorEnvelope<>).MakeGenericType(type.GetGenericArguments());
        else if (type.IsGenericType && type.GetGenericTypeDefinition() == typeof(ApiResponse<>)) type = type.GetGenericArguments()[0];
        var (content, body) = responses.For(item);
        return content == "application/json" ? Check(JsonDocument.Parse(body).RootElement, type, "$") ?? "" : "";
    }

    /// <summary>The type of the whole JSON response, or null when the package reshapes it.</summary>
    private static (Type Type, bool Unwrapped)? Wire(Case item)
    {
        var type = Method(item).ReturnType;
        if (!type.IsGenericType) return null;
        type = type.GetGenericArguments()[0];
        if (!type.IsGenericType) return null;
        if (type.GetGenericTypeDefinition() == typeof(CursorPage<>)) return (typeof(CursorEnvelope<>).MakeGenericType(type.GetGenericArguments()), false);
        if (type.GetGenericTypeDefinition() != typeof(ApiResponse<>)) return null;
        type = type.GetGenericArguments()[0];
        return (type, type == typeof(JsonElement) || type.GetProperty("Data") is null);
    }

    /// <summary>Fills the places the contract leaves open with a value of the package's model.</summary>
    public static JsonNode? Fill(Case item, JsonNode? response)
    {
        var wire = Wire(item);
        if (response is JsonObject root && root.ContainsKey("data") && wire is { Unwrapped: true } inner) { root["data"] = Fill(root["data"], inner.Type, item); return Fill(root, typeof(JsonElement), item); }
        return Fill(response, wire?.Type ?? typeof(JsonElement), item);
    }

    private static JsonNode? Fill(JsonNode? node, Type type, Case item)
    {
        if (node is null) return null;
        if (node is JsonValue value && value.TryGetValue<string>(out var text) && text == Responses.Open) return Sample(type, item);
        switch (node)
        {
            case JsonArray array:
                for (var index = 0; index < array.Count; index++) array[index] = Detached(Fill(array[index], Values.ListElement(type) ?? typeof(JsonElement), item));
                return array;
            case JsonObject map:
                foreach (var name in map.Select(entry => entry.Key).ToArray())
                {
                    var property = type.GetProperties(BindingFlags.Public | BindingFlags.Instance).FirstOrDefault(candidate => Values.JsonName(candidate) == name);
                    map[name] = Detached(Fill(map[name], property?.PropertyType ?? typeof(JsonElement), item));
                }
                return map;
            default: return node;
        }
    }

    private static JsonNode? Detached(JsonNode? node) => node?.Parent is null ? node : node.DeepClone();

    private static JsonNode? Sample(Type type, Case item)
    {
        type = Nullable.GetUnderlyingType(type) ?? type;
        if (type == typeof(JsonElement))
        {
            var fields = new JsonObject((item.Read.Fields ?? []).Select(field => KeyValuePair.Create(field, (JsonNode?)field)));
            return item.Read.Kind == "list" ? new JsonArray(fields) : fields;
        }
        if (type == typeof(bool)) return true;
        if (type.IsPrimitive || type == typeof(decimal) || type.IsEnum) return 1;
        if (type == typeof(string) || type.IsValueType) return "text";
        if (Values.ListElement(type) is { } element) return new JsonArray(Sample(element, item));
        if (type.IsInterface || type.IsAbstract) return new JsonObject();
        return new JsonObject(type.GetProperties(BindingFlags.Public | BindingFlags.Instance).Where(property => new NullabilityInfoContext().Create(property).ReadState != NullabilityState.Nullable)
            .Select(property => KeyValuePair.Create(Values.JsonName(property), Sample(property.PropertyType, item))));
    }

    private static string? Check(JsonElement value, Type type, string path)
    {
        type = Nullable.GetUnderlyingType(type) ?? type;
        if (type == typeof(JsonElement) || value.ValueKind == JsonValueKind.Null || type.GetCustomAttribute<JsonConverterAttribute>() is not null && !type.Name.StartsWith("PatchValue")) return null;
        if (type.IsGenericType && type.GetGenericTypeDefinition() == typeof(PatchValue<>)) return Check(value, type.GetGenericArguments()[0], path);
        var kind = value.ValueKind;
        if (type == typeof(string)) return kind == JsonValueKind.String ? null : $"{path} is {kind}, the model has a string";
        if (type == typeof(bool)) return kind is JsonValueKind.True or JsonValueKind.False ? null : $"{path} is {kind}, the model has a bool";
        if (type.IsPrimitive || type == typeof(decimal)) return kind == JsonValueKind.Number ? null : $"{path} is {kind}, the model has {Values.Name(type)}";
        if (Values.ListElement(type) is { } element) return kind != JsonValueKind.Array ? $"{path} is {kind}, the model has a list" : value.EnumerateArray().Select(entry => Check(entry, element, path + "[]")).FirstOrDefault(found => found is not null);
        if (type.IsInterface || type.IsEnum || type.IsAbstract) return null;
        if (kind != JsonValueKind.Object) return $"{path} is {kind}, the model has {Values.Name(type)}";
        foreach (var property in type.GetProperties(BindingFlags.Public | BindingFlags.Instance))
        {
            var name = property.GetCustomAttribute<JsonPropertyNameAttribute>()?.Name ?? JsonNamingPolicy.CamelCase.ConvertName(property.Name);
            var nullable = new NullabilityInfoContext().Create(property).ReadState == NullabilityState.Nullable;
            if (!value.TryGetProperty(name, out var field)) { if (!nullable) return $"{path}.{name} is not in the contract, {Values.Name(type)} requires it"; continue; }
            if (field.ValueKind == JsonValueKind.Null && !nullable) return $"{path}.{name} is null, {Values.Name(type)} requires it";
            if (Check(field, property.PropertyType, $"{path}.{name}") is { } found) return found;
        }
        return null;
    }
}
