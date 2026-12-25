import fs from "node:fs";
import path from "node:path";
import type { DocumentationModel } from "../model/documentation-model.js";
import { compareStrings, isExportDocumented } from "../model/documentation-model.js";
import { MANAGED_MARKER, type GeneratedFile } from "../generators/api-reference.js";

export interface ExportIssue {
  module: string;
  name: string;
  kind?: string;
  line?: number;
}

export interface SignatureChange {
  module: string;
  name: string;
  previousSignature: string;
  currentSignature: string;
}

export interface ComparisonReport {
  outDir: string;
  undocumentedExports: ExportIssue[];
  addedExports: ExportIssue[];
  removedExports: ExportIssue[];
  changedSignatures: SignatureChange[];
  newFiles: string[];
  outdatedFiles: string[];
  staleFiles: string[];
  unmanagedConflicts: string[];
  hasIssues: boolean;
}

export function isManagedFile(content: string): boolean {
  const cleaned = content.replace(/^\uFEFF/, "").trimStart();
  return cleaned.startsWith(MANAGED_MARKER);
}

export function isManagedJsonFile(relativePath: string, content: string): boolean {
  return (
    relativePath.endsWith(".json") &&
    content.includes('"schemaVersion"') &&
    content.includes('"project"') &&
    content.includes('"modules"')
  );
}

interface ParsedDocExport {
  name: string;
  signature: string;
}

interface ParsedDocModule {
  filePath: string;
  docFile: string;
  exports: ParsedDocExport[];
}

