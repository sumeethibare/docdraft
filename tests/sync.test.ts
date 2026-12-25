import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
  applySyncPlan,
  buildDocumentationModel,
  buildSyncPlan,
  compareModelWithDocs,
  extractExportsFromSource,
  generateMarkdownDocs,
  parseSourceText,
} from "../src/index.js";

const tempDirs: string[] = [];

function createTempDir(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "autodocs-sync-"));
  tempDirs.push(dir);
  return dir;
}

afterEach(() => {
  while (tempDirs.length > 0) {
    fs.rmSync(tempDirs.pop()!, { recursive: true, force: true });
  }
});

function buildModel(files: Record<string, string>) {
  const modules = Object.entries(files).map(([filePath, code]) => {
    const parsed = parseSourceText(filePath, code);
    return {
      filePath,
      exports: extractExportsFromSource(parsed.sourceFile, { filePath }),
    };
  });
  return buildDocumentationModel({
    project: {
      title: "sync-test",
      description: "",
      style: "detailed",
      srcDir: "src",
      outDir: "docs",
    },
    modules,
  });
}

describe("sync", () => {
  it("never overwrites unmanaged files inside docs/", () => {
    const root = createTempDir();
    const outDir = path.join(root, "docs");
    fs.mkdirSync(outDir, { recursive: true });
    const manualContent = "# My Hand-Written Guide\n\nDo not overwrite me!\n";
    fs.writeFileSync(path.join(outDir, "index.md"), manualContent, "utf8");

    const model = buildModel({
      "src/math.ts": "/** Adds. */\nexport function add(a: number, b: number): number { return a + b; }\n",
    });
    const generated = generateMarkdownDocs(model);
    const plan = buildSyncPlan({ outDirAbs: outDir, generatedFiles: generated });
    applySyncPlan(plan, { dryRun: false });

    expect(plan.skippedUnmanaged).toContain("index.md");
    expect(fs.readFileSync(path.join(outDir, "index.md"), "utf8")).toBe(manualContent);
    expect(fs.existsSync(path.join(outDir, "api/math.md"))).toBe(true);
  });

  it("writes zero files in dry-run mode and returns diff preview", () => {
    const root = createTempDir();
    const outDir = path.join(root, "docs");

    const model = buildModel({
      "src/alpha.ts": "/** Alpha. */\nexport const alpha = 1;\n",
    });
    const generated = generateMarkdownDocs(model);
    const plan = buildSyncPlan({ outDirAbs: outDir, generatedFiles: generated });
    applySyncPlan(plan, { dryRun: true });

    expect(fs.existsSync(outDir)).toBe(false);
    expect(plan.created.length).toBeGreaterThan(0);
    const alphaOp = plan.operations.find((o) => o.relativePath === "api/alpha.md")!;
    expect(alphaOp.diff).toContain("+export const alpha = 1");
  });

  it("detects undocumented, added, removed exports, and changed signatures", () => {
    const root = createTempDir();
    const outDir = path.join(root, "docs");

    // Generate initial docs
    const initialModel = buildModel({
      "src/math.ts": `
        /** Adds two numbers. */
        export function add(a: number, b: number): number { return a + b; }
        /** Removes later. */
        export function oldFn(): void {}
      `,
      "src/stale.ts": `
        /** Stale module. */
        export const staleConst = 42;
      `,
    });
    const initialDocs = generateMarkdownDocs(initialModel);
    applySyncPlan(buildSyncPlan({ outDirAbs: outDir, generatedFiles: initialDocs }));

    // Verify clean check immediately after generate
    const cleanReport = compareModelWithDocs(initialModel, outDir, initialDocs);
    expect(cleanReport.hasIssues).toBe(false);

    // Mutate code: change signature of `add`, remove `oldFn`, remove `stale.ts`, add undocumented `newFn`
    const nextModel = buildModel({
      "src/math.ts": `
        /** Adds three numbers. */
        export function add(a: number, b: number, c: number): number { return a + b + c; }
        export function newFn(): string { return "hi"; }
      `,
    });
    const nextDocs = generateMarkdownDocs(nextModel);
    const report = compareModelWithDocs(nextModel, outDir, nextDocs);

    expect(report.hasIssues).toBe(true);
    expect(report.undocumentedExports.map((e) => e.name)).toEqual(["newFn"]);
    expect(report.addedExports.map((e) => e.name)).toEqual(["newFn"]);
    expect(report.removedExports.map((e) => e.name)).toEqual(["oldFn", "staleConst"]);
    expect(report.changedSignatures).toHaveLength(1);
    expect(report.changedSignatures[0]?.name).toBe("add");
    expect(report.staleFiles).toEqual(["api/stale.md"]);
  });

  it("never deletes manual docs mentioning autodocs README markers in prose or code blocks", () => {
    const root = createTempDir();
    const outDir = path.join(root, "docs");
    fs.mkdirSync(outDir, { recursive: true });

    const manualGuide = [
      "# Custom Guide",
      "",
      "Wrap generated README sections with:",
      "```markdown",
      "<!-- autodocs:start -->",
      "<!-- autodocs:end -->",
      "```",
      "",
    ].join("\n");
    const guidePath = path.join(outDir, "manual-guide.md");
    fs.writeFileSync(guidePath, manualGuide, "utf8");

    const model = buildModel({
      "src/math.ts": "/** Adds. */\nexport function add(a: number, b: number): number { return a + b; }\n",
    });
    const docs = generateMarkdownDocs(model);
    const plan = buildSyncPlan({ outDirAbs: outDir, generatedFiles: docs, removeStale: true });
    applySyncPlan(plan, { dryRun: false });

    expect(plan.deleted).not.toContain("manual-guide.md");
    expect(fs.existsSync(guidePath)).toBe(true);
    expect(fs.readFileSync(guidePath, "utf8")).toBe(manualGuide);

    const report = compareModelWithDocs(model, outDir, docs);
    expect(report.staleFiles).not.toContain("manual-guide.md");
    expect(report.hasIssues).toBe(false);
  });
});
