import type { HttpTransport } from "../transport/http.js";
import type { ApiResponse, RequestOptions } from "../transport/types.js";
import { unwrapResponse, type DataEnvelope } from "./response.js";

export type FeatureTermsScopeKind =
  "team" | "project" | "customer" | "connection";
export type FeatureTermsLocale = "en" | "pt-BR";

export interface FeatureTermsScope {
  readonly kind: FeatureTermsScopeKind;
  readonly id: string;
}
export interface FeatureTermsVersion {
  readonly version: string;
  readonly textDigest: string;
  readonly locale: FeatureTermsLocale;
  readonly terms: string;
  readonly withdrawal: string;
  readonly settingRevision: number;
  readonly publishedAt: string;
}
export interface FeatureTermsAcceptance {
  readonly id: string;
  readonly action: "accept" | "withdraw";
  readonly version: string;
  readonly acceptedAt: string | null;
  readonly withdrawnAt: string | null;
  readonly evidence: "explicit" | "legacy";
}
export interface FeatureTerms {
  readonly key: string;
  readonly title: string;
  readonly scope: FeatureTermsScope;
  readonly allowedScopes: readonly FeatureTermsScopeKind[];
  readonly waiver: {
    readonly type: "none" | "ban_credit";
    readonly trigger: "none" | "while_on" | "per_use";
    readonly days: number;
  };
  readonly termsUrl: string;
  readonly publication: "pending" | "published";
  /** `null` while the terms are pending. */
  readonly current: FeatureTermsVersion | null;
  readonly accepted: boolean;
  readonly acceptance: FeatureTermsAcceptance | null;
}
export interface ListFeatureTermsParams {
  /** Defaults to `team`. */
  readonly scopeKind?: FeatureTermsScopeKind;
  readonly scopeId?: string;
  /** Defaults to `en`. */
  readonly locale?: FeatureTermsLocale;
}
/** Send the version, digest and locale returned by `list`. */
export interface AcceptFeatureTermsRequest {
  readonly scope: FeatureTermsScope;
  readonly version: string;
  readonly textDigest: string;
  readonly locale: FeatureTermsLocale;
}

/** Terms that some features require before they can be turned on. */
export class FeatureTermsResource {
  constructor(private readonly transport: HttpTransport) {}

  list(
    params: ListFeatureTermsParams = {},
    options: RequestOptions = {},
  ): Promise<ApiResponse<{ readonly items: readonly FeatureTerms[] }>> {
    return this.transport
      .request<DataEnvelope<{ readonly items: readonly FeatureTerms[] }>>({
        method: "GET",
        path: "/platform/feature-terms",
        query: { ...params },
        ...options,
      })
      .then(unwrapResponse);
  }

  /** Records acceptance. Accepting terms does not turn the feature on. */
  accept(
    key: string,
    input: AcceptFeatureTermsRequest,
    options: RequestOptions = {},
  ): Promise<ApiResponse<FeatureTermsAcceptance>> {
    return this.transport
      .request<DataEnvelope<FeatureTermsAcceptance>>({
        method: "POST",
        path: `/platform/feature-terms/${encodeURIComponent(key)}/accept`,
        body: input,
        ...options,
      })
      .then(unwrapResponse);
  }

  /** Records a withdrawal. `data` is `null` when nothing was accepted. */
  withdraw(
    key: string,
    input: { readonly scope: FeatureTermsScope },
    options: RequestOptions = {},
  ): Promise<ApiResponse<FeatureTermsAcceptance | null>> {
    return this.transport
      .request<DataEnvelope<FeatureTermsAcceptance | null>>({
        method: "POST",
        path: `/platform/feature-terms/${encodeURIComponent(key)}/withdraw`,
        body: input,
        ...options,
      })
      .then(unwrapResponse);
  }
}
