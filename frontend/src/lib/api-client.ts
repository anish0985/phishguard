import type { AuthTokenResponse, ScanResult } from "@/types/api";
import { getOrCreateGuestId } from "@/lib/utils";

function resolveApiBase(): string {
  if (process.env.NEXT_PUBLIC_API_URL) {
    return process.env.NEXT_PUBLIC_API_URL.replace(/\/$/, "");
  }
  if (typeof window !== "undefined") {
    if (window.location.hostname.endsWith("github.io")) {
      return "https://aiphisguard.vercel.app/api/v1";
    }
    return `http://${window.location.hostname}:8000/api/v1`;
  }
  return "http://localhost:8000/api/v1";
}

const API_BASE = resolveApiBase();

let accessTokenMemory: string | null = null;
let refreshPromise: Promise<string | null> | null = null;

export function setAccessToken(token: string | null): void {
  accessTokenMemory = token;
}

export function getAccessToken(): string | null {
  return accessTokenMemory;
}

export function getCookie(name: string): string | null {
  if (typeof document === "undefined") return null;
  const match = document.cookie
    .split("; ")
    .find((row) => row.startsWith(`${encodeURIComponent(name)}=`));
  return match ? decodeURIComponent(match.split("=")[1] ?? "") : null;
}

export class ApiError extends Error {
  status: number;
  detail: string;

  constructor(status: number, detail: string) {
    super(detail);
    this.status = status;
    this.detail = detail;
  }
}

export async function refreshAccessToken(): Promise<string | null> {
  if (refreshPromise) return refreshPromise;
  refreshPromise = (async () => {
    try {
      const csrf = getCookie("pg_csrf_token");
      const res = await fetch(`${API_BASE}/auth/refresh`, {
        method: "POST",
        credentials: "include",
        headers: {
          ...(csrf ? { "X-CSRF-Token": csrf } : {}),
        },
      });
      if (!res.ok) {
        setAccessToken(null);
        return null;
      }
      const data = (await res.json()) as AuthTokenResponse;
      if (data.access_token) {
        setAccessToken(data.access_token);
        return data.access_token;
      }
      return null;
    } catch {
      return null;
    } finally {
      refreshPromise = null;
    }
  })();
  return refreshPromise;
}

