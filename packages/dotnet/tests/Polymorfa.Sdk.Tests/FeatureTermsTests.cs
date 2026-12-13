using Polymorfa.Sdk;

internal static class FeatureTermsTests
{
    public static async Task RunAsync()
    {
        const string acceptance = """{"id":"a1","action":"accepted","version":"2026-12-01","acceptedAt":"2026-12-02","withdrawnAt":null,"evidence":"api"}""";
        await BillingTests.Team("GET", "/platform/feature-terms?scopeKind=project&scopeId=p1&locale=pt-BR", null, """{"success":true,"data":{"items":[{"key":"calls.recording","title":"Call recording","scope":{"kind":"project","id":"p1"},"allowedScopes":["team","project"],"waiver":{"type":"none","trigger":"enable","days":0},"termsUrl":"https://polymorfa.com/feature-terms","publication":"published","current":{"version":"2026-12-01","textDigest":"d1","locale":"pt-BR","terms":"Terms","withdrawal":"Withdrawal","settingRevision":4,"publishedAt":"2026-12-01"},"accepted":false,"acceptance":null},{"key":"future","title":"Future","scope":{"kind":"team","id":"t1"},"allowedScopes":["team"],"waiver":{"type":"none","trigger":"enable","days":0},"termsUrl":"https://polymorfa.com/feature-terms","publication":"pending","current":null,"accepted":false,"acceptance":null}]}}""", async c =>
        {
            var items = (await c.FeatureTerms.ListAsync(new("project", "p1", "pt-BR"))).Data.Data.Items;
            ResourceTests.Equal(items[0].Current!.SettingRevision, 4L); ResourceTests.Equal(items[1].Current, null);
        });
        await BillingTests.Team("POST", "/platform/feature-terms/calls.recording/accept", """{"scope":{"kind":"project","id":"p1"},"version":"2026-12-01","textDigest":"d1","locale":"pt-BR"}""", "{\"success\":true,\"data\":" + acceptance + "}", async c => ResourceTests.Equal((await c.FeatureTerms.AcceptAsync("calls.recording", new(new("project", "p1"), "2026-12-01", "d1", "pt-BR"))).Data.Data.Id, "a1"));
        await BillingTests.Team("POST", "/platform/feature-terms/calls.recording/withdraw", """{"scope":{"kind":"project","id":"p1"}}""", """{"success":true,"data":null}""", async c => ResourceTests.Equal((await c.FeatureTerms.WithdrawAsync("calls.recording", new(new("project", "p1")))).Data.Data, null));
        Console.WriteLine("PASS feature terms list, acceptance and withdrawal");
    }
}
