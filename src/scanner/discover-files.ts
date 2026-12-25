import fs from "node:fs";
import path from "node:path";
import { DEFAULT_EXCLUDE, DEFAULT_INCLUDE } from "../config/types.js";
import { compareStrings } from "../model/documentation-model.js";

export interface DiscoverFilesOptions {
  cwd: string;
  srcDir?: string;
  include?: string[];
  exclude?: string[];
  respectGitignore?: boolean;
}

interface GitignoreRule {
  baseDir: string; // POSIX relative path from cwd ("" for root)
  negated: boolean;
  dirOnly: boolean;
  anchored: boolean;
  regex: RegExp;
}

function toPosix(p: string): string {
  return p.split(path.sep).join("/");
}

function escapeRegexChar(ch: string): string {
  return ch.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function expandBraces(pattern: string): string[] {
  const start = pattern.indexOf("{");
  if (start === -1) return [pattern];
  const end = pattern.indexOf("}", start);
  if (end === -1) return [pattern];

  const prefix = pattern.slice(0, start);
  const body = pattern.slice(start + 1, end);
  const suffix = pattern.slice(end + 1);
  const parts = body.split(",");
  const results: string[] = [];
  for (const part of parts) {
    for (const expanded of expandBraces(prefix + part + suffix)) {
      results.push(expanded);
    }
  }
  return results;
}

function globToRegex(glob: string): RegExp {
  const normalized = glob.replace(/\\/g, "/").replace(/^\.\//, "");
  let source = "^";
  let i = 0;

  while (i < normalized.length) {
    const ch = normalized[i]!;
    if (ch === "*") {
      if (normalized[i + 1] === "*") {
        if (normalized[i + 2] === "/") {
          source += "(?:.*/)?";
          i += 3;
          continue;
        }
        source += ".*";
        i += 2;
        continue;
      }
      source += "[^/]*";
      i += 1;
      continue;
    }
    if (ch === "?") {
      source += "[^/]";
      i += 1;
      continue;
    }
    if (ch === "[") {
      const close = normalized.indexOf("]", i + 1);
      if (close !== -1) {
        let charClass = normalized.slice(i + 1, close);
        if (charClass.startsWith("!")) {
          charClass = `^${charClass.slice(1)}`;
        }
        source += `[${charClass}]`;
        i = close + 1;
        continue;
      }
    }
    source += escapeRegexChar(ch);
    i += 1;
  }

  source += "$";
  return new RegExp(source);
}

function compileExcludeMatchers(patterns: string[]): Array<{
  regex: RegExp;
  isSegment: boolean;
  segmentName?: string;
}> {
  const matchers: Array<{
    regex: RegExp;
    isSegment: boolean;
    segmentName?: string;
  }> = [];

  for (const raw of patterns) {
    for (const pattern of expandBraces(raw.trim())) {
      if (!pattern) continue;
      const cleaned = pattern
        .replace(/\\/g, "/")
        .replace(/^\.\//, "")
        .replace(/\/+$/, "");

      if (!cleaned.includes("/") && !cleaned.includes("*") && !cleaned.includes("?")) {
        matchers.push({
          regex: globToRegex(`**/${cleaned}`),
          isSegment: true,
          segmentName: cleaned,
        });
      } else {
        matchers.push({
          regex: globToRegex(cleaned),
          isSegment: false,
        });
        if (!cleaned.startsWith("**/")) {
          matchers.push({
            regex: globToRegex(`**/${cleaned}`),
            isSegment: false,
          });
        }
      }
    }
  }
  return matchers;
}

function compileIncludeMatchers(patterns: string[]): RegExp[] {
  const matchers: RegExp[] = [];
  for (const raw of patterns) {
    for (const pattern of expandBraces(raw.trim())) {
      if (!pattern) continue;
      const cleaned = pattern.replace(/\\/g, "/").replace(/^\.\//, "");
      matchers.push(globToRegex(cleaned));
    }
  }
  return matchers;
}

function parseGitignore(content: string, baseDir: string): GitignoreRule[] {
  const rules: GitignoreRule[] = [];
  const lines = content.split(/\r?\n/);

  for (const rawLine of lines) {
    let line = rawLine;
    // Preserve escaped trailing spaces or strip unescaped trailing spaces
    line = line.replace(/(?<!\\)\s+$/, "");
    if (!line || line.startsWith("#")) continue;

    let negated = false;
    if (line.startsWith("!")) {
      negated = true;
      line = line.slice(1);
    } else if (line.startsWith("\\#") || line.startsWith("\\!")) {
      line = line.slice(1);
    }
    if (!line) continue;

    let dirOnly = false;
    if (line.endsWith("/")) {
      dirOnly = true;
      line = line.replace(/\/+$/, "");
    }
    if (!line) continue;

    let anchored = false;
    if (line.startsWith("/")) {
      anchored = true;
      line = line.slice(1);
    } else if (line.includes("/")) {
      anchored = true;
    }

    const pattern = anchored ? line : `**/${line}`;
    rules.push({
      baseDir,
      negated,
      dirOnly,
      anchored,
      regex: globToRegex(pattern),
    });
  }

  return rules;
}

function isIgnoredByGitignore(
  relPath: string,
  isDir: boolean,
  rules: GitignoreRule[],
): boolean {
  let ignored = false;

  for (const rule of rules) {
    if (rule.dirOnly && !isDir) continue;

    let target = relPath;
    if (rule.baseDir) {
      if (!relPath.startsWith(`${rule.baseDir}/`)) {
        continue;
      }
      target = relPath.slice(rule.baseDir.length + 1);
    }

    if (rule.regex.test(target)) {
      ignored = !rule.negated;
    }
  }

  return ignored;
}

function isExcludedByPatterns(
  relPath: string,
  isDir: boolean,
  matchers: ReturnType<typeof compileExcludeMatchers>,
): boolean {
  const segments = relPath.split("/");
  for (const matcher of matchers) {
    if (matcher.isSegment && matcher.segmentName) {
      if (segments.includes(matcher.segmentName)) {
        return true;
      }
      continue;
    }
    if (matcher.regex.test(relPath)) {
      return true;
    }
    if (isDir && matcher.regex.test(`${relPath}/`)) {
      return true;
    }
  }
  return false;
}

const SUPPORTED_EXTENSIONS = new Set([
  ".ts",
  ".tsx",
  ".js",
  ".jsx",
  ".mjs",
  ".cjs",
]);

export function discoverFiles(options: DiscoverFilesOptions): string[] {
  const cwd = path.resolve(options.cwd);
  const srcDir = options.srcDir ? path.resolve(cwd, options.srcDir) : cwd;
  if (!fs.existsSync(srcDir)) {
    return [];
  }

  const includePatterns = options.include ?? [...DEFAULT_INCLUDE];
  const excludePatterns = options.exclude ?? [...DEFAULT_EXCLUDE];
  const respectGitignore = options.respectGitignore ?? true;

  const includeMatchers = compileIncludeMatchers(includePatterns);
  const excludeMatchers = compileExcludeMatchers(excludePatterns);

  const initialRules: GitignoreRule[] = [];
  if (respectGitignore) {
    const rootGitignore = path.join(cwd, ".gitignore");
    if (fs.existsSync(rootGitignore)) {
      try {
        initialRules.push(
          ...parseGitignore(fs.readFileSync(rootGitignore, "utf8"), ""),
        );
      } catch {
        // Ignore unreadable .gitignore
      }
    }
  }

  const results: string[] = [];

  function walk(dir: string, inheritedRules: GitignoreRule[]): void {
    let entries: fs.Dirent[];
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch {
      return;
    }

    // Sort directory entries deterministically before recursing
    entries.sort((a, b) => compareStrings(a.name, b.name));

    let currentRules = inheritedRules;
    const relDir = toPosix(path.relative(cwd, dir));

    if (respectGitignore && dir !== cwd) {
      const localGitignore = path.join(dir, ".gitignore");
      if (fs.existsSync(localGitignore)) {
        try {
          const parsed = parseGitignore(
            fs.readFileSync(localGitignore, "utf8"),
            relDir,
          );
          currentRules = [...inheritedRules, ...parsed];
        } catch {
          // Ignore unreadable .gitignore
        }
      }
    }

    for (const entry of entries) {
      const fullPath = path.join(dir, entry.name);
      const relPath = toPosix(path.relative(cwd, fullPath));

      if (entry.isDirectory()) {
        if (entry.name === ".git" || entry.name === "node_modules") {
          continue;
        }
        if (isExcludedByPatterns(relPath, true, excludeMatchers)) {
          continue;
        }
        if (
          respectGitignore &&
          isIgnoredByGitignore(relPath, true, currentRules)
        ) {
          continue;
        }
        walk(fullPath, currentRules);
        continue;
      }

      if (!entry.isFile()) {
        continue;
      }

      const ext = path.extname(entry.name).toLowerCase();
      if (!SUPPORTED_EXTENSIONS.has(ext)) {
        continue;
      }

      if (isExcludedByPatterns(relPath, false, excludeMatchers)) {
        continue;
      }

      if (
        respectGitignore &&
        isIgnoredByGitignore(relPath, false, currentRules)
      ) {
        continue;
      }

      // Check include globs against both cwd-relative path and srcDir-relative path
      const srcRelPath = toPosix(path.relative(srcDir, fullPath));
      const matched = includeMatchers.some(
        (re) => re.test(relPath) || re.test(srcRelPath),
      );
      if (matched) {
        results.push(relPath);
      }
    }
  }

  walk(srcDir, initialRules);
  results.sort(compareStrings);
  return results;
}
