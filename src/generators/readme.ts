import type { DocumentationModel } from "../model/documentation-model.js";
import { isExportDocumented } from "../model/documentation-model.js";

export const README_START_MARKER = "<!-- autodocs:start -->";
export const README_END_MARKER = "<!-- autodocs:end -->";

export function generateReadmeSection(model: DocumentationModel): string {
  const lines: string[] = [
    "## API Overview",
    "",
    `Automatically extracted from source: **${model.stats.totalModules}** modules, **${model.stats.totalExports}** exports (${model.stats.coveragePercent}% documented).`,
    "",
  ];

  if (model.modules.length > 0) {
    const outPrefix = model.project.outDir
      .replace(/\\/g, "/")
      .replace(/^\.\/?/, "")
      .replace(/\/+$/, "");
    lines.push("| Module | Exports | Documented | Reference |");
    lines.push("| --- | --- | --- | --- |");
    for (const mod of model.modules) {
      const documentable = mod.exports.filter((e) => e.kind !== "re-export");
      const documented = documentable.filter((e) => isExportDocumented(e));
      const docLink = outPrefix ? `${outPrefix}/${mod.docFile}` : mod.docFile;
      lines.push(
        `| \`${mod.filePath}\` | ${mod.exports.length} | ${documented.length}/${documentable.length} | [Docs](${docLink}) |`,
      );
    }
    lines.push("");
    const apiIndexLink = outPrefix
      ? `${outPrefix}/api/index.md`
      : "api/index.md";
    lines.push(`See the full [API Reference](${apiIndexLink}) for signatures and details.`);
  } else {
    lines.push("No exported symbols were found.");
  }

  return lines.join("\n").trimEnd();
}

export interface MergeReadmeResult {
  content: string;
  action: "created" | "updated" | "appended" | "skipped";
  warning?: string;
}

function countOccurrences(text: string, needle: string): number {
  let count = 0;
  let pos = 0;
  while ((pos = text.indexOf(needle, pos)) !== -1) {
    count += 1;
    pos += needle.length;
  }
  return count;
}

export function mergeReadme(
  existingContent: string | null,
  model: DocumentationModel,
  sectionOverride?: string,
): MergeReadmeResult {
  const section = (sectionOverride ?? generateReadmeSection(model)).trimEnd();

  if (existingContent === null) {
    const wrapped = `${README_START_MARKER}\n${section}\n${README_END_MARKER}`;
    const headerLines = [`# ${model.project.title}`, ""];
    if (model.project.description.trim().length > 0) {
      headerLines.push(model.project.description.trim(), "");
    }
    headerLines.push(wrapped, "");
    return {
      content: headerLines.join("\n"),
      action: "created",
    };
  }

  const eol = existingContent.includes("\r\n") ? "\r\n" : "\n";
  const normalizedSection = section.replace(/\r?\n/g, eol);
  const wrapped = `${README_START_MARKER}${eol}${normalizedSection}${eol}${README_END_MARKER}`;

  const startCount = countOccurrences(existingContent, README_START_MARKER);
  const endCount = countOccurrences(existingContent, README_END_MARKER);
  const startIdx = existingContent.indexOf(README_START_MARKER);
  const endIdx = existingContent.indexOf(README_END_MARKER);

  if (startCount === 1 && endCount === 1 && endIdx > startIdx) {
    const before = existingContent.slice(0, startIdx);
    const after = existingContent.slice(endIdx + README_END_MARKER.length);
    return {
      content: `${before}${wrapped}${after}`,
      action: "updated",
    };
  }

  if (startCount > 0 || endCount > 0) {
    return {
      content: existingContent,
      action: "skipped",
      warning:
        "README contains malformed, unclosed, or duplicate autodocs markers; leaving README untouched to protect manual content.",
    };
  }

  // No markers present — append safely without modifying any existing manual text
  const endsWithBlankLine =
    existingContent.endsWith("\r\n\r\n") || existingContent.endsWith("\n\n");
  const endsWithNewline = existingContent.endsWith("\n");
  const separator = endsWithBlankLine ? "" : endsWithNewline ? eol : `${eol}${eol}`;
  return {
    content: `${existingContent}${separator}${wrapped}${eol}`,
    action: "appended",
  };
}
