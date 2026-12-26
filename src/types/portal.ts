export type RoleCode =
  | 'president'
  | 'vp'
  | 'pm'
  | 'sg'
  | 'finance'
  | 'education'
  | 'health'
  | 'sports'
  | 'info'
  | 'defense'
  | 'legal'
  | 'social'
  | 'gender'
  | 'parliament'
  | 'student';

export type WorkflowStage =
  | 'Draft'
  | 'Submitted'
  | 'Received'
  | 'In Progress'
  | 'Under Review'
  | 'Approved'
  | 'Rejected'
  | 'Completed';

export interface SessionRole {
  auth_user_id: string;
  role_code: RoleCode;
  ministry_code: string | null;
  student_reg: string | null;
  must_change_password: boolean;
}

export interface MinistryProfile {
  code: string;
  name_sw: string;
  name_en: string;
  officer: string;
  phone: string;
  reg: string;
  dp_path: string;
  sig_path: string;
  auth_user_id: string | null;
}

export interface CaseRecord {
  id: string;
  ministry: string;
  reg: string;
  student_name: string;
  category: string;
  title: string;
  description: string;
  is_conf: boolean;
  workflow_stage: WorkflowStage;
  student_response: string;
  student_feedback: string;
  doc_path: string;
  doc_hash: string;
  created_label: string;
}

export interface DocRecord {
  ref: string;
  owner: string;
  folder: string;
  category: string;
  title: string;
  file_name: string;
  storage_path: string;
  mime_type: string;
  file_size: number;
  version: number;
  approval_status: 'Pending' | 'Approved' | 'Rejected';
  sha256_hash: string;
  created_label: string;
}

export interface TransferRecord {
  id: string;
  from_code: string;
  to_code: string;
  doc_ref: string | null;
  note: string;
  workflow_stage: WorkflowStage;
  due_date: string;
  ack_at: string;
  created_label: string;
}

export interface FinanceTx {
  id: string;
  tx_type: 'income' | 'expense';
  category: string;
  amount: number;
  description: string;
  receipt_path: string;
  approval_status: 'Pending' | 'Approved' | 'Rejected';
  created_at: string;
}

export interface ParliamentMotion {
  id: string;
  title: string;
  summary: string;
  resolution: string;
  followup_status: string;
  votes_yes: number;
  votes_no: number;
  votes_abstain: number;
}

export interface NotificationItem {
  id: string;
  category: string;
  title: string;
  body: string;
  is_read: boolean;
  created_at: string;
}
