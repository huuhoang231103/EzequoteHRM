import { clearStoredAuth, getStoredToken, UnauthorizedError } from "./chamcong";
import type {
  CreateLeaveRequestPayload,
  CreateShiftAssignmentPayload,
  CreateShiftPayload,
  HrmLeaveRequest,
  HrmShift,
  HrmShiftAssignment,
} from "../types/attendanceSuite";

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

export function fetchShifts(): Promise<HrmShift[]> {
  return reqJson<HrmShift[]>("/shifts");
}
export function createShift(payload: CreateShiftPayload): Promise<{ ok: boolean }> {
  return reqJson("/shifts", { method: "POST", body: JSON.stringify(payload) });
}
export function deleteShift(id: number): Promise<{ ok: boolean }> {
  return reqJson(`/shifts/${id}`, { method: "DELETE" });
}

export function fetchShiftAssignments(): Promise<HrmShiftAssignment[]> {
  return reqJson<HrmShiftAssignment[]>("/shift-assignments");
}
export function createShiftAssignment(payload: CreateShiftAssignmentPayload): Promise<{ ok: boolean }> {
  return reqJson("/shift-assignments", { method: "POST", body: JSON.stringify(payload) });
}
export function deleteShiftAssignment(id: number): Promise<{ ok: boolean }> {
  return reqJson(`/shift-assignments/${id}`, { method: "DELETE" });
}

export function fetchLeaveRequests(params?: { ma_nv?: string; status?: string }): Promise<HrmLeaveRequest[]> {
  const sp = new URLSearchParams();
  if (params?.ma_nv?.trim()) sp.set("ma_nv", params.ma_nv.trim());
  if (params?.status?.trim()) sp.set("status", params.status.trim());
  const qs = sp.toString();
  return reqJson<HrmLeaveRequest[]>(`/leave-requests${qs ? `?${qs}` : ""}`);
}
export function createLeaveRequest(payload: CreateLeaveRequestPayload): Promise<{ ok: boolean }> {
  return reqJson("/leave-requests", { method: "POST", body: JSON.stringify(payload) });
}
export function reviewLeaveRequest(
  id: number,
  status: "Approved" | "Rejected",
  approver_note?: string
): Promise<{ ok: boolean }> {
  return reqJson(`/leave-requests/${id}`, {
    method: "PATCH",
    body: JSON.stringify({ status, approver_note: approver_note || null }),
  });
}
export function deleteLeaveRequest(id: number): Promise<{ ok: boolean }> {
  return reqJson(`/leave-requests/${id}`, { method: "DELETE" });
}
