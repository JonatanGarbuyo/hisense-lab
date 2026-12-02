import type { D1Database } from '@cloudflare/workers-types';
import {
  AdminPasswordPolicyHistoryEntrySchema,
  type AdminPasswordPolicyEditRequest,
  type AdminPasswordPolicyHistory,
  type AdminPasswordPolicySaveResult,
  type PasswordPolicy,
} from './contract.js';
import { readEffectivePasswordPolicy } from './password-policy.js';

const PasswordPolicyAuditMetadataSchema = AdminPasswordPolicyHistoryEntrySchema.omit({
  changedAt: true,
});

export type SaveAdminPasswordPolicyOutcome =
  | { readonly kind: 'success'; readonly value: AdminPasswordPolicySaveResult }
  | { readonly kind: 'precondition-required' }
  | { readonly kind: 'bad-request' }
  | { readonly kind: 'stale-revision' }
  | { readonly kind: 'internal-error' };

type SaveFailure = Exclude<SaveAdminPasswordPolicyOutcome, { readonly kind: 'success' }>['kind'];

function parseRevision(value: string | undefined): number | SaveFailure {
  if (value === undefined) return 'precondition-required';
  const match = /^"(0|[1-9][0-9]*)"$/.exec(value);
  if (match === null) return 'bad-request';
  const revision = Number(match[1]);
  return Number.isSafeInteger(revision) ? revision : 'bad-request';
}

function samePolicy(left: PasswordPolicy, right: PasswordPolicy): boolean {
  return (
    left.minLength === right.minLength &&
    left.maxLength === right.maxLength &&
    left.minUppercase === right.minUppercase &&
    left.minLowercase === right.minLowercase &&
    left.minDigits === right.minDigits &&
    left.minSymbols === right.minSymbols
  );
}

export async function saveAdminPasswordPolicy(input: {
  readonly db: D1Database;
  readonly deploymentPolicy: PasswordPolicy;
  readonly administrator: { readonly id: string; readonly name: string; readonly email: string };
  readonly policy: AdminPasswordPolicyEditRequest;
  readonly ifMatch: string | undefined;
  readonly requestId: string;
}): Promise<SaveAdminPasswordPolicyOutcome> {
  const expectedRevision = parseRevision(input.ifMatch);
  if (typeof expectedRevision !== 'number') return { kind: expectedRevision };

  let current: Awaited<ReturnType<typeof readEffectivePasswordPolicy>>;
  try {
    current = await readEffectivePasswordPolicy(input.db, input.deploymentPolicy);
  } catch {
    return { kind: 'internal-error' };
  }
  if (expectedRevision !== current.revision) return { kind: 'stale-revision' };
  if (samePolicy(current.policy, input.policy)) {
    return {
      kind: 'success',
      value: { ...current, changed: false },
    };
  }

  const nextRevision = current.revision + 1;
  const mutationToken = crypto.randomUUID();
  const occurredAt = Date.now();
  const metadata = JSON.stringify({
    actor: input.administrator,
    previousPolicy: current.policy,
    policy: input.policy,
    revision: nextRevision,
  });
  const policyJson = JSON.stringify(input.policy);
  const mutation =
    current.source === 'database'
      ? input.db
          .prepare(
            `UPDATE password_policy_override
             SET policy_json = ?, revision = ?, mutation_token = ?
             WHERE id = 1 AND revision = ?`,
          )
          .bind(policyJson, nextRevision, mutationToken, current.revision)
      : input.db
          .prepare(
            `INSERT INTO password_policy_override (id, policy_json, revision, mutation_token)
             VALUES (1, ?, ?, ?)
             ON CONFLICT(id) DO NOTHING`,
          )
          .bind(policyJson, nextRevision, mutationToken);
  const audit = input.db
    .prepare(
      `INSERT INTO identity_event
       (id, version, type, occurred_at, actor_realm, actor_id, subject_realm, subject_id,
        result, request_id, problem_code, metadata)
       SELECT ?, 1, 'admin-password-policy-updated', ?, 'administrator', ?, 'deployment',
              'password-policy', 'success', ?, NULL, ?
       WHERE EXISTS (
         SELECT 1 FROM password_policy_override
         WHERE id = 1 AND revision = ? AND mutation_token = ?
       )`,
    )
    .bind(
      crypto.randomUUID(),
      occurredAt,
      input.administrator.id,
      input.requestId,
      metadata,
      nextRevision,
      mutationToken,
    );

  try {
    const [mutationResult, auditResult] = await input.db.batch([mutation, audit]);
    if ((mutationResult?.meta.changes ?? 0) !== 1) return { kind: 'stale-revision' };
    if ((auditResult?.meta.changes ?? 0) !== 1) return { kind: 'internal-error' };
  } catch {
    return { kind: 'internal-error' };
  }

  return {
    kind: 'success',
    value: {
      policy: input.policy,
      source: 'database',
      revision: nextRevision,
      changed: true,
    },
  };
}

export async function readAdminPasswordPolicyHistory(
  db: D1Database,
): Promise<AdminPasswordPolicyHistory> {
  const rows = await db
    .prepare(
      `SELECT actor_id, occurred_at, metadata
       FROM identity_event
       WHERE type = 'admin-password-policy-updated' AND version = 1
         AND actor_realm = 'administrator' AND result = 'success'
       ORDER BY occurred_at DESC, id DESC`,
    )
    .all<{ actor_id: string; occurred_at: number; metadata: string | null }>();
  const items = rows.results.map((row) => {
    if (row.metadata === null) throw new Error('Password policy audit metadata is missing.');
    const metadata: unknown = JSON.parse(row.metadata);
    const parsedMetadata = PasswordPolicyAuditMetadataSchema.parse(metadata);
    const entry = AdminPasswordPolicyHistoryEntrySchema.parse({
      actor: parsedMetadata.actor,
      changedAt: new Date(row.occurred_at).toISOString(),
      previousPolicy: parsedMetadata.previousPolicy,
      policy: parsedMetadata.policy,
      revision: parsedMetadata.revision,
    });
    if (entry.actor.id !== row.actor_id) throw new Error('Password policy actor does not match.');
    return entry;
  });
  return { items };
}
