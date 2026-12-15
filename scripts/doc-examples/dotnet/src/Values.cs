using System.Reflection;
using System.Text.Encodings.Web;
using System.Text.Json;
using System.Text.Json.Serialization;
using Polymorfa.Sdk;

namespace DocExamples;

/// <summary>The published package cannot express a value of the case.</summary>
internal sealed class CannotExpress(string message) : Exception(message);

internal sealed record Member(string Json, PropertyInfo Property, ParameterInfo? Parameter)
{
    public string Name => Property.Name;
}

/// <summary>Turns JSON into the C# expression that builds the SDK type for it.</summary>
internal sealed class Values
{
    private static readonly Assembly Sdk = typeof(Credential).Assembly;

    /// <summary>The options the package itself serializes with, to learn which union member a JSON value is.</summary>
    private static readonly JsonSerializerOptions Wire = (JsonSerializerOptions)Sdk.GetType("Polymorfa.Sdk.HttpTransport", true)!
        .GetField("Json", BindingFlags.Static | BindingFlags.NonPublic)!.GetValue(null)!;

    private static readonly JsonSerializerOptions Indented = new() { WriteIndented = true, Encoder = JavaScriptEncoder.UnsafeRelaxedJsonEscaping };

    /// <summary>Set when an expression uses System.Text.Json.</summary>
    public bool UsesJson { get; private set; }

    private bool fromQuery;

    /// <summary>Renders a value that the URL carries as text, so "50" may be a number and "a,b" a list.</summary>
    public Code RenderQuery(Type type, JsonElement value)
    {
        fromQuery = true;
        try { return Render(type, value); }
        finally { fromQuery = false; }
    }

    /// <summary>A time in Unix milliseconds is written as the date it stands for.</summary>
    private static string? Instant(long value) => value is > 1_600_000_000_000 and < 2_500_000_000_000 && value % 1000 == 0
        ? $"DateTimeOffset.Parse(\"{DateTimeOffset.FromUnixTimeMilliseconds(value):yyyy-MM-dd'T'HH:mm:ss'Z'}\").ToUnixTimeMilliseconds()" : null;

    private static JsonElement Typed(JsonElement value)
    {
        try { return JsonDocument.Parse(value.GetString()!) is { RootElement.ValueKind: JsonValueKind.Number or JsonValueKind.True or JsonValueKind.False } parsed ? parsed.RootElement : value; }
        catch (JsonException) { return value; }
    }

    public Code Render(Type type, JsonElement value)
    {
        if (type.IsGenericType && type.GetGenericTypeDefinition() == typeof(PatchValue<>)) return Patch(type, value);
        if (Nullable.GetUnderlyingType(type) is { } underlying) return value.ValueKind == JsonValueKind.Null ? "null" : Render(underlying, value);
        if (type == typeof(JsonElement)) return Json(value);
        if (type == typeof(AudienceProfileAttributeValue) && value.ValueKind == JsonValueKind.Null) return "AudienceProfileAttributeValue.Null";
        if (value.ValueKind == JsonValueKind.Null) return "null";
        if (type == typeof(string)) return Literals.String(Expect(value, JsonValueKind.String, type).GetString()!);
        if (value.ValueKind == JsonValueKind.String && fromQuery) value = Typed(value);
        if (type == typeof(bool)) return value.ValueKind is JsonValueKind.True or JsonValueKind.False ? value.GetRawText() : throw new CannotExpress($"bool cannot hold the JSON value {Short(value)}.");
        if (type == typeof(long) && value.ValueKind == JsonValueKind.Number && Instant(value.GetInt64()) is { } instant) return instant;
        if (type == typeof(int) || type == typeof(uint) || type == typeof(long) || type == typeof(double)) return Expect(value, JsonValueKind.Number, type).GetRawText();
        if (type == typeof(decimal)) return Literals.Decimal(Expect(value, JsonValueKind.Number, type).GetDecimal());
        if (type == typeof(byte[])) return new Call("Convert.FromBase64String", [new(Literals.String(Expect(value, JsonValueKind.String, type).GetString()!))]);
        if (type == typeof(AudienceSegmentValue)) return $"AudienceSegmentValue.Of({Scalar(value)})";
        if (type == typeof(CampaignVariableValue) || type == typeof(AudienceProfileAttributeValue)) return Scalar(value);
        if (type.IsEnum) return Enumeration(type, value);
        if (IsOpenString(type)) return OpenString(type, value);
        if (fromQuery && ListElement(type) is not null && value.ValueKind == JsonValueKind.String) value = JsonSerializer.SerializeToElement(value.GetString()!.Split(','));
        if (ListElement(type) is { } element) return new ArrayCode(Expect(value, JsonValueKind.Array, type).EnumerateArray().Select(item => Render(element, item)).ToArray());
        if (DictionaryValue(type) is { } entry)
        {
            if (entry == typeof(JsonElement)) UsesJson = true;
            if (!value.EnumerateObject().Any()) return $"new {(type.IsInterface ? $"Dictionary<string, {Name(entry)}>" : type.Name)}()";
            return new Creation(type.IsInterface ? $"Dictionary<string, {Name(entry)}>" : type.Name, [],
                Expect(value, JsonValueKind.Object, type).EnumerateObject().Select(item => new Item(Render(entry, item.Value), $"[{Literals.String(item.Name).Flat}] = ")).ToArray());
        }
        return Record(type, Expect(value, JsonValueKind.Object, type));
    }

