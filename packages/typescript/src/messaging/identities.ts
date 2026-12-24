import { HttpTransport } from "../transport/http.js";
import type { ApiResponse, RequestOptions } from "../transport/types.js";
import {
  validateUsername,
  validateUsernameKey,
} from "./username-validation.js";
import type {
  ResolveIdentityParams,
  ResolveIdentityResponse,
} from "./types.js";

export class IdentitiesResource {
  constructor(private readonly transport: HttpTransport) {}

  async resolve(
    connection: string,
    params: ResolveIdentityParams,
    options: RequestOptions = {},
  ): Promise<ApiResponse<ResolveIdentityResponse>> {
    if (params.username !== undefined)
      validateUsername(params.username, "username");
    if (params.usernameKey !== undefined)
      validateUsernameKey(params.usernameKey, "usernameKey");
    return this.transport.request({
      method: "GET",
      path: `/messaging/${encodeURIComponent(connection)}/identities/resolve`,
      query: {
        phoneNumber: params.phoneNumber,
        id: params.id,
        username: params.username,
        usernameKey: params.usernameKey,
      },
      ...options,
    });
  }
}
