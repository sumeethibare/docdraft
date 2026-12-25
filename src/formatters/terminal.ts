import type { DocumentationModel } from "../model/documentation-model.js";
import type { ComparisonReport } from "../sync/compare.js";
import type { SyncPlan } from "../sync/patch.js";

function useColor(): boolean {
  if (process.env.NO_COLOR) return false;
  return Boolean(process.stdout.isTTY);
}

function colorize(text: string, code: string): string {
  if (!useColor()) return text;
  return `\x1b[${code}m${text}\x1b[0m`;
}

export function formatHelpText(): string {
  return [
    "docdraft - Generate a useful first draft of project documentation from existing code.",
    "",
    "Usage:",
    "  docdraft [command] [options]",
    "",
    "Commands:",
    "  generate              Scan code and generate/update docs (default)",
    "  init                  Create a starter autodocs.config.json",
    "  check                 Check for undocumented exports and stale docs (exits 1 on issues)",
    "",
    "Options:",
    "  --cwd <path>          Working directory to scan (default: current directory)",
    "  --config <path>       Path to config JSON file (default: autodocs.config.json)",
    "  --out <dir>           Output directory for generated docs (default: docs)",
    "  --include <glob>      Include glob pattern (repeatable or comma-separated)",
    "  --exclude <glob>      Exclude glob pattern (repeatable or comma-separated)",
    "  --format <fmt>        Output format: markdown | json (default: markdown)",
    "  --dry-run             Show diff/preview without writing files",
    "  --watch               Watch source files and regenerate on changes",
    "  --include-internal    Include @internal / @private exports and members",
    "  --json                Output machine-readable JSON summary report",
    "  -h, --help            Show this help message",
    "  -v, --version         Show version number",
    "",
  ].join("\n");
}

export function formatDiff(diff: string): string {
  if (!diff) return "";
  return diff
    .split("\n")
    .map((line) => {
      if (line.startsWith("+++") || line.startsWith("---")) {
        return colorize(line, "1");
      }
      if (line.startsWith("@@")) {
        return colorize(line, "36");
      }
      if (line.startsWith("+")) {
        return colorize(line, "32");
      }
      if (line.startsWith("-")) {
        return colorize(line, "31");
      }
      return line;
    })
    .join("\n");
}

export function formatGenerateSummary(
  model: DocumentationModel,
  plan: SyncPlan,
  options: { dryRun: boolean; outDir: string },
): string {
  const lines: string[] = [];
  const heading = options.dryRun
    ? "docdraft dry-run preview (no files written):"
    : "docdraft generation complete:";
  lines.push(colorize(heading, "1"));
  lines.push(
    `  Scanned ${model.stats.totalModules} modules, ${model.stats.totalExports} exports (${model.stats.documentedExports} documented, ${model.stats.undocumentedExports} undocumented, ${model.stats.coveragePercent}% coverage).`,
  );
  lines.push(`  Output directory: ${options.outDir}`);

  if (plan.created.length > 0) {
    lines.push(colorize(`  Create (${plan.created.length}):`, "32"));
    for (const f of plan.created) lines.push(`    + ${f}`);
  }
  if (plan.updated.length > 0) {
    lines.push(colorize(`  Update (${plan.updated.length}):`, "33"));
    for (const f of plan.updated) lines.push(`    ~ ${f}`);
  }
  if (plan.deleted.length > 0) {
    lines.push(colorize(`  Delete stale (${plan.deleted.length}):`, "31"));
    for (const f of plan.deleted) lines.push(`    - ${f}`);
  }
  if (plan.unchanged.length > 0) {
    lines.push(`  Unchanged: ${plan.unchanged.length}`);
  }
  if (plan.skippedUnmanaged.length > 0) {
    lines.push(
      colorize(
        `  Skipped unmanaged files (${plan.skippedUnmanaged.length}) — left untouched:`,
        "35",
      ),
    );
    for (const f of plan.skippedUnmanaged) lines.push(`    ! ${f}`);
  }

  if (options.dryRun) {
    const diffs = plan.operations
      .filter((op) => op.diff && op.type !== "unchanged" && op.type !== "skip-unmanaged")
      .map((op) => formatDiff(op.diff!));
    if (diffs.length > 0) {
      lines.push("", colorize("Diff preview:", "1"), "", diffs.join("\n\n"));
    } else {
      lines.push("", "  No changes would be made.");
    }
  }

  return `${lines.join("\n")}\n`;
}

export function formatCheckReport(report: ComparisonReport): string {
  const lines: string[] = [];

  if (!report.hasIssues && report.unmanagedConflicts.length === 0) {
    lines.push(colorize("✓ Documentation is up to date with no undocumented exports.", "32"));
    return `${lines.join("\n")}\n`;
  }

  lines.push(
    report.hasIssues
      ? colorize("✗ Documentation check found issues:", "31")
      : colorize("! Documentation check completed with notices:", "33"),
  );

  if (report.undocumentedExports.length > 0) {
    lines.push(
      "",
      colorize(`  Undocumented exports (${report.undocumentedExports.length}):`, "33"),
    );
    for (const item of report.undocumentedExports) {
      const loc = item.line !== undefined ? `:${item.line}` : "";
      lines.push(`    - ${item.name} (${item.module}${loc})`);
    }
  }

  if (report.addedExports.length > 0) {
    lines.push(
      "",
      colorize(`  Added exports missing from docs (${report.addedExports.length}):`, "32"),
    );
    for (const item of report.addedExports) {
      lines.push(`    + ${item.name} (${item.module})`);
    }
  }

  if (report.removedExports.length > 0) {
    lines.push(
      "",
      colorize(`  Removed exports still in managed docs (${report.removedExports.length}):`, "31"),
    );
    for (const item of report.removedExports) {
      lines.push(`    - ${item.name} (${item.module})`);
    }
  }

  if (report.changedSignatures.length > 0) {
    lines.push(
      "",
      colorize(`  Changed signatures (${report.changedSignatures.length}):`, "36"),
    );
    for (const ch of report.changedSignatures) {
      lines.push(`    ~ ${ch.name} (${ch.module})`);
      lines.push(`      was: ${ch.previousSignature}`);
      lines.push(`      now: ${ch.currentSignature}`);
    }
  }

  if (report.newFiles.length > 0) {
    lines.push("", `  Missing generated files (${report.newFiles.length}):`);
    for (const f of report.newFiles) lines.push(`    + ${f}`);
  }

  if (report.outdatedFiles.length > 0) {
    lines.push("", `  Outdated managed files (${report.outdatedFiles.length}):`);
    for (const f of report.outdatedFiles) lines.push(`    ~ ${f}`);
  }

  if (report.staleFiles.length > 0) {
    lines.push("", `  Stale managed files (${report.staleFiles.length}):`);
    for (const f of report.staleFiles) lines.push(`    - ${f}`);
  }

  if (report.unmanagedConflicts.length > 0) {
    lines.push(
      "",
      colorize(
        `  Unmanaged file conflicts (${report.unmanagedConflicts.length}) — will not be overwritten:`,
        "35",
      ),
    );
    for (const f of report.unmanagedConflicts) lines.push(`    ! ${f}`);
  }

  return `${lines.join("\n")}\n`;
}

export function formatInitMessage(configPath: string, created: boolean): string {
  if (created) {
    return `${colorize("✓ Created", "32")} ${configPath}\n`;
  }
  return `${colorize("!", "33")} Configuration already exists at ${configPath} (not overwritten).\n`;
}
