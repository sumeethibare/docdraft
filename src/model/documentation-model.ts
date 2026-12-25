import type { DocStyle } from "../config/types.js";

export type ExportKind =
  | "function"
  | "class"
  | "interface"
  | "type"
  | "enum"
  | "constant"
  | "re-export"
  | "default";

export interface ParamTag {
  name: string;
  type?: string;
  description: string;
}

export interface TypedTag {
  type?: string;
  description: string;
}

export interface DocComment {
  raw: string;
  summary: string;
  params: ParamTag[];
  returns?: TypedTag;
  throws: TypedTag[];
  examples: string[];
  deprecated?: string | true;
  internal: boolean;
  private: boolean;
  since?: string;
  see: string[];
  defaultValue?: string;
}

export interface ParameterDoc {
  name: string;
  type: string;
  optional: boolean;
  rest: boolean;
  defaultValue?: string;
  description?: string;
}

export interface MemberDoc {
  name: string;
  kind: "constructor" | "method" | "property" | "getter" | "setter" | "index";
  signature: string;
  isStatic?: boolean;
  isAsync?: boolean;
  isReadonly?: boolean;
  isAbstract?: boolean;
  isOptional?: boolean;
  type?: string;
  parameters?: ParameterDoc[];
  returnType?: string;
  typeParameters?: string[];
  line: number;
  doc?: DocComment;
}

export interface EnumMemberDoc {
  name: string;
  value?: string;
  line: number;
  doc?: DocComment;
}

export interface ExportDoc {
  name: string;
  kind: ExportKind;
  filePath: string;
  line: number;
  signature: string;
  isDefault: boolean;
  isInternal: boolean;
  isAsync?: boolean;
  isTypeOnly?: boolean;
  isWildcard?: boolean;
  localName?: string;
  source?: string;
  variableKind?: "const" | "let" | "var";
  typeParameters?: string[];
  parameters?: ParameterDoc[];
  returnType?: string;
  overloads?: string[];
  heritage?: string[];
  members?: MemberDoc[];
  enumMembers?: EnumMemberDoc[];
  typeText?: string;
  initializer?: string;
  doc?: DocComment;
}

export interface ModuleDoc {
  filePath: string;
  slug: string;
  docFile: string;
  exports: ExportDoc[];
}

export interface ProjectStats {
  totalModules: number;
  totalExports: number;
  documentedExports: number;
  undocumentedExports: number;
  internalExports: number;
  reExports: number;
  coveragePercent: number;
}

export interface DocumentationModel {
  schemaVersion: "1.0.0";
  project: {
    title: string;
    description: string;
    style: DocStyle;
    srcDir: string;
    outDir: string;
    undocumentedPlaceholder: string;
  };
  modules: ModuleDoc[];
  stats: ProjectStats;
}

export function compareStrings(a: string, b: string): number {
  if (a < b) return -1;
  if (a > b) return 1;
  return 0;
}

export function isExportDocumented(exp: ExportDoc): boolean {
  if (exp.kind === "re-export") {
    return true;
  }
  return Boolean(exp.doc && exp.doc.summary.trim().length > 0);
}

function stripExtension(filePath: string): string {
  return filePath.replace(/\.(?:[cm]?[jt]sx?)$/i, "");
}

function sanitizeSlugSegment(raw: string): string {
  return raw
    .replace(/\\/g, "/")
    .replace(/^\/+|\/+$/g, "")
    .replace(/[^a-zA-Z0-9._-]+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-+|-+$/g, "")
    .toLowerCase();
}

function computeBaseSlug(filePath: string, srcDir: string): string {
  const normalizedPath = filePath.replace(/\\/g, "/");
  const normalizedSrcDir = srcDir
    .replace(/\\/g, "/")
    .replace(/^\.\/?/, "")
    .replace(/\/+$/, "");

  let relative = normalizedPath;
  if (normalizedSrcDir && relative.startsWith(`${normalizedSrcDir}/`)) {
    relative = relative.slice(normalizedSrcDir.length + 1);
  }
  const withoutExt = stripExtension(relative);
  const slug = sanitizeSlugSegment(withoutExt.replace(/\//g, "-"));
  return slug || "module";
}

function assignModuleSlugs(
  entries: Array<{ filePath: string; exports: ExportDoc[] }>,
  srcDir: string,
): ModuleDoc[] {
  const sortedEntries = [...entries].sort((a, b) =>
    compareStrings(a.filePath, b.filePath),
  );

  const usedSlugs = new Map<string, number>();
  const rawSlugs = sortedEntries.map((entry) =>
    computeBaseSlug(entry.filePath, srcDir),
  );

  // Count collisions first so colliding files get deterministic extension suffixes
  const counts = new Map<string, number>();
  for (const s of rawSlugs) {
    counts.set(s, (counts.get(s) ?? 0) + 1);
  }

  return sortedEntries.map((entry, idx) => {
    const base = rawSlugs[idx] ?? "module";
    let slug = base;

    if ((counts.get(base) ?? 0) > 1) {
      const extMatch = /\.([cm]?[jt]sx?)$/i.exec(entry.filePath);
      const ext = extMatch?.[1]?.toLowerCase() ?? "mod";
      const candidate = `${base}-${ext}`;
      const seen = usedSlugs.get(candidate) ?? 0;
      usedSlugs.set(candidate, seen + 1);
      slug = seen === 0 ? candidate : `${candidate}-${seen + 1}`;
    } else {
      usedSlugs.set(slug, 1);
    }

    const sortedExports = [...entry.exports].sort((a, b) => {
      const byName = compareStrings(a.name, b.name);
      if (byName !== 0) return byName;
      const byKind = compareStrings(a.kind, b.kind);
      if (byKind !== 0) return byKind;
      return a.line - b.line;
    });

    return {
      filePath: entry.filePath,
      slug,
      docFile: `api/${slug}.md`,
      exports: sortedExports,
    };
  });
}

export interface BuildModelInput {
  project: {
    title: string;
    description: string;
    style: DocStyle;
    srcDir: string;
    outDir: string;
    undocumentedPlaceholder?: string;
  };
  modules: Array<{ filePath: string; exports: ExportDoc[] }>;
}

export function buildDocumentationModel(
  input: BuildModelInput,
): DocumentationModel {
  const nonEmptyModules = input.modules.filter((m) => m.exports.length > 0);
  const modules = assignModuleSlugs(nonEmptyModules, input.project.srcDir);

  let totalExports = 0;
  let documentedExports = 0;
  let undocumentedExports = 0;
  let internalExports = 0;
  let reExports = 0;

  for (const mod of modules) {
    for (const exp of mod.exports) {
      totalExports += 1;
      if (exp.isInternal) {
        internalExports += 1;
      }
      if (exp.kind === "re-export") {
        reExports += 1;
      } else if (isExportDocumented(exp)) {
        documentedExports += 1;
      } else {
        undocumentedExports += 1;
      }
    }
  }

  const documentableCount = documentedExports + undocumentedExports;
  const coveragePercent =
    documentableCount === 0
      ? 100
      : Math.round((documentedExports / documentableCount) * 100);

  return {
    schemaVersion: "1.0.0",
    project: {
      title: input.project.title,
      description: input.project.description,
      style: input.project.style,
      srcDir: input.project.srcDir,
      outDir: input.project.outDir,
      undocumentedPlaceholder:
        input.project.undocumentedPlaceholder ?? "No description provided.",
    },
    modules,
    stats: {
      totalModules: modules.length,
      totalExports,
      documentedExports,
      undocumentedExports,
      internalExports,
      reExports,
      coveragePercent,
    },
  };
}
