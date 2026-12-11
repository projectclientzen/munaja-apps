import type { AuthRepository, DataLayer } from "../repositories";
import {
  MockAuth,
  idbAuthStorage,
  memoryAuthStorage,
  type AuthOptions,
  type AuthStorage,
  type EntitlementStatus,
} from "./auth";
import type { AuthScenarioName } from "./fixtures/auth";
import { MockEngine, type Clock, type EngineOptions } from "./engine";
import { idbStorage, memoryStorage } from "./storage";
import type { ScenarioName } from "./state";

export interface MockDevTools {
  /** Freeze the clock at an ISO instant, or pass null to follow real time again. */
  setNow(iso: string | null): Promise<void>;
  advance(ms: number): Promise<void>;
  now(): Date;
  loadScenario(name: ScenarioName): Promise<void>;
  setOffline(offline: boolean): Promise<void>;
  setProviderDown(down: boolean): Promise<void>;
  /** Delete this user's mock database. */
  reset(): Promise<void>;
  /** Copy of the full mock state, for the S3 dev panel and tests. */
  snapshot: MockEngine["dev_state"];
}

export type MockDataLayer = DataLayer & { mode: "mock"; dev: MockDevTools; engine: MockEngine };

export interface CreateMockOptions {
  userId: string;
  scenario?: ScenarioName;
  /** Defaults to IndexedDB `tahajud-<userId>` in the browser and memory elsewhere. */
  storage?: EngineOptions["storage"];
  clock?: Clock;
  /** Demo sign-in state, read for `has_password`. Defaults to the browser's demo auth store. */
  authStorage?: AuthStorage | null;
}

const realClock: Clock = { now: () => new Date() };

/** Demo only: whether the signed-in demo account has a password yet (DECISIONS ACT-NP). Null = unknown. */
async function demoHasPassword(userId: string, storage: AuthStorage | null): Promise<boolean | null> {
  if (!storage) return null;
  const st = await storage.load().catch(() => null);
  const acct = st ? Object.values(st.accounts).find((a) => a.userId === userId) : undefined;
  return acct ? acct.passwordHash !== null : null;
}

export function createMockDataLayer(opts: CreateMockOptions): MockDataLayer {
  const storage = opts.storage ?? (typeof indexedDB === "undefined" ? memoryStorage() : idbStorage(opts.userId));
  const e = new MockEngine({ userId: opts.userId, scenario: opts.scenario, storage, clock: opts.clock ?? realClock });
  const authStorage =
    opts.authStorage !== undefined ? opts.authStorage : typeof indexedDB === "undefined" ? null : idbAuthStorage();
  return {
    mode: "mock",
    engine: e,
    access: {
      getAccess: async () => {
        const a = await e.getAccess();
        const has = await demoHasPassword(opts.userId, authStorage);
        return has === null ? a : { ...a, has_password: has };
      },
    },
    session: {
      getActiveSession: () => e.getActiveSession(),
      ensureActiveSession: () => e.ensureActiveSession(),
      getSession: (id) => e.getSession(id),
      setChecklist: (id, req) => e.setChecklist(id, req),
      applyCounterOperations: (id, req) => e.applyCounterOperations(id, req),
      getSummary: (id) => e.getSummary(id),
    },
    progress: { getCurrentLevel: () => e.getCurrentLevel(), getLevelProgress: () => e.getLevelProgress() },
    excuse: { addExcuse: (r) => e.addExcuse(r), cancelExcuse: (d) => e.cancelExcuse(d) },
    report: {
      getDashboard: () => e.getDashboard(),
      getReport: (p) => e.getReport(p),
      getCalendar: (f, t) => e.getCalendar(f, t),
      getSessionHistory: () => e.getSessionHistory(),
    },
    prayer: {
      listRegions: () => e.listRegions(),
      getNextFajr: () => e.getNextFajr(),
      getWakePlan: () => e.getWakePlan(),
      setLocation: (r) => e.setLocation(r),
    },
    quran: { getProgress: () => e.getQuranProgress(), putProgress: (s, r) => e.putQuranProgress(s, r) },
    khatam: {
      getKhatam: () => e.getKhatam(),
      createTarget: (r) => e.createKhatam(r),
      changeTarget: (r) => e.changeKhatam(r),
      setSlot: (r) => e.setKhatamSlot(r),
      markPosition: (r) => e.markKhatamPosition(r),
    },
    notifications: { getPreferences: () => e.getPreferences(), putPreferences: (p) => e.putPreferences(p) },
    profile: {
      getProfile: () => e.getProfile(),
      updateProfile: (p) => e.updateProfile(p),
      setLocation: (r) => e.setLocation(r),
      completeOnboarding: () => e.completeOnboarding(),
      updatePreferences: (p) => e.updatePreferences(p),
    },
    dev: {
      setNow: (iso) => e.dev_setNow(iso),
      advance: (ms) => e.dev_advance(ms),
      now: () => e.now(),
      loadScenario: (n) => e.dev_loadScenario(n),
      setOffline: (v) => e.dev_patch({ offline: v }),
      setProviderDown: (v) => e.dev_patch({ providerDown: v }),
      reset: () => e.dev_reset(),
      snapshot: () => e.dev_state(),
    },
  };
}

export { SCENARIOS, type ScenarioName } from "./state";

export interface MockAuthDevTools {
  /** Makes an admin reset link for a demo account, like CS would. Returns the token. Dev panel only. */
  issueResetToken(email: string): Promise<string | null>;
  setNow(iso: string | null): Promise<void>;
  advance(ms: number): Promise<void>;
  setEntitlement(email: string, status: EntitlementStatus): Promise<void>;
  loadScenario(name: AuthScenarioName): Promise<void>;
  reset(): Promise<void>;
}

export type MockAuthLayer = AuthRepository & { mode: "mock"; dev: MockAuthDevTools; engine: MockAuth };

export type CreateMockAuthOptions = Partial<
  Pick<AuthOptions, "clock" | "storage" | "scenario" | "randomInt" | "onboardingCompleted">
>;

export function createMockAuth(opts: CreateMockAuthOptions = {}): MockAuthLayer {
  const storage = opts.storage ?? (typeof indexedDB === "undefined" ? memoryAuthStorage() : idbAuthStorage());
  const a = new MockAuth({ ...opts, storage, clock: opts.clock ?? realClock });
  return {
    mode: "mock",
    engine: a,
    login: (e, p, l) => a.login(e, p, l),
    activate: (i) => a.activate(i),
    resetPassword: (i) => a.resetPassword(i),
    setPasswordWithToken: (t, p, l) => a.setPasswordWithToken(t, p, l),
    changePassword: (c, n) => a.changePassword(c, n),
    completePendingLogin: (t, d, l) => a.completePendingLogin(t, d, l),
    getSession: () => a.getSession(),
    logout: () => a.logout(),
    listDevices: () => a.listDevices(),
    revokeDevice: (id) => a.revokeDevice(id),
    dev: {
      issueResetToken: (e) => a.dev_issueResetToken(e),
      setNow: (i) => a.dev_setNow(i),
      advance: (m) => a.dev_advance(m),
      setEntitlement: (e, s) => a.dev_setEntitlement(e, s),
      loadScenario: (n) => a.dev_loadScenario(n),
      reset: () => a.dev_reset(),
    },
  };
}

export { AUTH_SCENARIOS, type AuthScenarioName } from "./fixtures/auth";
