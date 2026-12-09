import type {
  AccountProfile,
  ChamCongRow,
  FormFillRecord,
  HealthResponse,
  HrmEmployeeDetailResponse,
  HrmEmployeeRecord,
  HrmHolidayRecord,
  HrmMonthlyResponse,
  HrmOvertimeRecord,
  HrmTimesheetResponse,
  LoginResponse,
  SyncResult,
  UserInfo,
} from "../types/attendance";

const API_BASE = "/api";
const TOKEN_KEY = "hrm_auth_token";
const USER_KEY = "hrm_auth_user";

export class UnauthorizedError extends Error {
  constructor() {
    super("Phiên đăng nhập đã hết hạn, vui lòng đăng nhập lại.");
  }
}

export function getStoredToken(): string | null {
  return localStorage.getItem(TOKEN_KEY);
}

export function getStoredUser(): UserInfo | null {
  const raw = localStorage.getItem(USER_KEY);
  if (!raw) return null;
  try {
    return JSON.parse(raw) as UserInfo;
  } catch {
    return null;
  }
}

export function setStoredAuth(data: LoginResponse): void {
  localStorage.setItem(TOKEN_KEY, data.token);
  localStorage.setItem(USER_KEY, JSON.stringify(data.user));
}

export function clearStoredAuth(): void {
  localStorage.removeItem(TOKEN_KEY);
  localStorage.removeItem(USER_KEY);
}

function authHeaders(): Record<string, string> {
  const token = getStoredToken();
  return token ? { Authorization: `Bearer ${token}` } : {};
}

export class LoginApiError extends Error {
  code?: string;
  constructor(message: string, code?: string) {
    super(message);
    this.code = code;
  }
}

