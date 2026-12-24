import type { VercelRequest, VercelResponse } from "@vercel/node";
import { initServerSentry, Sentry } from "./_lib/sentry.js";
import { flushBetterStackLogs, logger } from "./_lib/log.js";
import { sendJson } from "./_lib/sideby.js";
import { currentDatabaseOutage, runWithDatabaseScope, type DatabaseOutage } from "../src/db/availability.js";

// Initialize Sentry at module level
initServerSentry();

// Comparison routes
import comparisonsIndex from "./_routes/comparisons/index.js";
import comparisonsBySlug from "./_routes/comparisons/by-slug/[slug].js";
import comparisonsId from "./_routes/comparisons/[id].js";
import comparisonsIdActions from "./_routes/comparisons/[id]/actions.js";
import comparisonsIdDiff from "./_routes/comparisons/[id]/diff.js";
import comparisonsIdManage from "./_routes/comparisons/[id]/manage.js";
import comparisonsIdNotes from "./_routes/comparisons/[id]/notes.js";
import comparisonsIdVersions from "./_routes/comparisons/[id]/versions.js";
import comparisonsIdVisibility from "./_routes/comparisons/[id]/visibility.js";
import comparisonsIdTranslate from "./_routes/comparisons/[id]/translate.js";
import comparisonsIdPublicSnapshot from "./_routes/comparisons/[id]/public-snapshot.js";
import comparisonsValidate from "./_routes/comparisons/validate.js";
import comparisonsIdVotes from "./_routes/comparisons/[id]/votes.js";
import comparisonsIdFactFlags from "./_routes/comparisons/[id]/fact-flags.js";
import comparisonsIdInsights from "./_routes/comparisons/[id]/insights.js";
import comparisonsIdBenchmarks from "./_routes/comparisons/[id]/benchmarks.js";
import comparisonsIdImages from "./_routes/comparisons/[id]/images.js";
import comparisonsIdRelated from "./_routes/comparisons/[id]/related.js";
import comparisonsIdActivity from "./_routes/comparisons/[id]/activity.js";
import comparisonsIdPriceHistory from "./_routes/comparisons/[id]/price-history.js";

// Research workspace routes
import collectionsHandler from "./_routes/collections.js";
import publicCollectionsHandler from "./_routes/public-collections.js";
import priorityProfilesHandler from "./_routes/priority-profiles.js";
import comparisonTemplatesHandler from "./_routes/comparison-templates.js";
import priceAlertsHandler from "./_routes/price-alerts.js";
import notificationsHandler from "./_routes/notifications.js";
import preferencesHandler from "./_routes/preferences.js";
import aiLedgerHandler from "./_routes/ai-ledger.js";
import libraryHandler from "./_routes/library.js";

// V1 routes
import v1ComparisonsIndex from "./_routes/v1/comparisons/index.js";
import v1ComparisonsId from "./_routes/v1/comparisons/[id].js";
import v1ComparisonsIdExport from "./_routes/v1/comparisons/[id]/export.js";
import v1ComparisonsIdFollowups from "./_routes/v1/comparisons/[id]/followups.js";

// Webhook routes
import webhooksClerk from "./_routes/webhooks/clerk.js";
import webhooksSubscriptions from "./_routes/webhooks/subscriptions.js";
import webhooksSubscriptionsId from "./_routes/webhooks/subscriptions/[id].js";

// Billing routes
import billingCheckout from "./_routes/billing/checkout.js";
import billingLifecycle from "./_routes/billing/lifecycle.js";
import billingPortal from "./_routes/billing/portal.js";