function parseManagedModuleDoc(
  docFile: string,
  content: string,
): ParsedDocModule | null {
  if (!isManagedFile(content)) return null;

  const moduleMatch = /<!--\s*autodocs:module:(.+?)\s*-->/.exec(content);
  if (!moduleMatch) return null;
  const filePath = moduleMatch[1]!;

  const exports: ParsedDocExport[] = [];
  const headingRegex = /^### `([^`]+)`(?:\s+\*\([^)]+\)\*)*\s*$/gm;
  const matches = Array.from(content.matchAll(headingRegex));

  for (let i = 0; i < matches.length; i += 1) {
    const match = matches[i]!;
    const name = match[1]!;
    const startPos = (match.index ?? 0) + match[0].length;
    const endPos =
      i + 1 < matches.length
        ? (matches[i + 1]!.index ?? content.length)
        : content.length;
    const section = content.slice(startPos, endPos);
    const sigMatch = /```ts\r?\n([\s\S]*?)\r?\n```/.exec(section);
    const signature = sigMatch ? sigMatch[1]!.replace(/\r\n/g, "\n").trim() : "";
    exports.push({ name, signature });
  }

  return { filePath, docFile, exports };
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

export function compareModelWithDocs(
  model: DocumentationModel,
  outDirAbs: string,
  generatedFiles: GeneratedFile[],
): ComparisonReport {
  const undocumentedExports: ExportIssue[] = [];
  const addedExports: ExportIssue[] = [];
  const removedExports: ExportIssue[] = [];
  const changedSignatures: SignatureChange[] = [];
  const newFiles: string[] = [];
  const outdatedFiles: string[] = [];
  const staleFiles: string[] = [];
  const unmanagedConflicts: string[] = [];

  for (const mod of model.modules) {
    for (const exp of mod.exports) {
      if (exp.kind !== "re-export" && !isExportDocumented(exp)) {
        undocumentedExports.push({
          module: mod.filePath,
          name: exp.name,
          kind: exp.kind,
          line: exp.line,
        });
      }
    }
  }

  const existingRelFiles = collectExistingFiles(outDirAbs);
  const existingSet = new Set(existingRelFiles);
  const generatedMap = new Map(
    generatedFiles.map((f) => [f.relativePath, f]),
  );

  const parsedExistingModules = new Map<string, ParsedDocModule>();

  for (const rel of existingRelFiles) {
    const fullPath = path.join(outDirAbs, rel);
    const content = fs.readFileSync(fullPath, "utf8");
    const isJsonManaged = isManagedJsonFile(rel, content);
    const managed = isManagedFile(content) || isJsonManaged;

    if (rel.startsWith("api/") && rel.endsWith(".md") && rel !== "api/index.md") {
      const parsed = parseManagedModuleDoc(rel, content);
      if (parsed) {
        parsedExistingModules.set(parsed.filePath, parsed);
      }
    }

    if (!generatedMap.has(rel) && managed) {
      staleFiles.push(rel);
      if (rel.startsWith("api/") && rel.endsWith(".md") && rel !== "api/index.md") {
        const parsed = parseManagedModuleDoc(rel, content);
        if (parsed) {
          for (const exp of parsed.exports) {
            removedExports.push({
              module: parsed.filePath,
              name: exp.name,
            });
          }
        }
      }
    }
  }

  for (const gen of generatedFiles) {
    const fullPath = path.join(outDirAbs, gen.relativePath);
    if (!existingSet.has(gen.relativePath)) {
      newFiles.push(gen.relativePath);
      continue;
    }

    const existingContent = fs.readFileSync(fullPath, "utf8");
    const isJsonManaged = isManagedJsonFile(gen.relativePath, existingContent);
    const managed = isManagedFile(existingContent) || isJsonManaged;

    if (!managed) {
      unmanagedConflicts.push(gen.relativePath);
      continue;
    }

    const normalizedExisting = existingContent.replace(/\r\n/g, "\n");
    const normalizedGenerated = gen.content.replace(/\r\n/g, "\n");
    if (normalizedExisting !== normalizedGenerated) {
      outdatedFiles.push(gen.relativePath);
    }
  }

  // Compare per-module exports against parsed existing managed API docs
  for (const mod of model.modules) {
    const existingMod = parsedExistingModules.get(mod.filePath);
    if (!existingMod) {
      for (const exp of mod.exports) {
        addedExports.push({
          module: mod.filePath,
          name: exp.name,
          kind: exp.kind,
          line: exp.line,
        });
      }
      continue;
    }

    const existingByName = new Map<string, ParsedDocExport>();
    for (const e of existingMod.exports) {
      existingByName.set(e.name, e);
    }

    const currentNames = new Set<string>();
    for (const exp of mod.exports) {
      currentNames.add(exp.name);
      const prev = existingByName.get(exp.name);
      if (!prev) {
        addedExports.push({
          module: mod.filePath,
          name: exp.name,
          kind: exp.kind,
          line: exp.line,
        });
      } else {
        const currentSig = exp.signature.replace(/\r\n/g, "\n").trim();
        if (prev.signature !== currentSig) {
          changedSignatures.push({
            module: mod.filePath,
            name: exp.name,
            previousSignature: prev.signature,
            currentSignature: currentSig,
          });
        }
      }
    }

    for (const prev of existingMod.exports) {
      if (!currentNames.has(prev.name)) {
        removedExports.push({
          module: mod.filePath,
          name: prev.name,
        });
      }
    }
  }

  // Sort all arrays deterministically
  undocumentedExports.sort(
    (a, b) => compareStrings(a.module, b.module) || compareStrings(a.name, b.name),
  );
  addedExports.sort(
    (a, b) => compareStrings(a.module, b.module) || compareStrings(a.name, b.name),
  );
  removedExports.sort(
    (a, b) => compareStrings(a.module, b.module) || compareStrings(a.name, b.name),
  );
  changedSignatures.sort(
    (a, b) => compareStrings(a.module, b.module) || compareStrings(a.name, b.name),
  );
  newFiles.sort(compareStrings);
  outdatedFiles.sort(compareStrings);
  staleFiles.sort(compareStrings);
  unmanagedConflicts.sort(compareStrings);

  const hasIssues =
    undocumentedExports.length > 0 ||
    addedExports.length > 0 ||
    removedExports.length > 0 ||
    changedSignatures.length > 0 ||
    newFiles.length > 0 ||
    outdatedFiles.length > 0 ||
    staleFiles.length > 0;

  return {
    outDir: outDirAbs,
    undocumentedExports,
    addedExports,
    removedExports,
    changedSignatures,
    newFiles,
    outdatedFiles,
    staleFiles,
    unmanagedConflicts,
    hasIssues,
  };
}
