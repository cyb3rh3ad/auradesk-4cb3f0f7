// What each plan includes, worded once for every screen that shows it.
// The weekly AI numbers are the ones the backend enforces.
import { WEEKLY_AI_LIMIT, type Plan } from '../../supabase/functions/_shared/rules';

export type { Plan };
export const PLANS: Plan[] = ['free', 'advanced', 'professional'];

/** What counts toward the weekly AI allowance. */
export const AI_ACTION_HELP =
  'One AI action is one request to the AI: a question to the assistant, an automatic reply, or a meeting summary or transcript.';

/** "15 AI actions per week" or "Unlimited AI actions". */
export function aiAllowanceLabel(plan: Plan): string {
  const limit = WEEKLY_AI_LIMIT[plan];
  return limit === null ? 'Unlimited AI actions' : `${limit} AI actions per week`;
}

const GB = 1024 * 1024 * 1024;

/** Shown only until the database answers; the database's `plan_storage_bytes` is what counts. */
export const STORAGE_BYTES_UNTIL_LOADED: Record<Plan, number> = {
  free: 100 * GB,
  advanced: 1024 * GB,
  professional: 10240 * GB,
};

/** A storage allowance in whole units: "100 GB", "1 TB", "1.5 TB". */
export function formatAllowance(bytes: number): string {
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  let value = Math.max(0, bytes || 0);
  let unit = 0;
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024;
    unit++;
  }
  return `${Number(value.toFixed(1))} ${units[unit]}`;
}

/** "100 GB file storage" */
export const storageLabel = (bytes: number) => `${formatAllowance(bytes)} file storage`;
