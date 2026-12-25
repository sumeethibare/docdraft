import type {
  DocComment,
  DocumentationModel,
  ExportDoc,
  MemberDoc,
  ModuleDoc,
} from "../model/documentation-model.js";
import { compareStrings, isExportDocumented } from "../model/documentation-model.js";

export const MANAGED_MARKER = "<!-- autodocs:managed -->";

export interface GeneratedFile {
  relativePath: string;
  content: string;
  managed: boolean;
}

function escapeTableCell(text: string): string {
  return text.replace(/\|/g, "\\|").replace(/\r?\n/g, " ").trim();
}

function formatInlineCode(text: string): string {
  const matches = text.match(/`+/g);
  const maxRun = matches ? Math.max(...matches.map((m) => m.length)) : 0;
  const fence = "`".repeat(maxRun + 1);
  const needsPadding =
    text.startsWith("`") ||
    text.endsWith("`") ||
    (text.startsWith(" ") && text.endsWith(" ") && text.trim().length > 0);
  return needsPadding ? `${fence} ${text} ${fence}` : `${fence}${text}${fence}`;
}

function formatExampleBlock(example: string): string {
  const trimmed = example.trim();
  if (trimmed.startsWith("```")) {
    return trimmed;
  }
  return `\`\`\`ts\n${trimmed}\n\`\`\``;
}

function renderSummary(
  doc: DocComment | undefined,
  placeholder: string,
): string {
  if (doc && doc.summary.trim().length > 0) {
    return doc.summary.trim();
  }
  return placeholder;
}

function renderDocDetails(
  doc: DocComment | undefined,
  placeholder: string,
  options: { isDetailed: boolean; skipParams?: boolean },
): string[] {
  const lines: string[] = [];

  if (doc?.deprecated) {
    const msg =
      typeof doc.deprecated === "string"
        ? ` ${doc.deprecated}`
        : " This API is deprecated.";
    lines.push(`> **Deprecated:**${msg}`, "");
  }

  lines.push(renderSummary(doc, placeholder), "");

  if (!doc) return lines;

  if (!options.skipParams && doc.params.length > 0) {
    lines.push("**Parameters**", "");
    lines.push("| Name | Type | Description |");
    lines.push("| --- | --- | --- |");
    for (const p of doc.params) {
      const typeCell = p.type ? formatInlineCode(escapeTableCell(p.type)) : "—";
      const descCell = p.description ? escapeTableCell(p.description) : "—";
      lines.push(`| ${formatInlineCode(escapeTableCell(p.name))} | ${typeCell} | ${descCell} |`);
    }
    lines.push("");
  }

  if (doc.returns) {
    const typePart = doc.returns.type ? `${formatInlineCode(doc.returns.type)} — ` : "";
    lines.push(`**Returns:** ${typePart}${doc.returns.description || "See signature."}`, "");
  }

  if (doc.throws.length > 0) {
    lines.push("**Throws**", "");
    for (const t of doc.throws) {
      const typePart = t.type ? `${formatInlineCode(t.type)} — ` : "";
      lines.push(`- ${typePart}${t.description || "Error condition."}`);
    }
    lines.push("");
  }

  if (doc.defaultValue) {
    lines.push(`**Default:** ${formatInlineCode(doc.defaultValue)}`, "");
  }

  if (doc.since && options.isDetailed) {
    lines.push(`**Since:** ${doc.since}`, "");
  }

  if (doc.examples.length > 0) {
    lines.push("**Examples**", "");
    for (const ex of doc.examples) {
      lines.push(formatExampleBlock(ex), "");
    }
  }

  if (doc.see.length > 0 && options.isDetailed) {
    lines.push("**See also**", "");
    for (const seeItem of doc.see) {
      lines.push(`- ${seeItem}`);
    }
    lines.push("");
  }

  return lines;
}

function renderMembersTable(
  heading: string,
  members: MemberDoc[],
  placeholder: string,
  isDetailed: boolean,
): string[] {
  if (members.length === 0) return [];
  const lines: string[] = [`#### ${heading}`, ""];

  if (isDetailed) {
    for (const m of members) {
      const badges: string[] = [];
      if (m.doc?.deprecated) badges.push("*(deprecated)*");
      if (m.doc?.internal || m.doc?.private) badges.push("*(internal)*");
      const badgeStr = badges.length > 0 ? ` ${badges.join(" ")}` : "";
      lines.push(`- ${formatInlineCode(m.signature)}${badgeStr}`);
      const summary =
        m.doc && m.doc.summary.trim().length > 0
          ? m.doc.summary.trim().replace(/\r?\n/g, " ")
          : placeholder;
      lines.push(`  - ${summary}`);
    }
    lines.push("");
  } else {
    lines.push("| Member | Signature | Description |");
    lines.push("| --- | --- | --- |");
    for (const m of members) {
      const desc =
        m.doc && m.doc.summary.trim().length > 0
          ? escapeTableCell(m.doc.summary)
          : placeholder;
      lines.push(
        `| ${formatInlineCode(escapeTableCell(m.name))} | ${formatInlineCode(escapeTableCell(m.signature))} | ${desc} |`,
      );
    }
    lines.push("");
  }

  return lines;
}

function renderExportSection(
  exp: ExportDoc,
  model: DocumentationModel,
): string[] {
  const isDetailed = model.project.style === "detailed";
  const placeholder = model.project.undocumentedPlaceholder;
  const lines: string[] = [];

  const badges: string[] = [];
  if (exp.isDefault) badges.push("*(default)*");
  if (exp.doc?.deprecated) badges.push("*(deprecated)*");
  if (exp.isInternal) badges.push("*(internal)*");
  const badgeStr = badges.length > 0 ? ` ${badges.join(" ")}` : "";

  lines.push(`### \`${exp.name}\`${badgeStr}`, "");

  if (isDetailed) {
    lines.push(`*Kind:* \`${exp.kind}\` · *Source:* \`${exp.filePath}:${exp.line}\``, "");
  }

  lines.push("```ts", exp.signature, "```", "");

  if (exp.kind === "re-export") {
    const desc =
      exp.doc && exp.doc.summary.trim().length > 0
        ? exp.doc.summary.trim()
        : exp.source
          ? `Re-exported from \`${exp.source}\`.`
          : "Re-exported symbol.";
    lines.push(desc, "");
    return lines;
  }

  const hasTypedParams = Boolean(exp.parameters && exp.parameters.length > 0);
  lines.push(
    ...renderDocDetails(exp.doc, placeholder, {
      isDetailed,
      skipParams: hasTypedParams,
    }),
  );

  if (hasTypedParams && exp.parameters) {
    lines.push("**Parameters**", "");
    lines.push("| Name | Type | Optional | Default | Description |");
    lines.push("| --- | --- | --- | --- | --- |");
    for (const p of exp.parameters) {
      const name = p.rest ? `...${p.name}` : p.name;
      const opt = p.optional ? "Yes" : "No";
      const def = p.defaultValue ? formatInlineCode(escapeTableCell(p.defaultValue)) : "—";
      const desc = p.description ? escapeTableCell(p.description) : "—";
      lines.push(
        `| ${formatInlineCode(escapeTableCell(name))} | ${formatInlineCode(escapeTableCell(p.type))} | ${opt} | ${def} | ${desc} |`,
      );
    }
    lines.push("");
  }

  if (exp.heritage && exp.heritage.length > 0 && isDetailed) {
    lines.push(`**Heritage:** ${formatInlineCode(exp.heritage.join(" "))}`, "");
  }

  if (exp.members && exp.members.length > 0) {
    const constructors = exp.members.filter((m) => m.kind === "constructor");
    const properties = exp.members.filter(
      (m) => m.kind === "property" || m.kind === "getter" || m.kind === "setter" || m.kind === "index",
    );
    const methods = exp.members.filter((m) => m.kind === "method");

    lines.push(
      ...renderMembersTable("Constructors", constructors, placeholder, isDetailed),
    );
    lines.push(
      ...renderMembersTable("Properties", properties, placeholder, isDetailed),
    );
    lines.push(
      ...renderMembersTable("Methods", methods, placeholder, isDetailed),
    );
  }

  if (exp.enumMembers && exp.enumMembers.length > 0) {
    lines.push("#### Members", "");
    lines.push("| Name | Value | Description |");
    lines.push("| --- | --- | --- |");
    for (const em of exp.enumMembers) {
      const valueCell = em.value !== undefined ? formatInlineCode(escapeTableCell(em.value)) : "—";
      const descCell =
        em.doc && em.doc.summary.trim().length > 0
          ? escapeTableCell(em.doc.summary)
          : placeholder;
      lines.push(`| ${formatInlineCode(escapeTableCell(em.name))} | ${valueCell} | ${descCell} |`);
    }
    lines.push("");
  }

  if (exp.initializer && exp.kind === "constant" && isDetailed) {
    lines.push(`**Value:** ${formatInlineCode(exp.initializer)}`, "");
  }

  return lines;
}

function renderModulePage(mod: ModuleDoc, model: DocumentationModel): string {
  const isDetailed = model.project.style === "detailed";
  const lines: string[] = [
    MANAGED_MARKER,
    `<!-- autodocs:module:${mod.filePath} -->`,
    "",
    `# \`${mod.filePath}\``,
    "",
    "[← Back to API Reference](./index.md)",
    "",
  ];

  if (isDetailed) {
    const docCount = mod.exports.filter((e) => e.kind !== "re-export" && isExportDocumented(e)).length;
    const totalDocumentable = mod.exports.filter((e) => e.kind !== "re-export").length;
    lines.push(
      `Exports: **${mod.exports.length}** (${docCount}/${totalDocumentable} documented)`,
      "",
    );
  }

  if (mod.exports.length > 1 && isDetailed) {
    lines.push("## Contents", "");
    for (const exp of mod.exports) {
      const anchor = exp.name.toLowerCase().replace(/[^a-z0-9_-]+/g, "");
      if (anchor) {
        lines.push(`- [\`${exp.name}\`](#${anchor}) *(${exp.kind})*`);
      } else {
        lines.push(`- \`${exp.name}\` *(${exp.kind})*`);
      }
    }
    lines.push("");
  }

  lines.push("## Exports", "");

  for (const exp of mod.exports) {
    lines.push(...renderExportSection(exp, model));
  }

  return `${lines.join("\n").replace(/\n{3,}/g, "\n\n").trimEnd()}\n`;
}

function renderApiIndex(model: DocumentationModel): string {
  const lines: string[] = [
    MANAGED_MARKER,
    "",
    "# API Reference",
    "",
    `Generated reference for **${model.project.title}**.`,
    "",
    "[← Back to Documentation Home](../index.md)",
    "",
  ];

  if (model.modules.length === 0) {
    lines.push("No exported symbols were found.", "");
    return `${lines.join("\n").trimEnd()}\n`;
  }

  lines.push("## Modules", "");
  lines.push("| Module | Exports | Documented | Reference |");
  lines.push("| --- | --- | --- | --- |");

  for (const mod of model.modules) {
    const documentable = mod.exports.filter((e) => e.kind !== "re-export");
    const documented = documentable.filter((e) => isExportDocumented(e));
    const linkName = `${mod.slug}.md`;
    lines.push(
      `| \`${mod.filePath}\` | ${mod.exports.length} | ${documented.length}/${documentable.length} | [View](./${linkName}) |`,
    );
  }
  lines.push("");

  const allExports: Array<{ exp: ExportDoc; mod: ModuleDoc }> = [];
  for (const mod of model.modules) {
    for (const exp of mod.exports) {
      allExports.push({ exp, mod });
    }
  }
  allExports.sort((a, b) => {
    const byName = compareStrings(a.exp.name, b.exp.name);
    if (byName !== 0) return byName;
    return compareStrings(a.mod.filePath, b.mod.filePath);
  });

  if (model.project.style === "detailed") {
    lines.push("## Export Index", "");
    lines.push("| Export | Kind | Module |");
    lines.push("| --- | --- | --- |");
    for (const { exp, mod } of allExports) {
      const anchor = exp.name.toLowerCase().replace(/[^a-z0-9_-]+/g, "");
      const target = anchor
        ? `./${mod.slug}.md#${anchor}`
        : `./${mod.slug}.md`;
      lines.push(
        `| [\`${escapeTableCell(exp.name)}\`](${target}) | \`${exp.kind}\` | \`${mod.filePath}\` |`,
      );
    }
    lines.push("");
  }

  return `${lines.join("\n").replace(/\n{3,}/g, "\n\n").trimEnd()}\n`;
}

export function generateApiReference(
  model: DocumentationModel,
): GeneratedFile[] {
  const files: GeneratedFile[] = [
    {
      relativePath: "api/index.md",
      content: renderApiIndex(model),
      managed: true,
    },
  ];

  for (const mod of model.modules) {
    files.push({
      relativePath: mod.docFile,
      content: renderModulePage(mod, model),
      managed: true,
    });
  }

  return files;
}
