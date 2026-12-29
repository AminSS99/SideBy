import type { VercelRequest, VercelResponse } from "@vercel/node";
import { initServerSentry, Sentry } from "./_lib/sentry.js";
import { flushBetterStackLogs, logger } from "./_lib/log.js";

// Initialize Sentry at module level
initServerSentry();

export const config = {
  runtime: "nodejs",
  // This catch-all owns the lifetime of waitUntil research jobs as well as
  // requests. Match the pipeline's five-minute budget; child route configs
  // do not override the deployed catch-all function's duration.
  maxDuration: 300,
  api: {
    bodyParser: {
      sizeLimit: "1mb",
    },
  },
};

type ApiHandler = (req: VercelRequest, res: VercelResponse) => unknown | Promise<unknown>;
type RouteLoader = () => Promise<{ default: ApiHandler }>;

const handlerCache = new Map<RouteLoader, Promise<ApiHandler>>();

function invokeLazy(loader: RouteLoader, request: VercelRequest, response: VercelResponse) {
  let pending = handlerCache.get(loader);
  if (!pending) {
    pending = loader()
      .then((mod) => mod.default)
      .catch((error) => {
        // Evict failed imports so transient errors do not poison a warm instance.
        handlerCache.delete(loader);
        throw error;
      });
    handlerCache.set(loader, pending);
  }
  return pending.then((routeHandler) => routeHandler(request, response));
}

