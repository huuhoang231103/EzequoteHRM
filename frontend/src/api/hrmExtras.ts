import { clearStoredAuth, getStoredToken, UnauthorizedError } from "./chamcong";
import type {
  HrmAttachmentMeta,
  HrmAuditLog,
  HrmLeaveBalance,
  HrmNotificationsSummary,
} from "../types/hrmExtras";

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

export function fetchHrmNotifications(): Promise<HrmNotificationsSummary> {
  return reqJson<HrmNotificationsSummary>("/notifications");
}

export function fetchLeaveBalances(year?: number, maNv?: string): Promise<HrmLeaveBalance[]> {
  const sp = new URLSearchParams();
  if (year) sp.set("year", String(year));
  if (maNv?.trim()) sp.set("ma_nv", maNv.trim());
  const qs = sp.toString();
  return reqJson<HrmLeaveBalance[]>(`/leave-balances${qs ? `?${qs}` : ""}`);
}

export function upsertLeaveBalance(payload: {
  ma_nv: string;
  year: number;
  entitled_days: number;
  carried_over_days?: number;
  used_days?: number;
  notes?: string | null;
}): Promise<{ ok: boolean }> {
  return reqJson("/leave-balances", { method: "POST", body: JSON.stringify(payload) });
}

export function fetchAttachments(entityType?: string, entityId?: string): Promise<HrmAttachmentMeta[]> {
  const sp = new URLSearchParams();
  if (entityType) sp.set("entity_type", entityType);
  if (entityId) sp.set("entity_id", entityId);
  const qs = sp.toString();
  return reqJson<HrmAttachmentMeta[]>(`/attachments${qs ? `?${qs}` : ""}`);
}

export function uploadAttachment(payload: {
  entity_type: string;
  entity_id: string;
  file_name: string;
  mime_type?: string;
  content_base64: string;
}): Promise<{ ok: boolean }> {
  return reqJson("/attachments", { method: "POST", body: JSON.stringify(payload) });
}

export async function downloadAttachmentFile(id: number, fileName: string): Promise<void> {
  const token = getStoredToken();
  const res = await fetch(`${API_BASE}/attachments/${id}/download`, {
    headers: token ? { Authorization: `Bearer ${token}` } : {},
  });
  if (!res.ok) throw new Error(`Download failed (HTTP ${res.status})`);
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = fileName;
  a.click();
  URL.revokeObjectURL(url);
}

export function deleteAttachment(id: number): Promise<{ ok: boolean }> {
  return reqJson(`/attachments/${id}`, { method: "DELETE" });
}

export function fetchAuditLogs(entityType?: string, limit = 100): Promise<HrmAuditLog[]> {
  const sp = new URLSearchParams();
  if (entityType) sp.set("entity_type", entityType);
  sp.set("limit", String(limit));
  return reqJson<HrmAuditLog[]>(`/audit-logs?${sp.toString()}`);
}

export function createAuditLog(payload: {
  action: string;
  entity_type: string;
  entity_id?: string | null;
  summary: string;
}): Promise<{ ok: boolean }> {
  return reqJson("/audit-logs", { method: "POST", body: JSON.stringify(payload) });
}
