using System.Collections.Concurrent;
using System.Diagnostics;
using System.Text.Encodings.Web;
using System.Text.Json;
using System.Text.Json.Serialization;
using DocExamples;

// generate <contracts> <output>   write, compile and run every program, and save each with the request it sent
// verify <contracts> <catalog>    compile and run the programs of a saved catalog, and compare their requests with it
var (mode, contracts, file) = (args[0], Path.GetFullPath(args[1]), Path.GetFullPath(args[2]));
var cases = Case.Load(Path.Combine(contracts, "doc-examples/cases.json"));
var json = new JsonSerializerOptions(JsonSerializerDefaults.Web) { WriteIndented = true, Encoder = JavaScriptEncoder.UnsafeRelaxedJsonEscaping, DefaultIgnoreCondition = JsonIgnoreCondition.WhenWritingNull };
var watch = Stopwatch.StartNew();

var catalog = mode == "verify" ? JsonSerializer.Deserialize<Catalog>(File.ReadAllText(file), json)! : Write();
var problems = new SortedDictionary<string, string[]>(StringComparer.Ordinal);
var outcomes = new ConcurrentBag<Verifier.Outcome>();
await using (var verifier = await Verifier.StartAsync(contracts, Path.Combine(AppContext.BaseDirectory, "run")))
{
    ThreadPool.SetMinThreads(64, 64);
    await Parallel.ForEachAsync(cases.Where(item => catalog.Examples.ContainsKey(item.Id)), new ParallelOptions { MaxDegreeOfParallelism = Environment.ProcessorCount }, async (item, _) =>
        outcomes.Add(await verifier.CheckAsync(item, catalog.Examples[item.Id].Code)));
}
foreach (var outcome in outcomes)
{
    var found = outcome.Problems.ToList();
    if (outcome.Sent is { } sent)
    {
        if (mode == "verify" && !JsonValues.Equal(JsonSerializer.SerializeToElement(sent, json), JsonSerializer.SerializeToElement(catalog.Examples[outcome.Id].Request, json))) found.Add("the recorded request differs from the catalog");
        catalog.Examples[outcome.Id] = catalog.Examples[outcome.Id] with { Request = sent };
    }
    if (mode == "generate" && found.Count == 1 && found[0].StartsWith("went to the ", StringComparison.Ordinal))
    {
        catalog.Examples.Remove(outcome.Id);
        catalog.Omitted[outcome.Id] = $"The published package {found[0]}.";
        continue;
    }
    if (found.Count > 0) problems[outcome.Id] = [.. found];
}
foreach (var item in cases.Where(item => !catalog.Examples.ContainsKey(item.Id) && !catalog.Omitted.ContainsKey(item.Id))) problems[item.Id] = ["is neither an example nor omitted"];
foreach (var id in catalog.Examples.Keys.Concat(catalog.Omitted.Keys).Except(cases.Select(item => item.Id))) problems[id] = ["is not a case"];

foreach (var (id, found) in problems) Console.WriteLine($"FAIL {id}\n  {string.Join("\n  ", found)}");
if (Environment.GetEnvironmentVariable("DOC_EXAMPLES_REPORT") is { Length: > 0 } report)
    File.WriteAllText(report, JsonSerializer.Serialize(outcomes.OrderBy(outcome => outcome.Id, StringComparer.Ordinal), json));
if (mode == "generate") File.WriteAllText(file, JsonSerializer.Serialize(catalog, json));
foreach (var (id, reason) in catalog.Omitted) Console.WriteLine($"omitted {id}: {reason}");
Console.WriteLine($"{cases.Length} cases: {catalog.Examples.Count} examples, {catalog.Omitted.Count} omitted. {outcomes.Count(outcome => !problems.ContainsKey(outcome.Id))} compiled, ran and sent the request of their case, {problems.Count} failed, in {watch.Elapsed.TotalSeconds:0.0}s.");
return problems.Count == 0 ? 0 : 1;

Catalog Write()
{
    var written = new Catalog("dotnet", "Polymorfa.Sdk", "0.2.0", "dotnet add package Polymorfa.Sdk --version 0.2.0", new(StringComparer.Ordinal), new(StringComparer.Ordinal));
    foreach (var item in cases)
    {
        try { written.Examples[item.Id] = new(Programs.Render(item), null); }
        catch (CannotExpress reason) { written.Omitted[item.Id] = reason.Message; }
    }
    return written;
}

internal sealed record Example(string Code, SentRequest? Request);

internal sealed record Catalog(string Language, string Package, string Version, string Install, SortedDictionary<string, Example> Examples, SortedDictionary<string, string> Omitted);