export async function loginApi(
  username: string,
  password: string
): Promise<LoginResponse> {
  const res = await fetch(`${API_BASE}/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ username, password }),
  });

  if (!res.ok) {
    const errBody = await res.json().catch(() => null);
    throw new LoginApiError(
      errBody?.error || `Login failed (HTTP ${res.status})`,
      errBody?.code
    );
  }
  const data = (await res.json()) as LoginResponse;
  setStoredAuth(data);
  return data;
}

export async function fetchHealth(): Promise<HealthResponse> {
  const res = await fetch(`${API_BASE}/health`);
  if (!res.ok) {
    throw new Error(`Health check failed: HTTP ${res.status}`);
  }
  return res.json();
}

export async function fetchChamCong(params: {
  from_date?: string;
  to_date?: string;
  ma_nv?: string;
}): Promise<ChamCongRow[]> {
  const qs = new URLSearchParams();
  if (params.from_date && params.from_date.trim()) {
    qs.set("from_date", params.from_date.trim());
  }
  if (params.to_date && params.to_date.trim()) {
    qs.set("to_date", params.to_date.trim());
  }
  if (params.ma_nv && params.ma_nv.trim()) {
    qs.set("ma_nv", params.ma_nv.trim());
  }

  const queryStr = qs.toString();
  const res = await fetch(`${API_BASE}/chamcong${queryStr ? `?${queryStr}` : ""}`, {
    headers: authHeaders(),
  });
  if (res.status === 401) {
    clearStoredAuth();
    throw new UnauthorizedError();
  }
  if (!res.ok) {
    throw new Error(`Không tải được dữ liệu (HTTP ${res.status})`);
  }
  const body = (await res.json()) as { data: ChamCongRow[] };
  return body.data ?? [];
}

export async function fetchForms(params: {
  from_date?: string;
  to_date?: string;
  ma_nv?: string;
}): Promise<FormFillRecord[]> {
  const qs = new URLSearchParams();
  if (params.from_date && params.from_date.trim()) {
    qs.set("from_date", params.from_date.trim());
  }
  if (params.to_date && params.to_date.trim()) {
    qs.set("to_date", params.to_date.trim());
  }
  if (params.ma_nv && params.ma_nv.trim()) {
    qs.set("ma_nv", params.ma_nv.trim());
  }

  const queryStr = qs.toString();
  const res = await fetch(`${API_BASE}/forms${queryStr ? `?${queryStr}` : ""}`, {
    headers: authHeaders(),
  });
  if (res.status === 401) {
    clearStoredAuth();
    throw new UnauthorizedError();
  }
  if (!res.ok) {
    throw new Error(`Không tải được danh sách đơn từ (HTTP ${res.status})`);
  }
  const body = (await res.json()) as { data: FormFillRecord[] };
  return body.data ?? [];
}

export async function fetchMyProfile(): Promise<AccountProfile> {
  const res = await fetch(`${API_BASE}/accounts/me`, {
    headers: authHeaders(),
  });
  if (res.status === 401) {
    clearStoredAuth();
    throw new UnauthorizedError();
  }
  if (!res.ok) {
    throw new Error(`Không tải được thông tin cá nhân (HTTP ${res.status})`);
  }
  const body = (await res.json()) as { profile: AccountProfile };
  return body.profile;
}

export async function fetchAccounts(): Promise<AccountProfile[]> {
  const res = await fetch(`${API_BASE}/accounts`, {
    headers: authHeaders(),
  });
  if (res.status === 401) {
    clearStoredAuth();
    throw new UnauthorizedError();
  }
  if (!res.ok) {
    throw new Error(`Không tải được danh sách tài khoản (HTTP ${res.status})`);
  }
  const body = (await res.json()) as { data: AccountProfile[] };
  return body.data ?? [];
}

export async function updateAccountStatus(
  maNv: string,
  status: boolean
): Promise<void> {
  const res = await fetch(
    `${API_BASE}/accounts/${encodeURIComponent(maNv)}`,
    {
      method: "PATCH",
      headers: {
        "Content-Type": "application/json",
        ...authHeaders(),
      },
      body: JSON.stringify({ status }),
    }
  );
  if (res.status === 401) {
    clearStoredAuth();
    throw new UnauthorizedError();
  }
  if (!res.ok) {
    const errBody = await res.json().catch(() => null);
    throw new Error(
      errBody?.error || `Không cập nhật được trạng thái (HTTP ${res.status})`
    );
  }
}

export interface UpdateMyProfilePayload {
  ten_eng?: string | null;
  birth_date?: string | null;
  gender?: boolean | null;
  hometown?: string | null;
  id_card?: string | null;
  email?: string | null;
  phone?: string | null;
  bank_account?: string | null;
  tax_code?: string | null;
  social_insurance_code?: string | null;
}

export async function updateMyProfile(
  payload: UpdateMyProfilePayload
): Promise<void> {
  const res = await fetch(`${API_BASE}/accounts/me/profile`, {
    method: "PATCH",
    headers: {
      "Content-Type": "application/json",
      ...authHeaders(),
    },
    body: JSON.stringify(payload),
  });
  if (res.status === 401) {
    clearStoredAuth();
    throw new UnauthorizedError();
  }
  if (!res.ok) {
    const errBody = await res.json().catch(() => null);
    throw new Error(errBody?.error || `Save failed (HTTP ${res.status})`);
  }
}

export async function changeMyPassword(payload: {
  current_password: string;
  new_password: string;
}): Promise<void> {
  const res = await fetch(`${API_BASE}/accounts/me/password`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...authHeaders(),
    },
    body: JSON.stringify(payload),
  });
  if (res.status === 401) {
    clearStoredAuth();
    throw new UnauthorizedError();
  }
  if (!res.ok) {
    const errBody = await res.json().catch(() => null);
    throw new Error(
      errBody?.error || `Failed to change password (HTTP ${res.status})`
    );
  }
}

export async function triggerSync(params: {
  from_date: string;
  to_date: string;
  ma_nv?: string;
}): Promise<SyncResult> {
  const res = await fetch(`${API_BASE}/chamcong/sync`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...authHeaders(),
    },
    body: JSON.stringify({
      from_date: params.from_date,
      to_date: params.to_date,
      ma_nv: params.ma_nv?.trim() || null,
    }),
  });
  if (res.status === 401) {
    clearStoredAuth();
    throw new UnauthorizedError();
  }
  if (!res.ok) {
    const errBody = await res.json().catch(() => null);
    throw new Error(errBody?.error || `Đồng bộ thất bại (HTTP ${res.status})`);
  }
  return res.json();
}

export async function fetchHrmEmployees(maNv?: string): Promise<HrmEmployeeRecord[]> {
  const qs = maNv?.trim() ? `?ma_nv=${encodeURIComponent(maNv.trim())}` : "";
  const res = await fetch(`${API_BASE}/hrm/employees${qs}`, {
    headers: { ...authHeaders() },
  });
  if (res.status === 401) {
    clearStoredAuth();
    throw new UnauthorizedError();
  }
  if (!res.ok) {
    throw new Error(`Failed to load HRM employees (HTTP ${res.status})`);
  }
  return res.json();
}

export async function fetchHrmEmployeeDetail(
  maNv: string
): Promise<HrmEmployeeDetailResponse> {
  const res = await fetch(
    `${API_BASE}/hrm/employees/${encodeURIComponent(maNv)}`,
    {
      headers: { ...authHeaders() },
    }
  );
  if (res.status === 401) {
    clearStoredAuth();
    throw new UnauthorizedError();
  }
  if (!res.ok) {
    const errBody = await res.json().catch(() => null);
    throw new Error(
      errBody?.error || `Failed to load employee detail (HTTP ${res.status})`
    );
  }
  return res.json();
}

export async function fetchHrmMonthly(params: {
  year: number;
  month: number;
  ma_nv?: string;
}): Promise<HrmMonthlyResponse> {
  const search = new URLSearchParams({
    year: String(params.year),
    month: String(params.month),
  });
  if (params.ma_nv?.trim()) search.set("ma_nv", params.ma_nv.trim());
  const res = await fetch(`${API_BASE}/hrm/monthly?${search.toString()}`, {
    headers: { ...authHeaders() },
  });
  if (res.status === 401) {
    clearStoredAuth();
    throw new UnauthorizedError();
  }
  if (!res.ok) {
    throw new Error(`Failed to load monthly data (HTTP ${res.status})`);
  }
  return res.json();
}

export async function fetchHrmOvertime(params: {
  year: number;
  month: number;
  ma_nv?: string;
}): Promise<HrmOvertimeRecord[]> {
  const search = new URLSearchParams({
    year: String(params.year),
    month: String(params.month),
  });
  if (params.ma_nv?.trim()) search.set("ma_nv", params.ma_nv.trim());
  const res = await fetch(`${API_BASE}/hrm/overtime?${search.toString()}`, {
    headers: { ...authHeaders() },
  });
  if (res.status === 401) {
    clearStoredAuth();
    throw new UnauthorizedError();
  }
  if (!res.ok) {
    throw new Error(`Failed to load overtime data (HTTP ${res.status})`);
  }
  return res.json();
}

export async function fetchHrmTimesheet(params: {
  year: number;
  month: number;
  ma_nv?: string;
}): Promise<HrmTimesheetResponse> {
  const search = new URLSearchParams({
    year: String(params.year),
    month: String(params.month),
  });
  if (params.ma_nv?.trim()) search.set("ma_nv", params.ma_nv.trim());
  const res = await fetch(`${API_BASE}/hrm/timesheet?${search.toString()}`, {
    headers: { ...authHeaders() },
  });
  if (res.status === 401) {
    clearStoredAuth();
    throw new UnauthorizedError();
  }
  if (!res.ok) {
    throw new Error(`Failed to load timesheet data (HTTP ${res.status})`);
  }
  return res.json();
}

export async function fetchHrmHolidays(year: number): Promise<HrmHolidayRecord[]> {
  const res = await fetch(`${API_BASE}/hrm/holidays?year=${year}`, {
    headers: { ...authHeaders() },
  });
  if (res.status === 401) {
    clearStoredAuth();
    throw new UnauthorizedError();
  }
  if (!res.ok) {
    throw new Error(`Failed to load holidays (HTTP ${res.status})`);
  }
  return res.json();
}

export async function upsertHrmHoliday(payload: {
  holiday_date: string;
  name: string;
  is_paid: boolean;
  note?: string | null;
}): Promise<void> {
  const res = await fetch(`${API_BASE}/hrm/holidays`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...authHeaders(),
    },
    body: JSON.stringify(payload),
  });
  if (res.status === 401) {
    clearStoredAuth();
    throw new UnauthorizedError();
  }
  if (!res.ok) {
    const errBody = await res.json().catch(() => null);
    throw new Error(errBody?.error || `Failed to save holiday (HTTP ${res.status})`);
  }
}

export async function deleteHrmHoliday(id: number): Promise<void> {
  const res = await fetch(`${API_BASE}/hrm/holidays/${id}`, {
    method: "DELETE",
    headers: { ...authHeaders() },
  });
  if (res.status === 401) {
    clearStoredAuth();
    throw new UnauthorizedError();
  }
  if (!res.ok) {
    const errBody = await res.json().catch(() => null);
    throw new Error(errBody?.error || `Failed to delete holiday (HTTP ${res.status})`);
  }
}