    private static JsonElement Expect(JsonElement value, JsonValueKind kind, Type type) =>
        value.ValueKind == kind ? value : throw new CannotExpress($"{Name(type)} cannot hold the JSON value {Short(value)}.");

    private static string Short(JsonElement value) => value.GetRawText() is { Length: > 60 } text ? text[..60] + "…" : value.GetRawText();

    private static Code Scalar(JsonElement value) => value.ValueKind == JsonValueKind.String ? Literals.String(value.GetString()!) : value.GetRawText();

    private Code Patch(Type type, JsonElement value)
    {
        var inner = type.GetGenericArguments()[0];
        if (value.ValueKind == JsonValueKind.Null) return $"{Name(type)}.Set(null)";
        var code = Render(inner, value);
        // C# has no implicit conversion from an interface or a collection expression.
        return inner.IsInterface ? new Call($"{Name(type)}.Set", [new(code)]) : code;
    }

    private static bool IsOpenString(Type type) => type.IsValueType && type.GetInterfaces().Any(item => item.Name == "IApiString");

    private static Code OpenString(Type type, JsonElement value)
    {
        var text = Expect(value, JsonValueKind.String, type).GetString()!;
        var known = type.GetProperties(BindingFlags.Public | BindingFlags.Static).FirstOrDefault(item => item.GetValue(null)!.ToString() == text);
        return known is null ? new Call($"new {type.Name}", [new(Literals.String(text))]) : $"{type.Name}.{known.Name}";
    }

    private static Code Enumeration(Type type, JsonElement value) =>
        value.ValueKind == JsonValueKind.Number ? $"{type.Name}.{Enum.GetName(type, value.GetInt32()) ?? throw new CannotExpress($"{type.Name} has no member for {value}.")}"
        : Enum.TryParse(type, value.GetString(), ignoreCase: true, out var member) ? $"{type.Name}.{member}"
        : throw new CannotExpress($"{type.Name} has no member for {Short(value)}.");

    internal static Type? ListElement(Type type) => type.IsGenericType && type.GetGenericTypeDefinition() == typeof(IReadOnlyList<>) ? type.GetGenericArguments()[0] : null;

    private static Type? DictionaryValue(Type type) =>
        new[] { type }.Concat(type.GetInterfaces()).FirstOrDefault(item => item.IsGenericType && item.GetGenericTypeDefinition() == typeof(IReadOnlyDictionary<,>))?.GetGenericArguments()[1];

    // Records, unions and factories

    /// <summary>The constructor parameters and settable properties of a record, with their JSON names.</summary>
    internal static IReadOnlyList<Member> Members(Type type)
    {
        var parameters = Constructor(type)?.GetParameters() ?? [];
        return type.GetProperties(BindingFlags.Public | BindingFlags.Instance)
            .Select(property => new Member(
                JsonName(property),
                property,
                parameters.FirstOrDefault(parameter => parameter.Name == property.Name)))
            .Where(member => member.Parameter is not null || member.Property.SetMethod is { IsPublic: true })
            .OrderBy(member => member.Parameter?.Position ?? int.MaxValue)
            .ToArray();
    }

    internal static string JsonName(PropertyInfo property) => property.GetCustomAttribute<JsonPropertyNameAttribute>()?.Name ?? JsonNamingPolicy.CamelCase.ConvertName(property.Name);

    private static ConstructorInfo? Constructor(Type type) => type.GetConstructors().MaxBy(item => item.GetParameters().Length);

    private Code Record(Type type, JsonElement value)
    {
        var concrete = type.IsAbstract ? Union(type, value) : type;
        return Factory(concrete, value) ?? Create(concrete, value, isUnion: concrete != type);
    }

    private static Type Union(Type type, JsonElement value)
    {
        Type? read = null;
        try { read = JsonSerializer.Deserialize(value, type, Wire)?.GetType(); }
        catch (NotSupportedException) { }
        catch (JsonException error) { throw new CannotExpress($"{type.Name} does not accept {Short(value)}: {error.Message}"); }
        read ??= Sdk.GetTypes().FirstOrDefault(item => item.IsSubclassOf(type) && !item.IsAbstract && RoundTrips(item, value));
        if (read is null || read.Name.StartsWith("Unknown", StringComparison.Ordinal) || read.Name.Contains("UnknownCondition"))
            throw new CannotExpress($"{type.Name} has no member for {Short(value)}.");
        return read;
    }

