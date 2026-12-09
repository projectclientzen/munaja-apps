import { getServices } from "@/server/jobs/services";
import { pullOrdersForBuyer, type PullOutcome } from "@/server/scalev/pull";

/** The Scalev look-up of POST /auth/activate, with the services of this process. Never throws. */
export async function pullForActivation(email: string, phoneHash: string): Promise<PullOutcome> {
  try {
    return await pullOrdersForBuyer(await getServices(), email, phoneHash);
  } catch (e) {
    console.error("scalev_pull_no_services", { reason: e instanceof Error ? e.message.slice(0, 200) : "unknown" });
    return "skipped";
  }
}
