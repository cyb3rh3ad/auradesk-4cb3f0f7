// Business rules shared by the backend functions. Pure code with no imports,
// so the tests in src/test can load this file directly.

export type Plan = "free" | "advanced" | "professional";

/** AI actions allowed per week; null means unlimited. */
export const WEEKLY_AI_LIMIT: Record<Plan, number | null> = {
  free: 15,
  advanced: 20,
  professional: null,
};

export function weeklyAiLimit(plan: string | null | undefined): number | null {
  return plan === "advanced" || plan === "professional" ? WEEKLY_AI_LIMIT[plan] : WEEKLY_AI_LIMIT.free;
}

export function aiUseAllowed(plan: string | null | undefined, usedThisWeek: number): boolean {
  const limit = weeklyAiLimit(plan);
  return limit === null || usedThisWeek < limit;
}

/** Monday of the week containing `now`, in UTC, as YYYY-MM-DD. */
export function weekStart(now: Date): string {
  const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  const day = d.getUTCDay();
  d.setUTCDate(d.getUTCDate() - (day === 0 ? 6 : day - 1));
  return d.toISOString().slice(0, 10);
}

export interface PromoCode {
  active: boolean | null;
  expires_at: string | null;
  max_uses: number | null;
  current_uses: number | null;
}

/** Why a promo code cannot be used, or null when it can. */
export function promoProblem(promo: PromoCode | null | undefined, alreadyUsedByUser: boolean, now: Date): string | null {
  if (!promo || !promo.active) return "Invalid promo code";
  if (promo.expires_at && new Date(promo.expires_at) < now) return "Promo code has expired";
  if (promo.max_uses && (promo.current_uses ?? 0) >= promo.max_uses) return "Promo code has reached maximum uses";
  if (alreadyUsedByUser) return "You have already used this promo code";
  return null;
}

export const PUBLISHED_ORIGIN = "https://auradesk.lovable.app";

/** Address to send someone back to inside the app; the app uses hash routes. */
export function appReturnUrl(origin: string | null | undefined, path: string): string {
  const base = origin && /^https?:\/\//.test(origin) ? origin.replace(/\/$/, "") : PUBLISHED_ORIGIN;
  return `${base}/#${path.startsWith("/") ? path : `/${path}`}`;
}

/** Stripe prices the checkout accepts. */
export const PRICE_IDS: Record<string, Plan> = {
  price_1SSf8QAQiewycKy71UNE3OZC: "advanced",
  price_1SSf8gAQiewycKy7kGwqCWbv: "professional",
};
