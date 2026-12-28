/**
 * Drizzle authorization helpers for SideBy.
 * All queries must go through these guards.
 */
import { eq, and, or, inArray } from "drizzle-orm";
import type { DbClient } from "../../src/db/index.js";
import {
  workspaces,
  projects,
  comparisons,
  memberships,
  users,
} from "../../src/db/schema.js";

// ─── Workspace Access ───────────────────────────────────────────────────────

export async function getAccessibleWorkspaces(db: DbClient, userId: string) {
  // Personal workspaces
  const personal = await db
    .select()
    .from(workspaces)
    .where(and(eq(workspaces.ownerType, "user"), eq(workspaces.ownerId, userId)));

  // Team workspaces via memberships
  const memberOrgs = await db
    .select({ orgId: memberships.organizationId })
    .from(memberships)
    .where(eq(memberships.userId, userId));

  const orgIds = memberOrgs.map((m) => m.orgId);

  const team =
    orgIds.length > 0
      ? await db
          .select()
          .from(workspaces)
          .where(and(eq(workspaces.ownerType, "org"), inArray(workspaces.ownerId, orgIds)))
      : [];

  return [...personal, ...team];
}

export async function getAccessibleWorkspaceIds(db: DbClient, userId: string): Promise<string[]> {
  const [personal, memberOrgs] = await Promise.all([
    db
      .select({ id: workspaces.id })
      .from(workspaces)
      .where(and(eq(workspaces.ownerType, "user"), eq(workspaces.ownerId, userId))),
    db
      .select({ orgId: memberships.organizationId })
      .from(memberships)
      .where(eq(memberships.userId, userId)),
  ]);
  const orgIds = memberOrgs.map((m) => m.orgId);
  const team =
    orgIds.length > 0
      ? await db
          .select({ id: workspaces.id })
          .from(workspaces)
          .where(and(eq(workspaces.ownerType, "org"), inArray(workspaces.ownerId, orgIds)))
      : [];
  return [...personal.map((w) => w.id), ...team.map((w) => w.id)];
}

export async function canAccessWorkspace(
  db: DbClient,
  userId: string,
  workspaceId: string,
): Promise<boolean> {
  const ws = await db
    .select({ ownerType: workspaces.ownerType, ownerId: workspaces.ownerId })
    .from(workspaces)
    .where(eq(workspaces.id, workspaceId))
    .limit(1);

  if (ws.length === 0) return false;

  const workspace = ws[0];

  // Owns personal workspace
  if (workspace.ownerType === "user" && workspace.ownerId === userId) {
    return true;
  }

  // Is member of org workspace
  if (workspace.ownerType === "org") {
    const mem = await db
      .select({ id: memberships.id })
      .from(memberships)
      .where(
        and(
          eq(memberships.userId, userId),
          eq(memberships.organizationId, workspace.ownerId),
        ),
      )
      .limit(1);
    return mem.length > 0;
  }

  return false;
}

export async function canAdminWorkspace(
  db: DbClient,
  userId: string,
  workspaceId: string,
  authOrgId?: string | null,
  authOrgRole?: string | null,
): Promise<boolean> {
  const ws = await db
    .select({ ownerType: workspaces.ownerType, ownerId: workspaces.ownerId })
    .from(workspaces)
    .where(eq(workspaces.id, workspaceId))
    .limit(1);

  if (ws.length === 0) return false;

  const workspace = ws[0];

  if (workspace.ownerType === "user") {
    return workspace.ownerId === userId;
  }

  if (workspace.ownerType === "org") {
    const mem = await db
      .select({ role: memberships.role })
      .from(memberships)
      .where(
        and(
          eq(memberships.userId, userId),
          eq(memberships.organizationId, workspace.ownerId),
        ),
      )
      .limit(1);

    if (mem.length > 0 && (mem[0].role === "owner" || mem[0].role === "admin")) {
      return true;
    }

    if (
      authOrgId === workspace.ownerId &&
      (authOrgRole === "owner" || authOrgRole === "admin" || authOrgRole === "org:admin")
    ) {
      return true;
    }
  }

  return false;
}

// ─── Project Access ─────────────────────────────────────────────────────────

export async function canAccessProject(
  db: DbClient,
  userId: string,
  projectId: string,
  requiredWorkspaceId?: string,
): Promise<boolean> {
  const proj = await db
    .select({ workspaceId: projects.workspaceId })
    .from(projects)
    .where(eq(projects.id, projectId))
    .limit(1);

  if (proj.length === 0) return false;
  if (requiredWorkspaceId && proj[0].workspaceId !== requiredWorkspaceId) return false;

  return canAccessWorkspace(db, userId, proj[0].workspaceId);
}

