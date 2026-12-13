using System.Reflection;
using System.Text.Json;
using System.Text.Json.Serialization;

namespace Polymorfa.Sdk;

// Checks the structure a typed response needs before it is deserialized: each
// value has the JSON kind of its property, and each non-nullable property is
// present. Unknown fields and unknown enum values pass, because the API can
// add both.
internal static class ResponseShape
{
    internal static void Check(JsonElement value, Type type, bool nullable, bool nullableData = false)
    {
        if (type.IsGenericType && type.GetGenericTypeDefinition() == typeof(PatchValue<>)) type = type.GetGenericArguments()[0];
        if (Nullable.GetUnderlyingType(type) is { } underlying) { type = underlying; nullable = true; }
        if (type == typeof(JsonElement)) return;
        if (value.ValueKind == JsonValueKind.Null) { if (!nullable && type != typeof(AudienceProfileAttributeValue)) throw new JsonException(); return; }
        if (type == typeof(string) || typeof(IApiString).IsAssignableFrom(type)) { Require(value.ValueKind == JsonValueKind.String); return; }
        if (type == typeof(bool)) { Require(value.ValueKind is JsonValueKind.True or JsonValueKind.False); return; }
        if (type == typeof(int)) { Require(value.ValueKind == JsonValueKind.Number && value.TryGetInt32(out _)); return; }
        if (type == typeof(long)) { Require(value.ValueKind == JsonValueKind.Number && value.TryGetInt64(out _)); return; }
        if (type == typeof(double) || type == typeof(decimal)) { Require(value.ValueKind == JsonValueKind.Number && value.TryGetDouble(out var number) && double.IsFinite(number)); return; }
        if (Element(type) is { } element)
        {
            Require(value.ValueKind == JsonValueKind.Array);
            foreach (var item in value.EnumerateArray()) Check(item, element, false);
            return;
        }
        if (Entry(type) is { } entry)
        {
            Require(value.ValueKind == JsonValueKind.Object);
            foreach (var item in value.EnumerateObject()) Check(item.Value, entry, false);
            return;
        }
        // A type with its own converter checks itself when it is read.
        if (type.IsEnum || type.GetCustomAttribute<JsonConverterAttribute>() is not null) return;
        Require(value.ValueKind == JsonValueKind.Object);
        var context = new NullabilityInfoContext();
        var envelope = type.IsGenericType && (type.GetGenericTypeDefinition() == typeof(DataEnvelope<>) || type.GetGenericTypeDefinition() == typeof(SuccessEnvelope<>));
        foreach (var property in type.GetProperties(BindingFlags.Public | BindingFlags.Instance))
        {
            if (property.GetCustomAttribute<JsonExtensionDataAttribute>() is not null || property.GetCustomAttribute<JsonIgnoreAttribute>()?.Condition == JsonIgnoreCondition.Always) continue;
            var name = property.GetCustomAttribute<JsonPropertyNameAttribute>()?.Name ?? JsonNamingPolicy.CamelCase.ConvertName(property.Name);
            var allowsNull = envelope && name == "data" ? nullableData : context.Create(property).ReadState == NullabilityState.Nullable;
            if (!value.TryGetProperty(name, out var item)) { Require(allowsNull && !(envelope && name == "data")); continue; }
            Check(item, property.PropertyType, allowsNull);
        }
        if (envelope && type.GetGenericTypeDefinition() == typeof(SuccessEnvelope<>)) Require(value.GetProperty("success").GetBoolean());
    }
    private static void Require(bool valid) { if (!valid) throw new JsonException(); }
    private static Type? Element(Type type) => type.IsGenericType && type.GetGenericTypeDefinition() == typeof(IReadOnlyList<>) ? type.GetGenericArguments()[0] : null;
    private static Type? Entry(Type type) =>
        type == typeof(CampaignVariableMapping) ? typeof(CampaignVariableBinding)
        : type.IsGenericType && type.GetGenericTypeDefinition() == typeof(IReadOnlyDictionary<,>) ? type.GetGenericArguments()[1]
        : null;
}
