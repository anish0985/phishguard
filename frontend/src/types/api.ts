export type ThemeChoice = "light" | "dark" | "system";
export type UserRole = "user" | "admin";
export type Verdict = "safe" | "suspicious" | "phishing";
export type ScanInputType = "text" | "url" | "image";

export interface UserPreferences {
  theme: ThemeChoice;
  reduce_effects: boolean;
  language: string;
  save_scan_history: boolean;
}

export interface User {
  id: string;
  email: string;
  name: string;
  role: UserRole;
  is_verified: boolean;
  totp_enabled: boolean;
  theme: ThemeChoice;
  created_at: string;
  preferences?: UserPreferences | null;
}

export interface AuthTokenResponse {
  access_token?: string | null;
  token_type: "bearer";
  expires_in: number;
  requires_2fa: boolean;
  challenge_token?: string | null;
  user?: User | null;
}

export interface ScanHighlight {
  start: number;
  end: number;
  text: string;
  category: string;
  reason: string;
  severity: "high" | "medium" | "low";
}

export interface ScanSignals {
  weights: {
    rule_engine: number;
    ml_classifier: number;
    llm_explainer: number;
  };
  layer_scores: {
    rule_engine: number;
    ml_classifier: number;
    llm_explainer: number | null;
  };
  triggered_rules: string[];
  extracted_urls: string[];
  url_findings: Array<{
    url: string;
    domain: string;
    severity: string;
    reasons: string[];
    intel?: Record<string, unknown>;
  }>;
  highlights: ScanHighlight[];
  ml_model: string;
  llm_provider: string;
  disclaimer: string;
}

export interface ScanResult {
  id: string;
  input_type: ScanInputType;
  input_hash: string;
  content_preview?: string | null;
  verdict: Verdict;
  score: number;
  confidence: number;
  reasons: string[];
  signals: ScanSignals;
  recommended_action: string;
  model_version: string;
  processing_ms: number;
  is_flagged: boolean;
  created_at: string;
  extracted_text?: string | null;
  guest_scans_remaining?: number | null;
}

export interface DashboardStats {
  total_scans: number;
  scans_today: number;
  threats_blocked: number;
  accuracy_feedback_rate: number | null;
}

export interface ScanListResponse {
  items: ScanResult[];
  total: number;
  page: number;
  page_size: number;
  stats: DashboardStats;
}

export interface TwoFactorSetupResponse {
  secret: string;
  provisioning_uri: string;
  qr_data_uri: string;
  backup_codes: string[];
}

export interface FeedbackItem {
  id: string;
  scan_id: string;
  user_id?: string | null;
  user_verdict: "safe" | "phishing";
  comment?: string | null;
  review_status: "pending" | "approved" | "rejected";
  created_at: string;
}

export interface AdminUsersResponse {
  items: Array<{
    id: string;
    email: string;
    name: string;
    role: UserRole;
    is_verified: boolean;
    is_active: boolean;
    totp_enabled: boolean;
    created_at: string;
  }>;
  total: number;
  page: number;
  page_size: number;
}

export interface AdminFlaggedResponse {
  flagged_scans: ScanResult[];
  pending_feedback: FeedbackItem[];
}

export interface AdminModelStatsResponse {
  active_model: string;
  total_scans: number;
  verdict_breakdown: Record<string, number>;
  total_feedback: number;
  pending_feedback: number;
  metrics?: {
    evaluated_at?: string;
    test_samples?: number;
    models?: Record<
      string,
      {
        samples: number;
        accuracy: number;
        precision: number;
        recall: number;
        f1: number;
        roc_auc?: number | null;
        confusion_matrix: {
          labels: string[];
          matrix: number[][];
          tn: number;
          fp: number;
          fn: number;
          tp: number;
        };
      }
    >;
  } | null;
}
