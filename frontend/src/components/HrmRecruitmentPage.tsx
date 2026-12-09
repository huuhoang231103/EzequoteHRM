import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  Briefcase,
  Calendar,
  ChevronRight,
  Mail,
  Phone,
  Plus,
  RefreshCw,
  Star,
  Trash2,
  UserPlus,
} from "lucide-react";
import {
  createCandidate,
  createJob,
  deleteCandidate,
  deleteJob,
  fetchCandidates,
  fetchJobs,
  updateCandidate,
  updateJob,
} from "../api/hrmSuite";
import { UnauthorizedError } from "../api/chamcong";
import type { CandidateStage, HrmCandidate, HrmJob } from "../types/hrmSuite";
import { isAdminOrHr, type UserInfo } from "../types/attendance";
import type { Lang } from "../i18n";

interface Props {
  lang: Lang;
  user: UserInfo;
  searchQuery: string;
  onUnauthorized: () => void;
}

const STAGES: { key: CandidateStage; vi: string; en: string; color: string }[] = [
  { key: "New", vi: "Mới", en: "New", color: "bg-[#EEF2FF] text-[#2F5BFF]" },
  { key: "Screening", vi: "Sàng lọc", en: "Screening", color: "bg-[#FFF6D8] text-[#9A6B00]" },
  { key: "Interview", vi: "Phỏng vấn", en: "Interview", color: "bg-[#F3E8FF] text-[#6B21A8]" },
  { key: "Offer", vi: "Offer", en: "Offer", color: "bg-[#E0F2FE] text-[#0369A1]" },
  { key: "Hired", vi: "Nhận việc", en: "Hired", color: "bg-[#E7F9F3] text-[#0E8360]" },
  { key: "Rejected", vi: "Từ chối", en: "Rejected", color: "bg-[#FEE2E2] text-[#B91C1C]" },
];

