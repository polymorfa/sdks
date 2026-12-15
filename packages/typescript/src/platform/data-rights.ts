import type { HttpTransport } from "../transport/http.js";
import type { ApiResponse, RequestOptions } from "../transport/types.js";
import { unwrapResponse, type DataEnvelope } from "./response.js";

export type DataRightsLocale = "en" | "pt-BR";
export type DataRightsJurisdiction = "gdpr" | "lgpd" | "other";
export type DataRightsRequestType =
  | "rectification"
  | "restriction"
  | "objection"
  | "consent_withdrawal"
  | "support_conversations_export"
  | "support_conversations_erasure"
  | "automated_decision_review"
  | "anonymization_or_blocking"
  | "third_party_sharing_info";

export type DataRightsRequestStatus =
  "open" | "in_review" | "completed" | "rejected" | "cancelled";

export type DataExportStatus =
  "queued" | "building" | "ready" | "partial" | "failed" | "expired";

export type DataExportPartStatus =
  "queued" | "building" | "ready" | "failed" | "expired";

export interface DataInventory {
  readonly scope: "team";
  readonly locale: DataRightsLocale;
  readonly activeRegions: readonly string[];
  readonly categories: readonly Record<string, unknown>[];
  readonly rights: readonly Record<string, unknown>[];
}

export interface DataExportPart {
  readonly id: string;
  readonly jobId: string;
  readonly region: string;
  readonly status: DataExportPartStatus;
  readonly byteSize: number | null;
  readonly contentSha256: string | null;
  readonly recordCount: number;
  readonly fileManifest: readonly Record<string, unknown>[];
  readonly downloadCount: number;
  readonly failureCode: string | null;
  readonly readyAt: string | null;
  readonly expiresAt: string;
}

export interface DataExportJob {
  readonly id: string;
  readonly scope: "account" | "team";
  readonly userId: string;
  readonly teamId: string | null;
  readonly status: DataExportStatus;
  readonly locale: DataRightsLocale;
  readonly formatVersion: string;
  readonly expectedRegions: readonly string[];
  readonly failureCode: string | null;
  readonly createdAt: string;
  readonly startedAt: string | null;
  readonly completedAt: string | null;
  readonly expiresAt: string;
  readonly parts: readonly DataExportPart[];
}

export interface DataExportDownloadLink {
  readonly downloadUrl: string;
  readonly expiresAt: string;
  readonly region: string;
  readonly byteSize: number | null;
  readonly sha256: string | null;
  readonly singleUse: boolean;
}

export interface DataRightsRequest {
  readonly id: string;
  readonly scope: "account" | "team";
  readonly userId: string;
  readonly teamId: string | null;
  readonly requestType: DataRightsRequestType;
  readonly jurisdiction: DataRightsJurisdiction;
  readonly status: DataRightsRequestStatus;
  readonly details: string;
  readonly contactEmail: string;
  readonly dueAt: string;
  readonly resolutionNote: string | null;
  readonly handledByEmail: string | null;
  readonly handledAt: string | null;
  readonly createdAt: string;
  readonly updatedAt: string;
}

export interface CreateDataExportRequest {
  readonly locale?: DataRightsLocale;
}

export interface CreateDataRightsRequest {
  readonly requestType: DataRightsRequestType;
  readonly jurisdiction?: DataRightsJurisdiction;
  readonly details: string;
  readonly locale?: DataRightsLocale;
}

export interface ProjectDeletionAccepted {
  readonly commandId: string;
  readonly operationId: string;
  readonly status: "deleting";
  readonly connectionsQueued: number;
}

export class DataRightsResource {
  constructor(private readonly transport: HttpTransport) {}

  getInventory(
    params: { readonly locale?: DataRightsLocale } = {},
    options: RequestOptions = {},
  ): Promise<ApiResponse<DataInventory>> {
    return this.transport
      .request<DataEnvelope<DataInventory>>({
        method: "GET",
        path: "/platform/data/inventory",
        ...(params.locale ? { query: { locale: params.locale } } : {}),
        ...options,
      })
      .then(unwrapResponse);
  }

  listExports(
    options: RequestOptions = {},
  ): Promise<ApiResponse<{ readonly items: readonly DataExportJob[] }>> {
    return this.transport
      .request<DataEnvelope<{ readonly items: readonly DataExportJob[] }>>({
        method: "GET",
        path: "/platform/data/exports",
        ...options,
      })
      .then(unwrapResponse);
  }

  createExport(
    body: CreateDataExportRequest = {},
    options: RequestOptions = {},
  ): Promise<ApiResponse<DataExportJob>> {
    return this.transport
      .request<DataEnvelope<DataExportJob>>({
        method: "POST",
        path: "/platform/data/exports",
        body,
        ...options,
      })
      .then(unwrapResponse);
  }

  getExport(
    exportId: string,
    options: RequestOptions = {},
  ): Promise<ApiResponse<DataExportJob>> {
    return this.transport
      .request<DataEnvelope<DataExportJob>>({
        method: "GET",
        path: `/platform/data/exports/${encodeURIComponent(exportId)}`,
        ...options,
      })
      .then(unwrapResponse);
  }

  issueDownloadLink(
    exportId: string,
    partId: string,
    options: RequestOptions = {},
  ): Promise<ApiResponse<DataExportDownloadLink>> {
    return this.transport
      .request<DataEnvelope<DataExportDownloadLink>>({
        method: "POST",
        path: `/platform/data/exports/${encodeURIComponent(exportId)}/parts/${encodeURIComponent(partId)}/download-link`,
        ...options,
      })
      .then(unwrapResponse);
  }

  downloadPart(
    exportId: string,
    partId: string,
    token: string,
    options: RequestOptions = {},
  ): Promise<ApiResponse<ArrayBuffer>> {
    return this.transport.requestBinary({
      method: "GET",
      path: `/platform/data/exports/${encodeURIComponent(exportId)}/parts/${encodeURIComponent(partId)}/download`,
      query: { token },
      ...options,
    });
  }

  listRequests(
    options: RequestOptions = {},
  ): Promise<ApiResponse<{ readonly items: readonly DataRightsRequest[] }>> {
    return this.transport
      .request<DataEnvelope<{ readonly items: readonly DataRightsRequest[] }>>({
        method: "GET",
        path: "/platform/data/requests",
        ...options,
      })
      .then(unwrapResponse);
  }

  createRequest(
    body: CreateDataRightsRequest,
    options: RequestOptions = {},
  ): Promise<ApiResponse<DataRightsRequest>> {
    return this.transport
      .request<DataEnvelope<DataRightsRequest>>({
        method: "POST",
        path: "/platform/data/requests",
        body,
        ...options,
      })
      .then(unwrapResponse);
  }
}
