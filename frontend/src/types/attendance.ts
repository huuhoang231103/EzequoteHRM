export type AttendanceStatus =
  | "PRESENT"
  | "LATE"
  | "EARLY_LEAVE"
  | "LATE_AND_EARLY"
  | "MISSING_CHECKOUT"
  | "ON_LEAVE"
  | "ABSENT";

export interface ChamCongRow {
  ma_nv: string;
  person_id: string | null;
  ten_nv: string | null;
  team: string | null;
  office: string | null;
  position: string | null;
  work_date: string;
  month: number;
  year: number;
  place_id: string | null;
  place_name: string | null;
  check_in_time: string | null;
  check_out_time: string | null;
  check_in_image_url: string | null;
  check_out_image_url: string | null;
  total_checkin_count: number;
  worked_hours: string | number;
  late_minutes: number;
  early_leave_minutes: number;
  form_fill_ids: string | null;
  servive: string | null;
  session: string | null;
  approver: string | null;
  date_time_leader_accept: string | null;
  total_day_off: string | number;
  total_hours_di_tre: string | number;
  total_hours_ve_som: string | number;
  total_hours_go_out: string | number;
  day_ot: string | number;
  work_day_value: string | number;
  attendance_status: AttendanceStatus | string;
  is_calculate: boolean;
  note: string | null;
}

export interface FormFillRecord {
  id: number;
  ma_nv: string;
  ten_nv: string | null;
  ten_eng: string | null;
  team: string | null;
  office: string | null;
  position: string | null;
  servive: string | null;
  session: string | null;
  approver: string | null;
  date_time_leader_accept: string | null;
  from_date: string;
  to_date: string;
  total_day_off: number;
  total_hours_di_tre: number;
  total_hours_ve_som: number;
  total_hours_go_out: number;
  day_ot: number;
}

export interface SyncResult {
  from_date: string;
  to_date: string;
  camera_records: number;
  form_records: number;
  upserted_rows: number;
}

export interface HealthResponse {
  status: "ok" | "degraded";
  chamcong_db: "up" | "down";
  hrm_db: "up" | "down";
}

export type NavTab =
  | "dashboard"
  | "attendance"
  | "leave"
  | "hrm-employees" | "hrm-orgchart" | "hrm-contracts" | "hrm-recruitment" | "hrm-kpi" | "hrm-assets" | "hrm-docs" | "hrm-shifts" | "hrm-timesheet"
  | "hrm-monthly"
  | "hrm-overtime"
  | "hrm-calendar"
  | "account";

export interface HrmEmployeeRecord {
  ma_nv: string;
  ten_nv: string | null;
  ten_eng: string | null;
  department_code: string | null;
  department: string | null;
  position_code: string | null;
  group_code: string | null;
  office: string | null;
  team_form_fill: string | null;
  office_form_fill: string | null;
  email: string | null;
  ezequote_email: string | null;
  phone: string | null;
  birth_date: string | null;
  gender: boolean | null;
  marital_status: boolean | null;
  hometown: string | null;
  id_card: string | null;
  id_card_date: string | null;
  id_card_place: string | null;
  bank_account: string | null;
  tax_code: string | null;
  social_insurance_code: string | null;
  start_date: string | null;
  contract_date: string | null;
  is_signed_contract: boolean | null;
  group_leader: boolean;
  is_deleted: boolean;
}

export interface HrmPeriodNote {
  kind: "probation" | "maternity" | "resigned" | string;
  from_date: string | null;
  to_date: string | null;
  note: string | null;
}

export interface HrmEmployeeDetailResponse {
  employee: HrmEmployeeRecord;
  periods: HrmPeriodNote[];
}

export interface HrmMonthlyRecord {
  ma_cc: number;
  ma_nv: string;
  ten_nv: string | null;
  ten_eng: string | null;
  department: string | null;
  group_code: string | null;
  office: string | null;
  month: number;
  year: number;
  prev_leave_balance: number | null;
  days_off: number | null;
  unpaid_days_off: number | null;
  remaining_leave: number | null;
  late_minutes: number | null;
  early_leave_minutes: number | null;
  go_out_hours: number | null;
  weekend_ot_days: number | null;
  prev_urgent_count: number | null;
  current_urgent_count: number | null;
  note: string | null;
  is_locked: number | null;
  timesheet_json: string | null;
  timesheet_updated_at: string | null;
}

