import { nowIso } from "../api/http.ts";

export interface AuditActor {
  orgId: string;
  userId?: string;
  tokenId?: string;
}

/** Run immediately after the mutation in the same D1 batch. */
export function auditWrite(
  db: D1Database,
  actor: AuditActor,
  projectId: string | null,
  action: string,
  targetId: string,
): D1PreparedStatement {
  return db
    .prepare(
      `INSERT INTO audit_log (org_id, project_id, actor_user_id, actor_token_id, action, target_id, created_at)
     SELECT ?1, ?2, ?3, ?4, ?5, ?6, ?7 WHERE changes() > 0`,
    )
    .bind(
      actor.orgId,
      projectId,
      actor.userId ?? null,
      actor.tokenId ?? null,
      action,
      targetId,
      nowIso(),
    );
}