// Static string literals inside thunks keep @vercel/nft tracing intact inside
// the single catch-all serverless function while avoiding eager evaluation of
// all 82 routes on lightweight calls (/api/health, /api/csrf, /api/logos, etc.).
const routes = {
  comparisonsIndex: () => import("./_routes/comparisons/index.js"),
  comparisonsBySlug: () => import("./_routes/comparisons/by-slug/[slug].js"),
  comparisonsId: () => import("./_routes/comparisons/[id].js"),
  comparisonsIdActions: () => import("./_routes/comparisons/[id]/actions.js"),
  comparisonsIdDiff: () => import("./_routes/comparisons/[id]/diff.js"),
  comparisonsIdManage: () => import("./_routes/comparisons/[id]/manage.js"),
  comparisonsIdNotes: () => import("./_routes/comparisons/[id]/notes.js"),
  comparisonsIdVersions: () => import("./_routes/comparisons/[id]/versions.js"),
  comparisonsIdVisibility: () => import("./_routes/comparisons/[id]/visibility.js"),
  comparisonsIdTranslate: () => import("./_routes/comparisons/[id]/translate.js"),
  comparisonsIdPublicSnapshot: () => import("./_routes/comparisons/[id]/public-snapshot.js"),
  comparisonsValidate: () => import("./_routes/comparisons/validate.js"),
  comparisonsIdVotes: () => import("./_routes/comparisons/[id]/votes.js"),
  comparisonsIdFactFlags: () => import("./_routes/comparisons/[id]/fact-flags.js"),
  comparisonsIdInsights: () => import("./_routes/comparisons/[id]/insights.js"),
  comparisonsIdBenchmarks: () => import("./_routes/comparisons/[id]/benchmarks.js"),
  comparisonsIdImages: () => import("./_routes/comparisons/[id]/images.js"),
  comparisonsIdRelated: () => import("./_routes/comparisons/[id]/related.js"),
  comparisonsIdActivity: () => import("./_routes/comparisons/[id]/activity.js"),
  comparisonsIdPriceHistory: () => import("./_routes/comparisons/[id]/price-history.js"),

  collections: () => import("./_routes/collections.js"),
  publicCollections: () => import("./_routes/public-collections.js"),
  priorityProfiles: () => import("./_routes/priority-profiles.js"),
  comparisonTemplates: () => import("./_routes/comparison-templates.js"),
  priceAlerts: () => import("./_routes/price-alerts.js"),
  notifications: () => import("./_routes/notifications.js"),
  preferences: () => import("./_routes/preferences.js"),
  aiLedger: () => import("./_routes/ai-ledger.js"),
  library: () => import("./_routes/library.js"),

  v1ComparisonsIndex: () => import("./_routes/v1/comparisons/index.js"),
  v1ComparisonsId: () => import("./_routes/v1/comparisons/[id].js"),
  v1ComparisonsIdExport: () => import("./_routes/v1/comparisons/[id]/export.js"),
  v1ComparisonsIdFollowups: () => import("./_routes/v1/comparisons/[id]/followups.js"),

  webhooksClerk: () => import("./_routes/webhooks/clerk.js"),
  webhooksSubscriptions: () => import("./_routes/webhooks/subscriptions.js"),
  webhooksSubscriptionsId: () => import("./_routes/webhooks/subscriptions/[id].js"),

  billingCheckout: () => import("./_routes/billing/checkout.js"),
  billingLifecycle: () => import("./_routes/billing/lifecycle.js"),
  billingPortal: () => import("./_routes/billing/portal.js"),

  account: () => import("./_routes/account.js"),
  apiKeys: () => import("./_routes/api-keys.js"),
  apiKeysId: () => import("./_routes/api-keys/[id].js"),
  chat: () => import("./_routes/chat.js"),
  comparisonContext: () => import("./_routes/comparison-context.js"),
  consent: () => import("./_routes/consent.js"),
  csrf: () => import("./_routes/csrf.js"),
  decisionMatrices: () => import("./_routes/decision-matrices.js"),
  ecosystemSession: () => import("./_routes/ecosystem-session.js"),
  feedback: () => import("./_routes/feedback.js"),
  health: () => import("./_routes/health.js"),
  healthDb: () => import("./_routes/health/db.js"),
  integrationsSlack: () => import("./_routes/integrations/slack.js"),
  jobsDrain: () => import("./_routes/jobs/drain.js"),
  jobsEngagement: () => import("./_routes/jobs/engagement.js"),
  knowledge: () => import("./_routes/knowledge.js"),
  openapi: () => import("./_routes/openapi.js"),
  prompts: () => import("./_routes/prompts.js"),
  pushSubscribe: () => import("./_routes/push/subscribe.js"),
  pushUnsubscribe: () => import("./_routes/push/unsubscribe.js"),
  pushStatus: () => import("./_routes/push/status.js"),
  pushActivity: () => import("./_routes/push/activity.js"),
  pushPreferences: () => import("./_routes/push/preferences.js"),
  pushTestSend: () => import("./_routes/push/test-send.js"),
  pushApnsDevices: () => import("./_routes/push/apns/devices.js"),
  pushApnsLiveActivities: () => import("./_routes/push/apns/live-activities.js"),
  appleAppSiteAssociation: () => import("./_routes/apple-app-site-association.js"),
  assetlinks: () => import("./_routes/assetlinks.js"),
  missingAsset: () => import("./_routes/missing-asset.js"),
  handoff: () => import("./_routes/handoff.js"),
  syncEvents: () => import("./_routes/sync/events.js"),
  discoveriesCurrent: () => import("./_routes/discoveries/current.js"),
  discoveriesEvent: () => import("./_routes/discoveries/event.js"),
  search: () => import("./_routes/search.js"),
  webSearch: () => import("./_routes/web-search.js"),
  logos: () => import("./_routes/logos.js"),
  seoSitemap: () => import("./_routes/seo/sitemap.js"),
  seoPage: () => import("./_routes/seo/page.js"),
  settings: () => import("./_routes/settings.js"),
  sourceFeedback: () => import("./_routes/source-feedback.js"),
  team: () => import("./_routes/team.js"),
  usage: () => import("./_routes/usage.js"),
  watchlists: () => import("./_routes/watchlists.js"),
  watchlistsRun: () => import("./_routes/watchlists-run.js"),
  workspace: () => import("./_routes/workspace.js"),
} satisfies Record<string, RouteLoader>;

