using Polymorfa.Sdk;

internal static class DataRightsTests
{
    private const string Part = """{"id":"part-1","jobId":"exp-1","region":"br","status":"ready","byteSize":2048,"contentSha256":"abc","recordCount":12,"fileManifest":[{"path":"messages.jsonl","records":12}],"downloadCount":0,"failureCode":null,"readyAt":"2026-12-01T10:05:00.000Z","expiresAt":"2026-12-08T10:00:00.000Z"}""";
    private const string Export = """{"id":"exp-1","scope":"team","userId":"user-1","teamId":"team-1","status":"ready","locale":"en","formatVersion":"1","expectedRegions":["platform","br"],"failureCode":null,"createdAt":"2026-12-01T10:00:00.000Z","startedAt":"2026-12-01T10:01:00.000Z","completedAt":null,"expiresAt":"2026-12-08T10:00:00.000Z","parts":[""" + Part + "]}";
    private const string Request = """{"id":"req-1","scope":"team","userId":"user-1","teamId":null,"requestType":"rectification","jurisdiction":"gdpr","status":"open","details":"Fix","contactEmail":"owner@example.com","dueAt":"2026-12-31T00:00:00.000Z","resolutionNote":null,"handledByEmail":null,"handledAt":null,"createdAt":"2026-12-01T10:00:00.000Z","updatedAt":"2026-12-01T10:00:00.000Z"}""";

    public static async Task RunAsync()
    {
        await BillingTests.Team("GET", "/platform/data/inventory?locale=pt-BR", null, """{"success":true,"data":{"scope":"team","locale":"pt-BR","activeRegions":["platform","br"],"categories":[{"key":"messages","regions":["br"]}],"rights":[{"key":"access"}]}}""", async c =>
        {
            var inv = (await c.Data.GetInventoryAsync("pt-BR")).Data.Data;
            ResourceTests.Equal(inv.Locale, "pt-BR");
            ResourceTests.Equal(inv.ActiveRegions[1], "br");
            ResourceTests.Equal(inv.Categories[0]["key"].GetString(), "messages");
            ResourceTests.Equal(inv.Rights[0]["key"].GetString(), "access");
        });
        await BillingTests.Team("GET", "/platform/data/exports", null, """{"success":true,"data":{"items":[""" + Export + "]}}", async c =>
        {
            var list = (await c.Data.ListExportsAsync()).Data.Data;
            ResourceTests.Equal(list.Items.Count, 1);
            ResourceTests.Equal(list.Items[0].CompletedAt, null);
            ResourceTests.Equal(list.Items[0].Parts[0].ByteSize, 2048L);
            ResourceTests.Equal(list.Items[0].Parts[0].FileManifest[0]["records"].GetInt32(), 12);
        });
        await BillingTests.Team("POST", "/platform/data/exports", """{"locale":"en"}""", """{"success":true,"data":""" + Export.Replace("\"ready\",\"locale\"", "\"queued\",\"locale\"") + "}", async c =>
        {
            var created = (await c.Data.CreateExportAsync(new("en"))).Data.Data;
            ResourceTests.Equal(created.Id, "exp-1");
            ResourceTests.Equal(created.Status, "queued");
        });
        await BillingTests.Team("GET", "/platform/data/exports/exp-1", null, """{"success":true,"data":""" + Export + "}", async c =>
        {
            var job = (await c.Data.GetExportAsync("exp-1")).Data.Data;
            ResourceTests.Equal(job.Status, "ready");
            ResourceTests.Equal(job.TeamId, "team-1");
            ResourceTests.Equal(job.Parts[0].Region, "br");
        });
        await BillingTests.Team("POST", "/platform/data/exports/exp-1/parts/part-1/download-link", "{}", """{"success":true,"data":{"downloadUrl":"/platform/data/exports/exp-1/parts/part-1/download?token=tok","expiresAt":"2026-12-01T10:10:00.000Z","region":"br","byteSize":null,"sha256":null,"singleUse":true}}""", async c =>
        {
            var link = (await c.Data.IssueDownloadLinkAsync("exp-1", "part-1")).Data.Data;
            ResourceTests.Equal(link.SingleUse, true);
            ResourceTests.Equal(link.ByteSize, null);
            ResourceTests.Equal(link.Region, "br");
        });
        await BillingTests.Team("GET", "/platform/data/exports/exp-1/parts/part-1/download?token=tok", null, "PK\u0003\u0004zip", async c =>
        {
            var bytes = (await c.Data.DownloadPartAsync("exp-1", "part-1", "tok")).Data;
            ResourceTests.Equal(bytes.Length > 0, true);
        });
        await BillingTests.Team("GET", "/platform/data/requests", null, """{"success":true,"data":{"items":[""" + Request + "]}}", async c =>
        {
            var reqs = (await c.Data.ListRequestsAsync()).Data.Data;
            ResourceTests.Equal(reqs.Items.Count, 1);
            ResourceTests.Equal(reqs.Items[0].TeamId, null);
            ResourceTests.Equal(reqs.Items[0].DueAt, "2026-12-31T00:00:00.000Z");
        });
        await BillingTests.Team("POST", "/platform/data/requests", """{"requestType":"rectification","details":"Fix","jurisdiction":"gdpr"}""", """{"success":true,"data":""" + Request + "}", async c =>
        {
            var created = (await c.Data.CreateRequestAsync(new("rectification", "Fix", "gdpr"))).Data.Data;
            ResourceTests.Equal(created.Id, "req-1");
            ResourceTests.Equal(created.Jurisdiction, "gdpr");
            ResourceTests.Equal(created.Status, "open");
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
