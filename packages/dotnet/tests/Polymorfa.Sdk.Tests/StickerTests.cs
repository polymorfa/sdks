using Polymorfa.Sdk;

internal static class StickerTests
{
    private const string Hash = "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=";
    private const string Descriptor = "{\"directPath\":\"/v/t62/sticker.enc\",\"mediaKey\":\"" + Hash + "\",\"fileSha256\":\"" + Hash + "\",\"fileEncSha256\":\"" + Hash + "\",\"mimeType\":\"application/was\",\"stickerType\":\"lottie\"}";
    public static async Task RunAsync()
    {
        const string path = "/messaging/demo%20a/stickers"; const string accepted = """{"success":true,"data":{"status":"accepted","requestId":"r1"}}""";
        var descriptor = new StickerDescriptor("/v/t62/sticker.enc", Hash, Hash, Hash, "application/was", StickerType: StickerType.Lottie);
        await Messaging("GET", path + "?collection=favorite&limit=10&cursor=next", null, "{\"success\":true,\"data\":[{\"fileSha256\":\"" + Hash + "\",\"favorite\":true,\"descriptor\":" + Descriptor + ",\"stickerType\":\"future_type\",\"emojis\":[\"x\"]}],\"nextCursor\":null}", async c =>
        {
            var sticker = (await c.Stickers.ListAsync("demo a", new("favorite", 10, "next"))).Data.Data[0];
            ResourceTests.Equal(sticker.Descriptor, descriptor); ResourceTests.Equal(sticker.StickerType!.Value.Value, "future_type"); ResourceTests.True(!sticker.Descriptor!.ToString().Contains(Hash));
        });
        await Messaging("PUT", path + "/favorite", "{\"fileSha256\":\"" + Hash + "\",\"favorite\":true,\"descriptor\":" + Descriptor + "}", """{"success":true,"data":{"status":"updated"}}""", async c => ResourceTests.Equal((await c.Stickers.SetFavoriteAsync("demo a", SetStickerFavoriteRequest.Add(Hash, descriptor))).Data.Data.Status, "updated"));
        await Messaging("PUT", path + "/favorite", "{\"fileSha256\":\"" + Hash + "\",\"favorite\":false}", """{"success":true,"data":{"status":"updated"}}""", async c => ResourceTests.Equal((await c.Stickers.SetFavoriteAsync("demo a", SetStickerFavoriteRequest.Remove(Hash))).Data.Data.Status, "updated"));
        await Messaging("POST", path + "/recents/remove", "{\"fileSha256\":\"" + Hash + "\",\"lastStickerSentTs\":9007199254740993}", """{"success":true,"data":{"status":"updated"}}""", async c => ResourceTests.Equal((await c.Stickers.RemoveRecentAsync("demo a", new(Hash, 9007199254740993))).Data.Data.Status, "updated"));
        await Messaging("POST", path + "/reuploads", "{\"fileSha256s\":[\"" + Hash + "\"]}", accepted, async c => ResourceTests.Equal((await c.Stickers.RequestReuploadAsync("demo a", new([Hash]))).Data.Data.RequestId, "r1"));
        await Messaging("POST", path + "/recents/bootstrap", null, accepted, async c => ResourceTests.Equal((await c.Stickers.RequestRecentsAsync("demo a")).Data.Data.Status, "accepted"));

        // Sends: a URL, base64, an uploaded file, and the three kinds of sticker pack.
        var media = new WhatsAppMediaSendDescriptor("/sticker.enc", new byte[32], new byte[32], new byte[32], 100, "application/was", "https://mmg.whatsapp.net/sticker.enc") { StickerType = StickerType.Lottie };
        const string wire = "{\"directPath\":\"/sticker.enc\",\"mediaKey\":\"" + Hash + "\",\"fileSha256\":\"" + Hash + "\",\"fileEncSha256\":\"" + Hash + "\",\"fileLength\":100,\"mimeType\":\"application/was\",\"url\":\"https://mmg.whatsapp.net/sticker.enc\",\"stickerType\":\"lottie\"}";
        await Send(new StickerContent(new(Url: "https://example.com/s.webp", Emojis: ["x"], AccessibilityLabel: "Wave")), """{"sticker":{"url":"https://example.com/s.webp","emojis":["x"],"accessibilityLabel":"Wave"}}""");
        await Send(new StickerContent(new(Base64: "AQID")), """{"sticker":{"base64":"AQID"}}""");
        await Send(new StickerContent(new(Descriptor: media)), "{\"sticker\":{\"descriptor\":" + wire + "}}", "2026-10-14");
        await Send(new StickerPackContent(StickerPackMessage.Build("pack", "Pack", "Example", [new(Url: "https://example.com/1.webp", Emojis: ["x"])], new(Url: "https://example.com/tray.png"))), """{"stickerPack":{"id":"pack","name":"Pack","publisher":"Example","items":[{"url":"https://example.com/1.webp","emojis":["x"]}],"trayIcon":{"url":"https://example.com/tray.png"}}}""");
        await Send(new StickerPackContent(StickerPackMessage.Forward("media-descriptor")), """{"stickerPack":{"forwardMedia":"media-descriptor"}}""");
        // Images, videos and files.
        await Send(new ImageContent(new(Url: "https://example.com/a.jpg", Quality: "hd")), """{"image":{"url":"https://example.com/a.jpg","quality":"hd"}}""");
        await Send(new VideoContent(new(Url: "https://example.com/a.mp4", Thumbnail: "AQID")), """{"video":{"url":"https://example.com/a.mp4","thumbnail":"AQID"}}""");
        foreach (var invalid in new StickerMessage[] { new(), new(Url: "https://example.com/s.webp", Base64: "AQID"), new(Url: "https://example.com/s.webp", Emojis: Enumerable.Repeat("x", 11).ToArray()) })
        {
            var handler = new CaptureHandler(); using var client = new MessagingClient(CampaignExistingTests.Key, new() { TransportHandler = handler });
            try { await client.Messages.SendAsync("s", new(new(Id: "c"), new StickerContent(invalid))); throw new Exception("Invalid sticker accepted"); } catch (PolymorfaConfigurationException) { ResourceTests.Equal(handler.Requests.Count, 0); }
        }
        {
            var handler = new CaptureHandler(); using var client = new MessagingClient(CampaignExistingTests.Key, new() { TransportHandler = handler });
            try { await client.Stickers.SetFavoriteAsync("s", SetStickerFavoriteRequest.Add(Hash, descriptor with { StickerType = default(StickerType) })); throw new Exception("Unassigned sticker type accepted"); } catch (PolymorfaConfigurationException) { ResourceTests.Equal(handler.Requests.Count, 0); }
        }
        Console.WriteLine("PASS sticker collections, sticker sends, sticker packs and HD media sends");
    }
    private static Task Send(MessageContent content, string expected, string version = "2026-09-22") => CampaignExistingTests.Messaging("POST", "/messaging/s/messages/send", "{\"conversation\":{\"id\":\"c\"},\"content\":" + expected + "}", "{\"success\":true,\"data\":{\"id\":\"m\",\"whatsapp_ids\":{\"linked_devices\":\"wa\"},\"conversation\":{\"id\":\"c\"},\"timestamp\":\"2026-12-01\",\"status\":\"sent\",\"type\":\"sticker\",\"hdMessageId\":\"m2\",\"content\":" + expected + "}}", async c => ResourceTests.Equal((await c.Messages.SendAsync("s", new(new(Id: "c"), content))).Data.Data.HdMessageId, "m2"), version: version);
    private static Task Messaging(string method, string path, string? body, string response, Func<MessagingClient, Task> invoke) => ResourceTests.Messaging(method, path, body, response, invoke);
}
