import { BrowserConfigurationError } from "./errors.js";

/** Region that stores a Connection and serves its Messaging API. */
export type MessagingRegion = "eu" | "br";

/** The Messaging API origin for a region. @internal */
export function messagingOrigin(region: MessagingRegion = "eu"): string {
  if (region !== "eu" && region !== "br")
    throw new BrowserConfigurationError(
      "region must be one of: eu, br.",
      "invalid_region",
    );
  return `https://${region}.messaging.polymorfa.com`;
}
