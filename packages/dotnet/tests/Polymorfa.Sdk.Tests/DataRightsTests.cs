using Polymorfa.Sdk;

internal static class DataRightsTests
{
    public static async Task RunAsync()
    {
        await BillingTests.Team("GET", "/platform/data/inventory?locale=pt-BR", null, """{"success":true,"data":{"scope":"team","locale":"pt-BR","activeRegions":["platform","br"]}}""", async c =>
        {
            var inv = (await c.Data.GetInventoryAsync("pt-BR")).Data.Data;
            ResourceTests.Equal(inv.GetProperty("locale").GetString(), "pt-BR");
        });
        await BillingTests.Team("GET", "/platform/data/exports", null, """{"success":true,"data":{"items":[]}}""", async c =>
        {
            var list = (await c.Data.ListExportsAsync()).Data.Data;
            ResourceTests.Equal(list.GetProperty("items").GetArrayLength(), 0);
        });
        await BillingTests.Team("POST", "/platform/data/exports", """{"locale":"en"}""", """{"success":true,"data":{"id":"exp-1","status":"queued"}}""", async c =>
        {
            var created = (await c.Data.CreateExportAsync(new("en"))).Data.Data;
            ResourceTests.Equal(created.GetProperty("id").GetString(), "exp-1");
        });
        await BillingTests.Team("GET", "/platform/data/exports/exp-1", null, """{"success":true,"data":{"id":"exp-1","status":"ready"}}""", async c =>
        {
            var job = (await c.Data.GetExportAsync("exp-1")).Data.Data;
            ResourceTests.Equal(job.GetProperty("status").GetString(), "ready");
        });
        await BillingTests.Team("POST", "/platform/data/exports/exp-1/parts/part-1/download-link", "{}", """{"success":true,"data":{"downloadUrl":"/platform/data/exports/exp-1/parts/part-1/download?token=tok","singleUse":true}}""", async c =>
        {
            var link = (await c.Data.IssueDownloadLinkAsync("exp-1", "part-1")).Data.Data;
            ResourceTests.Equal(link.GetProperty("singleUse").GetBoolean(), true);
        });
        await BillingTests.Team("GET", "/platform/data/exports/exp-1/parts/part-1/download?token=tok", null, "PK\u0003\u0004zip", async c =>
        {
            var bytes = (await c.Data.DownloadPartAsync("exp-1", "part-1", "tok")).Data;
            ResourceTests.Equal(bytes.Length > 0, true);
        });
        await BillingTests.Team("GET", "/platform/data/requests", null, """{"success":true,"data":{"items":[]}}""", async c =>
        {
            var reqs = (await c.Data.ListRequestsAsync()).Data.Data;
            ResourceTests.Equal(reqs.GetProperty("items").GetArrayLength(), 0);
        });
        await BillingTests.Team("POST", "/platform/data/requests", """{"requestType":"rectification","jurisdiction":"gdpr","details":"Fix"}""", """{"success":true,"data":{"id":"req-1","status":"open"}}""", async c =>
        {
            var created = (await c.Data.CreateRequestAsync(new("rectification", "gdpr", "Fix"))).Data.Data;
            ResourceTests.Equal(created.GetProperty("id").GetString(), "req-1");
        });
        await BillingTests.Team("DELETE", "/platform/projects/proj-1", null, """{"success":true,"data":{"commandId":"cmd-1","operationId":"op-1","status":"deleting","connectionsQueued":2}}""", async c =>
        {
            var deleted = (await c.Projects.DeleteAsync("proj-1")).Data.Data;
            ResourceTests.Equal(deleted.Status, "deleting");
        });
        Console.WriteLine("PASS data rights and project deletion");
    }
}
