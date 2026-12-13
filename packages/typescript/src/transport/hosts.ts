import { PolymorfaConfigurationError } from "../errors.js";
import { PLATFORM_ROUTES } from "./routes.gen.js";

/** Region that stores a Connection and serves its Messaging API. */
export type MessagingRegion = "eu" | "br";
/** The Polymorfa service that answers a request. */
export type ApiService = "platform" | "messaging";

export const MESSAGING_REGIONS: readonly MessagingRegion[] = ["eu", "br"];

export interface ApiHostOptions {
  /**
   * Region of the Connections this client works with. Defaults to `eu`. A
   * Connection answers only in its own region, so use one client per region.
   */
  readonly region?: MessagingRegion;
  /** Sends every request to one origin, such as a local server or a proxy. */
  readonly baseUrl?: string;
  /** Replaces the Platform API origin. Takes precedence over `baseUrl`. */
  readonly platformBaseUrl?: string;
  /** Replaces the Messaging API origin. Takes precedence over `baseUrl`. */
  readonly messagingBaseUrl?: string;
}

export type ApiHosts = Readonly<Record<ApiService, string>>;

export function resolveApiHosts(
  options: ApiHostOptions,
  authorization: string | undefined,
): ApiHosts {
  const region = options.region ?? "eu";
  if (!MESSAGING_REGIONS.includes(region))
    throw new PolymorfaConfigurationError(
      `region must be one of: ${MESSAGING_REGIONS.join(", ")}.`,
      "region",
    );
  const origin = (name: keyof ApiHostOptions, fallback: string) =>
    options[name] !== undefined
      ? validateBaseUrl(options[name], authorization, name)
      : options.baseUrl !== undefined
        ? validateBaseUrl(options.baseUrl, authorization, "baseUrl")
        : fallback;
  return Object.freeze({
    platform: origin("platformBaseUrl", "https://eu.platform.polymorfa.com"),
    messaging: origin(
      "messagingBaseUrl",
      `https://${region}.messaging.polymorfa.com`,
    ),
  });
}

const routes = PLATFORM_ROUTES.map(([method, path]) => ({
  method,
  segments: path.split("/"),
}));

/** The service that owns a route. Routes absent from the Platform table belong to Messaging. */
export function apiServiceFor(method: string, pathname: string): ApiService {
  const verb = method === "HEAD" ? "GET" : method;
  const segments = pathname.split("/");
  return routes.some(
    (route) =>
      route.method === verb &&
      route.segments.length === segments.length &&
      route.segments.every((segment, index) =>
        segment === "{}" ? segments[index] !== "" : segment === segments[index],
      ),
  )
    ? "platform"
    : "messaging";
}

/** Host settings copied from client options, without undefined properties. */
export function apiHostOptions(options: ApiHostOptions): ApiHostOptions {
  return {
    ...(options.region === undefined ? {} : { region: options.region }),
    ...(options.baseUrl === undefined ? {} : { baseUrl: options.baseUrl }),
    ...(options.platformBaseUrl === undefined
      ? {}
      : { platformBaseUrl: options.platformBaseUrl }),
    ...(options.messagingBaseUrl === undefined
      ? {}
      : { messagingBaseUrl: options.messagingBaseUrl }),
  };
}

function validateBaseUrl(
  value: string,
  authorization: string | undefined,
  name: keyof ApiHostOptions,
): string {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw new PolymorfaConfigurationError(
      `${name} must be an absolute HTTP or HTTPS URL.`,
      name,
    );
  }
  if (url.username !== "" || url.password !== "") {
    throw new PolymorfaConfigurationError(
      `${name} must not contain credentials.`,
      name,
    );
  }
  const isLoopbackHttp =
    url.protocol === "http:" &&
    (url.hostname === "localhost" ||
      url.hostname === "127.0.0.1" ||
      url.hostname === "[::1]");
  if (
    authorization !== undefined &&
    url.protocol !== "https:" &&
    !isLoopbackHttp
  ) {
    throw new PolymorfaConfigurationError(
      "Credentialed clients require HTTPS, except for loopback development servers.",
      name,
    );
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") {
    throw new PolymorfaConfigurationError(
      `${name} must use HTTP or HTTPS.`,
      name,
    );
  }
  return value.replace(/\/+$/, "");
}
