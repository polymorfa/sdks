using Polymorfa.Sdk;
using static BillingTests;

internal static class SipTests
{
    private const string Trunk = "{\"id\":\"trunk\",\"projectId\":\"p\",\"name\":\"PBX\",\"enabled\":true,\"direction\":\"both\",\"outbound\":{\"targetUri\":\"sip:pbx.example.invalid\",\"transport\":\"tls\",\"authUsername\":\"user\",\"hasPassword\":true,\"fromUser\":null},\"inbound\":{\"username\":\"user\",\"realm\":\"realm\",\"connection\":null,\"allowedAddresses\":[\"192.0.2.0/24\"],\"allowedDestinations\":[\"+1\"]},\"codecs\":[\"PCMU\"],\"maxConcurrentCalls\":2,\"revision\":3,\"createdAt\":\"2026-09-22\",\"updatedAt\":\"2026-09-22\"}";
    private const string Hosted = "{\"status\":\"hosted\",\"host\":\"sip.example.invalid\",\"transports\":[{\"transport\":\"tls\",\"port\":5061,\"srtp\":\"required\"}],\"rtp\":{\"protocol\":\"udp\",\"portMin\":10000,\"portMax\":20000}}";
    private const string Brazil = "{\"status\":\"hosted\",\"host\":\"sip-br.example.invalid\",\"transports\":[{\"transport\":\"udp\",\"port\":5060,\"srtp\":\"not_supported\"}],\"rtp\":{\"protocol\":\"udp\",\"portMin\":30000,\"portMax\":30999}}";
    private const string NotHosted = "{\"status\":\"sip_not_hosted\",\"host\":null,\"transports\":[],\"rtp\":null}";
    public static async Task RunAsync()
    {
        await Team("GET", "/platform/sip-trunks?projectId=p", null, "{\"data\":[" + Trunk + "]}", async c => ResourceTests.Equal((await c.SipTrunks.ListAsync("p")).Data[0].Inbound!.AllowedAddresses[0], "192.0.2.0/24"));
        await Team("GET", "/platform/sip/endpoint", null, "{\"data\":{\"eu\":" + Hosted + ",\"br\":" + NotHosted + "}}", async c =>
        {
            var regions = (await c.SipTrunks.EndpointAsync()).Data;
            ResourceTests.Equal(regions.Eu.Status, "hosted");
            ResourceTests.Equal(regions.Eu.Host, "sip.example.invalid");
            ResourceTests.Equal(regions.Eu.Transports[0].Srtp, "required");
            ResourceTests.Equal(regions.Eu.Rtp!.PortMax, 20000);
            ResourceTests.Equal(regions.Br.Status, "sip_not_hosted");
            ResourceTests.Equal(regions.Br.Host, null);
            ResourceTests.Equal(regions.Br.Rtp, null);
            ResourceTests.Equal(regions.Br.Transports.Count, 0);
        });
        await Team("POST", "/platform/sip-trunks", "{\"name\":\"PBX\",\"direction\":\"inbound\",\"inbound\":{\"allowedAddresses\":[\"192.0.2.0/24\"],\"connection\":null},\"projectId\":\"p\"}", "{\"data\":{\"trunk\":" + Trunk + ",\"inboundCredentials\":{\"username\":\"user\",\"password\":\"fixture-only-password\",\"realm\":\"realm\"}}}", async c => { var credentials = (await c.SipTrunks.CreateAsync(new("PBX", "inbound", Inbound: new(["192.0.2.0/24"], Connection: PatchValue<string>.Set(null))), "p")).Data.InboundCredentials!; ResourceTests.Equal(credentials.Password, "fixture-only-password"); ResourceTests.Equal(credentials.ToString().Contains(credentials.Password), false); });
        await Team("GET", "/platform/sip-trunks/trunk", null, "{\"data\":" + Trunk + "}", async c => ResourceTests.Equal((await c.SipTrunks.RetrieveAsync("trunk")).Data.Outbound!.HasPassword, true));
        await Team("PATCH", "/platform/sip-trunks/trunk", "{\"expectedRevision\":2,\"outbound\":{\"authUsername\":null,\"fromUser\":null}}", "{\"data\":" + Trunk + "}", async c => ResourceTests.Equal((await c.SipTrunks.UpdateAsync("trunk", new(ExpectedRevision: 2, Outbound: new(AuthUsername: PatchValue<string>.Set(null), FromUser: PatchValue<string>.Set(null))))).Data.Revision, 3L));
        await Team("DELETE", "/platform/sip-trunks/trunk", null, "{\"data\":{\"id\":\"trunk\",\"deleted\":true}}", async c => ResourceTests.True((await c.SipTrunks.DeleteAsync("trunk")).Data.Deleted));
        await Team("POST", "/platform/sip-trunks/trunk/credentials", null, "{\"data\":{\"username\":\"user\",\"password\":\"fixture-only-password\",\"realm\":\"realm\"}}", async c => ResourceTests.Equal((await c.SipTrunks.RotateCredentialsAsync("trunk")).Data.Realm, "realm"));
        await Team("GET", "/platform/sip-trunks/trunk", null, "{\"data\":" + Trunk + "}", async c => { try { await c.Project("other").SipTrunks.DeleteAsync("trunk", new() { IdempotencyKey = "write-only" }); } catch (PolymorfaNotFoundException) { return; } throw new Exception("Project-bound SIP write escaped confinement."); });
        await Team("GET", "/platform/sip/endpoint", null, "{\"data\":{\"eu\":" + Hosted + ",\"br\":" + Brazil + "}}", async c =>
        {
            var regions = (await c.Project("p").SipTrunks.EndpointAsync()).Data;
            ResourceTests.Equal(regions.Eu.Host, "sip.example.invalid");
            ResourceTests.Equal(regions.Br.Host, "sip-br.example.invalid");
            ResourceTests.Equal(regions.Br.Rtp!.PortMin, 30000);
        });
        foreach (var data in new[] { "{\"eu\":" + Hosted + "}", "{\"eu\":null,\"br\":" + NotHosted + "}", Hosted })
            await Team("GET", "/platform/sip/endpoint", null, "{\"data\":" + data + "}", async c =>
            {
                try { await c.SipTrunks.EndpointAsync(); }
                catch (PolymorfaServerException error) { ResourceTests.Equal(error.Code, "invalid_response"); return; }
                throw new Exception("A SIP endpoint response without both regions was accepted.");
            });
        Console.WriteLine("PASS 7 typed SIP routes, regional SIP endpoints, null clearing, withheld passwords and project confinement");
    }
}
