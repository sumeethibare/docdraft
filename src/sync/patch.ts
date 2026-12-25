import fs from "node:fs";
import path from "node:path";
import type { GeneratedFile } from "../generators/api-reference.js";
import { compareStrings } from "../model/documentation-model.js";
import { isManagedFile, isManagedJsonFile } from "./compare.js";

export type PatchOperationType =
  | "create"
  | "update"
  | "delete"
  | "unchanged"
  | "skip-unmanaged";

export interface PatchOperation {
  type: PatchOperationType;
  relativePath: string;
  absolutePath: string;
  content?: string;
  previousContent?: string;
  diff?: string;
}

export interface SyncPlan {
  operations: PatchOperation[];
  created: string[];
  updated: string[];
  deleted: string[];
  unchanged: string[];
  skippedUnmanaged: string[];
}

interface DiffOp {
  kind: "equal" | "delete" | "insert";
  line: string;
}

function computeLineDiff(oldLines: string[], newLines: string[]): DiffOp[] {
  const m = oldLines.length;
  const n = newLines.length;

  // Fallback for very large files to avoid quadratic memory blowup
  if (m * n > 200_000) {
    return [
      ...oldLines.map((line): DiffOp => ({ kind: "delete", line })),
      ...newLines.map((line): DiffOp => ({ kind: "insert", line })),
    ];
  }

  const dp: Int32Array[] = Array.from(
    { length: m + 1 },
    () => new Int32Array(n + 1),
  );

  for (let i = m - 1; i >= 0; i -= 1) {
    const row = dp[i]!;
    const nextRow = dp[i + 1]!;
    for (let j = n - 1; j >= 0; j -= 1) {
      if (oldLines[i] === newLines[j]) {
        row[j] = nextRow[j + 1]! + 1;
      } else {
        row[j] = Math.max(nextRow[j]!, row[j + 1]!);
      }
    }
  }

  const ops: DiffOp[] = [];
  let i = 0;
  let j = 0;
  while (i < m && j < n) {
    if (oldLines[i] === newLines[j]) {
      ops.push({ kind: "equal", line: oldLines[i]! });
      i += 1;
      j += 1;
    } else if (dp[i + 1]![j]! >= dp[i]![j + 1]!) {
      ops.push({ kind: "delete", line: oldLines[i]! });
      i += 1;
    } else {
      ops.push({ kind: "insert", line: newLines[j]! });
      j += 1;
    }
  }
  while (i < m) {
    ops.push({ kind: "delete", line: oldLines[i]! });
    i += 1;
  }
  while (j < n) {
    ops.push({ kind: "insert", line: newLines[j]! });
    j += 1;
  }
  return ops;
}

export function createUnifiedDiff(
  filePath: string,
  oldContent: string,
  newContent: string,
  contextLines = 3,
): string {
  const normOld = oldContent.replace(/\r\n/g, "\n");
  const normNew = newContent.replace(/\r\n/g, "\n");
  if (normOld === normNew) return "";

  const oldLines = normOld === "" ? [] : normOld.replace(/\n$/, "").split("\n");
  const newLines = normNew === "" ? [] : normNew.replace(/\n$/, "").split("\n");
  const ops = computeLineDiff(oldLines, newLines);

  const changeIndices: number[] = [];
  for (let idx = 0; idx < ops.length; idx += 1) {
    if (ops[idx]!.kind !== "equal") {
      changeIndices.push(idx);
    }
  }
  if (changeIndices.length === 0) return "";

  // Group nearby changes into hunks
  const hunks: Array<{ start: number; end: number }> = [];
  let hunkStart = Math.max(0, changeIndices[0]! - contextLines);
  let hunkEnd = Math.min(ops.length - 1, changeIndices[0]! + contextLines);

  for (let k = 1; k < changeIndices.length; k += 1) {
    const idx = changeIndices[k]!;
    if (idx - contextLines <= hunkEnd + 1) {
      hunkEnd = Math.min(ops.length - 1, idx + contextLines);
    } else {
      hunks.push({ start: hunkStart, end: hunkEnd });
      hunkStart = Math.max(0, idx - contextLines);
      hunkEnd = Math.min(ops.length - 1, idx + contextLines);
    }
  }
  hunks.push({ start: hunkStart, end: hunkEnd });

  const out: string[] = [
    `--- a/${filePath}`,
    `+++ b/${filePath}`,
  ];

  for (const hunk of hunks) {
    let oldLine = 1;
    let newLine = 1;
    for (let idx = 0; idx < hunk.start; idx += 1) {
      const op = ops[idx]!;
      if (op.kind === "equal" || op.kind === "delete") oldLine += 1;
      if (op.kind === "equal" || op.kind === "insert") newLine += 1;
    }

    let oldCount = 0;
    let newCount = 0;
    const bodyLines: string[] = [];

    for (let idx = hunk.start; idx <= hunk.end; idx += 1) {
      const op = ops[idx]!;
      if (op.kind === "equal") {
        oldCount += 1;
        newCount += 1;
        bodyLines.push(` ${op.line}`);
      } else if (op.kind === "delete") {
        oldCount += 1;
        bodyLines.push(`-${op.line}`);
      } else {
        newCount += 1;
        bodyLines.push(`+${op.line}`);
      }
    }

    out.push(`@@ -${oldLine},${oldCount} +${newLine},${newCount} @@`);
    out.push(...bodyLines);
  }

  return out.join("\n");
}

