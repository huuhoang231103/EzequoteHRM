import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  Briefcase,
  Check,
  ChevronLeft,
  ChevronRight,
  Eye,
  EyeOff,
  KeyRound,
  Lock,
  Mail,
  Pencil,
  RotateCcw,
  Save,
  ShieldCheck,
  Unlock,
  User,
  X,
} from "lucide-react";
import {
  changeMyPassword,
  fetchAccounts,
  fetchHrmEmployeeDetail,
  fetchMyProfile,
  UnauthorizedError,
  updateAccountStatus,
  updateMyProfile,
  type UpdateMyProfilePayload,
} from "../api/chamcong";
import { type Lang, translations } from "../i18n";
import { EmployeeAvatar } from "./EmployeeAvatar";
import {
  type AccountProfile,
  type HrmEmployeeDetailResponse,
  isAdminOrHr,
  isLeaderOrAbove,
  type UserInfo,
} from "../types/attendance";

interface AccountPageProps {
  lang: Lang;
  user: UserInfo;
  searchQuery: string;
  onUnauthorized: () => void;
}

type StatusFilter = "ALL" | "ACTIVE" | "DISABLED";

function norm(s: string): string {
  return s
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d")
    .replace(/Đ/g, "d")
    .toLowerCase();
}

export const AccountPage: React.FC<AccountPageProps> = ({
  lang,
  user,
  searchQuery,
  onUnauthorized,
}) => {
  const t = translations[lang];
  const isAdmin = isAdminOrHr(user);
  const canManage = isLeaderOrAbove(user);

  const [myProfile, setMyProfile] = useState<AccountProfile | null>(null);
  const [myDetail, setMyDetail] = useState<HrmEmployeeDetailResponse | null>(null);
  const [accounts, setAccounts] = useState<AccountProfile[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [updatingMaNv, setUpdatingMaNv] = useState<string | null>(null);

  const [draft, setDraft] = useState<UpdateMyProfilePayload | null>(null);
  const [editingField, setEditingField] = useState<keyof UpdateMyProfilePayload | null>(null);
  const [savingProfile, setSavingProfile] = useState(false);
  const [savedNotice, setSavedNotice] = useState(false);

  const [pwOpen, setPwOpen] = useState(false);
  const [curPw, setCurPw] = useState("");
  const [newPw, setNewPw] = useState("");
  const [confirmPw, setConfirmPw] = useState("");
  const [showPw, setShowPw] = useState(false);
  const [pwLoading, setPwLoading] = useState(false);
  const [pwError, setPwError] = useState<string | null>(null);
  const [pwSuccess, setPwSuccess] = useState(false);

  const [statusFilter, setStatusFilter] = useState<StatusFilter>("ALL");
  const [page, setPage] = useState(1);
  const pageSize = 50;

  const loadProfiles = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [meRes, detailRes, listRes] = await Promise.all([
        fetchMyProfile().catch(() => null),
        user.ma_nv
          ? fetchHrmEmployeeDetail(user.ma_nv).catch(() => null)
          : Promise.resolve(null),
        canManage ? fetchAccounts() : Promise.resolve([]),
      ]);
      if (meRes) setMyProfile(meRes);
      if (detailRes) setMyDetail(detailRes);
      setDraft(null);
      setEditingField(null);
      setAccounts(listRes);
    } catch (err) {
      if (err instanceof UnauthorizedError) {
        onUnauthorized();
        return;
      }
      setError(err instanceof Error ? err.message : "Failed to load accounts");
    } finally {
      setLoading(false);
    }
  }, [canManage, onUnauthorized, user.ma_nv]);

  useEffect(() => {
    loadProfiles();
  }, [loadProfiles]);

  const handleToggleStatus = async (acc: AccountProfile) => {
    setUpdatingMaNv(acc.ma_nv);
    setError(null);
    try {
      const nextStatus = !acc.status;
      await updateAccountStatus(acc.ma_nv, nextStatus);
      setAccounts((prev) =>
        prev.map((item) =>
          item.ma_nv === acc.ma_nv ? { ...item, status: nextStatus } : item
        )
      );
    } catch (err) {
      if (err instanceof UnauthorizedError) {
        onUnauthorized();
        return;
      }
      setError(err instanceof Error ? err.message : "Update failed");
    } finally {
      setUpdatingMaNv(null);
    }
  };

  const searchedAccounts = useMemo(() => {
    const q = norm(searchQuery.trim());
    if (!q) return accounts;
    return accounts.filter(
      (a) =>
        norm(a.ma_nv).includes(q) ||
        norm(a.ten_nv).includes(q) ||
        norm(a.ten_eng ?? "").includes(q) ||
        norm(a.user_id ?? "").includes(q) ||
        norm(a.email ?? "").includes(q) ||
        norm(a.department ?? "").includes(q) ||
        norm(a.group_code ?? "").includes(q)
    );
  }, [accounts, searchQuery]);

  const counts = useMemo(
    () => ({
      ALL: searchedAccounts.length,
      ACTIVE: searchedAccounts.filter((a) => a.status).length,
      DISABLED: searchedAccounts.filter((a) => !a.status).length,
    }),
    [searchedAccounts]
  );

  const filtered = useMemo(() => {
    if (statusFilter === "ACTIVE") return searchedAccounts.filter((a) => a.status);
    if (statusFilter === "DISABLED")
      return searchedAccounts.filter((a) => !a.status);
    return searchedAccounts;
  }, [searchedAccounts, statusFilter]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const paged = useMemo(() => {
    const start = (safePage - 1) * pageSize;
    return filtered.slice(start, start + pageSize);
  }, [filtered, safePage]);

  useEffect(() => {
    setPage(1);
  }, [statusFilter, searchQuery]);

  const profileDisplay = myProfile ?? {
    account_id: user.id,
    user_id: user.username,
    ma_nv: user.ma_nv ?? "—",
    ten_nv: user.full_name,
    ten_eng: null,
    email: user.email,
    ezequote_email: null,
    phone: null,
    department_code: user.department_code ?? null,
    department: user.department ?? null,
    group_code: user.group_code ?? null,
    position_code: null,
    office: null,
    team_form_fill: null,
    office_form_fill: null,
    start_date: null,
    group_leader: Boolean(user.group_leader),
    role: user.role,
    status: true,
  };

  const baseProfile: UpdateMyProfilePayload = useMemo(
    () => ({
      ten_eng: myDetail?.employee.ten_eng ?? profileDisplay.ten_eng ?? null,
      birth_date: myDetail?.employee.birth_date ?? null,
      gender: myDetail?.employee.gender ?? null,
      hometown: myDetail?.employee.hometown ?? null,
      id_card: myDetail?.employee.id_card ?? null,
      email:
        myDetail?.employee.ezequote_email ||
        myDetail?.employee.email ||
        profileDisplay.ezequote_email ||
        profileDisplay.email ||
        null,
      phone: myDetail?.employee.phone ?? profileDisplay.phone ?? null,
      bank_account: myDetail?.employee.bank_account ?? null,
      tax_code: myDetail?.employee.tax_code ?? null,
      social_insurance_code: myDetail?.employee.social_insurance_code ?? null,
    }),
    [myDetail, profileDisplay]
  );

  const currentProfile = draft ?? baseProfile;
  const hasUnsavedChanges = useMemo(() => {
    if (!draft) return false;
    return (Object.keys(baseProfile) as (keyof UpdateMyProfilePayload)[]).some(
      (k) => (draft[k] ?? null) !== (baseProfile[k] ?? null)
    );
  }, [draft, baseProfile]);

  const startEdit = (field: keyof UpdateMyProfilePayload) => {
    if (!draft) setDraft({ ...baseProfile });
    setEditingField(field);
    setSavedNotice(false);
  };

  const updateDraftField = <K extends keyof UpdateMyProfilePayload>(
    field: K,
    val: UpdateMyProfilePayload[K]
  ) => {
    setDraft((prev) => ({ ...(prev ?? baseProfile), [field]: val }));
  };

  const handleSaveProfile = async () => {
    if (!draft) return;
    setSavingProfile(true);
    setError(null);
    try {
      await updateMyProfile(draft);
      await loadProfiles();
      setSavedNotice(true);
      setTimeout(() => setSavedNotice(false), 2500);
    } catch (err) {
      if (err instanceof UnauthorizedError) {
        onUnauthorized();
        return;
      }
      setError(err instanceof Error ? err.message : "Failed to save profile");
    } finally {
      setSavingProfile(false);
    }
  };

  const handleCancelDraft = () => {
    setDraft(null);
    setEditingField(null);
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setPwError(null);
    if (newPw.trim().length < 6) {
      setPwError(
        lang === "vi"
          ? "Mật khẩu mới phải có ít nhất 6 ký tự"
          : "New password must be at least 6 characters"
      );
      return;
    }
    if (newPw !== confirmPw) {
      setPwError(
        lang === "vi"
          ? "Xác nhận mật khẩu mới không khớp"
          : "New password confirmation does not match"
      );
      return;
    }
    setPwLoading(true);
    try {
      await changeMyPassword({
        current_password: curPw,
        new_password: newPw,
      });
      setPwSuccess(true);
      setCurPw("");
      setNewPw("");
      setConfirmPw("");
      setTimeout(() => {
        setPwOpen(false);
        setPwSuccess(false);
      }, 1500);
    } catch (err) {
      if (err instanceof UnauthorizedError) {
        onUnauthorized();
        return;
      }
      setPwError(err instanceof Error ? err.message : "Failed to change password");
    } finally {
      setPwLoading(false);
    }
  };

  return (
    <div className="space-y-5">
      {error && (
        <div className="rounded-2xl border border-[#FF5C7A]/30 bg-[#FF5C7A]/10 px-4 py-3 text-xs font-medium text-[#C42B49]">
          {error}
        </div>
      )}

      {/* Personal Profile Card (Big Avatar Left + Full Info Right) */}
      <div className="rounded-2xl border border-[#E4E7F0] bg-white p-5 shadow-sm sm:p-6">
        <div className="flex flex-col gap-6 lg:flex-row lg:items-stretch">
          {/* Left: Large Avatar + Identity Badges */}
          <div className="flex shrink-0 flex-col items-center justify-center rounded-2xl border border-[#E4E7F0]/80 bg-[#F8FAFF] p-5 text-center lg:w-64">
            <EmployeeAvatar
              maNv={profileDisplay.ma_nv}
              name={profileDisplay.ten_nv}
              size="2xl"
              variant="brand"
            />
            <div className="mt-3 font-mono-tabular text-xs font-bold text-[#2F5BFF]">
              {profileDisplay.ma_nv}
            </div>
            {profileDisplay.user_id && (
              <div className="text-xs text-[#5A6178]">@{profileDisplay.user_id}</div>
            )}
            <div className="mt-3 flex flex-wrap items-center justify-center gap-1.5">
              <span className="inline-flex items-center gap-1 rounded-full bg-[#EEF2FF] px-2.5 py-1 text-[11px] font-semibold text-[#203EAF]">
                <ShieldCheck className="h-3 w-3 text-[#2F5BFF]" />
                {profileDisplay.role}
              </span>
              <span
                className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-semibold ${
                  profileDisplay.status
                    ? "bg-[#22C997]/15 text-[#128562]"
                    : "bg-[#FF5C7A]/15 text-[#C42B49]"
                }`}
              >
                <span
                  className={`h-1.5 w-1.5 rounded-full ${
                    profileDisplay.status ? "bg-[#22C997]" : "bg-[#FF5C7A]"
                  }`}
                />
                {profileDisplay.status ? t.accActive : t.accDisabled}
              </span>
            </div>
            <button
              type="button"
              onClick={() => {
                setPwError(null);
                setPwSuccess(false);
                setPwOpen(true);
              }}
              className="mt-3 inline-flex items-center gap-1.5 rounded-xl border border-[#E4E7F0] bg-white px-3 py-1.5 text-xs font-semibold text-[#111528] transition hover:border-[#2F5BFF] hover:text-[#2F5BFF]"
            >
              <KeyRound className="h-3.5 w-3.5" />
              {lang === "vi" ? "Đổi mật khẩu" : "Change Password"}
            </button>
          </div>

          {/* Right: Name Header + 3 Info Sections */}
          <div className="flex min-w-0 flex-1 flex-col justify-between">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-2 border-b border-[#E4E7F0] pb-3.5">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="font-kpi text-xl font-bold text-[#111528]">
                    {myDetail?.employee.ten_nv || profileDisplay.ten_nv}
                  </h2>
                  {editingField === "ten_eng" ? (
                    <input
                      autoFocus
                      type="text"
                      value={currentProfile.ten_eng ?? ""}
                      onChange={(e) => updateDraftField("ten_eng", e.target.value)}
                      onBlur={() => setEditingField(null)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" || e.key === "Escape") setEditingField(null);
                      }}
                      className="w-28 rounded-md border border-[#2F5BFF] bg-white px-2 py-0.5 text-xs font-semibold text-[#2F5BFF] outline-none"
                    />
                  ) : (
                    <button
                      type="button"
                      onClick={() => startEdit("ten_eng")}
                      title={lang === "vi" ? "Nhấn để sửa" : "Click to edit"}
                      className="inline-flex items-center gap-1 rounded-md bg-[#EEF2FF] px-2.5 py-0.5 text-xs font-semibold text-[#2F5BFF] transition hover:bg-[#DFE7FF]"
                    >
                      <span>{currentProfile.ten_eng || (lang === "vi" ? "+ Tên Eng" : "+ Eng name")}</span>
                      <Pencil className="h-2.5 w-2.5 opacity-60" />
                    </button>
                  )}
                </div>
                <div className="mt-0.5 text-xs text-[#5A6178]">
                  {myDetail?.employee.department ||
                    profileDisplay.department ||
                    profileDisplay.department_code ||
                    "—"}{" "}
                  · {t.accMyProfile}
                </div>
              </div>

              {/* Top-Right Save / Cancel when edited */}
              <div className="flex items-center gap-2">
                {savedNotice && !hasUnsavedChanges && (
                  <span className="inline-flex items-center gap-1 rounded-full bg-[#22C997]/15 px-3 py-1 text-xs font-semibold text-[#128562]">
                    <Check className="h-3.5 w-3.5" />
                    {lang === "vi" ? "Đã lưu" : "Saved"}
                  </span>
                )}
                {hasUnsavedChanges && (
                  <>
                    <button
                      type="button"
                      disabled={savingProfile}
                      onClick={handleCancelDraft}
                      className="inline-flex items-center gap-1 rounded-full border border-[#E4E7F0] bg-white px-3 py-1.5 text-xs font-semibold text-[#5A6178] transition hover:bg-[#F5F7FC] disabled:opacity-50"
                    >
                      <RotateCcw className="h-3.5 w-3.5" />
                      {lang === "vi" ? "Hủy" : "Cancel"}
                    </button>
                    <button
                      type="button"
                      disabled={savingProfile}
                      onClick={handleSaveProfile}
                      className="inline-flex items-center gap-1.5 rounded-full bg-[#2F5BFF] px-4 py-1.5 text-xs font-semibold text-white shadow-sm transition hover:bg-[#203EAF] disabled:opacity-50"
                    >
                      <Save className="h-3.5 w-3.5" />
                      {savingProfile
                        ? lang === "vi"
                          ? "Đang lưu..."
                          : "Saving..."
                        : "Save"}
                    </button>
                  </>
                )}
              </div>
            </div>

            {/* 3 Full-Info Sections matching Employee Directory */}
            <div className="grid grid-cols-1 gap-3.5 md:grid-cols-3">
              {/* 1. Personal (Click to edit inline) */}
              <div className="space-y-2.5 rounded-xl bg-[#F8FAFF] p-4 text-sm">
                <div className="flex items-center gap-1.5 text-xs font-bold text-[#0B1640] uppercase tracking-wide">
                  <User className="h-4 w-4 text-[#2F5BFF]" />
                  {lang === "vi" ? "Thông tin cá nhân" : "Personal"}
                </div>

                <div>
                  <span className="text-[#5A6178]">
                    {lang === "vi" ? "Ngày sinh: " : "DOB: "}
                  </span>
                  {editingField === "birth_date" ? (
                    <input
                      autoFocus
                      type="date"
                      value={currentProfile.birth_date ?? ""}
                      onChange={(e) =>
                        updateDraftField("birth_date", e.target.value || null)
                      }
                      onBlur={() => setEditingField(null)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" || e.key === "Escape") setEditingField(null);
                      }}
                      className="font-mono-tabular rounded border border-[#2F5BFF] bg-white px-1.5 py-0.5 text-sm font-semibold text-[#111528] outline-none"
                    />
                  ) : (
                    <button
                      type="button"
                      onClick={() => startEdit("birth_date")}
                      className="font-mono-tabular inline-flex items-center gap-1 rounded px-1 font-semibold text-[#111528] hover:bg-[#E4E7F0]/70"
                    >
                      <span>{currentProfile.birth_date || "—"}</span>
                      <Pencil className="h-3 w-3 text-[#9AA0B4]" />
                    </button>
                  )}
                </div>

                <div>
                  <span className="text-[#5A6178]">
                    {lang === "vi" ? "Giới tính: " : "Gender: "}
                  </span>
                  {editingField === "gender" ? (
                    <select
                      autoFocus
                      value={
                        currentProfile.gender === null ||
                        currentProfile.gender === undefined
                          ? ""
                          : currentProfile.gender
                          ? "true"
                          : "false"
                      }
                      onChange={(e) => {
                        const v = e.target.value;
                        updateDraftField(
                          "gender",
                          v === "" ? null : v === "true"
                        );
                      }}
                      onBlur={() => setEditingField(null)}
                      className="rounded border border-[#2F5BFF] bg-white px-1.5 py-0.5 text-sm font-semibold text-[#111528] outline-none"
                    >
                      <option value="">—</option>
                      <option value="true">{lang === "vi" ? "Nam" : "Male"}</option>
                      <option value="false">{lang === "vi" ? "Nữ" : "Female"}</option>
                    </select>
                  ) : (
                    <button
                      type="button"
                      onClick={() => startEdit("gender")}
                      className="inline-flex items-center gap-1 rounded px-1 font-semibold text-[#111528] hover:bg-[#E4E7F0]/70"
                    >
                      <span>
                        {currentProfile.gender === null ||
                        currentProfile.gender === undefined
                          ? "—"
                          : currentProfile.gender
                          ? lang === "vi"
                            ? "Nam"
                            : "Male"
                          : lang === "vi"
                          ? "Nữ"
                          : "Female"}
                      </span>
                      <Pencil className="h-3 w-3 text-[#9AA0B4]" />
                    </button>
                  )}
                </div>

                <div>
                  <span className="text-[#5A6178]">
                    {lang === "vi" ? "Quê quán: " : "Hometown: "}
                  </span>
                  {editingField === "hometown" ? (
                    <input
                      autoFocus
                      type="text"
                      value={currentProfile.hometown ?? ""}
                      onChange={(e) => updateDraftField("hometown", e.target.value)}
                      onBlur={() => setEditingField(null)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" || e.key === "Escape") setEditingField(null);
                      }}
                      className="w-40 rounded border border-[#2F5BFF] bg-white px-1.5 py-0.5 text-sm font-semibold text-[#111528] outline-none"
                    />
                  ) : (
                    <button
                      type="button"
                      onClick={() => startEdit("hometown")}
                      className="inline-flex items-center gap-1 rounded px-1 text-left font-semibold text-[#111528] hover:bg-[#E4E7F0]/70"
                    >
                      <span>{currentProfile.hometown || "—"}</span>
                      <Pencil className="h-3 w-3 text-[#9AA0B4]" />
                    </button>
                  )}
                </div>

                <div>
                  <span className="text-[#5A6178]">CCCD/CMND: </span>
                  {editingField === "id_card" ? (
                    <input
                      autoFocus
                      type="text"
                      value={currentProfile.id_card ?? ""}
                      onChange={(e) => updateDraftField("id_card", e.target.value)}
                      onBlur={() => setEditingField(null)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" || e.key === "Escape") setEditingField(null);
                      }}
                      className="font-mono-tabular w-36 rounded border border-[#2F5BFF] bg-white px-1.5 py-0.5 text-sm font-semibold text-[#111528] outline-none"
                    />
                  ) : (
                    <button
                      type="button"
                      onClick={() => startEdit("id_card")}
                      className="font-mono-tabular inline-flex items-center gap-1 rounded px-1 font-semibold text-[#111528] hover:bg-[#E4E7F0]/70"
                    >
                      <span>{currentProfile.id_card || "—"}</span>
                      <Pencil className="h-3 w-3 text-[#9AA0B4]" />
                    </button>
                  )}
                </div>
              </div>

              {/* 2. Work & Contract (STRICTLY READ-ONLY) */}
              <div className="space-y-2.5 rounded-xl bg-[#F8FAFF] p-4 text-sm">
                <div className="flex items-center justify-between gap-1.5 text-xs font-bold text-[#0B1640] uppercase tracking-wide">
                  <span className="inline-flex items-center gap-1.5">
                    <Briefcase className="h-4 w-4 text-[#2F5BFF]" />
                    {lang === "vi" ? "Công việc & Hợp đồng" : "Work & Contract"}
                  </span>
                  <Lock className="h-3.5 w-3.5 text-[#9AA0B4]" />
                </div>
                <div>
                  <span className="text-[#5A6178]">
                    {lang === "vi" ? "Chức vụ / Nhóm: " : "Position / Group: "}
                  </span>
                  <span className="font-semibold text-[#111528]">
                    {myDetail?.employee.position_code ||
                      profileDisplay.position_code ||
                      "—"}{" "}
                    /{" "}
                    {myDetail?.employee.group_code ||
                      profileDisplay.group_code ||
                      profileDisplay.team_form_fill ||
                      "—"}
                  </span>
                </div>
                <div>
                  <span className="text-[#5A6178]">
                    {lang === "vi" ? "Văn phòng: " : "Office: "}
                  </span>
                  <span className="font-semibold text-[#111528]">
                    {myDetail?.employee.office ||
                      profileDisplay.office_form_fill ||
                      profileDisplay.office ||
                      "—"}
                  </span>
                </div>
                <div>
                  <span className="text-[#5A6178]">
                    {lang === "vi" ? "Ngày vào làm: " : "Start Date: "}
                  </span>
                  <span className="font-mono-tabular font-semibold text-[#111528]">
                    {myDetail?.employee.start_date ||
                      profileDisplay.start_date ||
                      "—"}
                  </span>
                </div>
                <div>
                  <span className="text-[#5A6178]">
                    {lang === "vi" ? "Hợp đồng: " : "Contract: "}
                  </span>
                  <span className="font-semibold text-[#111528]">
                    {myDetail?.employee.contract_date ||
                      (myDetail?.employee.is_signed_contract
                        ? lang === "vi"
                          ? "Đã ký"
                          : "Signed"
                        : "—")}
                  </span>
                </div>
              </div>

              {/* 3. Contact & Payroll (Click to edit inline) */}
              <div className="space-y-2.5 rounded-xl bg-[#F8FAFF] p-4 text-sm">
                <div className="flex items-center gap-1.5 text-xs font-bold text-[#0B1640] uppercase tracking-wide">
                  <Mail className="h-4 w-4 text-[#2F5BFF]" />
                  {lang === "vi" ? "Liên hệ & Tài chính" : "Contact & Payroll"}
                </div>

                <div>
                  <span className="text-[#5A6178]">Email: </span>
                  {editingField === "email" ? (
                    <input
                      autoFocus
                      type="email"
                      value={currentProfile.email ?? ""}
                      onChange={(e) => updateDraftField("email", e.target.value)}
                      onBlur={() => setEditingField(null)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" || e.key === "Escape") setEditingField(null);
                      }}
                      className="w-44 rounded border border-[#2F5BFF] bg-white px-1.5 py-0.5 text-sm font-semibold text-[#111528] outline-none"
                    />
                  ) : (
                    <button
                      type="button"
                      onClick={() => startEdit("email")}
                      className="inline-flex max-w-full items-center gap-1 truncate rounded px-1 font-semibold text-[#111528] hover:bg-[#E4E7F0]/70"
                    >
                      <span className="truncate">{currentProfile.email || "—"}</span>
                      <Pencil className="h-3 w-3 shrink-0 text-[#9AA0B4]" />
                    </button>
                  )}
                </div>

                <div>
                  <span className="text-[#5A6178]">{t.accPhone}: </span>
                  {editingField === "phone" ? (
                    <input
                      autoFocus
                      type="text"
                      value={currentProfile.phone ?? ""}
                      onChange={(e) => updateDraftField("phone", e.target.value)}
                      onBlur={() => setEditingField(null)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" || e.key === "Escape") setEditingField(null);
                      }}
                      className="font-mono-tabular w-36 rounded border border-[#2F5BFF] bg-white px-1.5 py-0.5 text-sm font-semibold text-[#111528] outline-none"
                    />
                  ) : (
                    <button
                      type="button"
                      onClick={() => startEdit("phone")}
                      className="font-mono-tabular inline-flex items-center gap-1 rounded px-1 font-semibold text-[#111528] hover:bg-[#E4E7F0]/70"
                    >
                      <span>{currentProfile.phone || "—"}</span>
                      <Pencil className="h-3 w-3 text-[#9AA0B4]" />
                    </button>
                  )}
                </div>

                <div>
                  <span className="text-[#5A6178]">
                    {lang === "vi" ? "Số TK: " : "Bank Account: "}
                  </span>
                  {editingField === "bank_account" ? (
                    <input
                      autoFocus
                      type="text"
                      value={currentProfile.bank_account ?? ""}
                      onChange={(e) =>
                        updateDraftField("bank_account", e.target.value)
                      }
                      onBlur={() => setEditingField(null)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" || e.key === "Escape") setEditingField(null);
                      }}
                      className="font-mono-tabular w-40 rounded border border-[#2F5BFF] bg-white px-1.5 py-0.5 text-sm font-semibold text-[#111528] outline-none"
                    />
                  ) : (
                    <button
                      type="button"
                      onClick={() => startEdit("bank_account")}
                      className="font-mono-tabular inline-flex items-center gap-1 rounded px-1 font-semibold text-[#111528] hover:bg-[#E4E7F0]/70"
                    >
                      <span>{currentProfile.bank_account || "—"}</span>
                      <Pencil className="h-3 w-3 text-[#9AA0B4]" />
                    </button>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-1">
                  <span className="text-[#5A6178]">MST / BHXH: </span>
                  {editingField === "tax_code" ? (
                    <input
                      autoFocus
                      type="text"
                      value={currentProfile.tax_code ?? ""}
                      onChange={(e) => updateDraftField("tax_code", e.target.value)}
                      onBlur={() => setEditingField(null)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" || e.key === "Escape") setEditingField(null);
                      }}
                      className="font-mono-tabular w-28 rounded border border-[#2F5BFF] bg-white px-1.5 py-0.5 text-sm font-semibold text-[#111528] outline-none"
                    />
                  ) : (
                    <button
                      type="button"
                      onClick={() => startEdit("tax_code")}
                      className="font-mono-tabular inline-flex items-center gap-1 rounded px-1 font-semibold text-[#111528] hover:bg-[#E4E7F0]/70"
                    >
                      <span>{currentProfile.tax_code || "—"}</span>
                    </button>
                  )}
                  <span className="text-[#5A6178]">/</span>
                  {editingField === "social_insurance_code" ? (
                    <input
                      autoFocus
                      type="text"
                      value={currentProfile.social_insurance_code ?? ""}
                      onChange={(e) =>
                        updateDraftField("social_insurance_code", e.target.value)
                      }
                      onBlur={() => setEditingField(null)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" || e.key === "Escape") setEditingField(null);
                      }}
                      className="font-mono-tabular w-28 rounded border border-[#2F5BFF] bg-white px-1.5 py-0.5 text-sm font-semibold text-[#111528] outline-none"
                    />
                  ) : (
                    <button
                      type="button"
                      onClick={() => startEdit("social_insurance_code")}
                      className="font-mono-tabular inline-flex items-center gap-1 rounded px-1 font-semibold text-[#111528] hover:bg-[#E4E7F0]/70"
                    >
                      <span>{currentProfile.social_insurance_code || "—"}</span>
                      <Pencil className="h-3 w-3 text-[#9AA0B4]" />
                    </button>
                  )}
                </div>
              </div>
            </div>

            {myDetail && myDetail.periods.length > 0 && (
              <div className="mt-3.5 flex flex-wrap gap-2 border-t border-[#E4E7F0] pt-3">
                {myDetail.periods.map((p, idx) => (
                  <span
                    key={`${p.kind}-${idx}`}
                    className="inline-flex items-center gap-1.5 rounded-full border border-[#E4E7F0] bg-[#F8FAFF] px-3 py-1 text-xs"
                  >
                    <span className="font-bold uppercase text-[#2F5BFF]">
                      {p.kind}
                    </span>
                    <span className="font-mono-tabular text-[#5A6178]">
                      {p.from_date || "?"} → {p.to_date || "?"}
                    </span>
                  </span>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Account Management Section (Admin/HR = All, Leader = Team only, Employee = Hidden) */}
      {canManage && (
        <div className="rounded-2xl border border-[#E4E7F0] bg-white p-5 shadow-sm">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <h2 className="font-kpi text-lg font-bold text-[#111528]">
              {isAdmin ? t.accAdminTitle : t.accLeaderTitle}
            </h2>

            <div className="flex flex-wrap items-center gap-1.5">
              {(
                [
                  ["ALL", t.tableAll, counts.ALL],
                  ["ACTIVE", t.accActive, counts.ACTIVE],
                  ["DISABLED", t.accDisabled, counts.DISABLED],
                ] as [StatusFilter, string, number][]
              ).map(([id, label, count]) => {
                const active = statusFilter === id;
                return (
                  <button
                    key={id}
                    type="button"
                    onClick={() => setStatusFilter(id)}
                    className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-semibold transition ${
                      active
                        ? "bg-[#0B1640] text-white"
                        : "bg-[#F5F7FC] text-[#5A6178] hover:bg-[#EEF2FF] hover:text-[#2F5BFF]"
                    }`}
                  >
                    <span>{label}</span>
                    <span
                      className={`font-mono-tabular rounded-full px-1.5 py-0.2 text-[10px] ${
                        active
                          ? "bg-white/20 text-white"
                          : "bg-white text-[#5A6178]"
                      }`}
                    >
                      {count}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {loading ? (
            <div className="py-12 text-center text-sm text-[#9AA0B4]">...</div>
          ) : (
            <>
              {/* Mobile Cards */}
              <div className="space-y-3 md:hidden">
                {paged.length === 0 ? (
                  <div className="rounded-xl bg-[#F5F7FC] py-10 text-center text-xs text-[#9AA0B4]">
                    {t.accEmpty}
                  </div>
                ) : (
                  paged.map((acc) => {
                    const isSelf =
                      user.ma_nv?.toUpperCase() === acc.ma_nv.toUpperCase();
                    return (
                      <div
                        key={acc.ma_nv}
                        className="rounded-xl border border-[#E4E7F0] bg-[#F5F7FC]/60 p-3.5"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <div className="truncate text-sm font-semibold text-[#111528]">
                              {acc.ten_nv}
                              {acc.ten_eng && (
                                <span className="ml-1.5 text-xs font-medium text-[#2F5BFF]">
                                  ({acc.ten_eng})
                                </span>
                              )}
                            </div>
                            <div className="font-mono-tabular text-xs text-[#5A6178]">
                              {acc.ma_nv} ·{" "}
                              {acc.user_id ? `@${acc.user_id}` : t.accNoAccount}
                            </div>
                          </div>
                          <span
                            className={`shrink-0 rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                              acc.status
                                ? "bg-[#22C997]/15 text-[#128562]"
                                : "bg-[#FF5C7A]/15 text-[#C42B49]"
                            }`}
                          >
                            {acc.status ? t.accActive : t.accDisabled}
                          </span>
                        </div>

                        <div className="mt-2.5 flex items-center justify-between border-t border-[#E4E7F0] pt-2.5 text-xs text-[#5A6178]">
                          <span>
                            {acc.role} · {acc.group_code || acc.department_code || "—"}
                          </span>
                          {!isSelf && acc.account_id !== null && (
                            <button
                              type="button"
                              disabled={updatingMaNv === acc.ma_nv}
                              onClick={() => handleToggleStatus(acc)}
                              className="inline-flex items-center gap-1 rounded-lg border border-[#E4E7F0] bg-white px-2.5 py-1 text-xs font-semibold text-[#111528] hover:border-[#2F5BFF]"
                            >
                              {acc.status ? (
                                <>
                                  <Lock className="h-3 w-3 text-[#C42B49]" />
                                  {t.accActionLock}
                                </>
                              ) : (
                                <>
                                  <Unlock className="h-3 w-3 text-[#128562]" />
                                  {t.accActionUnlock}
                                </>
                              )}
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })
                )}
              </div>

              {/* Desktop Table */}
              <div className="hidden overflow-x-auto md:block">
                <table className="w-full border-collapse text-left text-sm">
                  <thead>
                    <tr className="border-b border-[#E4E7F0] font-mono-tabular text-[11px] font-semibold tracking-[0.08em] text-[#5A6178] uppercase">
                      <th className="py-3 pr-4">{t.colEmployee}</th>
                      <th className="py-3 px-3">UserID</th>
                      <th className="py-3 px-3">{t.accDept} / {t.accGroup}</th>
                      <th className="py-3 px-3">Email</th>
                      <th className="py-3 px-3">{t.accRole}</th>
                      <th className="py-3 px-3">{t.colStatus}</th>
                      <th className="py-3 pl-3 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E4E7F0]">
                    {paged.length === 0 ? (
                      <tr>
                        <td
                          colSpan={7}
                          className="py-12 text-center text-sm text-[#9AA0B4]"
                        >
                          {t.accEmpty}
                        </td>
                      </tr>
                    ) : (
                      paged.map((acc) => {
                        const isSelf =
                          user.ma_nv?.toUpperCase() === acc.ma_nv.toUpperCase();
                        return (
                          <tr
                            key={acc.ma_nv}
                            className="transition-colors hover:bg-[#F5F7FC]/75"
                          >
                            <td className="py-3 pr-4">
                              <div className="flex items-center gap-2.5">
                                <EmployeeAvatar
                                  maNv={acc.ma_nv}
                                  name={acc.ten_nv}
                                  size="sm"
                                  variant="soft"
                                />
                                <div>
                                  <div className="font-semibold text-[#111528]">
                                    {acc.ten_nv}
                                    {acc.ten_eng && (
                                      <span className="ml-1.5 rounded-md bg-[#EEF2FF] px-1.5 py-0.5 text-[11px] font-semibold text-[#2F5BFF]">
                                        {acc.ten_eng}
                                      </span>
                                    )}
                                  </div>
                                  <div className="font-mono-tabular text-xs font-medium text-[#2F5BFF]">
                                    {acc.ma_nv}
                                  </div>
                                </div>
                              </div>
                            </td>

                            <td className="font-mono-tabular py-3 px-3 text-xs text-[#111528]">
                              {acc.user_id || (
                                <span className="text-[#9AA0B4]">
                                  {t.accNoAccount}
                                </span>
                              )}
                            </td>

                            <td className="py-3 px-3 text-xs text-[#5A6178]">
                              <div className="font-medium text-[#111528]">
                                {acc.department || acc.department_code || "—"}
                              </div>
                              {acc.group_code && (
                                <div className="text-[11px] text-[#9AA0B4]">
                                  {acc.group_code}
                                </div>
                              )}
                            </td>

                            <td className="py-3 px-3 text-xs text-[#5A6178]">
                              {acc.ezequote_email || acc.email || "—"}
                            </td>

                            <td className="py-3 px-3">
                              <span className="rounded-full bg-[#EEF2FF] px-2.5 py-0.5 text-xs font-semibold text-[#203EAF]">
                                {acc.role}
                              </span>
                            </td>

                            <td className="py-3 px-3">
                              <span
                                className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                                  acc.status
                                    ? "bg-[#22C997]/15 text-[#128562]"
                                    : "bg-[#FF5C7A]/15 text-[#C42B49]"
                                }`}
                              >
                                <span
                                  className={`h-1.5 w-1.5 rounded-full ${
                                    acc.status ? "bg-[#22C997]" : "bg-[#FF5C7A]"
                                  }`}
                                />
                                {acc.status ? t.accActive : t.accDisabled}
                              </span>
                            </td>

                            <td className="py-3 pl-3 text-right">
                              {!isSelf && acc.account_id !== null ? (
                                <button
                                  type="button"
                                  disabled={updatingMaNv === acc.ma_nv}
                                  onClick={() => handleToggleStatus(acc)}
                                  className="inline-flex items-center gap-1 rounded-xl border border-[#E4E7F0] bg-white px-2.5 py-1 text-xs font-semibold text-[#111528] transition hover:border-[#2F5BFF] disabled:opacity-50"
                                >
                                  {acc.status ? (
                                    <>
                                      <Lock className="h-3.5 w-3.5 text-[#C42B49]" />
                                      {t.accActionLock}
                                    </>
                                  ) : (
                                    <>
                                      <Unlock className="h-3.5 w-3.5 text-[#128562]" />
                                      {t.accActionUnlock}
                                    </>
                                  )}
                                </button>
                              ) : (
                                <span className="text-xs text-[#9AA0B4]">—</span>
                              )}
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>

              {filtered.length > pageSize && (
                <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-[#E4E7F0] pt-3 text-xs text-[#5A6178]">
                  <span className="font-mono-tabular">
                    {(safePage - 1) * pageSize + 1}–
                    {Math.min(safePage * pageSize, filtered.length)} /{" "}
                    {filtered.length}
                  </span>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      disabled={safePage <= 1}
                      onClick={() => setPage((p) => Math.max(1, p - 1))}
                      className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-[#E4E7F0] bg-white text-[#111528] hover:border-[#2F5BFF] disabled:opacity-40"
                    >
                      <ChevronLeft className="h-4 w-4" />
                    </button>
                    <span className="font-mono-tabular px-2 font-semibold text-[#111528]">
                      {safePage} / {totalPages}
                    </span>
                    <button
                      type="button"
                      disabled={safePage >= totalPages}
                      onClick={() =>
                        setPage((p) => Math.min(totalPages, p + 1))
                      }
                      className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-[#E4E7F0] bg-white text-[#111528] hover:border-[#2F5BFF] disabled:opacity-40"
                    >
                      <ChevronRight className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      )}

      {/* Change Password Modal */}
      {pwOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#0B1640]/50 p-4 backdrop-blur-xs"
          onClick={() => !pwLoading && setPwOpen(false)}
        >
          <form
            onSubmit={handleChangePassword}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md space-y-4 rounded-2xl border border-[#E4E7F0] bg-white p-6 shadow-2xl"
          >
            <div className="flex items-center justify-between border-b border-[#E4E7F0] pb-3">
              <div className="flex items-center gap-2">
                <KeyRound className="h-5 w-5 text-[#2F5BFF]" />
                <h3 className="font-kpi text-base font-bold text-[#111528]">
                  {lang === "vi" ? "Đổi mật khẩu" : "Change Password"}
                </h3>
              </div>
              <button
                type="button"
                disabled={pwLoading}
                onClick={() => setPwOpen(false)}
                className="rounded-lg p-1 text-[#5A6178] hover:bg-[#F5F7FC]"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {pwError && (
              <div className="rounded-xl border border-[#FF5C7A]/30 bg-[#FF5C7A]/10 px-3 py-2 text-xs font-medium text-[#C42B49]">
                {pwError}
              </div>
            )}

            {pwSuccess && (
              <div className="rounded-xl border border-[#22C997]/30 bg-[#22C997]/10 px-3 py-2 text-xs font-semibold text-[#128562]">
                {lang === "vi"
                  ? "Đổi mật khẩu thành công!"
                  : "Password changed successfully!"}
              </div>
            )}

            <div className="space-y-3 text-xs">
              <div>
                <label className="mb-1 block font-semibold text-[#5A6178]">
                  {lang === "vi" ? "Mật khẩu hiện tại" : "Current Password"}
                </label>
                <div className="relative">
                  <input
                    type={showPw ? "text" : "password"}
                    required
                    value={curPw}
                    onChange={(e) => setCurPw(e.target.value)}
                    className="w-full rounded-xl border border-[#E4E7F0] bg-[#F5F7FC] px-3 py-2 pr-9 text-sm text-[#111528] outline-none focus:border-[#2F5BFF]"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPw((s) => !s)}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#9AA0B4] hover:text-[#111528]"
                  >
                    {showPw ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </div>

              <div>
                <label className="mb-1 block font-semibold text-[#5A6178]">
                  {lang === "vi" ? "Mật khẩu mới (tối thiểu 6 ký tự)" : "New Password (min 6 chars)"}
                </label>
                <input
                  type={showPw ? "text" : "password"}
                  required
                  value={newPw}
                  onChange={(e) => setNewPw(e.target.value)}
                  className="w-full rounded-xl border border-[#E4E7F0] bg-[#F5F7FC] px-3 py-2 text-sm text-[#111528] outline-none focus:border-[#2F5BFF]"
                />
              </div>

              <div>
                <label className="mb-1 block font-semibold text-[#5A6178]">
                  {lang === "vi" ? "Xác nhận mật khẩu mới" : "Confirm New Password"}
                </label>
                <input
                  type={showPw ? "text" : "password"}
                  required
                  value={confirmPw}
                  onChange={(e) => setConfirmPw(e.target.value)}
                  className="w-full rounded-xl border border-[#E4E7F0] bg-[#F5F7FC] px-3 py-2 text-sm text-[#111528] outline-none focus:border-[#2F5BFF]"
                />
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                disabled={pwLoading}
                onClick={() => setPwOpen(false)}
                className="rounded-xl border border-[#E4E7F0] bg-white px-4 py-2 text-xs font-semibold text-[#5A6178] hover:bg-[#F5F7FC]"
              >
                {lang === "vi" ? "Hủy" : "Cancel"}
              </button>
              <button
                type="submit"
                disabled={pwLoading}
                className="rounded-xl bg-[#2F5BFF] px-4 py-2 text-xs font-semibold text-white hover:bg-[#203EAF] disabled:opacity-50"
              >
                {pwLoading
                  ? lang === "vi"
                    ? "Đang lưu..."
                    : "Saving..."
                  : lang === "vi"
                  ? "Cập nhật mật khẩu"
                  : "Update Password"}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
