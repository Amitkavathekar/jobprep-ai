export type Screen =
  | "job-resume"
  | "ai-analysis"
  | "resume-editor"
  | "ats-analysis"
  | "interview-prep"
  | "mock-interview"
  | "reports"
  | "dashboard"
  | (string & {});

export type AdminScreen =
  | "admin-dashboard"
  | "admin-membership"
  | "admin-coupons"
  | "admin-users"
  | "admin-support"
  | "admin-ai-models"
  | "admin-notifications"
  | "admin-activity-log"
  | (string & {});

export interface AdminUser {
  id: string;
  name: string;
  email: string;
  plan: string; // 'Basic' | 'Plus' | 'Pro' | 'Elite' | 'None'
  purchasedPlan?: string;
  planExpiry?: string;
  status: 'Active' | 'Suspended' | 'Expired' | 'Deactivated' | 'DELETION_PENDING' | 'Deleted';
  accountStatus?: string;
  deletionStatus?: 'None' | 'Pending' | 'Confirmed' | 'Rejected' | 'Recovered';
  deletionRequestedAt?: string;
  scheduledDeletionAt?: string;
  deletionReason?: string;
  deletionRequestedBy?: 'user' | 'admin';
  recoveredAt?: string;
  retentionUntil?: string;
  deletedAt?: string;
  joined: string;
  spent: string;
  phone?: string;
  location?: string;
  mockCount?: number;
  atsCount?: number;
}

export interface AccountDeletionHistoryEntry {
  status: 'Pending' | 'Confirmed' | 'Rejected' | 'Recovered';
  action: string;
  actor: 'user' | 'admin' | 'system';
  actorLabel?: string;
  note?: string;
  timestamp: string;
}

export interface AccountDeletionRequestItem {
  id: string;
  requestId: string;
  userId: string;
  userName: string;
  userEmail: string;
  reason?: string;
  status: 'Pending' | 'Confirmed' | 'Rejected' | 'Recovered';
  requestedBy?: 'user' | 'admin';
  scheduledDeletionAt?: string;
  requestedAt: string;
  reviewedAt?: string;
  reviewedBy?: string;
  adminNote?: string;
  retentionExpiresAt?: string;
  confirmationEmailSent?: boolean;
  confirmationEmailSentAt?: string;
  archivedSnapshot?: {
    fullName?: string;
    email?: string;
    plan?: string;
    statusAtRequest?: string;
    resumeCount?: number;
    atsCount?: number;
    mockCount?: number;
  };
  history: AccountDeletionHistoryEntry[];
}

export interface Coupon {
  id?: string;
  code: string;
  discountType: "Percentage" | "Flat Amount" | "Fixed";
  discountValue: number;
  status: "Active" | "Expired" | "Draft";
  applicablePlans: string[];
  usageLimit?: number;
  timesUsed?: number;
  expiryDate?: string;
  expiresAt?: string;
}

export interface SupportTicket {
  id: string;
  supportTicketId?: string;
  category:
    | "Technical Issue"
    | "Billing & Payment"
    | "Resume AI"
    | "Resume AI / ATS"
    | "Mock Interview"
    | "Account & Other"
    | string;
  subject: string;
  description: string;
  priority: "Low" | "Medium" | "High" | "Urgent" | string;
  status: "Open" | "In Progress" | "Resolved" | "Closed" | string;
  createdAt: string;
  userName?: string;
  userEmail?: string;
  adminResponse?: string;
  user?: {
    id: string;
    name: string;
    email: string;
  };
  responses?: Array<{
    responder: string;
    message: string;
    createdAt?: string | Date;
  }>;
}

export interface ActivityLogItem {
  id: string;
  adminName: string;
  action: string;
  target: string;
  type: "Pricing" | "User Action" | "Coupon" | "Settings" | "Content" | string;
  timestamp: string;
}

export interface Education {
  degree: string;
  field_of_study: string;
  institution: string;
  start_month?: number | "";
  start_year: number | "";
  end_month?: number | "";
  end_year: number | "";
}

export interface UserProfile {
  id?: string;
  _id?: string;
  full_name?: string;
  fullName?: string;
  email?: string;
  role?: string;
  avatar_url?: string;
  avatarUrl?: string;
  professional_title?: string;
  professionalTitle?: string;
  phone_no?: string;
  phoneNo?: string;
  location?: string;
  portfolio_url?: string;
  portfolioUrl?: string;
  github?: string;
  linkedin?: string;
  bio?: string;
  language?: string;
  timezone?: string;
  is_2fa_enabled?: boolean;
  hasPassword?: boolean;
  educationList?: Education[];
  degree?: string;
  field_of_study?: string;
  institution?: string;
  start_month?: number | "";
  start_year?: number | "";
  end_month?: number | "";
  end_year?: number | "";
  updated_at?: string;
  hasActiveSubscription?: boolean;
  isSubscribed?: boolean;
  plan?: string;
  planId?: string;
  status?: string;
  deactivatedAt?: string;
  reactivatedAt?: string;
  isDeleted?: boolean;
  deletedAt?: string;
  retentionUntil?: string;
  deletionStatus?: string;
  deletionRequestedAt?: string;
  createdAt?: string;
}
