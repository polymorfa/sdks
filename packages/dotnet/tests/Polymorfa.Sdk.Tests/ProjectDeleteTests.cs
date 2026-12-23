using Polymorfa.Sdk;

internal static class ProjectDeleteTests
{
    public static async Task RunAsync()
    {
        await BillingTests.Team("DELETE", "/platform/projects/proj-1", null, """{"success":true,"data":{"commandId":"cmd-1","operationId":"op-1","status":"deleting","connectionsQueued":2}}""", async c =>
        {
            var deleted = (await c.Projects.DeleteAsync("proj-1")).Data.Data;
            ResourceTests.Equal(deleted.Status, "deleting");
            ResourceTests.Equal(deleted.ConnectionsQueued, 2);
        });
    }
}
