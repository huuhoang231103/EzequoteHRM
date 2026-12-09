export interface HrmShift {
  id: number;
  code: string;
  name: string;
  start_time: string;
  end_time: string;
  break_minutes: number;
  work_days: string;
  color: string;
  is_default: boolean;
  created_at: string;
}

export interface CreateShiftPayload {
  code: string;
  name: string;
  start_time: string;
  end_time: string;
  break_minutes?: number;
  work_days?: string;
  color?: string;
  is_default?: boolean;
}

export interface HrmShiftAssignment {
  id: number;
  shift_id: number;
  shift_code: string | null;
  shift_name: string | null;
  start_time: string | null;
  end_time: string | null;
  target_type: "Employee" | "Department" | string;
  target_value: string;
  from_date: string;
  to_date: string;
  days_of_week: string;
  notes: string | null;
  created_at: string;
}

export interface CreateShiftAssignmentPayload {
  shift_id: number;
  target_type: "Employee" | "Department";
  target_value: string;
  from_date: string;
  to_date: string;
  days_of_week: string;
  notes?: string | null;
}

export interface HrmLeaveRequest {
  id: number;
  ma_nv: string;
  employee_name: string | null;
  department: string | null;
  request_type: string;
  from_date: string;
  to_date: string;
  session: string;
  days_or_hours: number;
  reason: string | null;
  status: "Pending" | "Approved" | "Rejected" | string;
  approver_ma_nv: string | null;
  approver_note: string | null;
  approved_at: string | null;
  created_at: string;
}

export interface CreateLeaveRequestPayload {
  ma_nv?: string;
  employee_name?: string | null;
  department?: string | null;
  request_type: string;
  from_date: string;
  to_date: string;
  session?: string;
  days_or_hours?: number;
  reason?: string | null;
}
