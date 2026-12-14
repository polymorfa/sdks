using System.Globalization;
using System.Text;

namespace DocExamples;

/// <summary>A C# expression that prints on one line when it fits, and breaks one item per line when it does not.</summary>
internal abstract record Code
{
    public const int Width = 100;

    /// <summary>The one-line form, or null when the expression always needs several lines.</summary>
    public abstract string? Flat { get; }

    protected abstract void Break(StringBuilder output, int indent);

    public void Write(StringBuilder output, int indent, int reserved)
    {
        if (Flat is { } flat && (Column(output) + flat.Length + reserved <= Width || this is Atom)) output.Append(flat);
        else Break(output, indent);
    }

    public int Lines(int indent = 0)
    {
        var output = new StringBuilder(new string(' ', indent));
        Write(output, indent, 1);
        return output.ToString().Count(c => c == '\n') + 1;
    }

    protected static void NewLine(StringBuilder output, int indent) => output.Append('\n').Append(' ', indent);

    private static int Column(StringBuilder output)
    {
        var column = 0;
        for (var index = output.Length - 1; index >= 0 && output[index] != '\n'; index--) column++;
        return column;
    }

    public static implicit operator Code(string text) => new Atom(text);
}

internal sealed record Atom(string Text) : Code
{
    public override string? Flat => Text;
    protected override void Break(StringBuilder output, int indent) => output.Append(Text);
}

/// <summary>A raw string literal that keeps its line breaks.</summary>
internal sealed record RawText(string Value) : Code
{
    public override string? Flat => null;
    protected override void Break(StringBuilder output, int indent)
    {
        output.Append("\"\"\"");
        foreach (var line in Value.Split('\n'))
        {
            if (line.Length == 0) output.Append('\n');
            else { NewLine(output, indent); output.Append(line); }
        }
        NewLine(output, indent);
        output.Append("\"\"\"");
    }
}

/// <summary>One argument, member or element, with its <c>Name: </c> or <c>Name = </c> prefix.</summary>
internal sealed record Item(Code Value, string Prefix = "")
{
    public string? Flat => Value.Flat is { } flat ? Prefix + flat : null;
}

internal sealed record Call(string Head, IReadOnlyList<Item> Arguments) : Code
{
    public override string? Flat => Arguments.Any(item => item.Flat is null) ? null : $"{Head}({string.Join(", ", Arguments.Select(item => item.Flat))})";
    protected override void Break(StringBuilder output, int indent)
    {
        output.Append(Head).Append('(');
        // A lone argument that opens its own block stays on the line of the call.
        if (Arguments is [{ Value: ArrayCode or RawText or Creation { Arguments.Count: 0 } } only])
        {
            output.Append(only.Prefix);
            only.Value.Write(output, indent, 2);
            output.Append(')');
            return;
        }
        for (var index = 0; index < Arguments.Count; index++)
        {
            NewLine(output, indent + 4);
            output.Append(Arguments[index].Prefix);
            Arguments[index].Value.Write(output, indent + 4, 2);
            output.Append(index == Arguments.Count - 1 ? ')' : ',');
        }
    }
}

/// <summary>An object creation with an initializer: <c>new T(arguments) { members }</c>.</summary>
internal sealed record Creation(string Type, IReadOnlyList<Item> Arguments, IReadOnlyList<Item> Members) : Code
{
    private Code Head => Arguments.Count == 0 ? Type.Length == 0 ? "new" : $"new {Type}" : new Call($"new {Type}", Arguments);
    public override string? Flat => Head.Flat is null || Members.Any(item => item.Flat is null) ? null : $"{Head.Flat} {{ {string.Join(", ", Members.Select(item => item.Flat))} }}";
    protected override void Break(StringBuilder output, int indent)
    {
        Head.Write(output, indent, 0);
        NewLine(output, indent);
        output.Append('{');
        foreach (var member in Members)
        {
            NewLine(output, indent + 4);
            output.Append(member.Prefix);
            member.Value.Write(output, indent + 4, 1);
            output.Append(',');
        }
        NewLine(output, indent);
        output.Append('}');
    }
}

/// <summary>A collection expression, or an explicitly typed array when <paramref name="Head"/> is set.</summary>
internal sealed record ArrayCode(IReadOnlyList<Code> Elements, string Head = "") : Code
{
    private (string Open, string Close) Brackets => Head.Length == 0 ? ("[", "]") : ("{", "}");
    public override string? Flat
    {
        get
        {
            if (Elements.Any(element => element.Flat is null)) return null;
            var items = string.Join(", ", Elements.Select(element => element.Flat));
            return Head.Length == 0 ? $"[{items}]" : $"{Head} {{ {items} }}";
        }
    }
    protected override void Break(StringBuilder output, int indent)
    {
        if (Head.Length > 0) { output.Append(Head); NewLine(output, indent); }
        output.Append(Brackets.Open);
        foreach (var element in Elements)
        {
            NewLine(output, indent + 4);
            element.Write(output, indent + 4, 1);
            output.Append(',');
        }
        NewLine(output, indent);
        output.Append(Brackets.Close);
    }
}

internal static class Literals
{
    public static Code String(string value)
    {
        var plain = !value.Any(c => char.IsControl(c) && c != '\n') && !value.Contains("\"\"\"");
        if (plain && value.Contains('\n') && value.Split('\n').All(line => line == line.TrimEnd())) return new RawText(value);
        if (plain && !value.Contains('\n') && (value.Contains('"') || value.Contains('\\')) && !value.StartsWith('"') && !value.EndsWith('"')) return $"\"\"\"{value}\"\"\"";
        var text = new StringBuilder("\"");
        foreach (var c in value)
            text.Append(c switch
            {
                '"' => "\\\"",
                '\\' => "\\\\",
                '\n' => "\\n",
                '\r' => "\\r",
                '\t' => "\\t",
                _ when char.IsControl(c) => $"\\u{(int)c:x4}",
                _ => c.ToString(),
            });
        return text.Append('"').ToString();
    }

    public static string Decimal(decimal value) => value.ToString(CultureInfo.InvariantCulture) is var text && text.Contains('.') ? text + "m" : text;
}