function collectExistingFiles(dir: string, baseDir = dir): string[] {
  if (!fs.existsSync(dir)) return [];
  const results: string[] = [];
  const entries = fs.readdirSync(dir, { withFileTypes: true });
  entries.sort((a, b) => compareStrings(a.name, b.name));

  for (const entry of entries) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...collectExistingFiles(full, baseDir));
    } else if (entry.isFile()) {
      results.push(path.relative(baseDir, full).split(path.sep).join("/"));
    }
  }
  return results;
}

export interface BuildSyncPlanOptions {
  outDirAbs: string;
  generatedFiles: GeneratedFile[];
  removeStale?: boolean;
  extraManagedFiles?: Array<{
    relativePath: string;
    absolutePath: string;
    content: string;
  }>;
}

export function buildSyncPlan(options: BuildSyncPlanOptions): SyncPlan {
  const { outDirAbs, generatedFiles, removeStale = true, extraManagedFiles = [] } = options;
  const operations: PatchOperation[] = [];
  const generatedSet = new Set(generatedFiles.map((f) => f.relativePath));

  for (const gen of generatedFiles) {
    const absPath = path.join(outDirAbs, gen.relativePath);
    if (!fs.existsSync(absPath)) {
      operations.push({
        type: "create",
        relativePath: gen.relativePath,
        absolutePath: absPath,
        content: gen.content,
        diff: createUnifiedDiff(gen.relativePath, "", gen.content),
      });
      continue;
    }

    const existing = fs.readFileSync(absPath, "utf8");
    const isJsonManaged = isManagedJsonFile(gen.relativePath, existing);
    if (!isManagedFile(existing) && !isJsonManaged) {
      operations.push({
        type: "skip-unmanaged",
        relativePath: gen.relativePath,
        absolutePath: absPath,
        previousContent: existing,
      });
      continue;
    }

    const normExisting = existing.replace(/\r\n/g, "\n");
    const normNew = gen.content.replace(/\r\n/g, "\n");
    if (normExisting === normNew) {
      operations.push({
        type: "unchanged",
        relativePath: gen.relativePath,
        absolutePath: absPath,
      });
    } else {
      operations.push({
        type: "update",
        relativePath: gen.relativePath,
        absolutePath: absPath,
        previousContent: existing,
        content: gen.content,
        diff: createUnifiedDiff(gen.relativePath, existing, gen.content),
      });
    }
  }

  if (removeStale) {
    const existingRelFiles = collectExistingFiles(outDirAbs);
    for (const rel of existingRelFiles) {
      if (generatedSet.has(rel)) continue;
      const absPath = path.join(outDirAbs, rel);
      const existing = fs.readFileSync(absPath, "utf8");
      if (isManagedFile(existing)) {
        operations.push({
          type: "delete",
          relativePath: rel,
          absolutePath: absPath,
          previousContent: existing,
          diff: createUnifiedDiff(rel, existing, ""),
        });
      }
    }
  }

  for (const extra of extraManagedFiles) {
    if (!fs.existsSync(extra.absolutePath)) {
      operations.push({
        type: "create",
        relativePath: extra.relativePath,
        absolutePath: extra.absolutePath,
        content: extra.content,
        diff: createUnifiedDiff(extra.relativePath, "", extra.content),
      });
      continue;
    }

    const existing = fs.readFileSync(extra.absolutePath, "utf8");
    const normExisting = existing.replace(/\r\n/g, "\n");
    const normNew = extra.content.replace(/\r\n/g, "\n");
    if (normExisting === normNew) {
      operations.push({
        type: "unchanged",
        relativePath: extra.relativePath,
        absolutePath: extra.absolutePath,
      });
    } else {
      operations.push({
        type: "update",
        relativePath: extra.relativePath,
        absolutePath: extra.absolutePath,
        previousContent: existing,
        content: extra.content,
        diff: createUnifiedDiff(extra.relativePath, existing, extra.content),
      });
    }
  }

  operations.sort((a, b) => compareStrings(a.relativePath, b.relativePath));

  return {
    operations,
    created: operations.filter((o) => o.type === "create").map((o) => o.relativePath),
    updated: operations.filter((o) => o.type === "update").map((o) => o.relativePath),
    deleted: operations.filter((o) => o.type === "delete").map((o) => o.relativePath),
    unchanged: operations.filter((o) => o.type === "unchanged").map((o) => o.relativePath),
    skippedUnmanaged: operations
      .filter((o) => o.type === "skip-unmanaged")
      .map((o) => o.relativePath),
  };
}

export interface ApplySyncPlanOptions {
  dryRun?: boolean;
}

export function applySyncPlan(
  plan: SyncPlan,
  options: ApplySyncPlanOptions = {},
): SyncPlan {
  const dryRun = options.dryRun ?? false;
  if (dryRun) {
    return plan;
  }

  for (const op of plan.operations) {
    if (op.type === "create" || op.type === "update") {
      fs.mkdirSync(path.dirname(op.absolutePath), { recursive: true });
      fs.writeFileSync(op.absolutePath, op.content ?? "", "utf8");
    } else if (op.type === "delete") {
      if (fs.existsSync(op.absolutePath)) {
        fs.unlinkSync(op.absolutePath);
      }
    }
  }

  return plan;
}
