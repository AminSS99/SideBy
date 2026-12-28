import React, { useState } from "react";
import { Dialog, DialogContent, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import {
  Check,
  CheckCircle2,
  Code,
  Copy,
  Download,
  FileJson,
  FileSpreadsheet,
  FileText,
  Lock,
} from "@/components/icons";
import type { ComparisonData } from "./types";
import { copyText } from "@/lib/clipboard";
import {
  formatClientMarkdownReport,
  formatClientMarkdownTable,
  resolveComparisonSlug,
} from "@/lib/markdownExport";
import { useT } from "@/i18n";
import { useOptionalBilling } from "@/contexts/BillingContext";
import { UpgradeGateOverlay } from "@/components/billing/UpgradeGateOverlay";

interface ExportModalProps {
  isOpen: boolean;
  onClose: () => void;
  result: ComparisonData;
}

interface ExportOptionProps {
  icon: React.ComponentType<{ className?: string }>;
  title: string;
  description: string;
  badge?: string;
  onClick: () => void;
  isDownloading: boolean;
  completed?: boolean;
  locked?: boolean;
  trailingIcon?: React.ComponentType<{ className?: string }>;
}

export const ExportModal = ({ isOpen, onClose, result }: ExportModalProps) => {
  const t = useT();
  const billing = useOptionalBilling();
  const [downloading, setDownloading] = useState<string | null>(null);
  const [copiedTable, setCopiedTable] = useState(false);
  const timersRef = React.useRef<number[]>([]);
  const scheduleTimer = (fn: () => void, ms: number) => {
    const id = window.setTimeout(() => {
      timersRef.current = timersRef.current.filter((item) => item !== id);
      fn();
    }, ms);
    timersRef.current.push(id);
  };
  React.useEffect(() => {
    if (!isOpen) {
      timersRef.current.forEach((id) => window.clearTimeout(id));
      timersRef.current = [];
      setDownloading(null);
    }
    return () => {
      timersRef.current.forEach((id) => window.clearTimeout(id));
      timersRef.current = [];
    };
  }, [isOpen]);
  const filenameSlug = resolveComparisonSlug(result);
  const exportsLocked = Boolean(billing && !billing.features.exportsEnabled);

  const requireExportAccess = (action: () => void) => {
    if (exportsLocked) {
      onClose();
      billing?.openUpgradeDrawer({ feature: "export", recommendedPlan: "pulse" });
      return;
    }
    action();
  };

  const downloadFile = (content: string, filename: string, type: string) => {
    const blob = new Blob([content], { type });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const handleCopyMarkdownTable = async () => {
    const tableMarkdown = formatClientMarkdownTable(result);
    const ok = await copyText(tableMarkdown);
    if (ok) {
      setCopiedTable(true);
      scheduleTimer(() => setCopiedTable(false), 2000);
    }
  };

  const handleExportJSON = () => {
    setDownloading("json");
    scheduleTimer(() => {
      downloadFile(
        JSON.stringify(result, null, 2),
        `${filenameSlug}.json`,
        "application/json",
      );
      setDownloading(null);
    }, 600);
  };

  const handleExportMarkdown = () => {
    setDownloading("markdown");
    scheduleTimer(() => {
      const md = formatClientMarkdownReport(result);
      downloadFile(md, `${filenameSlug}.md`, "text/markdown");
      setDownloading(null);
    }, 600);
  };

  const handleExportPDF = () => {
    setDownloading("pdf");
    scheduleTimer(() => {
      window.print();
      setDownloading(null);
      onClose();
    }, 600);
  };

  const handleExportCsv = () => {
    setDownloading("csv");
    scheduleTimer(() => {
      const escape = (value: unknown) =>
        `"${String(value ?? "").replace(/"/g, '""').replace(/\r?\n/g, " ")}"`;
      const rows = [["Category", "Criterion", result.entities.a.name, result.entities.b.name, "Sources"]];
      result.categories.forEach((category) => {
        const a = new Map<string, string>();
        const b = new Map<string, string>();
        const sources = new Map<string, string>();
        category.facts.forEach((fact) => {
          if (fact.entity === "a") a.set(fact.label, fact.value);
          if (fact.entity === "b") b.set(fact.label, fact.value);
          if (fact.source) sources.set(fact.label, fact.source);
        });
        new Set(category.facts.map((fact) => fact.label)).forEach((label) =>
          rows.push([
            category.name,
            label,
            a.get(label) || "N/A",
            b.get(label) || "N/A",
            sources.get(label) || "",
          ]),
        );
      });
      downloadFile(
        rows.map((row) => row.map(escape).join(",")).join("\n"),
        `${filenameSlug}.csv`,
        "text/csv;charset=utf-8",
      );
      setDownloading(null);
    }, 300);
  };

  return (
    <Dialog
      open={isOpen}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <DialogContent className="print-hidden max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] max-w-md overflow-y-auto rounded-2xl border-white/[0.08] bg-[#0d0d0d] p-6 text-white motion-reduce:animate-none">
        <div className="mb-6 flex items-center justify-between">
          <div>
            <DialogTitle className="font-serif text-xl text-white">{t("exp.title")}</DialogTitle>
            <DialogDescription className="mt-1 text-[10px] font-bold uppercase tracking-widest text-white/60">
              {result.entities.a.name} vs {result.entities.b.name}
            </DialogDescription>
          </div>
        </div>

        <div className="space-y-3">
          {exportsLocked && (
            <UpgradeGateOverlay
              compact
              feature="export"
              title="Exports are locked on Flow"
              description="Upgrade to Pulse (3-day free trial) to download clean JSON, CSV, and Markdown decision packs."
              ctaLabel="Unlock Exports"
              onUpgrade={(feature, recommendedPlan) => {
                onClose();
                billing?.openUpgradeDrawer({ feature, recommendedPlan });
              }}
              className="mb-1"
            />
          )}
          <ExportOption
            icon={Copy}
            trailingIcon={Copy}
            title={copiedTable ? t("exp.copied") : t("exp.mdTableCopy")}
            description={t("exp.mdTableCopyDesc")}
            onClick={() => requireExportAccess(() => void handleCopyMarkdownTable())}
            isDownloading={false}
            completed={copiedTable}
            locked={exportsLocked}
            badge={exportsLocked ? "Pulse" : undefined}
          />
          <ExportOption
            icon={FileSpreadsheet}
            title={t("exp.csv")}
            description={t("exp.csvDesc")}
            onClick={() => requireExportAccess(handleExportCsv)}
            isDownloading={downloading === "csv"}
            locked={exportsLocked}
            badge={exportsLocked ? "Pulse" : undefined}
          />
          <ExportOption
            icon={FileText}
            title={t("exp.pdf")}
            description={t("exp.pdfDesc")}
            onClick={handleExportPDF}
            isDownloading={downloading === "pdf"}
          />
          <ExportOption
            icon={Code}
            title={t("exp.md")}
            description={t("exp.mdDesc")}
            onClick={() => requireExportAccess(handleExportMarkdown)}
            isDownloading={downloading === "markdown"}
            locked={exportsLocked}
            badge={exportsLocked ? "Pulse" : t("exp.pro")}
          />
          <ExportOption
            icon={FileJson}
            title={t("exp.json")}
            description={t("exp.jsonDesc")}
            onClick={() => requireExportAccess(handleExportJSON)}
            isDownloading={downloading === "json"}
            locked={exportsLocked}
            badge={exportsLocked ? "Pulse" : t("exp.pro")}
          />
        </div>
      </DialogContent>
    </Dialog>
  );
};

const ExportOption = ({
  icon: Icon,
  trailingIcon: TrailingIcon = Download,
  title,
  description,
  badge,
  onClick,
  isDownloading,
  completed = false,
  locked = false,
}: ExportOptionProps) => (
  <button
    type="button"
    onClick={onClick}
    disabled={isDownloading}
    className={`sb-lock-hover group flex min-h-11 w-full items-center justify-between rounded-xl border p-4 transition-all duration-200 active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-50 ${
      locked
        ? "border-amber-300/15 bg-white/[0.02] hover:border-amber-300/45 hover:bg-amber-400/[0.07]"
        : "border-white/[0.06] bg-white/[0.02] hover:border-orange-500/30 hover:bg-orange-500/10"
    }`}
  >
    <div className="flex items-center gap-4">
      <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-white/10 bg-[#111] text-white/60 transition-colors group-hover:border-orange-500/30 group-hover:text-orange-400">
        {completed ? (
          <Check className="h-4 w-4 text-emerald-400" />
        ) : locked ? (
          <Lock className="h-4 w-4 text-amber-300" />
        ) : isDownloading ? (
          <Download className="h-4 w-4 animate-bounce" />
        ) : (
          <Icon className="h-4 w-4" />
        )}
      </div>
      <div className="text-left">
        <div className="flex items-center gap-2">
          <span className="font-serif text-sm text-white transition-colors group-hover:text-orange-400">
            {title}
          </span>
          {badge && (
            <span className={`rounded px-1.5 py-0.5 text-[8px] font-bold uppercase tracking-widest ${locked ? "sb-badge-pulse bg-amber-400/20 text-amber-200 border border-amber-300/35" : "bg-orange-500/20 text-orange-400"}`}>
              {badge}
            </span>
          )}
        </div>
        <span className="text-xs text-white/60">{description}</span>
      </div>
    </div>
    {completed || isDownloading ? (
      <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-500" />
    ) : locked ? (
      <Lock className="h-4 w-4 shrink-0 text-amber-300/80" />
    ) : (
      <TrailingIcon className="h-4 w-4 shrink-0 text-white/60 transition-colors group-hover:text-orange-400" />
    )}
  </button>
);
