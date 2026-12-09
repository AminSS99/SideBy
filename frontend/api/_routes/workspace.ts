/**
 * Consolidated workspace/project API for Hobby-plan function limits.
 * Rewrites preserve /api/workspaces and /api/projects.
 */
import type { VercelRequest, VercelResponse } from "@vercel/node";
import { z } from "zod";
import { and, eq } from "drizzle-orm";
import { requireAuth } from "../_lib/auth.js";
import { canAccessWorkspace, getAccessibleWorkspaces } from "../_lib/db-auth.js";
import { createOrLinkSnapSolveWorkspace } from "../_lib/snapsolve-core.js";
import { lookupClerkEmailVerification } from "../_lib/clerk-email.js";
import { sendJson } from "../_lib/sideby.js";
import { logger } from "../_lib/log.js";
import { createDbClient } from "../../src/db/index.js";
import { memberships, projects, users, workspaces } from "../../src/db/schema.js";
import { asciiSlug } from "../../src/lib/text.js";

export const config = {
  runtime: "nodejs",
  maxDuration: 15,
};

const CreateProjectSchema = z.object({
  workspaceId: z.string().trim().min(1, "workspaceId is required.").max(128),
  name: z.string().trim().min(1, "Project name is required.").max(160),
  description: z.string().trim().max(2000).optional(),
});

const CreateWorkspaceSchema = z.object({
  name: z.string().trim().min(1, "Workspace name is required.").max(160),
  slug: z.string().trim().max(80).optional(),
  ownerType: z.enum(["user", "org"]).optional(),
  ownerId: z.string().trim().max(128).optional(),
});

const UpdateWorkspaceSchema = z.object({
  workspaceId: z.string().trim().min(1, "workspaceId is required.").max(128),
  name: z.string().trim().min(1).max(160).optional(),
  slug: z.string().trim().max(80).optional(),
});

function setCorsHeaders(res: VercelResponse, req: VercelRequest) {
  const origin = getSingleHeader(req.headers.origin);
  const requestHost = getSingleHeader(req.headers["x-forwarded-host"]) || getSingleHeader(req.headers.host);
  const allowedOrigins = getAllowedOrigins(requestHost);

  if (origin && allowedOrigins.has(origin)) {
    res.setHeader("Access-Control-Allow-Origin", origin);
    res.setHeader("Vary", "Origin");
  }

  res.setHeader("Access-Control-Allow-Methods", "GET, POST, PATCH, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type, Authorization, X-SideBy-CSRF");
  res.setHeader("Access-Control-Allow-Credentials", "true");
}

function getSingleHeader(value: string | string[] | undefined) {
  return Array.isArray(value) ? value[0] : value;
}

function getAllowedOrigins(requestHost?: string) {
  const origins = new Set<string>();
  const appUrl = process.env.VITE_APP_URL || process.env.NEXT_PUBLIC_APP_URL;

  if (appUrl) {
    origins.add(appUrl.replace(/\/+$/, ""));
  }

  if (requestHost) {
    origins.add(`https://${requestHost}`);
    if (process.env.NODE_ENV !== "production") {
      origins.add(`http://${requestHost}`);
    }
  }

  if (process.env.NODE_ENV !== "production") {
    origins.add("http://localhost:5173");
    origins.add("http://127.0.0.1:5173");
  }

  return origins;
}

export default async function handler(
  request: VercelRequest,
  response: VercelResponse,
) {
  setCorsHeaders(response, request);

  if (request.method === "OPTIONS") {
    return response.status(204).end();
  }

  const resource = getQueryValue(request.query.resource);

  if (resource === "projects") {
    return handleProjects(request, response);
  }

  if (resource === "workspaces") {
    return handleWorkspaces(request, response);
  }

  return response.status(404).json({ error: "Unknown workspace resource." });
}

async function handleProjects(
  request: VercelRequest,
  response: VercelResponse,
) {
  try {
    const auth = await requireAuth(request);
    const db = createDbClient();

    if (request.method === "GET") {
      const workspaceId = getQueryValue(request.query.workspaceId);

      if (!workspaceId) {
        return response.status(400).json({ error: "workspaceId query parameter is required." });
      }

      const hasAccess = await canAccessWorkspace(db, auth.userId, workspaceId);
      if (!hasAccess) {
        return response.status(403).json({ error: "Not authorized to access this workspace." });
      }

      const list = await db
        .select()
        .from(projects)
        .where(eq(projects.workspaceId, workspaceId))
        .orderBy(projects.createdAt);

      return response.status(200).json({ projects: list });
    }

    if (request.method === "POST") {
      const body = CreateProjectSchema.parse(request.body || {});

      const hasAccess = await canAccessWorkspace(db, auth.userId, body.workspaceId);
      if (!hasAccess) {
        return response.status(403).json({ error: "Not authorized to create projects in this workspace." });
      }

      const inserted = await db
        .insert(projects)
        .values({
          workspaceId: body.workspaceId,
          createdBy: auth.userId,
          name: body.name.trim(),
          description: body.description?.trim() || null,
        })
        .returning();

      return response.status(201).json({ project: inserted[0] });
    }

    return sendJson(response, { error: "Method not allowed" }, 405);
  } catch (error) {
    if (error instanceof z.ZodError) {
      return sendJson(response, { error: error.issues[0]?.message || "Invalid request body." }, 400);
    }
    return sendJson(
      response,
      { error: error instanceof Error ? error.message : "Internal server error." },
      getErrorStatus(error),
    );
  }
}

