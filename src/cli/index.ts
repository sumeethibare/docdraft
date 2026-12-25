import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  createStarterConfig,
  DEFAULT_CONFIG_FILENAME,
  loadConfig,
} from "../config/load-config.js";
import type { AutodocsConfig, ResolvedConfig } from "../config/types.js";
import {
  formatCheckReport,
  formatGenerateSummary,
  formatHelpText,
  formatInitMessage,
} from "../formatters/terminal.js";
import { generateJsonFiles } from "../generators/json.js";
import { generateMarkdownDocs } from "../generators/markdown.js";
import { mergeReadme } from "../generators/readme.js";
import {
  buildDocumentationModel,
  type DocumentationModel,
} from "../model/documentation-model.js";
import { discoverFiles } from "../scanner/discover-files.js";
import { extractExportsFromSource } from "../scanner/extract-exports.js";
import { parseSourceFile } from "../scanner/parse-source.js";
import { compareModelWithDocs } from "../sync/compare.js";
import { applySyncPlan, buildSyncPlan } from "../sync/patch.js";
import { parseArgs } from "./parse-args.js";

export interface CliIo {
  stdout: (text: string) => void;
  stderr: (text: string) => void;
}

const DEFAULT_IO: CliIo = {
  stdout: (text) => process.stdout.write(text),
  stderr: (text) => process.stderr.write(text),
};

function readPackageVersion(): string {
  try {
    const currentFile = fileURLToPath(import.meta.url);
    const pkgPath = path.resolve(path.dirname(currentFile), "../../package.json");
    if (fs.existsSync(pkgPath)) {
      const pkg = JSON.parse(fs.readFileSync(pkgPath, "utf8")) as { version?: string };
      if (typeof pkg.version === "string") {
        return pkg.version;
      }
    }
  } catch {
    // Fallback to static version
  }
  return "0.1.0";
}

function buildModelForConfig(config: ResolvedConfig): DocumentationModel {
  const files = discoverFiles({
    cwd: config.cwd,
    srcDir: config.srcDir,
    include: config.include,
    exclude: config.exclude,
    respectGitignore: true,
  });

  const modules = files.map((filePath) => {
    const parsed = parseSourceFile(config.cwd, filePath);
    const exports = extractExportsFromSource(parsed.sourceFile, {
      filePath: parsed.filePath,
      includeInternal: config.includeInternal,
    });
    return {
      filePath: parsed.filePath,
      exports,
    };
  });

  return buildDocumentationModel({
    project: {
      title: config.title,
      description: config.description,
      style: config.style,
      srcDir: config.srcDir,
      outDir: config.outDir,
      undocumentedPlaceholder: config.undocumentedPlaceholder,
    },
    modules,
  });
}

function runGeneration(
  config: ResolvedConfig,
  options: { dryRun: boolean; jsonOutput: boolean },
  io: CliIo,
): number {
  const model = buildModelForConfig(config);
  const outDirAbs = path.resolve(config.cwd, config.outDir);

  const generatedFiles =
    config.format === "json"
      ? generateJsonFiles(model)
      : generateMarkdownDocs(model);

  const extraManagedFiles: Array<{
    relativePath: string;
    absolutePath: string;
    content: string;
  }> = [];

  if (config.generateReadme && config.format === "markdown") {
    const readmePath = path.join(config.cwd, "README.md");
    const existingReadme = fs.existsSync(readmePath)
      ? fs.readFileSync(readmePath, "utf8")
      : null;
    const merged = mergeReadme(existingReadme, model);
    if (merged.warning) {
      io.stderr(`Warning: ${merged.warning}\n`);
    }
    if (merged.action !== "skipped") {
      extraManagedFiles.push({
        relativePath: "README.md",
        absolutePath: readmePath,
        content: merged.content,
      });
    }
  }

  const plan = buildSyncPlan({
    outDirAbs,
    generatedFiles,
    removeStale: true,
    extraManagedFiles,
  });

  applySyncPlan(plan, { dryRun: options.dryRun });

  if (options.jsonOutput) {
    io.stdout(
      `${JSON.stringify(
        {
          dryRun: options.dryRun,
          format: config.format,
          outDir: config.outDir,
          stats: model.stats,
          created: plan.created,
          updated: plan.updated,
          deleted: plan.deleted,
          unchanged: plan.unchanged,
          skippedUnmanaged: plan.skippedUnmanaged,
        },
        null,
        2,
      )}\n`,
    );
  } else {
    io.stdout(
      formatGenerateSummary(model, plan, {
        dryRun: options.dryRun,
        outDir: config.outDir,
      }),
    );
  }

  return 0;
}

function shouldIgnoreWatchPath(
  filename: string | Buffer | null,
  outDirRel: string,
): boolean {
  if (!filename) return false;
  const normalized = filename.toString().replace(/\\/g, "/");
  const cleanOut = outDirRel
    .replace(/\\/g, "/")
    .replace(/^\.\/?/, "")
    .replace(/\/+$/, "");

  const segments = normalized.split("/");
  if (
    segments.includes("node_modules") ||
    segments.includes(".git") ||
    segments.includes("dist") ||
    segments.includes("coverage")
  ) {
    return true;
  }
  if (cleanOut && (normalized === cleanOut || normalized.startsWith(`${cleanOut}/`))) {
    return true;
  }
  return false;
}