function runStaticPagesDemoScan(path: string, rawBody: BodyInit | null | undefined): ScanResult | null {
  if (typeof window === "undefined" || !window.location.hostname.endsWith("github.io")) {
    return null;
  }
  if (path !== "/scan/text" && path !== "/scan/url") return null;
  let text = "";
  try {
    const parsed = typeof rawBody === "string" ? JSON.parse(rawBody) : {};
    text = String(parsed.text || parsed.url || "");
  } catch {
    return null;
  }
  if (!text) return null;

  const lower = text.toLowerCase();
  const reasons: string[] = [];
  const highlights: ScanResult["signals"]["highlights"] = [];
  let score = 8;

  const checks: Array<{ re: RegExp; pts: number; cat: string; msg: string; sev: "high" | "medium" }> = [
    { re: /\b(urgent|immediately|suspended|locked|final notice|within 24 hours)\b/gi, pts: 26, cat: "urgency", msg: "Urgency or account-lockout pressure detected", sev: "medium" },
    { re: /\b(verify your (account|password|identity)|otp|pin|ssn|cvv|credit card)\b/gi, pts: 30, cat: "credential_request", msg: "Credential or sensitive information request detected", sev: "high" },
    { re: /(https?:\/\/[^\s"'<>]+?\.(?:tk|ml|ga|cf|gq|xyz|top|icu|buzz|click)[^\s"'<>]*|paypa1|micr0soft|bit\.ly\/[^\s]+)/gi, pts: 35, cat: "risky_url", msg: "Suspicious lookalike domain, shortener, or high-abuse TLD", sev: "high" },
  ];

  for (const c of checks) {
    let m: RegExpExecArray | null;
    while ((m = c.re.exec(text)) !== null) {
      score += c.pts;
      if (!reasons.includes(c.msg)) reasons.push(c.msg);
      highlights.push({
        start: m.index,
        end: m.index + m[0].length,
        text: m[0],
        category: c.cat,
        reason: c.msg,
        severity: c.sev,
      });
    }
  }

  score = Math.min(96, score);
  const verdict = score >= 65 ? "phishing" : score >= 30 ? "suspicious" : "safe";
  if (reasons.length < 3) {
    if (verdict === "safe") {
      reasons.push("No urgency pressure or credential-harvesting keywords detected.");
      reasons.push("No lookalike domains or URL shorteners found.");
      reasons.push("Running in static GitHub Pages demo mode (connect backend API for full ML + Claude).");
    } else {
      reasons.push("Running in static GitHub Pages heuristic fallback (backend API unreachable).");
      reasons.push("Verify the sender independently before clicking any link.");
    }
  }

  return {
    id: `demo-${Date.now()}`,
    input_type: path === "/scan/url" ? "url" : "text",
    input_hash: "static-pages-demo-preview",
    verdict,
    score,
    confidence: 0.78,
    reasons: reasons.slice(0, 5),
    signals: {
      weights: { rule_engine: 1, ml_classifier: 0, llm_explainer: 0 },
      layer_scores: { rule_engine: score, ml_classifier: 0, llm_explainer: null },
      triggered_rules: highlights.map((h) => h.category),
      extracted_urls: lower.includes("http") ? ["detected-in-text"] : [],
      url_findings: [],
      highlights,
      ml_model: "browser-heuristic-demo",
      llm_provider: "static-pages-fallback",
      disclaimer:
        "Advisory notice: Static GitHub Pages preview uses local browser heuristics when the backend API is unreachable. Deploy backend for full ML + Claude analysis.",
    },
    recommended_action:
      verdict === "phishing"
        ? "Do not click any links, report as phishing, and delete the message."
        : verdict === "suspicious"
          ? "Verify through an official website or app before taking action."
          : "No strong phishing signals detected in local preview.",
    model_version: "browser-demo-v1",
    processing_ms: 4,
    is_flagged: false,
    created_at: new Date().toISOString(),
    guest_scans_remaining: 2,
  };
}

interface FetchOptions extends RequestInit {
  skipAuthRefresh?: boolean;
  includeGuestId?: boolean;
}

export async function apiFetch<T>(path: string, options: FetchOptions = {}): Promise<T> {
  const { skipAuthRefresh = false, includeGuestId = false, headers: customHeaders, ...rest } = options;

  const headers = new Headers(customHeaders);
  if (!(rest.body instanceof FormData) && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }
  if (accessTokenMemory && !headers.has("Authorization")) {
    headers.set("Authorization", `Bearer ${accessTokenMemory}`);
  }
  if (includeGuestId && typeof window !== "undefined") {
    headers.set("X-Guest-Id", getOrCreateGuestId());
  }
  const csrf = getCookie("pg_csrf_token");
  if (csrf && !headers.has("X-CSRF-Token")) {
    headers.set("X-CSRF-Token", csrf);
  }

  const doRequest = () =>
    fetch(`${API_BASE}${path}`, {
      credentials: "include",
      headers,
      ...rest,
    });

  let response: Response;
  try {
    response = await doRequest();
  } catch (networkErr) {
    const demo = runStaticPagesDemoScan(path, rest.body);
    if (demo) return demo as T;
    throw networkErr;
  }

  if (response.status === 401 && !skipAuthRefresh && !path.startsWith("/auth/login")) {
    const newToken = await refreshAccessToken();
    if (newToken) {
      headers.set("Authorization", `Bearer ${newToken}`);
      response = await doRequest();
    }
  }

  if (!response.ok) {
    if (response.status >= 500) {
      const demo = runStaticPagesDemoScan(path, rest.body);
      if (demo) return demo as T;
    }
    let detail = `Request failed (${response.status})`;
    try {
      const errJson = await response.json();
      if (typeof errJson.detail === "string") {
        detail = errJson.detail;
      } else if (Array.isArray(errJson.detail) && errJson.detail[0]?.msg) {
        detail = String(errJson.detail[0].msg);
      }
    } catch {
      // ignore JSON parse errors
    }
    throw new ApiError(response.status, detail);
  }

  if (response.status === 204) {
    return undefined as T;
  }
  return (await response.json()) as T;
}

export { API_BASE };
