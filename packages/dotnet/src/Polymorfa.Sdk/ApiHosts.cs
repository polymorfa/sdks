namespace Polymorfa.Sdk;

/// <summary>The Polymorfa service that answers a request.</summary>
public enum ApiService { Platform, Messaging }

/// <summary>Regions that store Connections and serve their Messaging API.</summary>
public static class MessagingRegions
{
    public const string Eu = "eu";
    public const string Br = "br";
    internal static bool IsKnown(string? region) => region is Eu or Br;
}

/// <summary>The resolved origin of each service. Credentials are sent only to these two origins.</summary>
internal sealed record ApiHosts(Uri Platform, Uri Messaging)
{
    private static readonly Uri PlatformHost = new("https://eu.platform.polymorfa.com");
    private static readonly Uri RelativeRoot = new("https://polymorfa.invalid");
    private static readonly (string Method, string[] Segments)[] Routes = PlatformRoutes.Routes.Select(route => (route.Method, route.Path.Split('/'))).ToArray();

    internal static ApiHosts Resolve(ClientOptions options) => new(
        Origin(options.PlatformBaseUrl, "platformBaseUrl") ?? Origin(options.BaseUrl, "baseUrl") ?? PlatformHost,
        ResolveMessaging(options.Region, options.MessagingBaseUrl ?? options.BaseUrl, options.MessagingBaseUrl is null ? "baseUrl" : "messagingBaseUrl"));

    internal static Uri ResolveMessaging(string? region, Uri? origin, string name = "baseUrl")
    {
        if (!MessagingRegions.IsKnown(region)) throw new PolymorfaConfigurationException("region must be one of: eu, br.");
        return Origin(origin, name) ?? new Uri($"https://{region}.messaging.polymorfa.com");
    }

    internal Uri For(ApiService service) => service switch
    {
        ApiService.Platform => Platform,
        ApiService.Messaging => Messaging,
        _ => throw new PolymorfaConfigurationException("service must be Platform or Messaging."),
    };

    /// <summary>The service that owns a route. Routes absent from the Platform table belong to Messaging.</summary>
    internal static ApiService ServiceFor(HttpMethod method, string path)
    {
        var verb = method == HttpMethod.Head ? "GET" : method.Method;
        // Classify the path that is sent, after URL normalization.
        var segments = new Uri(RelativeRoot, path).AbsolutePath.Split('/');
        return Array.Exists(Routes, route => route.Method == verb && Matches(route.Segments, segments)) ? ApiService.Platform : ApiService.Messaging;
    }

    private static bool Matches(string[] route, string[] path)
    {
        if (route.Length != path.Length) return false;
        for (var index = 0; index < route.Length; index++)
            if (route[index] == "{}" ? path[index].Length == 0 : route[index] != path[index]) return false;
        return true;
    }

    private static Uri? Origin(Uri? url, string name)
    {
        if (url is null) return null;
        if (!url.IsAbsoluteUri || !(url.Scheme == "https" || url.Scheme == "http" && url.IsLoopback) || url.UserInfo.Length != 0 || url.Query.Length != 0 || url.Fragment.Length != 0) throw new PolymorfaConfigurationException($"Invalid {name}.");
        return url;
    }
}
