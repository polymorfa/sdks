import { HttpTransport } from "../transport/http.js";
import {
  getProjectSignalCustody,
  updateProjectSignalCustody,
} from "./signal-custody.js";
import type {
  ProjectSignalCustodyUpdate,
  SignalCustodyDefault,
} from "../campaign-contracts.js";
import type { ApiResponse, RequestOptions } from "../transport/types.js";
import type { ProjectDeletionAccepted } from "./data-rights.js";
import type {
  CreateProjectRequest,
  CreatedProject,
  DataEnvelope,
  HybridMergeCandidate,
  ProductionEnrollmentCommandResult,
  ProductionEnrollmentRequest,
  ProductionEnrollmentResult,
  ProjectWithStats,
  ProjectHealthPolicy,
  ProjectInsuranceEvidence,
  ProjectSafeMode,
  ProjectWarmupPlan,
  UpdateProjectHealthPolicyRequest,
  UpdateProjectInsuranceEvidenceRequest,
  UpdateProjectSafeModeRequest,
  UpdateProjectWarmupPlanRequest,
} from "./types.js";

export class ProjectsResource {
  constructor(private readonly transport: HttpTransport) {}

  getSignalCustody(
    projectId: string,
    options: RequestOptions = {},
  ): Promise<ApiResponse<DataEnvelope<SignalCustodyDefault>>> {
    return getProjectSignalCustody(this.transport, projectId, options);
  }

  updateSignalCustody(
    projectId: string,
    body: ProjectSignalCustodyUpdate,
    options: RequestOptions = {},
  ): Promise<ApiResponse<DataEnvelope<SignalCustodyDefault>>> {
    return updateProjectSignalCustody(this.transport, projectId, body, options);
  }

  list(
    options: RequestOptions = {},
  ): Promise<ApiResponse<DataEnvelope<readonly ProjectWithStats[]>>> {
    return this.transport.request({
      method: "GET",
      path: "/platform/projects",
      ...options,
    });
  }

  create(
    body: CreateProjectRequest,
    options: RequestOptions = {},
  ): Promise<ApiResponse<DataEnvelope<CreatedProject>>> {
    return this.transport.request({
      method: "POST",
      path: "/platform/projects",
      body,
      ...options,
    });
  }

  delete(
    projectId: string,
    options: RequestOptions = {},
  ): Promise<ApiResponse<DataEnvelope<ProjectDeletionAccepted>>> {
    return this.transport.request({
      method: "DELETE",
      path: `/platform/projects/${encodeURIComponent(projectId)}`,
      ...options,
    });
  }

  getSafeMode(
    projectId: string,
    options: RequestOptions = {},
  ): Promise<ApiResponse<DataEnvelope<ProjectSafeMode>>> {
    return this.getSetting<ProjectSafeMode>(projectId, "safe-mode", options);
  }

  updateSafeMode(
    projectId: string,
    body: UpdateProjectSafeModeRequest,
    options: RequestOptions = {},
  ): Promise<ApiResponse<DataEnvelope<ProjectSafeMode>>> {
    return this.updateSetting<ProjectSafeMode>(
      projectId,
      "safe-mode",
      body,
      options,
    );
  }

  getWarmupPlan(
    projectId: string,
    options: RequestOptions = {},
  ): Promise<ApiResponse<DataEnvelope<ProjectWarmupPlan>>> {
    return this.getSetting<ProjectWarmupPlan>(
      projectId,
      "warmup-plan",
      options,
    );
  }

  updateWarmupPlan(
    projectId: string,
    body: UpdateProjectWarmupPlanRequest,
    options: RequestOptions = {},
  ): Promise<ApiResponse<DataEnvelope<ProjectWarmupPlan>>> {
    return this.updateSetting<ProjectWarmupPlan>(
      projectId,
      "warmup-plan",
      body,
      options,
    );
  }

  getInsuranceEvidence(
    projectId: string,
    options: RequestOptions = {},
  ): Promise<ApiResponse<DataEnvelope<ProjectInsuranceEvidence>>> {
    return this.getSetting<ProjectInsuranceEvidence>(
      projectId,
      "insurance-evidence",
      options,
    );
  }