    private static bool RoundTrips(Type type, JsonElement value)
    {
        try { return JsonSerializer.Deserialize(value, type, Wire) is { } item && JsonValues.Equal(JsonSerializer.SerializeToElement(item, type, Wire), value); }
        catch (Exception error) when (error is JsonException or NotSupportedException or InvalidOperationException) { return false; }
    }

    /// <summary>Prefers a named factory, such as <c>MessageButton.Reply</c>, when it builds exactly this value.</summary>
    private Code? Factory(Type type, JsonElement value)
    {
        foreach (var method in type.GetMethods(BindingFlags.Public | BindingFlags.Static).Where(item => item.ReturnType == type && !item.IsSpecialName))
        {
            var members = type.GetProperties(BindingFlags.Public | BindingFlags.Instance);
            var arguments = new List<(ParameterInfo Parameter, JsonElement Value)>();
            var fits = true;
            foreach (var parameter in method.GetParameters())
            {
                var member = members.FirstOrDefault(item => string.Equals(item.Name, parameter.Name, StringComparison.OrdinalIgnoreCase))
                    ?? members.FirstOrDefault(item => item.Name.EndsWith(parameter.Name!, StringComparison.OrdinalIgnoreCase));
                if (member is not null && value.TryGetProperty(JsonName(member), out var item)) arguments.Add((parameter, item));
                else if (!parameter.HasDefaultValue) fits = false;
            }
            if (!fits) continue;
            try
            {
                var built = method.Invoke(null, method.GetParameters().Select(parameter =>
                    arguments.FirstOrDefault(item => item.Parameter == parameter) is { Parameter: not null } found ? found.Value.Deserialize(parameter.ParameterType, Wire) : parameter.DefaultValue).ToArray());
                if (!JsonValues.Equal(JsonSerializer.SerializeToElement(built, type, Wire), value)) continue;
            }
            catch (Exception error) when (error is JsonException or TargetInvocationException) { continue; }
            return new Call($"{type.Name}.{method.Name}", Arguments(arguments.Select(item => (item.Parameter, Render(item.Parameter.ParameterType, item.Value))).ToArray()));
        }
        return null;
    }

    private Code Create(Type type, JsonElement value, bool isUnion)
    {
        var members = Members(type);
        var unknown = value.EnumerateObject().Where(item => members.All(member => member.Json != item.Name)).Select(item => item.Name).ToArray();
        // The fields a union member does not have are its tag, which the package writes.
        unknown = unknown.Where(name => !Irregular.Tags.Contains((type, name)) && type.GetProperties().All(property => JsonName(property) != name)).ToArray();
        if (unknown.Length > 0 && !isUnion) throw new CannotExpress($"{type.Name} has no property for {string.Join(", ", unknown)}.");
        var arguments = new List<(ParameterInfo, Code)>();
        var initializers = new List<Item>();
        foreach (var member in members)
        {
            if (value.TryGetProperty(member.Json, out var item))
            {
                // An expected time is copied from an earlier response, which has it as a number.
                var copied = member.Json.StartsWith("expected", StringComparison.Ordinal) && item.ValueKind == JsonValueKind.Number;
                var code = copied ? item.GetRawText() : Render(member.Property.PropertyType, item);
                if (member.Parameter is { } parameter) arguments.Add((parameter, code));
                else initializers.Add(new(code, $"{member.Name} = "));
            }
            else if (member.Parameter is { HasDefaultValue: false } required)
            {
                if (!IsNullable(required)) throw new CannotExpress($"{type.Name} requires {member.Json}, which the request does not have.");
                arguments.Add((required, "null"));
            }
        }
        if (initializers.Count > 0) return new Creation(type.Name, Arguments(arguments), initializers);
        return new Call($"new {type.Name}", Arguments(arguments));
    }

    internal static bool IsNullable(ParameterInfo parameter) =>
        Nullable.GetUnderlyingType(parameter.ParameterType) is not null || new NullabilityInfoContext().Create(parameter).WriteState == NullabilityState.Nullable;

