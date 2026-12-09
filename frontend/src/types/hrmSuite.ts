export interface HrmSuiteOverview {
  contracts_expiring_30d: number;
  contracts_expired: number;
  open_lifecycle_tasks: number;
  open_jobs: number;
  active_candidates: number;
  interview_candidates: number;
  kpi_pending_review: number;
  kpi_avg_score: number | null;
  assigned_assets: number;
  ongoing_trainings: number;
}

export type ContractType = "Probation" | "Fixed1Y" | "Fixed3Y" | "Indefinite" | string;
export type ContractStatus = "Active" | "Expiring" | "Expired" | "Terminated" | string;

export interface HrmContract {
  id: number;
  ma_nv: string;
  contract_no: string;
  contract_type: ContractType;
  start_date: string;
  end_date: string | null;
  job_title: string | null;
  department: string | null;
  work_location: string | null;
  status: ContractStatus;
  notes: string | null;
  created_at: string;
}

export interface CreateContractPayload {
  ma_nv: string;
  contract_no: string;
  contract_type: string;
  start_date: string;
  end_date?: string | null;
  job_title?: string | null;
  department?: string | null;
  work_location?: string | null;
  status?: string;
  notes?: string | null;
}

export interface UpdateContractPayload {
  contract_no?: string;
  contract_type?: string;
  start_date?: string;
  end_date?: string | null;
  job_title?: string | null;
  department?: string | null;
  work_location?: string | null;
  status?: string;
  notes?: string | null;
}

export type LifecycleFlow = "Onboarding" | "Offboarding" | string;
export type LifecycleCategory = "HR" | "IT" | "Admin" | "Manager" | string;

export interface HrmLifecycleTask {
  id: number;
  ma_nv: string;
  flow_type: LifecycleFlow;
  title: string;
  category: LifecycleCategory;
  due_date: string | null;
  assignee: string | null;
  is_done: boolean;
  completed_at: string | null;
  created_at: string;
}

export interface CreateLifecyclePayload {
  ma_nv: string;
  flow_type: string;
  title: string;
  category: string;
  due_date?: string | null;
  assignee?: string | null;
}

export interface UpdateLifecyclePayload {
  title?: string;
  category?: string;
  due_date?: string | null;
  assignee?: string | null;
  is_done?: boolean;
}

export interface HrmJob {
  id: number;
  title: string;
  department: string | null;
  office: string | null;
  employment_type: string;
  headcount: number;
  priority: string;
  status: "Open" | "Paused" | "Closed" | string;
  description: string | null;
  candidate_count: number;
  created_at: string;
}

export interface CreateJobPayload {
  title: string;
  department?: string | null;
  office?: string | null;
  employment_type?: string;
  headcount?: number;
  priority?: string;
  status?: string;
  description?: string | null;
}

export interface UpdateJobPayload {
  title?: string;
  department?: string | null;
  office?: string | null;
  employment_type?: string;
  headcount?: number;
  priority?: string;
  status?: string;
  description?: string | null;
}

export type CandidateStage = "New" | "Screening" | "Interview" | "Offer" | "Hired" | "Rejected" | string;

export interface HrmCandidate {
  id: number;
  job_id: number;
  job_title: string | null;
  full_name: string;
  email: string | null;
  phone: string | null;
  source: string | null;
  stage: CandidateStage;
  rating: number;
  interview_date: string | null;
  notes: string | null;
  hired_ma_nv: string | null;
  created_at: string;
}

export interface CreateCandidatePayload {
  job_id: number;
  full_name: string;
  email?: string | null;
  phone?: string | null;
  source?: string | null;
  stage?: string;
  rating?: number;
  interview_date?: string | null;
  notes?: string | null;
}

export interface UpdateCandidatePayload {
  job_id?: number;
  full_name?: string;
  email?: string | null;
  phone?: string | null;
  source?: string | null;
  stage?: string;
  rating?: number;
  interview_date?: string | null;
  notes?: string | null;
  hired_ma_nv?: string | null;
}

export type KpiStatus = "Draft" | "InReview" | "Approved" | string;

export interface HrmKpiGoal {
  id: number;
  ma_nv: string;
  cycle: string;
  title: string;
  metric_target: string | null;
  weight: number;
  self_score: number | null;
  manager_score: number | null;
  status: KpiStatus;
  self_comment: string | null;
  manager_comment: string | null;
  created_at: string;
}

export interface CreateKpiPayload {
  ma_nv: string;
  cycle: string;
  title: string;
  metric_target?: string | null;
  weight?: number;
  status?: string;
}

export interface UpdateKpiPayload {
  title?: string;
  metric_target?: string | null;
  weight?: number;
  self_score?: number | null;
  manager_score?: number | null;
  status?: string;
  self_comment?: string | null;
  manager_comment?: string | null;
}

export interface HrmAsset {
  id: number;
  asset_code: string;
  name: string;
  category: string;
  serial_no: string | null;
  assigned_ma_nv: string | null;
  assigned_date: string | null;
  condition_status: string;
  notes: string | null;
  created_at: string;
}

export interface CreateAssetPayload {
  asset_code: string;
  name: string;
  category: string;
  serial_no?: string | null;
  assigned_ma_nv?: string | null;
  assigned_date?: string | null;
  condition_status?: string;
  notes?: string | null;
}

export interface UpdateAssetPayload {
  asset_code?: string;
  name?: string;
  category?: string;
  serial_no?: string | null;
  assigned_ma_nv?: string | null;
  assigned_date?: string | null;
  condition_status?: string;
  notes?: string | null;
}

export interface HrmTraining {
  id: number;
  title: string;
  category: string | null;
  trainer: string | null;
  start_date: string | null;
  end_date: string | null;
  status: string;
  participants: string | null;
  notes: string | null;
  created_at: string;
}

export interface CreateTrainingPayload {
  title: string;
  category?: string | null;
  trainer?: string | null;
  start_date?: string | null;
  end_date?: string | null;
  status?: string;
  participants?: string | null;
  notes?: string | null;
}

export interface UpdateTrainingPayload {
  title?: string;
  category?: string | null;
  trainer?: string | null;
  start_date?: string | null;
  end_date?: string | null;
  status?: string;
  participants?: string | null;
  notes?: string | null;
}
