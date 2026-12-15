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
        await BillingTests.Team("POST", "/platform/data/requests", """{"requestType":"rectification","details":"Fix","jurisdiction":"gdpr"}""", """{"success":true,"data":{"id":"req-1","status":"open"}}""", async c =>
        {
            var created = (await c.Data.CreateRequestAsync(new("rectification", "Fix", "gdpr"))).Data.Data;
            ResourceTests.Equal(created.GetProperty("id").GetString(), "req-1");
        });
        await BillingTests.Team("DELETE", "/platform/projects/proj-1", null, """{"success":true,"data":{"commandId":"cmd-1","operationId":"op-1","status":"deleting","connectionsQueued":2}}""", async c =>
        {
            var deleted = (await c.Projects.DeleteAsync("proj-1")).Data.Data;
            ResourceTests.Equal(deleted.Status, "deleting");
        });
        using var stalledClient = new TeamClient(Credential.TeamApiKey("pmfa_AAECAwQFBgcICQoLDA0ODxAREhM73f-k"), new ClientOptions
        {
            BaseUrl = new Uri("https://api.polymorfa.test"),
            TransportHandler = new StalledZipHandler(),
        });
        var timedOut = false;
        try
        {
            await stalledClient.Data.DownloadPartAsync("exp-1", "part-1", "tok", new RequestOptions { Timeout = TimeSpan.FromMilliseconds(50) });
        }
        catch (PolymorfaTimeoutException)
        {
            timedOut = true;
        }
        ResourceTests.Equal(timedOut, true);
        Console.WriteLine("PASS data rights and project deletion");
    }

    private sealed class StalledZipHandler : HttpMessageHandler
    {
        protected override Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken cancellationToken)
            => Task.FromResult(new HttpResponseMessage(System.Net.HttpStatusCode.OK) { Content = new StalledContent() });
    }

    private sealed class StalledContent : HttpContent
    {
        protected override Task SerializeToStreamAsync(Stream stream, System.Net.TransportContext? context) => Task.Delay(Timeout.InfiniteTimeSpan);
        protected override Task SerializeToStreamAsync(Stream stream, System.Net.TransportContext? context, CancellationToken cancellationToken)
            => Task.Delay(Timeout.InfiniteTimeSpan, cancellationToken);
        protected override Task<Stream> CreateContentReadStreamAsync(CancellationToken cancellationToken) => Task.FromResult<Stream>(new StalledStream());
        protected override bool TryComputeLength(out long length) { length = 0; return false; }
    }

    private sealed class StalledStream : Stream
    {
        public override bool CanRead => true;
        public override bool CanSeek => false;
        public override bool CanWrite => false;
        public override long Length => 0;
        public override long Position { get => 0; set => throw new NotSupportedException(); }
        public override void Flush() { }
        public override int Read(byte[] buffer, int offset, int count) => throw new NotSupportedException();
        public override async ValueTask<int> ReadAsync(Memory<byte> buffer, CancellationToken cancellationToken = default)
        {
            await Task.Delay(Timeout.InfiniteTimeSpan, cancellationToken).ConfigureAwait(false);
            return 0;
        }
        public override long Seek(long offset, SeekOrigin origin) => throw new NotSupportedException();
        public override void SetLength(long value) => throw new NotSupportedException();
        public override void Write(byte[] buffer, int offset, int count) => throw new NotSupportedException();
    }
}
