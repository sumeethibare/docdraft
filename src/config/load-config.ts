import fs from "node:fs";
import path from "node:path";
import {
  DEFAULT_CONFIG,
  DEFAULT_EXCLUDE,
  DEFAULT_INCLUDE,
  type AutodocsConfig,
  type DocStyle,
  type OutputFormat,
  type ResolvedConfig,
} from "./types.js";

export const DEFAULT_CONFIG_FILENAME = "autodocs.config.json";

export interface LoadConfigOptions {
  cwd?: string;
  configPath?: string;
  overrides?: Partial<AutodocsConfig>;
}

interface PackageJsonMeta {
  name?: string;
  description?: string;
}

function readPackageJsonMeta(cwd: string): PackageJsonMeta {
  const pkgPath = path.join(cwd, "package.json");
  if (!fs.existsSync(pkgPath)) {
    return {};
  }
  try {
    const raw = JSON.parse(fs.readFileSync(pkgPath, "utf8")) as unknown;
    if (raw && typeof raw === "object") {
      const obj = raw as Record<string, unknown>;
      return {
        name: typeof obj.name === "string" ? obj.name : undefined,
        description:
          typeof obj.description === "string" ? obj.description : undefined,
      };
    }
  } catch {
    // Ignore malformed package.json metadata fallback
  }
  return {};
}

function isStringArray(value: unknown): value is string[] {
  return (
    Array.isArray(value) && value.every((item) => typeof item === "string")
  );
}

function validateStyle(value: unknown): DocStyle {
  if (value === "minimal" || value === "detailed") {
    return value;
  }
  throw new Error(
    `Invalid "style" value: ${JSON.stringify(value)}. Expected "minimal" or "detailed".`,
  );
}

function validateFormat(value: unknown): OutputFormat {
  if (value === "markdown" || value === "json") {
    return value;
  }
  throw new Error(
    `Invalid "format" value: ${JSON.stringify(value)}. Expected "markdown" or "json".`,
  );
}

function parseConfigObject(raw: unknown, sourceLabel: string): AutodocsConfig {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    throw new Error(`Configuration in ${sourceLabel} must be a JSON object.`);
  }
  const obj = raw as Record<string, unknown>;
  const config: AutodocsConfig = {};

  if (obj.include !== undefined) {
    if (!isStringArray(obj.include)) {
      throw new Error(`"include" in ${sourceLabel} must be an array of strings.`);
    }
    config.include = [...obj.include];
  }
  if (obj.exclude !== undefined) {
    if (!isStringArray(obj.exclude)) {
      throw new Error(`"exclude" in ${sourceLabel} must be an array of strings.`);
    }
    config.exclude = [...obj.exclude];
  }
  if (obj.srcDir !== undefined) {
    if (typeof obj.srcDir !== "string" || obj.srcDir.trim() === "") {
      throw new Error(`"srcDir" in ${sourceLabel} must be a non-empty string.`);
    }
    config.srcDir = obj.srcDir;
  }
  if (obj.outDir !== undefined) {
    if (typeof obj.outDir !== "string" || obj.outDir.trim() === "") {
      throw new Error(`"outDir" in ${sourceLabel} must be a non-empty string.`);
    }
    config.outDir = obj.outDir;
  }
  if (obj.title !== undefined) {
    if (typeof obj.title !== "string") {
      throw new Error(`"title" in ${sourceLabel} must be a string.`);
    }
    config.title = obj.title;
  }
  if (obj.description !== undefined) {
    if (typeof obj.description !== "string") {
      throw new Error(`"description" in ${sourceLabel} must be a string.`);
    }
    config.description = obj.description;
  }
  if (obj.style !== undefined) {
    config.style = validateStyle(obj.style);
  }
  if (obj.includeInternal !== undefined) {
    if (typeof obj.includeInternal !== "boolean") {
      throw new Error(
        `"includeInternal" in ${sourceLabel} must be a boolean.`,
      );
    }
    config.includeInternal = obj.includeInternal;
  }
  if (obj.generateReadme !== undefined) {
    if (typeof obj.generateReadme !== "boolean") {
      throw new Error(
        `"generateReadme" in ${sourceLabel} must be a boolean.`,
      );
    }
    config.generateReadme = obj.generateReadme;
  }
  if (obj.format !== undefined) {
    config.format = validateFormat(obj.format);
  }
  if (obj.undocumentedPlaceholder !== undefined) {
    if (typeof obj.undocumentedPlaceholder !== "string") {
      throw new Error(
        `"undocumentedPlaceholder" in ${sourceLabel} must be a string.`,
      );
    }
    config.undocumentedPlaceholder = obj.undocumentedPlaceholder;
  }

  return config;
}

