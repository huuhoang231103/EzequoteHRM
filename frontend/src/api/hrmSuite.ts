import { clearStoredAuth, getStoredToken, UnauthorizedError } from "./chamcong";
import type {
  CreateAssetPayload,
  CreateCandidatePayload,
  CreateContractPayload,
  CreateJobPayload,
  CreateKpiPayload,
  CreateLifecyclePayload,
  CreateTrainingPayload,
  HrmAsset,
  HrmCandidate,
  HrmContract,
  HrmJob,
  HrmKpiGoal,
  HrmLifecycleTask,
  HrmSuiteOverview,
  HrmTraining,
  UpdateAssetPayload,
  UpdateCandidatePayload,
  UpdateContractPayload,
  UpdateJobPayload,
  UpdateKpiPayload,
  UpdateLifecyclePayload,
  UpdateTrainingPayload,
} from "../types/hrmSuite";

const API_BASE = "/api/hrm";

async function reqJson<T>(path: string, init?: RequestInit): Promise<T> {
  const token = getStoredToken();
  const headers: Record<string, string> = {
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
    ...(init?.headers as Record<string, string> | undefined),
  };
  if (init?.body && !headers["Content-Type"]) {
    headers["Content-Type"] = "application/json";
  }

  const res = await fetch(`${API_BASE}${path}`, { ...init, headers });
  if (res.status === 401) {
    clearStoredAuth();
    throw new UnauthorizedError();
  }
  if (!res.ok) {
    const errBody = await res.json().catch(() => null);
    throw new Error(errBody?.error || `Request failed (HTTP ${res.status})`);
  }
  return res.json() as Promise<T>;
}

export function fetchHrmOverview(): Promise<HrmSuiteOverview> {
  return reqJson<HrmSuiteOverview>("/overview");
}

// Contracts
export function fetchContracts(maNv?: string): Promise<HrmContract[]> {
  const qs = maNv?.trim() ? `?ma_nv=${encodeURIComponent(maNv.trim())}` : "";
  return reqJson<HrmContract[]>(`/contracts${qs}`);
}
export function createContract(payload: CreateContractPayload): Promise<{ ok: boolean }> {
  return reqJson("/contracts", { method: "POST", body: JSON.stringify(payload) });
}
export function updateContract(id: number, payload: UpdateContractPayload): Promise<{ ok: boolean }> {
  return reqJson(`/contracts/${id}`, { method: "PATCH", body: JSON.stringify(payload) });
}
export function deleteContract(id: number): Promise<{ ok: boolean }> {
  return reqJson(`/contracts/${id}`, { method: "DELETE" });
}

// Lifecycle
export function fetchLifecycleTasks(params?: { ma_nv?: string; flow_type?: string }): Promise<HrmLifecycleTask[]> {
  const sp = new URLSearchParams();
  if (params?.ma_nv?.trim()) sp.set("ma_nv", params.ma_nv.trim());
  if (params?.flow_type?.trim()) sp.set("flow_type", params.flow_type.trim());
  const qs = sp.toString();
  return reqJson<HrmLifecycleTask[]>(`/lifecycle${qs ? `?${qs}` : ""}`);
}
export function createLifecycleTask(payload: CreateLifecyclePayload): Promise<{ ok: boolean }> {
  return reqJson("/lifecycle", { method: "POST", body: JSON.stringify(payload) });
}
export function updateLifecycleTask(id: number, payload: UpdateLifecyclePayload): Promise<{ ok: boolean }> {
  return reqJson(`/lifecycle/${id}`, { method: "PATCH", body: JSON.stringify(payload) });
}
export function deleteLifecycleTask(id: number): Promise<{ ok: boolean }> {
  return reqJson(`/lifecycle/${id}`, { method: "DELETE" });
}