async function handleWorkspaces(
  request: VercelRequest,
  response: VercelResponse,
) {
  try {
    const auth = await requireAuth(request);
    const db = createDbClient();

    if (request.method === "GET") {
      const list = await getAccessibleWorkspaces(db, auth.userId);
      return response.status(200).json({ workspaces: list });
    }

    if (request.method === "POST") {
      const body = CreateWorkspaceSchema.parse(request.body || {});
      const name = body.name?.trim();

      const slugBase = asciiSlug(body.slug || name, "workspace").slice(0, 40);

      const slug = `${slugBase}-${Date.now().toString(36)}`;
      const ownerType = body.ownerType || "user";
      let ownerId: string;

      if (ownerType === "user") {
        ownerId = auth.userId;
      } else {
        const targetOrgId = body.ownerId || auth.orgId;
        if (!targetOrgId) {
          return response.status(400).json({ error: "ownerId is required for organization workspaces." });
        }
        const [membership] = await db
          .select({ id: memberships.id })
          .from(memberships)
          .where(and(eq(memberships.userId, auth.userId), eq(memberships.organizationId, targetOrgId)))
          .limit(1);

        if (!membership && auth.orgId !== targetOrgId) {
          return response.status(403).json({ error: "Not authorized to create workspace for this organization." });
        }
        ownerId = targetOrgId;
      }

      const inserted = await db
        .insert(workspaces)
        .values({
          ownerId,
          ownerType,
          name,
          slug,
          plan: "free",
        })
        .returning();

      const workspace = inserted[0];
      try {
        const [user] = await db
          .select({ email: users.email })
          .from(users)
          .where(eq(users.id, auth.userId))
          .limit(1);

        const email = user?.email ?? null;
        const verified = await lookupClerkEmailVerification(auth.userId, email);

        const snapSolveWorkspace = await createOrLinkSnapSolveWorkspace({
          clerkUserId: auth.userId,
          email: email ?? verified.email,
          emailVerified: verified.emailVerified,
          externalOwnerId: ownerId,
          externalWorkspaceId: workspace.id,
          workspaceName: name,
          metadata: {
            local_workspace_slug: slug,
            owner_type: ownerType,
          },
        });

        if (snapSolveWorkspace) {
          const [syncedWorkspace] = await db
            .update(workspaces)
            .set({
              snapsolveWorkspaceId: snapSolveWorkspace.workspace_id,
              snapsolveWorkspaceSlug: snapSolveWorkspace.workspace_slug ?? null,
              snapsolveWorkspaceStatus: snapSolveWorkspace.status,
              snapsolveSyncError: snapSolveWorkspace.reason ?? null,
              updatedAt: new Date(),
            })
            .where(eq(workspaces.id, workspace.id))
            .returning();

          return response.status(201).json({ workspace: syncedWorkspace });
        }

        const [pendingWorkspace] = await db
          .update(workspaces)
          .set({
            snapsolveWorkspaceStatus: "sync_unavailable",
            snapsolveSyncError: "SnapSolve Core is not configured or did not accept the workspace link.",
            updatedAt: new Date(),
          })
          .where(eq(workspaces.id, workspace.id))
          .returning();

        return response.status(201).json({ workspace: pendingWorkspace });
      } catch (error) {
        logger.warn("SideBy workspace created without SnapSolve workspace link", {
          error: error instanceof Error ? error.message : String(error),
          userId: auth.userId,
          workspaceId: workspace.id,
        });
      }

      return response.status(201).json({ workspace: inserted[0] });
    }

    if (request.method === "PATCH") {
      const body = UpdateWorkspaceSchema.parse(request.body || {});

      const [existingWorkspace] = await db
        .select()
        .from(workspaces)
        .where(eq(workspaces.id, body.workspaceId))
        .limit(1);

      if (!existingWorkspace) {
        return response.status(404).json({ error: "Workspace not found." });
      }

      if (existingWorkspace.ownerType === "user") {
        if (existingWorkspace.ownerId !== auth.userId) {
          return response.status(403).json({ error: "Not authorized to update this workspace." });
        }
      } else {
        const [mem] = await db
          .select({ role: memberships.role })
          .from(memberships)
          .where(and(eq(memberships.userId, auth.userId), eq(memberships.organizationId, existingWorkspace.ownerId)))
          .limit(1);
        const tokenIsAdminOfThisOrg = auth.orgId === existingWorkspace.ownerId && (auth.orgRole === "admin" || auth.orgRole === "org:admin");
        const isAdmin = mem?.role === "admin" || mem?.role === "owner" || tokenIsAdminOfThisOrg;
        if (!isAdmin) {
          return response.status(403).json({ error: "Only organization admins can update workspace settings." });
        }
      }

      const name = body.name?.trim();
      const slug = body.slug ? asciiSlug(body.slug).slice(0, 60) : undefined;

      const [workspace] = await db
        .update(workspaces)
        .set({
          ...(name ? { name } : {}),
          ...(slug ? { slug } : {}),
          updatedAt: new Date(),
        })
        .where(eq(workspaces.id, body.workspaceId))
        .returning();

      return response.status(200).json({ workspace });
    }

    return sendJson(response, { error: "Method not allowed" }, 405);
  } catch (error) {
    if (error instanceof z.ZodError) {
      return sendJson(response, { error: error.issues[0]?.message || "Invalid request body." }, 400);
    }
    return sendJson(
      response,
      { error: error instanceof Error ? error.message : "Internal server error." },
      getErrorStatus(error),
    );
  }
}

function getQueryValue(value: string | string[] | undefined) {
  return Array.isArray(value) ? value[0] : value;
}

function getErrorStatus(error: unknown) {
  if (error instanceof Error && "statusCode" in error) {
    return (error as Error & { statusCode: number }).statusCode;
  }
  return 500;
}