  updateInsuranceEvidence(
    projectId: string,
    body: UpdateProjectInsuranceEvidenceRequest,
    options: RequestOptions = {},
  ): Promise<ApiResponse<DataEnvelope<ProjectInsuranceEvidence>>> {
    return this.updateSetting<ProjectInsuranceEvidence>(
      projectId,
      "insurance-evidence",
      body,
      options,
    );
  }

  getHealthPolicy(
    projectId: string,
    options: RequestOptions = {},
  ): Promise<ApiResponse<DataEnvelope<ProjectHealthPolicy>>> {
    return this.getSetting<ProjectHealthPolicy>(
      projectId,
      "health-policy",
      options,
    );
  }

  updateHealthPolicy(
    projectId: string,
    body: UpdateProjectHealthPolicyRequest,
    options: RequestOptions = {},
  ): Promise<ApiResponse<DataEnvelope<ProjectHealthPolicy>>> {
    return this.updateSetting<ProjectHealthPolicy>(
      projectId,
      "health-policy",
      body,
      options,
    );
  }

  /**
   * Lists same-number pairs (one Linked Devices Connection and one Official API
   * coexistence Connection) that can merge into one Hybrid Link Connection. Merge an
   * eligible pair with `connections.quoteTierChange(keepId, { tierOverride: "pro",
   * hybridMerge: { absorbConnectionId } })`; the absorbed Connection must have
   * `canBeAbsorbed: true`. Requires `connections:read` and live Hybrid Link
   * access (otherwise `403 feature_unavailable`).
   */
  listHybridMergeCandidates(
    projectId: string,
    options: RequestOptions = {},
  ): Promise<ApiResponse<DataEnvelope<readonly HybridMergeCandidate[]>>> {
    return this.transport.request({
      method: "GET",
      path: `/platform/projects/${encodeURIComponent(projectId)}/hybrid-merge-candidates`,
      ...options,
    });
  }

  requestProductionEnrollment(
    projectId: string,
    body: ProductionEnrollmentRequest,
    options: RequestOptions = {},
  ): Promise<ApiResponse<DataEnvelope<ProductionEnrollmentResult>>> {
    return this.transport.request({
      method: "POST",
      path: `/platform/projects/${encodeURIComponent(projectId)}/promote`,
      body,
      ...options,
    });
  }

  approveProductionEnrollment(
    projectId: string,
    operationId: string,
    options: RequestOptions = {},
  ): Promise<ApiResponse<DataEnvelope<ProductionEnrollmentCommandResult>>> {
    return this.enrollmentCommand(projectId, operationId, "approve", options);
  }

  cancelProductionEnrollment(
    projectId: string,
    operationId: string,
    options: RequestOptions = {},
  ): Promise<ApiResponse<DataEnvelope<ProductionEnrollmentCommandResult>>> {
    return this.enrollmentCommand(projectId, operationId, "cancel", options);
  }

  private enrollmentCommand(
    projectId: string,
    operationId: string,
    action: "approve" | "cancel",
    options: RequestOptions,
  ): Promise<ApiResponse<DataEnvelope<ProductionEnrollmentCommandResult>>> {
    return this.transport.request({
      method: "POST",
      path: `/platform/projects/${encodeURIComponent(projectId)}/production-enrollments/${encodeURIComponent(operationId)}/${action}`,
      ...options,
    });
  }

  private getSetting<T>(
    projectId: string,
    setting:
      "safe-mode" | "warmup-plan" | "insurance-evidence" | "health-policy",
    options: RequestOptions,
  ): Promise<ApiResponse<DataEnvelope<T>>> {
    return this.transport.request({
      method: "GET",
      path: `/platform/projects/${encodeURIComponent(projectId)}/${setting}`,
      ...options,
    });
  }

  private updateSetting<T>(
    projectId: string,
    setting:
      "safe-mode" | "warmup-plan" | "insurance-evidence" | "health-policy",
    body: unknown,
    options: RequestOptions,
  ): Promise<ApiResponse<DataEnvelope<T>>> {
    return this.transport.request({
      method: "PUT",
      path: `/platform/projects/${encodeURIComponent(projectId)}/${setting}`,
      body,
      ...options,
    });
  }
}
