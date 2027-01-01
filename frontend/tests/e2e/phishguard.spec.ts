import { expect, test, type Page } from "@playwright/test";

const LIVE_BACKEND = process.env.E2E_LIVE_BACKEND === "true";

async function mockApiRoutes(page: Page) {
  if (LIVE_BACKEND) return;

  await page.route("**/api/v1/**", async (route) => {
    const url = route.request().url();
    const method = route.request().method();

    if (url.endsWith("/auth/refresh") && method === "POST") {
      return route.fulfill({
        status: 401,
        contentType: "application/json",
        body: JSON.stringify({ detail: "Missing refresh token." }),
      });
    }

    if (url.endsWith("/auth/signup") && method === "POST") {
      return route.fulfill({
        status: 201,
        contentType: "application/json",
        body: JSON.stringify({
          message: "Account created. Please check your email to verify your address before scanning.",
        }),
      });
    }

    if (url.endsWith("/auth/login") && method === "POST") {
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          access_token: "e2e-mock-access-token",
          token_type: "bearer",
          expires_in: 900,
          requires_2fa: false,
          user: {
            id: "11111111-1111-1111-1111-111111111111",
            email: "tester@phishguard.local",
            name: "E2E Tester",
            role: "user",
            is_verified: true,
            totp_enabled: false,
            theme: "system",
            created_at: new Date().toISOString(),
            preferences: {
              theme: "system",
              reduce_effects: false,
              language: "en",
              save_scan_history: false,
            },
          },
        }),
      });
    }

    if (url.endsWith("/auth/forgot-password") && method === "POST") {
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ message: "If that email exists, we sent a link." }),
      });
    }

    if (url.endsWith("/scan/text") && method === "POST") {
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          id: "22222222-2222-2222-2222-222222222222",
          input_type: "text",
          input_hash: "a".repeat(64),
          content_preview: null,
          verdict: "phishing",
          score: 88.5,
          confidence: 0.92,
          reasons: [
            "Lookalike domain 'paypa1-verify.tk' closely imitates PayPal (Levenshtein distance=1).",
            "Urgency pressure language detected ('URGENT').",
            "Direct request to verify credentials or identity ('Verify your password').",
          ],
          signals: {
            weights: { rule_engine: 0.44, ml_classifier: 0.56, llm_explainer: 0.0 },
            layer_scores: { rule_engine: 90, ml_classifier: 87.3, llm_explainer: null },
            triggered_rules: ["lookalike_domain", "urgency_keywords", "credential_request"],
            extracted_urls: ["http://paypa1-verify.tk/login"],
            url_findings: [],
            highlights: [
              {
                start: 0,
                end: 6,
                text: "URGENT",
                category: "urgency",
                reason: "Urgency pressure language",
                severity: "medium",
              },
              {
                start: 56,
                end: 87,
                text: "http://paypa1-verify.tk/login",
                category: "risky_url",
                reason: "Lookalike domain 'paypa1-verify.tk' closely imitates PayPal",
                severity: "high",
              },
            ],
            ml_model: "tfidf-logreg",
            llm_provider: "deterministic-fallback",
            disclaimer:
              "Advisory notice: Automated phishing detection is probabilistic and cannot guarantee 100% accuracy.",
          },
          recommended_action: "Do not click any links, report as phishing, and delete the message.",
          model_version: "tfidf-logreg+rules-v1",
          processing_ms: 19,
          is_flagged: false,
          created_at: new Date().toISOString(),
          guest_scans_remaining: 2,
        }),
      });
    }

    return route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({}),
    });
  });
}

test.describe("PhishGuard E2E Core Flows", () => {
  test("landing page renders hero, reduced-motion 2D fallback, and theme switch persists", async ({
    page,
  }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await mockApiRoutes(page);

    await page.goto("/");
    await expect(page.getByRole("heading", { name: /Know before you click/i })).toBeVisible();
    await expect(
      page.getByRole("main").getByRole("link", { name: "Scan a message" }),
    ).toBeVisible();
    await expect(
      page.getByRole("main").getByRole("link", { name: "See how it works" }),
    ).toBeVisible();

    // Verify theme switching updates <html> class and persists across reload
    await page.getByRole("button", { name: "Switch theme to Dark" }).click();
    await expect(page.locator("html")).toHaveClass(/dark/);

    await page.reload();
    await expect(page.locator("html")).toHaveClass(/dark/);

    await page.getByRole("button", { name: "Switch theme to Light" }).click();
    await expect(page.locator("html")).not.toHaveClass(/dark/);
  });

  test("signup, login, and forgot-password flows", async ({ page }) => {
    await mockApiRoutes(page);
    const uniqueEmail = LIVE_BACKEND
      ? `e2e.${Date.now()}@example.com`
      : "tester@phishguard.local";

    // Signup
    await page.goto("/signup");
    await page.getByLabel("Full name").fill("Alex Defender");
    await page.getByLabel("Email address").fill(uniqueEmail);
    await page.getByLabel("Password", { exact: true }).fill("Str0ng!Pass123");
    await page.getByLabel("Confirm password").fill("Str0ng!Pass123");
    await page.getByRole("button", { name: "Create account" }).click();
    await expect(page.getByRole("heading", { name: /Verify your email/i })).toBeVisible();

    const devVerifyLink = page.getByRole("link", { name: "Verify email now" });
    if (LIVE_BACKEND && (await devVerifyLink.isVisible())) {
      await devVerifyLink.click();
      await expect(page.getByRole("heading", { name: /Email verified/i })).toBeVisible();
    }

    // Forgot password
    await page.goto("/forgot-password");
    await page.getByLabel("Email address").fill(uniqueEmail);
    await page.getByRole("button", { name: "Send reset link" }).click();
    await expect(page.getByText(/If that email exists, we sent a link/i)).toBeVisible();

    // Login -> redirects to /scan
    await page.goto("/login");
    await page.getByLabel("Email address").fill(uniqueEmail);
    await page.getByLabel("Password", { exact: true }).fill("Str0ng!Pass123");
    await page.getByRole("button", { name: "Sign in" }).click();
    await expect(page).toHaveURL(/\/scan/);
  });

  test("scanner analyzes phishing message and reveals verdict, reasons, and highlights", async ({
    page,
  }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await mockApiRoutes(page);

    await page.goto("/scan");
    const sample =
      "URGENT: Verify your password immediately at http://paypa1-verify.tk/login";
    await page.getByLabel(/Paste SMS, Email, or WhatsApp message/i).fill(sample);
    await page.getByRole("button", { name: "Analyze" }).click();

    await expect(page.getByText(/Analysis Complete/i)).toBeVisible({ timeout: 15000 });
    await expect(page.getByText(/\d+% Risk Score/)).toBeVisible();
    await expect(page.getByText(/PayPal/i).first()).toBeVisible();
    await expect(page.getByRole("button", { name: "Report as phishing" })).toBeVisible();
  });
});
