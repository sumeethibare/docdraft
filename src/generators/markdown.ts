import type { DocumentationModel } from "../model/documentation-model.js";
import { compareStrings } from "../model/documentation-model.js";
import {
  generateApiReference,
  MANAGED_MARKER,
  type GeneratedFile,
} from "./api-reference.js";

function renderDocsIndex(model: DocumentationModel): string {
  const lines: string[] = [
    MANAGED_MARKER,
    "",
    `# ${model.project.title}`,
    "",
  ];

  if (model.project.description.trim().length > 0) {
    lines.push(model.project.description.trim(), "");
  }

  lines.push(
    "> First-draft documentation generated directly from source exports and JSDoc/TSDoc comments.",
    "",
    "## Navigation",
    "",
    "- [Getting Started](./getting-started.md)",
    "- [API Reference](./api/index.md)",
    "",
    "## Documentation Summary",
    "",
    "| Metric | Value |",
    "| --- | --- |",
    `| Modules | ${model.stats.totalModules} |`,
    `| Total Exports | ${model.stats.totalExports} |`,
    `| Documented Exports | ${model.stats.documentedExports} |`,
    `| Undocumented Exports | ${model.stats.undocumentedExports} |`,
    `| Re-exports | ${model.stats.reExports} |`,
    `| Documentation Coverage | ${model.stats.coveragePercent}% |`,
    "",
  );

  if (model.modules.length > 0) {
    lines.push("## Modules", "");
    for (const mod of model.modules) {
      lines.push(`- [\`${mod.filePath}\`](./${mod.docFile}) (${mod.exports.length} exports)`);
    }
    lines.push("");
  }

  return `${lines.join("\n").replace(/\n{3,}/g, "\n\n").trimEnd()}\n`;
}

function renderGettingStarted(model: DocumentationModel): string {
  const lines: string[] = [
    MANAGED_MARKER,
    "",
    "# Getting Started",
    "",
    `This guide introduces the public modules extracted from **${model.project.title}**.`,
    "",
    "[← Back to Documentation Home](./index.md)",
    "",
    "## Installation",
    "",
    "```bash",
    `npm install ${model.project.title}`,
    "```",
    "",
  ];

  if (model.modules.length > 0) {
    lines.push("## Entry Points & Modules", "");
    lines.push(
      "The following modules export public symbols detected by static analysis:",
      "",
    );
    for (const mod of model.modules) {
      const sampleNames = mod.exports
        .filter((e) => e.name !== "*")
        .slice(0, 5)
        .map((e) => `\`${e.name}\``);
      const preview =
        sampleNames.length > 0 ? ` — ${sampleNames.join(", ")}` : "";
      lines.push(`- [\`${mod.filePath}\`](./${mod.docFile})${preview}`);
    }
    lines.push("");
  }

  lines.push(
    "## Next Steps",
    "",
    "- Browse the full [API Reference](./api/index.md).",
    "- Add or update JSDoc/TSDoc comments in source files to enrich generated docs.",
    "- Run `npx docdraft check` in CI to catch undocumented exports or stale documentation.",
    "",
  );

  return `${lines.join("\n").replace(/\n{3,}/g, "\n\n").trimEnd()}\n`;
}

export function generateMarkdownDocs(
  model: DocumentationModel,
): GeneratedFile[] {
  const files: GeneratedFile[] = [
    {
      relativePath: "index.md",
      content: renderDocsIndex(model),
      managed: true,
    },
    {
      relativePath: "getting-started.md",
      content: renderGettingStarted(model),
      managed: true,
    },
    ...generateApiReference(model),
  ];

  files.sort((a, b) => compareStrings(a.relativePath, b.relativePath));
  return files;
}