    /// <summary>Names arguments whose meaning the value alone does not show.</summary>
    internal static IReadOnlyList<Item> Arguments(IReadOnlyList<(ParameterInfo Parameter, Code Value)> arguments, bool method = false)
    {
        var ordered = arguments.OrderBy(item => item.Parameter.Position).ToArray();
        var plain = ordered.Count(item => !Describes(item.Value));
        var named = false;
        var items = new List<Item>();
        for (var index = 0; index < ordered.Length; index++)
        {
            var (parameter, value) = ordered[index];
            named |= parameter.Position != index || parameter.HasDefaultValue && !Describes(value) || value is Atom { Text: "true" or "false" or "null" } || value is Atom { Text: var text } && char.IsAsciiDigit(text[0]) && ordered.Length > 1;
            if (index == 0 && plain > 2 && !method) named = true;
            items.Add(new(value, named ? $"{parameter.Name}: " : ""));
        }
        return items;
    }

    private static bool Describes(Code value) => value is Call or Creation or Atom { Text: ['A' or 'C' or 'S' or 'T' or 'O', ..] };

    internal static string Name(Type type)
    {
        if (Nullable.GetUnderlyingType(type) is { } underlying) return Name(underlying) + "?";
        if (type == typeof(string)) return "string";
        if (type == typeof(bool)) return "bool";
        if (type == typeof(int)) return "int";
        if (type == typeof(long)) return "long";
        if (type == typeof(double)) return "double";
        if (type == typeof(decimal)) return "decimal";
        return type.IsGenericType ? $"{type.Name.Split('`')[0]}<{string.Join(", ", type.GetGenericArguments().Select(Name))}>" : type.Name;
    }

    // Free-form JSON

    /// <summary>An anonymous object for small values, and a JSON literal where the document is the clearer form.</summary>
    private Code Json(JsonElement value)
    {
        UsesJson = true;
        if (value.ValueKind is JsonValueKind.Object or JsonValueKind.Array && (Depth(value) > 5 || Anonymous(value) is null))
            return new Call("JsonSerializer.Deserialize<JsonElement>", [new(new RawText(JsonSerializer.Serialize(value, Indented)))]);
        return new Call("JsonSerializer.SerializeToElement", [new(Anonymous(value)!)]);
    }

    private static int Depth(JsonElement value) => value.ValueKind switch
    {
        JsonValueKind.Object => 1 + value.EnumerateObject().Select(item => Depth(item.Value)).DefaultIfEmpty().Max(),
        JsonValueKind.Array => 1 + value.EnumerateArray().Select(Depth).DefaultIfEmpty().Max(),
        _ => 0,
    };

    private static Code? Anonymous(JsonElement value)
    {
        switch (value.ValueKind)
        {
            case JsonValueKind.Null: return null;
            case JsonValueKind.Object:
                var members = new List<Item>();
                foreach (var item in value.EnumerateObject())
                {
                    if (!Microsoft.CodeAnalysis.CSharp.SyntaxFacts.IsValidIdentifier(item.Name) || Anonymous(item.Value) is not { } code) return null;
                    members.Add(new(code, $"{Identifier(item.Name)} = "));
                }
                return members.Count == 0 ? "new { }" : new Creation("", [], members);
            case JsonValueKind.Array:
                var elements = value.EnumerateArray().Select(Anonymous).ToArray();
                if (elements.Length == 0 || elements.Any(element => element is null) || value.EnumerateArray().Select(Shape).Distinct().Count() > 1) return null;
                return new ArrayCode(elements!, "new[]");
            default: return Scalar(value);
        }
    }

    private static string Shape(JsonElement value) => value.ValueKind switch
    {
        JsonValueKind.Object => $"{{{string.Join(",", value.EnumerateObject().Select(item => item.Name + ":" + Shape(item.Value)))}}}",
        JsonValueKind.Array => $"[{value.EnumerateArray().Select(Shape).FirstOrDefault()}]",
        JsonValueKind.True or JsonValueKind.False => "bool",
        JsonValueKind.Number => value.TryGetInt32(out _) ? "int" : "double",
        _ => value.ValueKind.ToString(),
    };

    internal static string Identifier(string name) =>
        Microsoft.CodeAnalysis.CSharp.SyntaxFacts.GetKeywordKind(name) == Microsoft.CodeAnalysis.CSharp.SyntaxKind.None ? name : "@" + name;
}

internal static class JsonValues
{
    public static bool Equal(JsonElement left, JsonElement right)
    {
        if (left.ValueKind != right.ValueKind) return false;
        switch (left.ValueKind)
        {
            case JsonValueKind.Object:
                var fields = left.EnumerateObject().ToArray();
                return fields.Length == right.EnumerateObject().Count() && fields.All(field => right.TryGetProperty(field.Name, out var other) && Equal(field.Value, other));
            case JsonValueKind.Array:
                return left.GetArrayLength() == right.GetArrayLength() && left.EnumerateArray().Zip(right.EnumerateArray()).All(pair => Equal(pair.First, pair.Second));
            case JsonValueKind.String: return left.GetString() == right.GetString();
            case JsonValueKind.Number: return left.GetDecimal() == right.GetDecimal();
            default: return true;
        }
    }
}
