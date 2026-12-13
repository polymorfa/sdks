using Polymorfa.Sdk;

internal static class QuickLinkTests
{
    public static async Task RunAsync()
    {
        await ResourceTests.Messaging("POST", "/platform/quicklinks", """{"projectId":"p1","customerId":"c1","region":"auto","autoRegionTarget":"customer","configuration":{"testing":{"method":"hybrid","tier":"pro"}}}""", """{"success":true,"data":{"id":"q1","url":"https://example.com/q1","purpose":"initial","connectionGoal":"single","connection":"demo","expiresAt":null,"region":"auto","autoRegionTarget":"customer","candidateRegions":["eu","br"]}}""", async c =>
        {
            var link = (await c.QuickLinks.CreateAsync(new(ProjectId: "p1", CustomerId: "c1", Configuration: new(Testing: new(Method: "hybrid", Tier: "pro"))) { Region = "auto", AutoRegionTarget = "customer" })).Data.Data;
            ResourceTests.Equal(string.Join(",", link.CandidateRegions!), "eu,br"); ResourceTests.Equal(link.AutoRegionTarget, "customer"); ResourceTests.Equal(link.Region, "auto");
        });
        await ResourceTests.Messaging("GET", "/platform/quicklinks/q1", null, """{"success":true,"data":{"id":"q1","purpose":"initial","connectionGoal":"single","status":"linked","connection":"demo","expiresAt":null,"openedAt":"2026-12-01","connectedAt":null,"errorCode":null,"hybridPhase":null}}""", async c => ResourceTests.Equal((await c.QuickLinks.RetrieveAsync("q1")).Data.Data.Status, "linked"));
        await ResourceTests.Messaging("DELETE", "/platform/quicklinks/q1", null, """{"success":true}""", async c => ResourceTests.True((await c.QuickLinks.CancelAsync("q1")).Data.Success));
        await ResourceTests.Messaging("GET", "/platform/quicklinks/availability?projectId=p1&connection=demo", null, """{"success":true,"data":{"allowed":false,"addMethod":null,"methods":[],"resumeQuickLinkId":"q0"}}""", async c => ResourceTests.Equal((await c.QuickLinks.AvailabilityAsync("p1", "demo")).Data.Data.ResumeQuickLinkId, "q0"));
        Console.WriteLine("PASS QuickLink regions, Testing method and tier, status, cancel and availability");
    }
}