export async function runCli(
  argv: string[],
  io: CliIo = DEFAULT_IO,
): Promise<number> {
  let args;
  try {
    args = parseArgs(argv);
  } catch (err) {
    io.stderr(`Error: ${(err as Error).message}\nRun "docdraft --help" for usage.\n`);
    return 1;
  }

  if (args.help) {
    io.stdout(`${formatHelpText()}\n`);
    return 0;
  }

  if (args.version) {
    io.stdout(`${readPackageVersion()}\n`);
    return 0;
  }

  const cwd = path.resolve(args.cwd ?? process.cwd());

  if (args.command === "init") {
    const targetConfigPath = path.resolve(
      cwd,
      args.config ?? DEFAULT_CONFIG_FILENAME,
    );
    if (fs.existsSync(targetConfigPath)) {
      io.stdout(formatInitMessage(targetConfigPath, false));
      return 0;
    }
    const starter = createStarterConfig(cwd);
    fs.mkdirSync(path.dirname(targetConfigPath), { recursive: true });
    fs.writeFileSync(
      targetConfigPath,
      `${JSON.stringify(starter, null, 2)}\n`,
      "utf8",
    );
    io.stdout(formatInitMessage(targetConfigPath, true));
    return 0;
  }

  const overrides: Partial<AutodocsConfig> = {};
  if (args.out !== undefined) overrides.outDir = args.out;
  if (args.include !== undefined) overrides.include = args.include;
  if (args.exclude !== undefined) overrides.exclude = args.exclude;
  if (args.format !== undefined) overrides.format = args.format;
  if (args.includeInternal) overrides.includeInternal = true;

  let config: ResolvedConfig;
  try {
    config = loadConfig({
      cwd,
      configPath: args.config,
      overrides,
    });
  } catch (err) {
    io.stderr(`Error: ${(err as Error).message}\n`);
    return 1;
  }

  if (args.command === "check") {
    const model = buildModelForConfig(config);
    const outDirAbs = path.resolve(config.cwd, config.outDir);
    const generatedFiles =
      config.format === "json"
        ? generateJsonFiles(model)
        : generateMarkdownDocs(model);
    const report = compareModelWithDocs(model, outDirAbs, generatedFiles);

    if (args.json) {
      io.stdout(`${JSON.stringify(report, null, 2)}\n`);
    } else {
      io.stdout(formatCheckReport(report));
    }
    return report.hasIssues ? 1 : 0;
  }

  // Default command: generate
  const exitCode = runGeneration(
    config,
    { dryRun: args.dryRun, jsonOutput: args.json },
    io,
  );

  if (!args.watch) {
    return exitCode;
  }

  const watchDir = path.resolve(config.cwd, config.srcDir);
  if (!fs.existsSync(watchDir)) {
    io.stderr(`Error: Watch directory does not exist: ${watchDir}\n`);
    return 1;
  }
  io.stdout(`Watching ${watchDir} for changes... Press Ctrl+C to stop.\n`);

  let timer: NodeJS.Timeout | null = null;
  let watcher: fs.FSWatcher | null = null;

  const triggerRegenerate = () => {
    if (timer) clearTimeout(timer);
    timer = setTimeout(() => {
      try {
        runGeneration(
          config,
          { dryRun: args.dryRun, jsonOutput: args.json },
          io,
        );
      } catch (err) {
        io.stderr(`Error during regeneration: ${(err as Error).message}\n`);
      }
    }, 250);
  };

  await new Promise<void>((resolve) => {
    const cleanup = () => {
      if (timer) clearTimeout(timer);
      watcher?.close();
      process.off("SIGINT", cleanup);
      process.off("SIGTERM", cleanup);
      resolve();
    };

    try {
      watcher = fs.watch(
        watchDir,
        { recursive: true },
        (_eventType, filename) => {
          if (shouldIgnoreWatchPath(filename, config.outDir)) {
            return;
          }
          triggerRegenerate();
        },
      );
    } catch {
      // Fallback for platforms where recursive watch is unsupported
      watcher = fs.watch(watchDir, (_eventType, filename) => {
        if (shouldIgnoreWatchPath(filename, config.outDir)) {
          return;
        }
        triggerRegenerate();
      });
    }

    watcher.on("error", (err) => {
      io.stderr(`Watch error: ${err.message}\n`);
    });

    process.on("SIGINT", cleanup);
    process.on("SIGTERM", cleanup);
  });

  return 0;
}

function isMainModule(): boolean {
  const entry = process.argv[1];
  if (!entry) return false;
  try {
    const currentFile = fs.realpathSync(fileURLToPath(import.meta.url));
    const entryFile = fs.realpathSync(path.resolve(entry));
    return currentFile === entryFile;
  } catch {
    return false;
  }
}

if (isMainModule()) {
  runCli(process.argv.slice(2)).then(
    (code) => {
      process.exitCode = code;
    },
    (err: unknown) => {
      process.stderr.write(`Fatal error: ${(err as Error).message}\n`);
      process.exitCode = 1;
    },
  );
}