// Other single routes
import accountHandler from "./_routes/account.js";
import apiKeysHandler from "./_routes/api-keys.js";
import apiKeysIdHandler from "./_routes/api-keys/[id].js";
import chatHandler from "./_routes/chat.js";
import comparisonContextHandler from "./_routes/comparison-context.js";
import consentHandler from "./_routes/consent.js";
import csrfHandler from "./_routes/csrf.js";
import decisionMatricesHandler from "./_routes/decision-matrices.js";
import ecosystemSessionHandler from "./_routes/ecosystem-session.js";
import feedbackHandler from "./_routes/feedback.js";
import healthHandler from "./_routes/health.js";
import healthDbHandler from "./_routes/health/db.js";
import integrationsSlack from "./_routes/integrations/slack.js";
import jobsDrain from "./_routes/jobs/drain.js";
import jobsEngagement from "./_routes/jobs/engagement.js";
import openapiHandler from "./_routes/openapi.js";
import promptsHandler from "./_routes/prompts.js";
import pushSubscribe from "./_routes/push/subscribe.js";
import pushUnsubscribe from "./_routes/push/unsubscribe.js";
import pushStatus from "./_routes/push/status.js";
import pushActivity from "./_routes/push/activity.js";
import pushPreferences from "./_routes/push/preferences.js";
import pushTestSend from "./_routes/push/test-send.js";
import pushApnsDevices from "./_routes/push/apns/devices.js";
import pushApnsLiveActivities from "./_routes/push/apns/live-activities.js";
import appleAppSiteAssociation from "./_routes/apple-app-site-association.js";
import assetlinksHandler from "./_routes/assetlinks.js";
import handoffHandler from "./_routes/handoff.js";
import syncEventsHandler from "./_routes/sync/events.js";
import discoveriesCurrent from "./_routes/discoveries/current.js";
import discoveriesEvent from "./_routes/discoveries/event.js";
import searchHandler from "./_routes/search.js";
import webSearchHandler from "./_routes/web-search.js";
import logosHandler from "./_routes/logos.js";
import seoSitemap from "./_routes/seo/sitemap.js";
import seoPage from "./_routes/seo/page.js";
import settingsHandler from "./_routes/settings.js";
import sourceFeedbackHandler from "./_routes/source-feedback.js";
import teamHandler from "./_routes/team.js";
import usageHandler from "./_routes/usage.js";
import watchlistsHandler from "./_routes/watchlists.js";
import watchlistsRunHandler from "./_routes/watchlists-run.js";
import workspaceHandler from "./_routes/workspace.js";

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

async function loadKnowledgeHandler(): Promise<ApiHandler> {
  const module = await import("./_routes/knowledge.js");
  return module.default;
}

const OUTAGE_REPORT_INTERVAL_MS = 10 * 60 * 1000;
let lastOutageReportAt = 0;

/**
 * One loud, clearly named alert per instance every ten minutes. Otherwise an
 * outage is spread over many "Failed query" issues and is easy to miss.
 */
async function reportDatabaseOutage(outage: DatabaseOutage) {
  if (Date.now() - lastOutageReportAt < OUTAGE_REPORT_INTERVAL_MS) return;
  lastOutageReportAt = Date.now();
  logger.error("Database unavailable", undefined, { reason: outage });
  Sentry.captureMessage(`Database unavailable: ${outage}`, {
    level: "fatal",
    fingerprint: ["database-unavailable", outage],
    tags: { database_outage: outage },
  });
  await Sentry.flush(2000).catch(() => false);
}

export default async function handler(
  request: VercelRequest,
  response: VercelResponse,
) {
  return runWithDatabaseScope(() => handleRequest(request, response));
}

