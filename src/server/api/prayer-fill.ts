import { hmacHex } from "@/server/auth/crypto";
import { one } from "@/server/db";
import { syncOneRegion } from "@/server/jobs/prayer-sync";
import { queue } from "@/server/jobs/queue";
import { getServices, type Services } from "@/server/jobs/services";
import { JOB_TYPES } from "@/server/jobs/types";
import type { Deps } from "./deps";

/** Provider calls on the spot per user, per 10 minutes. Above that the job does the work. */
export const FILL_PER_USER_PER_10_MIN = 6;
/** How long the request waits for the provider. EQuran itself times out at 8 s per month. */
export const FILL_WAIT_MS = 10_000;

type Outcome = "filled" | "queued" | "skipped";

/**
 * A user just chose a region that has no Fajr time stored yet (the first user of a city). Fetch it now, so onboarding
 * can go on, and fall back to a one-region `prayer_sync` job when the provider is slow, down, or the user retries too often.
 * Never throws: the location is already saved, and the screen offers "Coba lagi". Nothing is invented: rows only come
 * from the provider, through the same cache rules as the job.
 */
export async function fillRegionNow(
  d: Deps,
  userId: string,
  regionId: string,
  svcOverride?: Services,
): Promise<Outcome> {
  let svc: Services;
  try {
    svc = svcOverride ?? (await getServices());
  } catch (e) {
    console.error("prayer_fill_no_services", { reason: e instanceof Error ? e.message.slice(0, 200) : "unknown" });
    return "skipped";
  }
  const enqueue = async (): Promise<Outcome> => {
    try {
      await queue.enqueue(d.db, JOB_TYPES.prayerSync, { region_id: regionId }, { dedupeKey: `prayer-sync-region:${regionId}` });
      return "queued";
    } catch (e) {
      svc.log("prayer_fill_enqueue_failed", { region_id: regionId, reason: e instanceof Error ? e.message.slice(0, 200) : "unknown" });
      return "skipped";
    }
  };
  if (!svc.prayerProvider) return "skipped";

  try {
    const hit = await d.db.asService((q) =>
      one<{ allowed: boolean }>(q, "app_private.rate_hit($1, $2::timestamptz, $3, $4)", [
        `prayerfill:user:${hmacHex(d.cfg.pepper, "user", userId)}`,
        d.now().toISOString(),
        600,
        FILL_PER_USER_PER_10_MIN,
      ]),
    );
    if (!hit.allowed) return enqueue();

    const work = syncOneRegion((fn) => d.db.asService(fn), { provider: svc.prayerProvider, now: d.now, log: svc.log }, regionId);
    // A late answer is still stored (the write is idempotent); the request just stops waiting for it.
    work.catch(() => undefined);
    let timer: ReturnType<typeof setTimeout> | undefined;
    const timeout = new Promise<"timeout">((resolve) => {
      timer = setTimeout(() => resolve("timeout"), FILL_WAIT_MS);
    });
    const r = await Promise.race([work, timeout]).finally(() => clearTimeout(timer));
    if (r === "timeout" || r.failures.length > 0) return enqueue();
    return "filled";
  } catch (e) {
    svc.log("prayer_fill_failed", { region_id: regionId, reason: e instanceof Error ? e.message.slice(0, 200) : "unknown" });
    return enqueue();
  }
}
