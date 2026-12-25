import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { runCli } from "../src/cli/index.js";

const tempDirs: string[] = [];

function createTempDir(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "autodocs-cli-"));
  tempDirs.push(dir);
  return dir;
}

function createCaptureIo() {
  let stdout = "";
  let stderr = "";
  return {
    io: {
      stdout: (text: string) => {
        stdout += text;
      },
      stderr: (text: string) => {
        stderr += text;
      },
    },
    getStdout: () => stdout,
    getStderr: () => stderr,
  };
}

afterEach(() => {
  while (tempDirs.length > 0) {
    fs.rmSync(tempDirs.pop()!, { recursive: true, force: true });
  }
});

describe("cli", () => {
  it("prints help text with --help", async () => {
    const capture = createCaptureIo();
    const code = await runCli(["--help"], capture.io);
    expect(code).toBe(0);
    expect(capture.getStdout()).toContain("docdraft");
    expect(capture.getStdout()).toContain("generate");
    expect(capture.getStdout()).toContain("init");
    expect(capture.getStdout()).toContain("check");
    expect(capture.getStdout()).toContain("--dry-run");
  });

  it("prints version from package.json with --version", async () => {
    const pkg = JSON.parse(
      fs.readFileSync(path.resolve("package.json"), "utf8"),
    ) as { version: string };
    const capture = createCaptureIo();
    const code = await runCli(["--version"], capture.io);
    expect(code).toBe(0);
    expect(capture.getStdout().trim()).toBe(pkg.version);
  });

  it("initializes autodocs.config.json with init", async () => {
    const root = createTempDir();
    fs.mkdirSync(path.join(root, "src"));
    fs.writeFileSync(
      path.join(root, "package.json"),
      JSON.stringify({ name: "cli-demo", description: "Demo package" }),
      "utf8",
    );

    const capture = createCaptureIo();
    const code = await runCli(["init", "--cwd", root], capture.io);
    expect(code).toBe(0);

    const configPath = path.join(root, "autodocs.config.json");
    expect(fs.existsSync(configPath)).toBe(true);
    const config = JSON.parse(fs.readFileSync(configPath, "utf8")) as Record<string, unknown>;
    expect(config.title).toBe("cli-demo");
    expect(config.srcDir).toBe("src");
  });

  it("generates docs, supports --dry-run, --format json, and check mode", async () => {
    const root = createTempDir();
    fs.mkdirSync(path.join(root, "src"));
    fs.writeFileSync(
      path.join(root, "src/index.ts"),
      `/** Adds two numbers. */\nexport function add(a: number, b: number): number { return a + b; }\n`,
      "utf8",
    );

    // Dry run writes zero files
    const dryCapture = createCaptureIo();
    const dryCode = await runCli(["generate", "--cwd", root, "--dry-run"], dryCapture.io);
    expect(dryCode).toBe(0);
    expect(fs.existsSync(path.join(root, "docs"))).toBe(false);
    expect(dryCapture.getStdout()).toContain("dry-run preview");

    // Generate markdown docs
    const genCapture = createCaptureIo();
    const genCode = await runCli(["generate", "--cwd", root], genCapture.io);
    expect(genCode).toBe(0);
    expect(fs.existsSync(path.join(root, "docs/index.md"))).toBe(true);
    expect(fs.existsSync(path.join(root, "docs/api/index.md"))).toBe(true);

    // Check passes when documented & in sync
    const passCapture = createCaptureIo();
    const passCode = await runCli(["check", "--cwd", root, "--json"], passCapture.io);
    expect(passCode).toBe(0);
    const passReport = JSON.parse(passCapture.getStdout()) as { hasIssues: boolean };
    expect(passReport.hasIssues).toBe(false);

    // Add undocumented export -> check exits 1
    fs.writeFileSync(
      path.join(root, "src/index.ts"),
      `/** Adds two numbers. */\nexport function add(a: number, b: number): number { return a + b; }\nexport const extra = 1;\n`,
      "utf8",
    );
    const failCapture = createCaptureIo();
    const failCode = await runCli(["check", "--cwd", root, "--json"], failCapture.io);
    expect(failCode).toBe(1);
    const failReport = JSON.parse(failCapture.getStdout()) as {
      hasIssues: boolean;
      undocumentedExports: Array<{ name: string }>;
    };
    expect(failReport.hasIssues).toBe(true);
    expect(failReport.undocumentedExports.map((e) => e.name)).toContain("extra");

    // Generate JSON format
    const jsonCapture = createCaptureIo();
    const jsonCode = await runCli(
      ["generate", "--cwd", root, "--format", "json", "--out", "docs-json"],
      jsonCapture.io,
    );
    expect(jsonCode).toBe(0);
    const jsonDocPath = path.join(root, "docs-json/documentation.json");
    expect(fs.existsSync(jsonDocPath)).toBe(true);
    const parsedJson = JSON.parse(fs.readFileSync(jsonDocPath, "utf8")) as {
      schemaVersion: string;
      stats: { totalExports: number };
    };
    expect(parsedJson.schemaVersion).toBe("1.0.0");
    expect(parsedJson.stats.totalExports).toBe(2);
  });

  it("refuses to overwrite an existing autodocs.config.json during init", async () => {
    const root = createTempDir();
    const configPath = path.join(root, "autodocs.config.json");
    const original = '{\n  "title": "keep-me"\n}\n';
    fs.writeFileSync(configPath, original, "utf8");

    const capture = createCaptureIo();
    const code = await runCli(["init", "--cwd", root], capture.io);
    expect(code).toBe(0);
    expect(capture.getStdout()).toContain("already exists");
    expect(capture.getStdout()).toContain("not overwritten");
    expect(fs.readFileSync(configPath, "utf8")).toBe(original);
  });

  it("exits 0 when check is clean and 1 when a signature changes", async () => {
    const root = createTempDir();
    fs.mkdirSync(path.join(root, "src"));
    fs.writeFileSync(
      path.join(root, "src/math.ts"),
      `/** Computes a sum. */\nexport function sum(a: number, b: number): number { return a + b; }\n`,
      "utf8",
    );

    const genCapture = createCaptureIo();
    expect(await runCli(["generate", "--cwd", root], genCapture.io)).toBe(0);

    const cleanCapture = createCaptureIo();
    expect(await runCli(["check", "--cwd", root, "--json"], cleanCapture.io)).toBe(0);

    // Mutate only the signature while keeping JSDoc intact
    fs.writeFileSync(
      path.join(root, "src/math.ts"),
      `/** Computes a sum. */\nexport function sum(a: number, b: number, c: number): number { return a + b + c; }\n`,
      "utf8",
    );

    const changedCapture = createCaptureIo();
    expect(await runCli(["check", "--cwd", root, "--json"], changedCapture.io)).toBe(1);
    const report = JSON.parse(changedCapture.getStdout()) as {
      changedSignatures: Array<{ name: string }>;
      undocumentedExports: Array<{ name: string }>;
    };
    expect(report.undocumentedExports).toEqual([]);
    expect(report.changedSignatures.map((c) => c.name)).toEqual(["sum"]);
  });

  it("returns exit code 1 when --watch targets a missing srcDir", async () => {
    const root = createTempDir();
    fs.writeFileSync(
      path.join(root, "autodocs.config.json"),
      JSON.stringify({ srcDir: "does-not-exist" }),
      "utf8",
    );
    const capture = createCaptureIo();
    const code = await runCli(["generate", "--cwd", root, "--watch"], capture.io);
    expect(code).toBe(1);
    expect(capture.getStderr()).toContain("does not exist");
  });
});