export function loadConfig(options: LoadConfigOptions = {}): ResolvedConfig {
  const cwd = path.resolve(options.cwd ?? process.cwd());
  const explicitConfigPath = options.configPath
    ? path.resolve(cwd, options.configPath)
    : undefined;
  const defaultConfigPath = path.join(cwd, DEFAULT_CONFIG_FILENAME);

  let fileConfig: AutodocsConfig = {};
  let resolvedConfigPath: string | null = null;

  if (explicitConfigPath) {
    if (!fs.existsSync(explicitConfigPath)) {
      throw new Error(`Configuration file not found: ${explicitConfigPath}`);
    }
    const content = fs.readFileSync(explicitConfigPath, "utf8");
    let parsed: unknown;
    try {
      parsed = JSON.parse(content);
    } catch (err) {
      throw new Error(
        `Failed to parse JSON config ${explicitConfigPath}: ${(err as Error).message}`,
      );
    }
    fileConfig = parseConfigObject(parsed, explicitConfigPath);
    resolvedConfigPath = explicitConfigPath;
  } else if (fs.existsSync(defaultConfigPath)) {
    const content = fs.readFileSync(defaultConfigPath, "utf8");
    let parsed: unknown;
    try {
      parsed = JSON.parse(content);
    } catch (err) {
      throw new Error(
        `Failed to parse JSON config ${defaultConfigPath}: ${(err as Error).message}`,
      );
    }
    fileConfig = parseConfigObject(parsed, defaultConfigPath);
    resolvedConfigPath = defaultConfigPath;
  }

  const pkg = readPackageJsonMeta(cwd);
  const overrides = options.overrides ?? {};

  const fallbackTitle = pkg.name ?? path.basename(cwd) ?? DEFAULT_CONFIG.title;
  const fallbackDescription = pkg.description ?? DEFAULT_CONFIG.description;

  const include =
    overrides.include ?? fileConfig.include ?? [...DEFAULT_INCLUDE];
  const exclude =
    overrides.exclude ?? fileConfig.exclude ?? [...DEFAULT_EXCLUDE];

  return {
    cwd,
    configPath: resolvedConfigPath,
    include: [...include],
    exclude: [...exclude],
    srcDir: overrides.srcDir ?? fileConfig.srcDir ?? DEFAULT_CONFIG.srcDir,
    outDir: overrides.outDir ?? fileConfig.outDir ?? DEFAULT_CONFIG.outDir,
    title: overrides.title ?? fileConfig.title ?? fallbackTitle,
    description:
      overrides.description ?? fileConfig.description ?? fallbackDescription,
    style: overrides.style ?? fileConfig.style ?? DEFAULT_CONFIG.style,
    includeInternal:
      overrides.includeInternal ??
      fileConfig.includeInternal ??
      DEFAULT_CONFIG.includeInternal,
    generateReadme:
      overrides.generateReadme ??
      fileConfig.generateReadme ??
      DEFAULT_CONFIG.generateReadme,
    format: overrides.format ?? fileConfig.format ?? DEFAULT_CONFIG.format,
    undocumentedPlaceholder:
      overrides.undocumentedPlaceholder ??
      fileConfig.undocumentedPlaceholder ??
      DEFAULT_CONFIG.undocumentedPlaceholder,
  };
}

export function createStarterConfig(cwd: string): AutodocsConfig {
  const resolvedCwd = path.resolve(cwd);
  const pkg = readPackageJsonMeta(resolvedCwd);
  const srcExists = fs.existsSync(path.join(resolvedCwd, "src"));

  return {
    srcDir: srcExists ? "src" : ".",
    outDir: "docs",
    include: [...DEFAULT_INCLUDE],
    exclude: [...DEFAULT_EXCLUDE],
    title: pkg.name ?? path.basename(resolvedCwd),
    description: pkg.description ?? "",
    style: "detailed",
    includeInternal: false,
    generateReadme: false,
    format: "markdown",
    undocumentedPlaceholder: DEFAULT_CONFIG.undocumentedPlaceholder,
  };
}