// Jobs
export function fetchJobs(): Promise<HrmJob[]> {
  return reqJson<HrmJob[]>("/jobs");
}
export function createJob(payload: CreateJobPayload): Promise<{ ok: boolean }> {
  return reqJson("/jobs", { method: "POST", body: JSON.stringify(payload) });
}
export function updateJob(id: number, payload: UpdateJobPayload): Promise<{ ok: boolean }> {
  return reqJson(`/jobs/${id}`, { method: "PATCH", body: JSON.stringify(payload) });
}
export function deleteJob(id: number): Promise<{ ok: boolean }> {
  return reqJson(`/jobs/${id}`, { method: "DELETE" });
}

// Candidates
export function fetchCandidates(jobId?: number): Promise<HrmCandidate[]> {
  const qs = jobId ? `?job_id=${jobId}` : "";
  return reqJson<HrmCandidate[]>(`/candidates${qs}`);
}
export function createCandidate(payload: CreateCandidatePayload): Promise<{ ok: boolean }> {
  return reqJson("/candidates", { method: "POST", body: JSON.stringify(payload) });
}
export function updateCandidate(id: number, payload: UpdateCandidatePayload): Promise<{ ok: boolean }> {
  return reqJson(`/candidates/${id}`, { method: "PATCH", body: JSON.stringify(payload) });
}
export function deleteCandidate(id: number): Promise<{ ok: boolean }> {
  return reqJson(`/candidates/${id}`, { method: "DELETE" });
}

// KPI
export function fetchKpiGoals(params?: { ma_nv?: string; cycle?: string }): Promise<HrmKpiGoal[]> {
  const sp = new URLSearchParams();
  if (params?.ma_nv?.trim()) sp.set("ma_nv", params.ma_nv.trim());
  if (params?.cycle?.trim()) sp.set("cycle", params.cycle.trim());
  const qs = sp.toString();
  return reqJson<HrmKpiGoal[]>(`/kpi${qs ? `?${qs}` : ""}`);
}
export function createKpiGoal(payload: CreateKpiPayload): Promise<{ ok: boolean }> {
  return reqJson("/kpi", { method: "POST", body: JSON.stringify(payload) });
}
export function updateKpiGoal(id: number, payload: UpdateKpiPayload): Promise<{ ok: boolean }> {
  return reqJson(`/kpi/${id}`, { method: "PATCH", body: JSON.stringify(payload) });
}
export function deleteKpiGoal(id: number): Promise<{ ok: boolean }> {
  return reqJson(`/kpi/${id}`, { method: "DELETE" });
}

// Assets
export function fetchAssets(maNv?: string): Promise<HrmAsset[]> {
  const qs = maNv?.trim() ? `?ma_nv=${encodeURIComponent(maNv.trim())}` : "";
  return reqJson<HrmAsset[]>(`/assets${qs}`);
}
export function createAsset(payload: CreateAssetPayload): Promise<{ ok: boolean }> {
  return reqJson("/assets", { method: "POST", body: JSON.stringify(payload) });
}
export function updateAsset(id: number, payload: UpdateAssetPayload): Promise<{ ok: boolean }> {
  return reqJson(`/assets/${id}`, { method: "PATCH", body: JSON.stringify(payload) });
}
export function deleteAsset(id: number): Promise<{ ok: boolean }> {
  return reqJson(`/assets/${id}`, { method: "DELETE" });
}

// Trainings
export function fetchTrainings(): Promise<HrmTraining[]> {
  return reqJson<HrmTraining[]>("/trainings");
}
export function createTraining(payload: CreateTrainingPayload): Promise<{ ok: boolean }> {
  return reqJson("/trainings", { method: "POST", body: JSON.stringify(payload) });
}
export function updateTraining(id: number, payload: UpdateTrainingPayload): Promise<{ ok: boolean }> {
  return reqJson(`/trainings/${id}`, { method: "PATCH", body: JSON.stringify(payload) });
}
export function deleteTraining(id: number): Promise<{ ok: boolean }> {
  return reqJson(`/trainings/${id}`, { method: "DELETE" });
}