export const HrmRecruitmentPage: React.FC<Props> = ({
  lang,
  user,
  searchQuery,
  onUnauthorized,
}) => {
  const isEn = lang === "en";
  const canEdit = isAdminOrHr(user);

  const [jobs, setJobs] = useState<HrmJob[]>([]);
  const [candidates, setCandidates] = useState<HrmCandidate[]>([]);
  const [selectedJobId, setSelectedJobId] = useState<number | "all">("all");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [showJobModal, setShowJobModal] = useState(false);
  const [jobForm, setJobForm] = useState({
    title: "",
    department: "",
    office: "",
    employment_type: "FullTime",
    headcount: 1,
    priority: "Medium",
    description: "",
  });

  const [showCandModal, setShowCandModal] = useState(false);
  const [candForm, setCandForm] = useState({
    job_id: 0,
    full_name: "",
    email: "",
    phone: "",
    source: "LinkedIn",
    interview_date: "",
    notes: "",
  });

  const loadAll = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [jList, cList] = await Promise.all([
        fetchJobs(),
        canEdit ? fetchCandidates() : Promise.resolve([] as HrmCandidate[]),
      ]);
      setJobs(jList);
      setCandidates(cList);
      if (jList.length > 0 && candForm.job_id === 0) {
        setCandForm((prev) => ({ ...prev, job_id: jList[0].id }));
      }
    } catch (err) {
      if (err instanceof UnauthorizedError) {
        onUnauthorized();
        return;
      }
      setError(err instanceof Error ? err.message : "Failed to load recruitment data");
    } finally {
      setLoading(false);
    }
  }, [canEdit, onUnauthorized, candForm.job_id]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const filteredCandidates = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return candidates.filter((c) => {
      if (selectedJobId !== "all" && c.job_id !== selectedJobId) return false;
      if (!q) return true;
      return (
        c.full_name.toLowerCase().includes(q) ||
        (c.email ?? "").toLowerCase().includes(q) ||
        (c.phone ?? "").toLowerCase().includes(q) ||
        (c.job_title ?? "").toLowerCase().includes(q)
      );
    });
  }, [candidates, selectedJobId, searchQuery]);

  const handleCreateJob = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await createJob({
        ...jobForm,
        department: jobForm.department || null,
        office: jobForm.office || null,
        description: jobForm.description || null,
      });
      setShowJobModal(false);
      setJobForm({
        title: "",
        department: "",
        office: "",
        employment_type: "FullTime",
        headcount: 1,
        priority: "Medium",
        description: "",
      });
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Error");
    }
  };

  const handleCreateCand = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const jid = candForm.job_id || jobs[0]?.id;
      if (!jid) {
        setError(isEn ? "Please create a job opening first." : "Vui lòng tạo vị trí tuyển dụng trước.");
        return;
      }
      await createCandidate({
        ...candForm,
        job_id: jid,
        email: candForm.email || null,
        phone: candForm.phone || null,
        source: candForm.source || null,
        interview_date: candForm.interview_date || null,
        notes: candForm.notes || null,
      });
      setShowCandModal(false);
      setCandForm({
        job_id: jid,
        full_name: "",
        email: "",
        phone: "",
        source: "LinkedIn",
        interview_date: "",
        notes: "",
      });
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Error");
    }
  };

  const moveStage = async (cand: HrmCandidate, nextStage: CandidateStage) => {
    if (!canEdit) return;
    try {
      await updateCandidate(cand.id, { stage: nextStage });
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Error");
    }
  };

  const setRating = async (cand: HrmCandidate, rating: number) => {
    if (!canEdit) return;
    try {
      await updateCandidate(cand.id, { rating });
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Error");
    }
  };

  return (
    <div className="space-y-4">
      {/* Top Action Bar & Job Openings */}
      <div className="rounded-[18px] border border-[#E4E7F0] bg-white p-4 shadow-xs">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Briefcase className="h-4 w-4 text-[#2F5BFF]" />
            <span className="text-sm font-bold text-[#111528]">
              {isEn ? `Job Openings (${jobs.length})` : `Vị trí tuyển dụng (${jobs.length})`}
            </span>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={loadAll}
              disabled={loading}
              className="inline-flex items-center gap-1.5 rounded-xl border border-[#E4E7F0] px-3 py-1.5 text-xs font-semibold text-[#5A6178] hover:text-[#111528]"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
              {isEn ? "Refresh" : "Làm mới"}
            </button>
            {canEdit && (
              <>
                <button
                  type="button"
                  onClick={() => setShowJobModal(true)}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-[#2F5BFF] bg-[#EEF2FF] px-3 py-1.5 text-xs font-bold text-[#2F5BFF] hover:bg-[#2F5BFF] hover:text-white"
                >
                  <Plus className="h-3.5 w-3.5" />
                  {isEn ? "New Job" : "Thêm vị trí"}
                </button>
                <button
                  type="button"
                  onClick={() => setShowCandModal(true)}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-[#2F5BFF] px-3.5 py-1.5 text-xs font-bold text-white shadow-xs hover:brightness-105"
                >
                  <UserPlus className="h-3.5 w-3.5" />
                  {isEn ? "Add Candidate" : "Thêm ứng viên"}
                </button>
              </>
            )}
          </div>
        </div>

        {/* Job Pills */}
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => setSelectedJobId("all")}
            className={`rounded-xl px-3 py-1.5 text-xs font-semibold transition ${
              selectedJobId === "all"
                ? "bg-[#0B1640] text-white"
                : "bg-[#F5F7FC] text-[#5A6178] hover:text-[#111528]"
            }`}
          >
            {isEn ? "All Positions" : "Tất cả vị trí"} ({candidates.length})
          </button>
          {jobs.map((job) => (
            <div
              key={job.id}
              className={`inline-flex items-center gap-2 rounded-xl border px-3 py-1.5 text-xs transition ${
                selectedJobId === job.id
                  ? "border-[#2F5BFF] bg-[#EEF2FF] font-bold text-[#2F5BFF]"
                  : "border-[#E4E7F0] bg-white text-[#111528] hover:border-[#2F5BFF]/40"
              }`}
            >
              <button
                type="button"
                onClick={() => setSelectedJobId(job.id)}
                className="flex items-center gap-1.5 text-left"
              >
                <span>{job.title}</span>
                <span className="rounded-full bg-black/5 px-1.5 py-0.5 font-mono-tabular text-[10px]">
                  {job.candidate_count}/{job.headcount}
                </span>
              </button>
              {canEdit && (
                <button
                  type="button"
                  onClick={() =>
                    updateJob(job.id, {
                      status: job.status === "Open" ? "Closed" : "Open",
                    }).then(loadAll)
                  }
                  className={`rounded px-1.5 py-0.5 text-[10px] font-bold ${
                    job.status === "Open"
                      ? "bg-[#E7F9F3] text-[#0E8360]"
                      : "bg-[#F1F5F9] text-[#64748B]"
                  }`}
                >
                  {job.status}
                </button>
              )}
              {canEdit && (
                <button
                  type="button"
                  onClick={() => deleteJob(job.id).then(loadAll)}
                  className="text-[#FF5C7A] hover:opacity-75"
                >
                  <Trash2 className="h-3 w-3" />
                </button>
              )}
            </div>
          ))}
        </div>
      </div>

      {error && (
        <div className="rounded-xl border border-[#FF5C7A]/30 bg-[#FF5C7A]/10 px-4 py-2.5 text-xs font-medium text-[#C42B49]">
          {error}
        </div>
      )}

      {/* Kanban Board */}
      {!canEdit ? (
        <div className="rounded-[18px] border border-[#E4E7F0] bg-white p-6 text-center text-xs text-[#5A6178]">
          {isEn
            ? "Candidate pipeline is visible to HR & Admin only. You can view open positions above."
            : "Bảng Kanban ứng viên chỉ dành cho HR & Admin. Bạn có thể xem các vị trí đang tuyển ở phía trên."}
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-6">
          {STAGES.map((st, stIdx) => {
            const items = filteredCandidates.filter((c) => c.stage === st.key);
            const nextStage = STAGES[stIdx + 1]?.key;
            return (
              <div
                key={st.key}
                className="flex flex-col rounded-[18px] border border-[#E4E7F0] bg-[#F8FAFC] p-3"
              >
                <div className="mb-3 flex items-center justify-between">
                  <span className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold ${st.color}`}>
                    {isEn ? st.en : st.vi}
                  </span>
                  <span className="font-mono-tabular text-xs font-bold text-[#5A6178]">
                    {items.length}
                  </span>
                </div>

                <div className="space-y-2.5">
                  {items.map((cand) => (
                    <div
                      key={cand.id}
                      className="rounded-2xl border border-[#E4E7F0] bg-white p-3 shadow-xs transition hover:border-[#2F5BFF]/40"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="truncate text-xs font-bold text-[#111528]">
                            {cand.full_name}
                          </div>
                          {cand.job_title && (
                            <div className="truncate text-[11px] font-medium text-[#2F5BFF]">
                              {cand.job_title}
                            </div>
                          )}
                        </div>
                        <button
                          type="button"
                          onClick={() => deleteCandidate(cand.id).then(loadAll)}
                          className="shrink-0 text-[#94A3B8] hover:text-[#FF5C7A]"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>

                      <div className="mt-2 space-y-1 text-[11px] text-[#5A6178]">
                        {cand.phone && (
                          <div className="flex items-center gap-1.5 truncate">
                            <Phone className="h-3 w-3 shrink-0" />
                            <span>{cand.phone}</span>
                          </div>
                        )}
                        {cand.email && (
                          <div className="flex items-center gap-1.5 truncate">
                            <Mail className="h-3 w-3 shrink-0" />
                            <span className="truncate">{cand.email}</span>
                          </div>
                        )}
                        {cand.interview_date && (
                          <div className="flex items-center gap-1.5 font-medium text-[#6B21A8]">
                            <Calendar className="h-3 w-3 shrink-0" />
                            <span>{cand.interview_date}</span>
                          </div>
                        )}
                      </div>

                      {/* Star Rating + Quick Advance */}
                      <div className="mt-2.5 flex items-center justify-between border-t border-[#F1F5F9] pt-2">
                        <div className="flex items-center gap-0.5">
                          {[1, 2, 3, 4, 5].map((star) => (
                            <button
                              key={star}
                              type="button"
                              onClick={() => setRating(cand, star)}
                              className="p-0.5"
                            >
                              <Star
                                className={`h-3 w-3 ${
                                  star <= cand.rating
                                    ? "fill-[#FFC93C] text-[#FFC93C]"
                                    : "text-[#CBD5E1]"
                                }`}
                              />
                            </button>
                          ))}
                        </div>

                        {nextStage && st.key !== "Hired" && st.key !== "Rejected" && (
                          <button
                            type="button"
                            onClick={() => moveStage(cand, nextStage)}
                            className="inline-flex items-center gap-0.5 rounded-lg bg-[#EEF2FF] px-2 py-0.5 text-[10px] font-bold text-[#2F5BFF] hover:bg-[#2F5BFF] hover:text-white"
                          >
                            <span>{isEn ? STAGES[stIdx + 1].en : STAGES[stIdx + 1].vi}</span>
                            <ChevronRight className="h-3 w-3" />
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Job Modal */}
      {showJobModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#0B1640]/50 p-4">
          <form
            onSubmit={handleCreateJob}
            className="w-full max-w-md space-y-3 rounded-[18px] bg-white p-5 shadow-xl"
          >
            <h3 className="font-kpi text-base font-bold text-[#111528]">
              {isEn ? "Create Job Opening" : "Tạo vị trí tuyển dụng"}
            </h3>
            <div>
              <label className="mb-1 block text-[11px] font-semibold text-[#5A6178]">
                {isEn ? "Job Title *" : "Tên vị trí *"}
              </label>
              <input
                required
                value={jobForm.title}
                onChange={(e) => setJobForm({ ...jobForm, title: e.target.value })}
                className="w-full rounded-xl border border-[#E4E7F0] px-3 py-2 text-xs"
                placeholder="VD: Estimator / Fullstack Developer"
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="mb-1 block text-[11px] font-semibold text-[#5A6178]">Phòng ban</label>
                <input
                  value={jobForm.department}
                  onChange={(e) => setJobForm({ ...jobForm, department: e.target.value })}
                  className="w-full rounded-xl border border-[#E4E7F0] px-3 py-2 text-xs"
                />
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-semibold text-[#5A6178]">Văn phòng</label>
                <input
                  value={jobForm.office}
                  onChange={(e) => setJobForm({ ...jobForm, office: e.target.value })}
                  className="w-full rounded-xl border border-[#E4E7F0] px-3 py-2 text-xs"
                />
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-semibold text-[#5A6178]">Số lượng</label>
                <input
                  type="number"
                  min={1}
                  value={jobForm.headcount}
                  onChange={(e) => setJobForm({ ...jobForm, headcount: Number(e.target.value) || 1 })}
                  className="w-full rounded-xl border border-[#E4E7F0] px-3 py-2 text-xs"
                />
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-semibold text-[#5A6178]">Ưu tiên</label>
                <select
                  value={jobForm.priority}
                  onChange={(e) => setJobForm({ ...jobForm, priority: e.target.value })}
                  className="w-full rounded-xl border border-[#E4E7F0] px-3 py-2 text-xs"
                >
                  <option value="High">High</option>
                  <option value="Medium">Medium</option>
                  <option value="Low">Low</option>
                </select>
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowJobModal(false)}
                className="rounded-xl border border-[#E4E7F0] px-4 py-2 text-xs font-semibold text-[#5A6178]"
              >
                {isEn ? "Cancel" : "Hủy"}
              </button>
              <button
                type="submit"
                className="rounded-xl bg-[#2F5BFF] px-4 py-2 text-xs font-bold text-white"
              >
                {isEn ? "Save Job" : "Lưu vị trí"}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Candidate Modal */}
      {showCandModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#0B1640]/50 p-4">
          <form
            onSubmit={handleCreateCand}
            className="w-full max-w-md space-y-3 rounded-[18px] bg-white p-5 shadow-xl"
          >
            <h3 className="font-kpi text-base font-bold text-[#111528]">
              {isEn ? "Add Candidate" : "Thêm ứng viên mới"}
            </h3>
            <div>
              <label className="mb-1 block text-[11px] font-semibold text-[#5A6178]">Vị trí ứng tuyển *</label>
              <select
                required
                value={candForm.job_id}
                onChange={(e) => setCandForm({ ...candForm, job_id: Number(e.target.value) })}
                className="w-full rounded-xl border border-[#E4E7F0] px-3 py-2 text-xs"
              >
                {jobs.map((j) => (
                  <option key={j.id} value={j.id}>
                    {j.title}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block text-[11px] font-semibold text-[#5A6178]">Họ tên ứng viên *</label>
              <input
                required
                value={candForm.full_name}
                onChange={(e) => setCandForm({ ...candForm, full_name: e.target.value })}
                className="w-full rounded-xl border border-[#E4E7F0] px-3 py-2 text-xs"
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="mb-1 block text-[11px] font-semibold text-[#5A6178]">Email</label>
                <input
                  type="email"
                  value={candForm.email}
                  onChange={(e) => setCandForm({ ...candForm, email: e.target.value })}
                  className="w-full rounded-xl border border-[#E4E7F0] px-3 py-2 text-xs"
                />
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-semibold text-[#5A6178]">Số điện thoại</label>
                <input
                  value={candForm.phone}
                  onChange={(e) => setCandForm({ ...candForm, phone: e.target.value })}
                  className="w-full rounded-xl border border-[#E4E7F0] px-3 py-2 text-xs"
                />
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-semibold text-[#5A6178]">Nguồn</label>
                <input
                  value={candForm.source}
                  onChange={(e) => setCandForm({ ...candForm, source: e.target.value })}
                  className="w-full rounded-xl border border-[#E4E7F0] px-3 py-2 text-xs"
                />
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-semibold text-[#5A6178]">Lịch phỏng vấn</label>
                <input
                  type="date"
                  value={candForm.interview_date}
                  onChange={(e) => setCandForm({ ...candForm, interview_date: e.target.value })}
                  className="w-full rounded-xl border border-[#E4E7F0] px-3 py-2 text-xs"
                />
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowCandModal(false)}
                className="rounded-xl border border-[#E4E7F0] px-4 py-2 text-xs font-semibold text-[#5A6178]"
              >
                {isEn ? "Cancel" : "Hủy"}
              </button>
              <button
                type="submit"
                className="rounded-xl bg-[#2F5BFF] px-4 py-2 text-xs font-bold text-white"
              >
                {isEn ? "Save Candidate" : "Lưu ứng viên"}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