export interface HrmMonthlyMeta {
  month: number;
  year: number;
  standard_work_days: number | null;
  is_closed: boolean | null;
  created_at: string | null;
  created_by: string | null;
}

export interface HrmMonthlyResponse {
  meta: HrmMonthlyMeta;
  records: HrmMonthlyRecord[];
}

export interface HrmOvertimeRecord {
  uuid: string;
  ma_nv: string;
  ten_nv: string | null;
  ten_eng: string | null;
  department: string | null;
  group_code: string | null;
  office: string | null;
  ot_date: string;
  month: number;
  year: number;
  approved: boolean;
}

export interface HrmDayLeaveTag {
  day: number;
  days_off: number;
}

export interface HrmLeaveFormItem {
  form_id: number;
  from_date: string;
  to_date: string;
  servive: string | null;
  session: string | null;
  days_off: number;
  approver: string | null;
}

export interface HrmTimesheetRow {
  ma_nv: string;
  ten_nv: string | null;
  ten_eng: string | null;
  department: string | null;
  team: string | null;
  office: string | null;
  total_days_recorded: number;
  on_time_days: number;
  late_or_early_days: number;
  missing_checkout_days: number;
  total_work_days: number;
  total_worked_hours: number;
  total_leave_days: number;
  form_leave_days: number;
  holiday_days: number;
  actual_work_days: number;
  total_late_minutes: number;
  total_early_minutes: number;
  total_ot_days: number;
  sheet_work_days: number | null;
  sheet_off_days: number | null;
  sheet_note: string | null;
  sheet_days: string[] | null;
  form_leave_dates: HrmDayLeaveTag[];
  form_leave_details: HrmLeaveFormItem[];
  ot_valid_days: number[];
  ot_missing_scan_days: number[];
  ot_unregistered_weekend_days: number[];
}

export interface HrmTimesheetResponse {
  month: number;
  year: number;
  standard_work_days: number | null;
  is_closed: boolean | null;
  rows: HrmTimesheetRow[];
}

export interface HrmHolidayRecord {
  id: number;
  holiday_date: string;
  name: string;
  is_paid: boolean;
  note: string | null;
  source: "chamcong" | "hr" | string;
}

export interface AccountProfile {
  account_id: number | null;
  user_id: string | null;
  ma_nv: string;
  ten_nv: string;
  ten_eng: string | null;
  email: string | null;
  ezequote_email: string | null;
  phone: string | null;
  department_code: string | null;
  department: string | null;
  group_code: string | null;
  position_code: string | null;
  office: string | null;
  team_form_fill: string | null;
  office_form_fill: string | null;
  start_date: string | null;
  group_leader: boolean;
  role: string;
  status: boolean;
}

export interface UserInfo {
  id: number;
  username: string;
  full_name: string;
  email: string | null;
  ma_nv: string | null;
  role: string;
  department?: string | null;
  department_code?: string | null;
  group_code?: string | null;
  group_leader?: boolean;
}

export function isAdminOrHr(user: UserInfo): boolean {
  const r = user.role.toLowerCase();
  const dept = (user.department_code ?? "").toLowerCase();
  return r.includes("admin") || r.includes("hr") || dept === "hr";
}

export function isLeaderOrAbove(user: UserInfo): boolean {
  if (isAdminOrHr(user)) return true;
  const r = user.role.toLowerCase();
  return Boolean(user.group_leader) || r.includes("leader") || r.includes("manager");
}

export interface LoginResponse {
  token: string;
  user: UserInfo;
}

export function toNum(val: string | number | null | undefined): number {
  if (val === null || val === undefined) return 0;
  const n = typeof val === "number" ? val : Number(val);
  return Number.isFinite(n) ? n : 0;
}



