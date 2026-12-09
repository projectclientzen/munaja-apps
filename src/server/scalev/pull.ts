import { normalizeEmail } from "@/domain/auth/email";
import { hashPhone, hmacHex } from "@/server/auth/crypto";
import { one } from "@/server/db";
import type { Services } from "@/server/jobs/services";
import { ScalevApiError, type ScalevOrder } from "./client";
import { applyOrder, orderState } from "./provision";
import { evaluateOrder } from "./verify";

/** Look-ups per buyer email, per 10 minutes. A buyer retrying a few times right after paying fits in this. */
export const PULL_PER_EMAIL_PER_10_MIN = 3;
/** Look-ups for all buyers together, per minute. Keeps the shared Scalev API key away from its rate limit. */
export const PULL_ALL_PER_MIN = 30;
/** Full orders read per look-up. A buyer with more matching orders is still served by the webhook. */
export const PULL_MAX_ORDERS = 2;
/** How long activation waits for Scalev. Past this the answer is the usual refusal and the webhook carries on. */
export const PULL_WAIT_MS = 8_000;

export type PullOutcome = "granted" | "none" | "limited" | "skipped" | "timeout";

const DEAD: ReadonlySet<string> = new Set(["canceled", "closed"]);

/** Same normalisation as the worker: customer first, then the delivery address. */
function phoneHashOf(o: ScalevOrder, key: string): string | null {
  for (const raw of [o.customerPhone, o.addressPhone]) {
    const h = raw ? hashPhone(key, raw) : null;
    if (h) return h;
  }
  return null;
}

async function allowed(svc: Services, key: string, windowSeconds: number, limit: number): Promise<boolean> {
  const r = await svc.db.asService((q) =>
    one<{ allowed: boolean }>(q, "app_private.rate_hit($1, $2::timestamptz, $3, $4)", [
      key,
      svc.now().toISOString(),
      windowSeconds,
      limit,
    ]),
  );
  return r.allowed;
}

async function pull(svc: Services, email: string, phoneHash: string): Promise<PullOutcome> {
  const rt = svc.scalev;
  if (!rt.client || !rt.pepper || !rt.config.storeId) return "skipped";
  const emailKey = hmacHex(rt.pepper, "pull-email", email);
  if (!(await allowed(svc, "scalevpull:all", 60, PULL_ALL_PER_MIN))) return "limited";
  if (!(await allowed(svc, `scalevpull:email:${emailKey}`, 600, PULL_PER_EMAIL_PER_10_MIN))) return "limited";

  const found = await rt.client.findOrdersByEmail({ storeId: rt.config.storeId, email, pageSize: 10 });
  // The search is loose, so the list is narrowed here: same email, same phone, not canceled. Only those are read in
  // full, so the extra time of a full read only ever happens to someone who already knows both.
  const candidates = found
    .filter((o) => {
      const e = o.customerEmail ?? o.addressEmail;
      return (
        !!e &&
        normalizeEmail(e) === email &&
        phoneHashOf(o, rt.pepper!) === phoneHash &&
        !(o.status !== null && DEAD.has(o.status))
      );
    })
    .slice(0, PULL_MAX_ORDERS);

  let granted = false;
  for (const summary of candidates) {
    if ((await orderState(svc.db, summary.id)).hasEntitlement) continue;
    const order = await rt.client.getOrder(summary.id);
    const verdict = evaluateOrder(order, rt.config, rt.pepper);
    // The decision is made on the full order, exactly as the worker makes it. The summary only chose what to read.
    if (!verdict.paid || verdict.email !== email || verdict.phoneHash !== phoneHash) continue;
    const r = await applyOrder(svc.db, order, verdict, null, svc.now());
    svc.log("scalev_pull_done", {
      order_id: order.id,
      outcome: r.entitlement_created ? "granted" : r.quarantine_reason ? "quarantined" : "already_granted",
      reason: r.quarantine_reason ?? null,
    });
    if (r.entitlement_created) granted = true;
  }
  return granted ? "granted" : "none";
}

/**
 * Activation found no access for this email and phone. The webhook of a fresh payment can take a few minutes to arrive
 * (1 to 3 minutes seen in December 2026), so look the buyer's orders up in Scalev now. Access comes only from the order
 * as the Scalev API returns it, through the same checks and the same database function as the worker. Nothing from the
 * browser decides anything: the email and phone only choose which orders to read.
 * Never throws and never waits longer than PULL_WAIT_MS. Logs carry order ids and outcomes, never an email or phone.
 */
export async function pullOrdersForBuyer(
  svc: Services,
  email: string,
  phoneHash: string,
  waitMs = PULL_WAIT_MS,
): Promise<PullOutcome> {
  const work = pull(svc, email, phoneHash).catch((e: unknown): PullOutcome => {
    svc.log("scalev_pull_failed", {
      kind: e instanceof ScalevApiError ? e.kind : "internal",
      reason: e instanceof Error ? e.message.slice(0, 200) : "unknown",
    });
    return "none";
  });
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<PullOutcome>((resolve) => {
    timer = setTimeout(() => resolve("timeout"), waitMs);
  });
  // A late answer is still written (scalev_apply_order is idempotent and locks the order); the request stops waiting.
  return Promise.race([work, timeout]).finally(() => clearTimeout(timer));
}
