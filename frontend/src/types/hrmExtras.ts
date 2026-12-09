export interface HrmNotificationsSummary {
  pending_leave_requests: number;
  expiring_contracts_30d: number;
  total_alerts: number;
}

export interface HrmLeaveBalance {
  id: number;
  ma_nv: string;
  year: number;
  entitled_days: number;
  carried_over_days: number;
  used_days: number;
  remaining_days: number;
  notes: string | null;
  updated_at: string;
}

export interface HrmAttachmentMeta {
  id: number;
  entity_type: string;
  entity_id: string;
  file_name: string;
  mime_type: string;
  file_size: number;
  uploaded_by: string | null;
  created_at: string;
}

export interface HrmAuditLog {
  id: number;
  actor_ma_nv: string | null;
  actor_name: string | null;
  action: string;
  entity_type: string;
  entity_id: string | null;
  summary: string;
  created_at: string;
}