async function handleRequest(
  request: VercelRequest,
  response: VercelResponse,
) {
  try {
    await routeRequest(request, response);
    const outage = currentDatabaseOutage();
    if (outage) await reportDatabaseOutage(outage);
  } catch (error) {
    const outage = currentDatabaseOutage();
    if (outage) {
      await reportDatabaseOutage(outage);
      return sendJson(response, { error: "Internal Server Error" }, 500);
    }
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
      return comparisonsValidate(request, response);
    }
    if (segment1 === "create") {
      return comparisonsIndex(request, response);
    }
    if (segment1 === "taxonomy") {
      request.query.action = "taxonomy";
      return comparisonsIndex(request, response);
    }
    if (segment1 === "by-slug" && segment2) {
      request.query.slug = segment2;
      return comparisonsBySlug(request, response);
    }
    if (segment1) {
      request.query.id = segment1;
      if (segment2 === "actions") return comparisonsIdActions(request, response);
      if (segment2 === "diff") return comparisonsIdDiff(request, response);
      if (segment2 === "manage") return comparisonsIdManage(request, response);
      if (segment2 === "notes") return comparisonsIdNotes(request, response);
      if (segment2 === "public-snapshot") return comparisonsIdPublicSnapshot(request, response);
      if (segment2 === "versions") return comparisonsIdVersions(request, response);
      if (segment2 === "visibility") return comparisonsIdVisibility(request, response);
      if (segment2 === "translate") return comparisonsIdTranslate(request, response);
      if (segment2 === "votes") {
        if (segment3) request.query.sub = segment3;
        return comparisonsIdVotes(request, response);
      }
      if (segment2 === "fact-flags") return comparisonsIdFactFlags(request, response);
      if (segment2 === "insights") return comparisonsIdInsights(request, response);
      if (segment2 === "benchmarks") return comparisonsIdBenchmarks(request, response);
      if (segment2 === "images") return comparisonsIdImages(request, response);
      if (segment2 === "related") return comparisonsIdRelated(request, response);
      if (segment2 === "activity") return comparisonsIdActivity(request, response);
      if (segment2 === "price-history") return comparisonsIdPriceHistory(request, response);
      return comparisonsId(request, response);
    }
    return comparisonsIndex(request, response);
  }

  // Workspaces / Projects
  if (segment0 === "workspaces") {
    request.query.resource = "workspaces";
    return workspaceHandler(request, response);
  }
  if (segment0 === "projects") {
    request.query.resource = "projects";
    return workspaceHandler(request, response);
  }
  if (segment0 === "ecosystem" && segment1 === "session") {
    return ecosystemSessionHandler(request, response);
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
    const knowledgeHandler = await loadKnowledgeHandler();
    return knowledgeHandler(request, response);
  }

  // V1 API
  if (segment0 === "v1" && segment1 === "comparisons") {
    if (segment2) {
      request.query.id = segment2;
      if (segment3 === "export") return v1ComparisonsIdExport(request, response);
      if (segment3 === "followups") return v1ComparisonsIdFollowups(request, response);
      return v1ComparisonsId(request, response);
    }
    return v1ComparisonsIndex(request, response);
  }

  // Research workspace: id-addressed resources with optional sub-actions.
  const resourceHandlers: Record<string, ApiHandler> = {
    collections: collectionsHandler,
    "priority-profiles": priorityProfilesHandler,
    "comparison-templates": comparisonTemplatesHandler,
    "price-alerts": priceAlertsHandler,
    notifications: notificationsHandler,
  };
  const actionSegments: Record<string, Set<string>> = {
    "price-alerts": new Set(["evaluate"]),
    notifications: new Set(["read-all"]),
  };
  if (resourceHandlers[segment0] && path.length <= 3) {
    if (segment1 && actionSegments[segment0]?.has(segment1) && segment2 === undefined) {
      request.query.sub = segment1;
    } else if (segment1) {
      request.query.id = segment1;
      if (segment2) request.query.sub = segment2;
    }
    return resourceHandlers[segment0](request, response);
  }
  if (segment0 === "public" && segment1 === "collections" && segment2 && segment3 === undefined) {
    request.query.slug = segment2;
    return publicCollectionsHandler(request, response);
  }

  // Webhooks
  if (segment0 === "webhooks") {
    if (segment1 === "clerk") return webhooksClerk(request, response);
    if (segment1 === "subscriptions") {
      if (segment2) {
        request.query.id = segment2;
        return webhooksSubscriptionsId(request, response);
      }
      return webhooksSubscriptions(request, response);
    }
  }

  // Billing
  if (segment0 === "billing") {
    if (segment1 === "checkout") return billingCheckout(request, response);
    if (segment1 === "portal") return billingPortal(request, response);
    if (segment1 === "lifecycle" && segment2 && segment3 === undefined) {
      request.query.action = segment2;
      return billingLifecycle(request, response);
    }
  }

  // API Keys
  if (segment0 === "api-keys") {
    if (segment1) {
      request.query.id = segment1;
      return apiKeysIdHandler(request, response);
    }
    return apiKeysHandler(request, response);
  }

  // Single-segment routes
  const singleHandlers: Record<string, ApiHandler> = {
    account: accountHandler,
    chat: chatHandler,
    "comparison-context": comparisonContextHandler,
    consent: consentHandler,
    csrf: csrfHandler,
    "decision-matrices": decisionMatricesHandler,
    feedback: feedbackHandler,
    health: healthHandler,
    knowledge: async (req, res) => {
      const knowledgeHandler = await loadKnowledgeHandler();
      return knowledgeHandler(req, res);
    },
    openapi: openapiHandler,
    prompts: promptsHandler,
    search: searchHandler,
    settings: settingsHandler,
    "source-feedback": sourceFeedbackHandler,
    team: teamHandler,
    usage: usageHandler,
    watchlists: watchlistsHandler,
    "web-search": webSearchHandler,
    "watchlists-run": watchlistsRunHandler,
    workspace: workspaceHandler,
    preferences: preferencesHandler,
    "ai-ledger": aiLedgerHandler,
    library: libraryHandler,
    logos: logosHandler,
  };

  if (segment1 === undefined && singleHandlers[segment0]) {
    return singleHandlers[segment0](request, response);
  }

  // Multi-segment single routes
  if (segment0 === "health" && segment1 === "db" && segment2 === undefined) {
    return healthDbHandler(request, response);
  }
  if (segment0 === "integrations" && segment1 === "slack") {
    return integrationsSlack(request, response);
  }
  if (segment0 === "apple-app-site-association" && segment1 === undefined) {
    return appleAppSiteAssociation(request, response);
  }
  if (segment0 === "assetlinks" && segment1 === undefined) {
    return assetlinksHandler(request, response);
  }
  // Desktop <-> iOS Handoff
  if (segment0 === "handoff") {
    if (segment1 === "claim" && segment2 === undefined) {
      request.query.sub = "claim";
      return handoffHandler(request, response);
    }
    if (segment1 && segment2 === undefined) {
      request.query.id = segment1;
      return handoffHandler(request, response);
    }
    if (segment1 === undefined) {
      return handoffHandler(request, response);
    }
  }
  // Cross-device delta sync
  if (segment0 === "sync" && segment1 === "events" && segment2 === undefined) {
    return syncEventsHandler(request, response);
  }
  // Web Push & Native APNs
  if (segment0 === "push") {
    if (segment1 === "subscribe" && segment2 === undefined) {
      return pushSubscribe(request, response);
    }
    if (segment1 === "unsubscribe" && segment2 === undefined) {
      return pushUnsubscribe(request, response);
    }
    if (segment1 === "status" && segment2 === undefined) {
      return pushStatus(request, response);
    }
    if (segment1 === "test" && segment2 === undefined) {
      return pushTestSend(request, response);
    }
    if (segment1 === "activity" && segment2 === undefined) {
      return pushActivity(request, response);
    }
    if (segment1 === "preferences" && segment2 === undefined) {
      return pushPreferences(request, response);
    }
    if (segment1 === "apns" && segment2 === "devices" && segment3 === undefined) {
      return pushApnsDevices(request, response);
    }
    if (segment1 === "apns" && segment2 === "live-activities" && segment3 === undefined) {
      return pushApnsLiveActivities(request, response);
    }
  }
  // Proactive discoveries
  if (segment0 === "discoveries") {
    if (segment1 === "current" && segment2 === undefined) {
      return discoveriesCurrent(request, response);
    }
    if (segment1 === "event" && segment2 === undefined) {
      return discoveriesEvent(request, response);
    }
  }
  if (segment0 === "jobs" && segment1 === "drain") {
    return jobsDrain(request, response);
  }
  if (segment0 === "jobs" && segment1 === "engagement") {
    return jobsEngagement(request, response);
  }
  if (segment0 === "seo" && segment1 === "sitemap") {
    return seoSitemap(request, response);
  }
  if (segment0 === "seo" && segment1 === "page") {
    return seoPage(request, response);
  }

  return response.status(404).json({ error: "Not found" });
}