// ─── Comparison Access ──────────────────────────────────────────────────────

export async function canAccessComparison(
  db: DbClient,
  userId: string | null,
  comparisonId: string,
): Promise<boolean> {
  const comp = await db
    .select({
      visibility: comparisons.visibility,
      workspaceId: comparisons.workspaceId,
      clerkUserId: comparisons.clerkUserId,
    })
    .from(comparisons)
    .where(eq(comparisons.id, comparisonId))
    .limit(1);

  if (comp.length === 0) return false;

  const c = comp[0];

  if (c.visibility === "public") return true;
  if (!userId) return false;

  // When scoped to a workspace, enforce current workspace/org membership
  // rather than allowing a departed creator to bypass org removal.
  if (c.workspaceId) {
    return canAccessWorkspace(db, userId, c.workspaceId);
  }

  // Legacy workspace-less comparison owned directly by the user
  return c.clerkUserId === userId;
}

/**
 * Checks whether the authenticated user owns the comparison or belongs to its
 * workspace. Unlike `canAccessComparison`, this NEVER grants access solely
 * because `visibility === "public"`. Use this for private team notes, version
 * history, internal telemetry, and member-only collaboration features.
 */
export async function canAccessComparisonAsMember(
  db: DbClient,
  userId: string | null,
  comparisonId: string,
): Promise<boolean> {
  if (!userId) return false;

  const comp = await db
    .select({
      clerkUserId: comparisons.clerkUserId,
      workspaceId: comparisons.workspaceId,
    })
    .from(comparisons)
    .where(eq(comparisons.id, comparisonId))
    .limit(1);

  if (comp.length === 0) return false;

  const c = comp[0];
  if (c.workspaceId) {
    return canAccessWorkspace(db, userId, c.workspaceId);
  }

  return c.clerkUserId === userId;
}

export async function canMutateComparison(
  db: DbClient,
  userId: string,
  comparisonId: string,
): Promise<boolean> {
  const comp = await db
    .select({
      workspaceId: comparisons.workspaceId,
      clerkUserId: comparisons.clerkUserId,
    })
    .from(comparisons)
    .where(eq(comparisons.id, comparisonId))
    .limit(1);

  if (comp.length === 0) return false;

  const c = comp[0];

  // When scoped to a workspace, enforce current workspace/org membership
  // before honoring creator or admin permissions.
  if (c.workspaceId) {
    const ws = await db
      .select({ ownerType: workspaces.ownerType, ownerId: workspaces.ownerId })
      .from(workspaces)
      .where(eq(workspaces.id, c.workspaceId))
      .limit(1);

    if (ws.length === 0) return false;
    const workspace = ws[0];

    if (workspace.ownerType === "user") {
      return workspace.ownerId === userId;
    }

    if (workspace.ownerType === "org") {
      const mem = await db
        .select({ role: memberships.role })
        .from(memberships)
        .where(
          and(
            eq(memberships.userId, userId),
            eq(memberships.organizationId, workspace.ownerId),
          ),
        )
        .limit(1);

      if (mem.length === 0) return false;
      const role = mem[0].role;
      return c.clerkUserId === userId || role === "owner" || role === "admin";
    }

    return false;
  }

  // Legacy workspace-less comparison
  return c.clerkUserId === userId;
}

// ─── User Sync ──────────────────────────────────────────────────────────────

/**
 * Make sure a `users` row exists for an authenticated Clerk user. Tables such
 * as consent_records reference users(id), but the Clerk webhook that creates
 * the row can arrive after a brand-new user's first request. Never overwrites
 * profile fields the webhook already wrote.
 */
export async function ensureUserRow(db: DbClient, userId: string): Promise<void> {
  await db.insert(users).values({ id: userId }).onConflictDoNothing({ target: users.id });
}

export async function upsertUser(
  db: DbClient,
  payload: {
    id: string;
    email?: string | null;
    name?: string | null;
    avatarUrl?: string | null;
  },
) {
  await db
    .insert(users)
    .values({
      id: payload.id,
      email: payload.email ?? null,
      name: payload.name ?? null,
      avatarUrl: payload.avatarUrl ?? null,
    })
    .onConflictDoUpdate({
      target: users.id,
      set: {
        email: payload.email ?? null,
        name: payload.name ?? null,
        avatarUrl: payload.avatarUrl ?? null,
      },
    });
}
