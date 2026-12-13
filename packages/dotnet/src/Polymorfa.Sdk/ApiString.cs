using System.Text.Json;
using System.Text.Json.Serialization;

namespace Polymorfa.Sdk;

// A named API value. The API can add values, so each type keeps the text of a
// value this SDK version does not name.
internal interface IApiString
{
    string Value { get; init; }
}

internal sealed class ApiStringConverter<T> : JsonConverter<T> where T : struct, IApiString
{
    public override T Read(ref Utf8JsonReader reader, Type typeToConvert, JsonSerializerOptions options) =>
        reader.TokenType == JsonTokenType.String ? new T { Value = reader.GetString()! } : throw new JsonException($"{typeof(T).Name} must be a string.");
    public override void Write(Utf8JsonWriter writer, T value, JsonSerializerOptions options)
    {
        if (string.IsNullOrEmpty(value.Value)) throw new JsonException($"{typeof(T).Name} has no value.");
        writer.WriteStringValue(value.Value);
    }
}
