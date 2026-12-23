import { HttpTransport } from "../transport/http.js";
import type { ApiResponse, RequestOptions } from "../transport/types.js";
import {
  validateUsername,
  validateUsernameKey,
} from "./username-validation.js";
import type {
  CheckProfileUsernameParams,
  CheckProfileUsernameResponse,
  DeleteProfilePictureResponse,
  DeleteProfileUsernameKeyResponse,
  DeleteProfileUsernameResponse,
  GetProfileResponse,
  GetProfileUsernameResponse,
  SetProfileNameRequest,
  SetProfileNameResponse,
  SetProfilePictureRequest,
  SetProfilePictureResponse,
  SetProfileStatusRequest,
  SetProfileStatusResponse,
  SetProfileUsernameKeyRequest,
  SetProfileUsernameKeyResponse,
  SetProfileUsernameRequest,
  SetProfileUsernameResponse,
} from "./types.js";

export class ProfileResource {
  constructor(private readonly transport: HttpTransport) {}

  get(
    connection: string,
    options: RequestOptions = {},
  ): Promise<ApiResponse<GetProfileResponse>> {
    return this.transport.request({
      method: "GET",
      path: profilePath(connection),
      ...options,
    });
  }

  setName(
    connection: string,
    body: SetProfileNameRequest,
    options: RequestOptions = {},
  ): Promise<ApiResponse<SetProfileNameResponse>> {
    return this.transport.request({
      method: "PUT",
      path: `${profilePath(connection)}/name`,
      body,
      ...options,
    });
  }

  setStatus(
    connection: string,
    body: SetProfileStatusRequest,
    options: RequestOptions = {},
  ): Promise<ApiResponse<SetProfileStatusResponse>> {
    return this.transport.request({
      method: "PUT",
      path: `${profilePath(connection)}/status`,
      body,
      ...options,
    });
  }

  setPicture(
    connection: string,
    body: SetProfilePictureRequest,
    options: RequestOptions = {},
  ): Promise<ApiResponse<SetProfilePictureResponse>> {
    return this.transport.request({
      method: "PUT",
      path: `${profilePath(connection)}/picture`,
      body,
      ...options,
    });
  }

  deletePicture(
    connection: string,
    options: RequestOptions = {},
  ): Promise<ApiResponse<DeleteProfilePictureResponse>> {
    return this.transport.request({
      method: "DELETE",
      path: `${profilePath(connection)}/picture`,
      ...options,
    });
  }

  /** Read the Connection's own username and whether a key protects it. */
  getUsername(
    connection: string,
    options: RequestOptions = {},
  ): Promise<ApiResponse<GetProfileUsernameResponse>> {
    return this.transport.request({
      method: "GET",
      path: usernamePath(connection),
      ...options,
    });
  }

  /** Check whether the Connection can use a username. */
  async checkUsername(
    connection: string,
    params: CheckProfileUsernameParams,
    options: RequestOptions = {},
  ): Promise<ApiResponse<CheckProfileUsernameResponse>> {
    validateUsername(params.username, "username");
    return this.transport.request({
      method: "GET",
      path: `${usernamePath(connection)}/availability`,
      query: { username: params.username },
      ...options,
    });
  }

  async setUsername(
    connection: string,
    body: SetProfileUsernameRequest,
    options: RequestOptions = {},
  ): Promise<ApiResponse<SetProfileUsernameResponse>> {
    validateUsername(body.username, "username");
    return this.transport.request({
      method: "PUT",
      path: usernamePath(connection),
      body,
      ...options,
    });
  }

  deleteUsername(
    connection: string,
    options: RequestOptions = {},
  ): Promise<ApiResponse<DeleteProfileUsernameResponse>> {
    return this.transport.request({
      method: "DELETE",
      path: usernamePath(connection),
      ...options,
    });
  }

  /** Set the key people need to find the Connection by username. Keep your own copy: no method returns it. */
  async setUsernameKey(
    connection: string,
    body: SetProfileUsernameKeyRequest,
    options: RequestOptions = {},
  ): Promise<ApiResponse<SetProfileUsernameKeyResponse>> {
    validateUsernameKey(body.key, "key");
    return this.transport.request({
      method: "PUT",
      path: `${usernamePath(connection)}/key`,
      body,
      ...options,
    });
  }

  deleteUsernameKey(
    connection: string,
    options: RequestOptions = {},
  ): Promise<ApiResponse<DeleteProfileUsernameKeyResponse>> {
    return this.transport.request({
      method: "DELETE",
      path: `${usernamePath(connection)}/key`,
      ...options,
    });
  }
}

function usernamePath(connection: string): string {
  return `${profilePath(connection)}/username`;
}

function profilePath(connection: string): string {
  return `/messaging/${encodeURIComponent(connection)}/profile`;
}