const resourceHandlers: Record<string, RouteLoader> = {
  collections: routes.collections,
  "priority-profiles": routes.priorityProfiles,
  "comparison-templates": routes.comparisonTemplates,
  "price-alerts": routes.priceAlerts,
  notifications: routes.notifications,
};

const actionSegments: Record<string, Set<string>> = {
  "price-alerts": new Set(["evaluate"]),
  notifications: new Set(["read-all"]),
};

const singleHandlers: Record<string, RouteLoader> = {
  account: routes.account,
  chat: routes.chat,
  "comparison-context": routes.comparisonContext,
  consent: routes.consent,
  csrf: routes.csrf,
  "decision-matrices": routes.decisionMatrices,
  feedback: routes.feedback,
  health: routes.health,
  knowledge: routes.knowledge,
  openapi: routes.openapi,
  prompts: routes.prompts,
  search: routes.search,
  settings: routes.settings,
  "source-feedback": routes.sourceFeedback,
  team: routes.team,
  usage: routes.usage,
  watchlists: routes.watchlists,
  "web-search": routes.webSearch,
  "watchlists-run": routes.watchlistsRun,
  workspace: routes.workspace,
  preferences: routes.preferences,
  "ai-ledger": routes.aiLedger,
  library: routes.library,
  logos: routes.logos,
};

export default async function handler(
  request: VercelRequest,
  response: VercelResponse,
) {
  try {
    await routeRequest(request, response);
  } catch (error) {
    logger.error("Unhandled API error", error instanceof Error ? error : undefined);
    Sentry.captureException(error);
    // Ensure all Sentry events are sent before lambdas exit
    await Sentry.flush(2000);

    return response.status(500).json({
      error: "Internal Server Error",
    });
  } finally {
    await flushBetterStackLogs();
  }
}

