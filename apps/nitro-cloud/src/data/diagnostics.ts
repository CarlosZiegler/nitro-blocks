import { crashBreakdowns, crashFree, getCrashGroup, listCrashGroups } from "./crashes.ts";
import { getUpdateDetail, listLaunchFailures, listSessions } from "./queries.ts";
import {
  activeDevices,
  adoptionCurves,
  failureReasons,
  launchHealth,
  launchTrend,
  rollbackTotals,
} from "./trends.ts";

export async function readUpdate(db: D1Database, projectId: string, updateId: string) {
  const now = Date.now();
  const detail = await getUpdateDetail(db, projectId, updateId, now);
  if (!detail) return null;
  const [curve] = await adoptionCurves(db, [detail.update], now);
  return { ...detail, curve: curve ?? null, now };
}

export async function readHealth(db: D1Database, projectId: string) {
  const now = Date.now();
  const [failures, sessions, launches, reasons, rollbacks, health7, health14, devices7, devices14] =
    await Promise.all([
      listLaunchFailures(db, projectId),
      listSessions(db, projectId, 50),
      launchTrend(db, projectId, { days: 30, now }),
      failureReasons(db, projectId, { days: 14, now }),
      rollbackTotals(db, projectId, { days: 14, now }),
      launchHealth(db, projectId, { days: 7, now }),
      launchHealth(db, projectId, { days: 14, now }),
      activeDevices(db, projectId, { days: 7, now }),
      activeDevices(db, projectId, { days: 14, now }),
    ]);
  return {
    failures,
    sessions,
    launches,
    reasons,
    rollbacks,
    health: { 7: health7, 14: health14 },
    devices: { 7: devices7, 14: devices14 },
    now,
  };
}

export async function readCrashes(db: D1Database, projectId: string) {
  const now = Date.now();
  const [free, groups, breakdowns] = await Promise.all([
    crashFree(db, projectId, { now }),
    listCrashGroups(db, projectId, { now }),
    crashBreakdowns(db, projectId, { now }),
  ]);
  return { free, groups, breakdowns, now };
}

export async function readCrash(db: D1Database, projectId: string, appId: string, groupId: string) {
  const now = Date.now();
  const detail = await getCrashGroup(db, projectId, appId, groupId, now);
  if (!detail) return null;
  return { ...detail, now };
}
