import { HttpTransport } from "../transport/http.js";
import {
  getCustomerSignalCustody,
  updateCustomerSignalCustody,
} from "./signal-custody.js";
import type {
  CustomerSignalCustodyUpdate,
  SignalCustodyDefault,
} from "../campaign-contracts.js";
import { withIdempotencyKey } from "../transport/idempotency.js";
import type { ApiResponse, RequestOptions } from "../transport/types.js";
import type {
  CreateCustomerPairingLinkRequest,
  CreateCustomerRequest,
  CreatedCustomerPairingLink,
  Customer,
  CustomerEvent,
  CustomerListEnvelope,
  CustomerConnection,
  CustomerPairingLink,
  CustomerProjectRequest,
  CustomersEnablement,
  CustomersStatus,
  DataEnvelope,
  ListCustomerEventsParams,
  ListCustomersParams,
  TransferCustomerConnectionRequest,
  UpdateCustomerRequest,
} from "./types.js";

export class CustomersResource {
  constructor(private readonly transport: HttpTransport) {}

  getSignalCustody(
    customerId: string,
    projectId: string,
    options: RequestOptions = {},
  ): Promise<ApiResponse<DataEnvelope<SignalCustodyDefault>>> {
    return getCustomerSignalCustody(
      this.transport,
      projectId,
      customerId,
      options,
    );
  }

  updateSignalCustody(
    customerId: string,
    projectId: string,
    body: CustomerSignalCustodyUpdate,
    options: RequestOptions = {},
  ): Promise<ApiResponse<DataEnvelope<SignalCustodyDefault>>> {
    return updateCustomerSignalCustody(
      this.transport,
      projectId,
      customerId,
      body,
      options,
    );
  }

  status(
    projectId: string,
    options: RequestOptions = {},
  ): Promise<ApiResponse<DataEnvelope<CustomersStatus>>> {
    return this.transport.request({
      method: "GET",
      path: `${projectCustomersPath(projectId)}/status`,
      ...options,
    });
  }

  enable(
    projectId: string,
    options: RequestOptions = {},
  ): Promise<ApiResponse<DataEnvelope<CustomersEnablement>>> {
    return this.transport.request({
      method: "POST",
      path: `${projectCustomersPath(projectId)}/enable`,
      ...withIdempotencyKey(options),
    });
  }

  list(
    params: ListCustomersParams,
    options: RequestOptions = {},
  ): Promise<ApiResponse<CustomerListEnvelope>> {
    return this.transport.request({
      method: "GET",
      path: "/platform/customers",
      query: {
        projectId: params.projectId,
        ...(params.cursor === undefined ? {} : { cursor: params.cursor }),
        ...(params.limit === undefined ? {} : { limit: params.limit }),
        ...(params.search === undefined ? {} : { search: params.search }),
        ...(params.status === undefined ? {} : { status: params.status }),
        ...(params.isDefault === undefined
          ? {}
          : { isDefault: params.isDefault }),
        ...(params.hasConnections === undefined
          ? {}
          : { hasConnections: params.hasConnections }),
        ...(params.needsAttention === undefined
          ? {}
          : { needsAttention: params.needsAttention }),
      },
      ...options,
    });
  }

  create(
    body: CreateCustomerRequest = {},
    options: RequestOptions = {},
  ): Promise<ApiResponse<DataEnvelope<Customer>>> {
    return this.transport.request({
      method: "POST",
      path: "/platform/customers",
      body,
      ...withIdempotencyKey(options),
    });
  }

  retrieve(
    customerId: string,
    projectId: string,
    options: RequestOptions = {},
  ): Promise<ApiResponse<DataEnvelope<Customer>>> {
    return this.transport.request({
      method: "GET",
      path: customerPath(customerId),
      query: { projectId },
      ...options,
    });
  }

  update(
    customerId: string,
    body: UpdateCustomerRequest,
    options: RequestOptions = {},
  ): Promise<ApiResponse<DataEnvelope<Customer>>> {
    return this.transport.request({
      method: "PATCH",
      path: customerPath(customerId),
      body,
      ...options,
    });
  }

  archive(
    customerId: string,
    body: CustomerProjectRequest = {},
    options: RequestOptions = {},
  ): Promise<ApiResponse<DataEnvelope<Customer>>> {
    return this.lifecycle(customerId, "archive", body, options);
  }

  restore(
    customerId: string,
    body: CustomerProjectRequest = {},
    options: RequestOptions = {},
  ): Promise<ApiResponse<DataEnvelope<Customer>>> {
    return this.lifecycle(customerId, "restore", body, options);
  }

  listConnections(
    customerId: string,
    projectId: string,
    options: RequestOptions = {},
  ): Promise<ApiResponse<DataEnvelope<readonly CustomerConnection[]>>> {
    return this.transport.request({
      method: "GET",
      path: `${customerPath(customerId)}/connections`,
      query: { projectId },
      ...options,
    });
  }

  listEvents(
    customerId: string,
    params: ListCustomerEventsParams,
    options: RequestOptions = {},
  ): Promise<ApiResponse<DataEnvelope<readonly CustomerEvent[]>>> {
    return this.transport.request({
      method: "GET",
      path: `${customerPath(customerId)}/events`,
      query: {
        projectId: params.projectId,
        ...(params.limit === undefined ? {} : { limit: params.limit }),
      },
      ...options,
    });
  }

  createPairingLink(
    customerId: string,
    body: CreateCustomerPairingLinkRequest = {},
    options: RequestOptions = {},
  ): Promise<ApiResponse<DataEnvelope<CreatedCustomerPairingLink>>> {
    return this.transport.request({
      method: "POST",
      path: `${customerPath(customerId)}/pairing-links`,
      body,
      ...withIdempotencyKey(options),
    });
  }

  listPairingLinks(
    customerId: string,
    projectId: string,
    options: RequestOptions = {},
  ): Promise<ApiResponse<DataEnvelope<readonly CustomerPairingLink[]>>> {
    return this.transport.request({
      method: "GET",
      path: `${customerPath(customerId)}/pairing-links`,
      query: { projectId },
      ...options,
    });
  }

  revokePairingLink(
    customerId: string,
    pairingLinkId: string,
    projectId: string,
    options: RequestOptions = {},
  ): Promise<ApiResponse<DataEnvelope<CustomerPairingLink>>> {
    return this.transport.request({
      method: "DELETE",
      path: `${customerPath(customerId)}/pairing-links/${encodeURIComponent(pairingLinkId)}`,
      query: { projectId },
      ...options,
    });
  }

  transferConnection(
    customerId: string,
    connectionId: string,
    body: TransferCustomerConnectionRequest,
    options: RequestOptions = {},
  ): Promise<ApiResponse<DataEnvelope<CustomerConnection>>> {
    return this.transport.request({
      method: "POST",
      path: `${customerPath(customerId)}/connections/${encodeURIComponent(connectionId)}/transfer`,
      body,
      ...withIdempotencyKey(options),
    });
  }

  private lifecycle(
    customerId: string,
    action: "archive" | "restore",
    body: CustomerProjectRequest,
    options: RequestOptions = {},
  ): Promise<ApiResponse<DataEnvelope<Customer>>> {
    return this.transport.request({
      method: "POST",
      path: `${customerPath(customerId)}/${action}`,
      body,
      ...withIdempotencyKey(options),
    });
  }
}

function customerPath(customerId: string): string {
  return `/platform/customers/${encodeURIComponent(customerId)}`;
}

function projectCustomersPath(projectId: string): string {
  return `/platform/projects/${encodeURIComponent(projectId)}/customers`;
}