async function routeRequest(
  request: VercelRequest,
  response: VercelResponse,
) {
  const pathParam = request.query.path || request.query['...path'];
  let path: string[] = [];
  if (Array.isArray(pathParam)) {
    path = pathParam;
  } else if (typeof pathParam === "string") {
    path = pathParam.split("/").filter(Boolean);
  }

  if (path.length === 0) {
    return response.status(404).json({ error: "Not found" });
  }

  const [segment0, segment1, segment2, segment3] = path;

  // Comparisons
  if (segment0 === "comparisons") {
    if (segment1 === "validate") {
      return invokeLazy(routes.comparisonsValidate, request, response);
    }
    if (segment1 === "create") {
      return invokeLazy(routes.comparisonsIndex, request, response);
    }
    if (segment1 === "taxonomy") {
      request.query.action = "taxonomy";
      return invokeLazy(routes.comparisonsIndex, request, response);
    }
    if (segment1 === "by-slug" && segment2) {
      request.query.slug = segment2;
      return invokeLazy(routes.comparisonsBySlug, request, response);
    }
    if (segment1) {
      request.query.id = segment1;
      if (segment2 === "actions") return invokeLazy(routes.comparisonsIdActions, request, response);
      if (segment2 === "diff") return invokeLazy(routes.comparisonsIdDiff, request, response);
      if (segment2 === "manage") return invokeLazy(routes.comparisonsIdManage, request, response);
      if (segment2 === "notes") return invokeLazy(routes.comparisonsIdNotes, request, response);
      if (segment2 === "public-snapshot") return invokeLazy(routes.comparisonsIdPublicSnapshot, request, response);
      if (segment2 === "versions") return invokeLazy(routes.comparisonsIdVersions, request, response);
      if (segment2 === "visibility") return invokeLazy(routes.comparisonsIdVisibility, request, response);
      if (segment2 === "translate") return invokeLazy(routes.comparisonsIdTranslate, request, response);
      if (segment2 === "votes") {
        if (segment3) request.query.sub = segment3;
        return invokeLazy(routes.comparisonsIdVotes, request, response);
      }
      if (segment2 === "fact-flags") return invokeLazy(routes.comparisonsIdFactFlags, request, response);
      if (segment2 === "insights") return invokeLazy(routes.comparisonsIdInsights, request, response);
      if (segment2 === "benchmarks") return invokeLazy(routes.comparisonsIdBenchmarks, request, response);
      if (segment2 === "images") return invokeLazy(routes.comparisonsIdImages, request, response);
      if (segment2 === "related") return invokeLazy(routes.comparisonsIdRelated, request, response);
      if (segment2 === "activity") return invokeLazy(routes.comparisonsIdActivity, request, response);
      if (segment2 === "price-history") return invokeLazy(routes.comparisonsIdPriceHistory, request, response);
      return invokeLazy(routes.comparisonsId, request, response);
    }
    return invokeLazy(routes.comparisonsIndex, request, response);
  }

  // Workspaces / Projects
  if (segment0 === "workspaces") {
    request.query.resource = "workspaces";
    return invokeLazy(routes.workspace, request, response);
  }
  if (segment0 === "projects") {
    request.query.resource = "projects";
    return invokeLazy(routes.workspace, request, response);
  }
  if (segment0 === "ecosystem" && segment1 === "session") {
    return invokeLazy(routes.ecosystemSession, request, response);
  }

  // Knowledge base sub-routes
  if (segment0 === "knowledge") {
    if (segment1 === "documents") {
      if (segment2) {
        request.query.action = "document";
        request.query.id = segment2;
      } else {
        request.query.action = "documents";
      }
    } else if (segment1 === "upload") {
      request.query.action = "upload";
    } else if (segment1 === "search") {
      request.query.action = "search";
    }
    return invokeLazy(routes.knowledge, request, response);
  }

  // V1 API
  if (segment0 === "v1" && segment1 === "comparisons") {
    if (segment2) {
      request.query.id = segment2;
      if (segment3 === "export") return invokeLazy(routes.v1ComparisonsIdExport, request, response);
      if (segment3 === "followups") return invokeLazy(routes.v1ComparisonsIdFollowups, request, response);
      return invokeLazy(routes.v1ComparisonsId, request, response);
    }
    return invokeLazy(routes.v1ComparisonsIndex, request, response);
  }

  // Research workspace: id-addressed resources with optional sub-actions.
  if (resourceHandlers[segment0] && path.length <= 3) {
    if (segment1 && actionSegments[segment0]?.has(segment1) && segment2 === undefined) {
      request.query.sub = segment1;
    } else if (segment1) {
      request.query.id = segment1;
      if (segment2) request.query.sub = segment2;
    }
    return invokeLazy(resourceHandlers[segment0], request, response);
  }
  if (segment0 === "public" && segment1 === "collections" && segment2 && segment3 === undefined) {
    request.query.slug = segment2;
    return invokeLazy(routes.publicCollections, request, response);
  }

  // Webhooks
  if (segment0 === "webhooks") {
    if (segment1 === "clerk") return invokeLazy(routes.webhooksClerk, request, response);
    if (segment1 === "subscriptions") {
      if (segment2) {
        request.query.id = segment2;
        return invokeLazy(routes.webhooksSubscriptionsId, request, response);
      }
      return invokeLazy(routes.webhooksSubscriptions, request, response);
    }
  }

  // Billing
  if (segment0 === "billing") {
    if (segment1 === "checkout") return invokeLazy(routes.billingCheckout, request, response);
    if (segment1 === "portal") return invokeLazy(routes.billingPortal, request, response);
    if (segment1 === "lifecycle" && segment2 && segment3 === undefined) {
      request.query.action = segment2;
      return invokeLazy(routes.billingLifecycle, request, response);
    }
  }

  // API Keys
  if (segment0 === "api-keys") {
    if (segment1) {
      request.query.id = segment1;
      return invokeLazy(routes.apiKeysId, request, response);
    }
    return invokeLazy(routes.apiKeys, request, response);
  }

  // Single-segment routes
  if (segment1 === undefined && singleHandlers[segment0]) {
    return invokeLazy(singleHandlers[segment0], request, response);
  }

  // Multi-segment single routes
  if (segment0 === "health" && segment1 === "db" && segment2 === undefined) {
    return invokeLazy(routes.healthDb, request, response);
  }
  if (segment0 === "integrations" && segment1 === "slack") {
    return invokeLazy(routes.integrationsSlack, request, response);
  }
  if (segment0 === "apple-app-site-association" && segment1 === undefined) {
    return invokeLazy(routes.appleAppSiteAssociation, request, response);
  }
  if (segment0 === "missing-asset" && segment1 === undefined) {
    return invokeLazy(routes.missingAsset, request, response);
  }
  if (segment0 === "assetlinks" && segment1 === undefined) {
    return invokeLazy(routes.assetlinks, request, response);
  }
  // Desktop <-> iOS Handoff
  if (segment0 === "handoff") {
    if (segment1 === "claim" && segment2 === undefined) {
      request.query.sub = "claim";
      return invokeLazy(routes.handoff, request, response);
    }
    if (segment1 && segment2 === undefined) {
      request.query.id = segment1;
      return invokeLazy(routes.handoff, request, response);
    }
    if (segment1 === undefined) {
      return invokeLazy(routes.handoff, request, response);
    }
  }
  // Cross-device delta sync
  if (segment0 === "sync" && segment1 === "events" && segment2 === undefined) {
    return invokeLazy(routes.syncEvents, request, response);
  }
  // Web Push & Native APNs
  if (segment0 === "push") {
    if (segment1 === "subscribe" && segment2 === undefined) {
      return invokeLazy(routes.pushSubscribe, request, response);
    }
    if (segment1 === "unsubscribe" && segment2 === undefined) {
      return invokeLazy(routes.pushUnsubscribe, request, response);
    }
    if (segment1 === "status" && segment2 === undefined) {
      return invokeLazy(routes.pushStatus, request, response);
    }
    if (segment1 === "test" && segment2 === undefined) {
      return invokeLazy(routes.pushTestSend, request, response);
    }
    if (segment1 === "activity" && segment2 === undefined) {
      return invokeLazy(routes.pushActivity, request, response);
    }
    if (segment1 === "preferences" && segment2 === undefined) {
      return invokeLazy(routes.pushPreferences, request, response);
    }
    if (segment1 === "apns" && segment2 === "devices" && segment3 === undefined) {
      return invokeLazy(routes.pushApnsDevices, request, response);
    }
    if (segment1 === "apns" && segment2 === "live-activities" && segment3 === undefined) {
      return invokeLazy(routes.pushApnsLiveActivities, request, response);
    }
  }
  // Proactive discoveries
  if (segment0 === "discoveries") {
    if (segment1 === "current" && segment2 === undefined) {
      return invokeLazy(routes.discoveriesCurrent, request, response);
    }
    if (segment1 === "event" && segment2 === undefined) {
      return invokeLazy(routes.discoveriesEvent, request, response);
    }
  }
  if (segment0 === "jobs" && segment1 === "drain") {
    return invokeLazy(routes.jobsDrain, request, response);
  }
  if (segment0 === "jobs" && segment1 === "engagement") {
    return invokeLazy(routes.jobsEngagement, request, response);
  }
  if (segment0 === "seo" && segment1 === "sitemap") {
    return invokeLazy(routes.seoSitemap, request, response);
  }
  if (segment0 === "seo" && segment1 === "page") {
    return invokeLazy(routes.seoPage, request, response);
  }

  return response.status(404).json({ error: "Not found" });
}
