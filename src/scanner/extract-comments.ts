import ts from "typescript";
import type { DocComment, ParamTag, TypedTag } from "../model/documentation-model.js";

function cleanJsDocCommentBody(raw: string): string {
  const trimmed = raw.trim();
  const inner = trimmed.replace(/^\/\*\*/, "").replace(/\*\/$/, "");
  const lines = inner.split(/\r?\n/);

  const cleaned = lines.map((line, idx) => {
    // Strip leading whitespace on the first line so single-line JSDoc tags like /** @internal */ parse properly
    if (idx === 0) {
      return line.replace(/^\s*\*\s?/, "").trimStart();
    }
    // Remove leading whitespace + single '*' + at most one space
    return line.replace(/^\s*\*\s?/, "");
  });

  // Trim leading and trailing blank lines while preserving internal blank lines & indentation
  while (cleaned.length > 0 && cleaned[0]!.trim() === "") {
    cleaned.shift();
  }
  while (cleaned.length > 0 && cleaned[cleaned.length - 1]!.trim() === "") {
    cleaned.pop();
  }

  return cleaned.join("\n");
}

function parseParamBody(body: string): ParamTag | null {
  const trimmed = body.trim();
  if (!trimmed) return null;

  let rest = trimmed;
  let type: string | undefined;

  if (rest.startsWith("{")) {
    let depth = 0;
    let closeIdx = -1;
    for (let i = 0; i < rest.length; i += 1) {
      if (rest[i] === "{") depth += 1;
      else if (rest[i] === "}") {
        depth -= 1;
        if (depth === 0) {
          closeIdx = i;
          break;
        }
      }
    }
    if (closeIdx !== -1) {
      type = rest.slice(1, closeIdx).trim();
      rest = rest.slice(closeIdx + 1).trim();
    }
  }

  // Handle [name=default] or [name] or plain name
  let name = "";
  let description = "";

  if (rest.startsWith("[")) {
    const closeBracket = rest.indexOf("]");
    if (closeBracket !== -1) {
      const inner = rest.slice(1, closeBracket).trim();
      name = inner.split("=")[0]?.trim() ?? inner;
      description = rest.slice(closeBracket + 1).trim();
    } else {
      const match = /^(\S+)\s*([\s\S]*)$/.exec(rest);
      name = match?.[1] ?? rest;
      description = match?.[2] ?? "";
    }
  } else {
    const match = /^(\S+)\s*([\s\S]*)$/.exec(rest);
    name = match?.[1] ?? rest;
    description = match?.[2] ?? "";
  }

  description = description.replace(/^-\s*/, "").trim();
  if (!name) return null;

  return type ? { name, type, description } : { name, description };
}

function parseTypedTagBody(body: string): TypedTag {
  const trimmed = body.trim();
  if (trimmed.startsWith("{")) {
    let depth = 0;
    let closeIdx = -1;
    for (let i = 0; i < trimmed.length; i += 1) {
      if (trimmed[i] === "{") depth += 1;
      else if (trimmed[i] === "}") {
        depth -= 1;
        if (depth === 0) {
          closeIdx = i;
          break;
        }
      }
    }
    if (closeIdx !== -1) {
      const type = trimmed.slice(1, closeIdx).trim();
      const description = trimmed
        .slice(closeIdx + 1)
        .trim()
        .replace(/^-\s*/, "");
      return type ? { type, description } : { description };
    }
  }
  return { description: trimmed };
}

export function parseJsDocComment(raw: string): DocComment {
  const body = cleanJsDocCommentBody(raw);
  const lines = body.split("\n");

  const summaryLines: string[] = [];
  const tags: Array<{ name: string; lines: string[] }> = [];
  let currentTag: { name: string; lines: string[] } | null = null;
  let inCodeFence = false;

  for (const line of lines) {
    const trimmed = line.trim();
    if (trimmed.startsWith("```")) {
      inCodeFence = !inCodeFence;
    }

    const tagMatch = !inCodeFence ? /^@([a-zA-Z][\w-]*)(?:\s+(.*))?$/.exec(line) : null;
    if (tagMatch) {
      currentTag = {
        name: tagMatch[1]!.toLowerCase(),
        lines: tagMatch[2] !== undefined ? [tagMatch[2]] : [],
      };
      tags.push(currentTag);
      continue;
    }

    if (currentTag) {
      currentTag.lines.push(line);
    } else {
      summaryLines.push(line);
    }
  }

  // Trim trailing empty lines from summary while preserving paragraph breaks
  while (summaryLines.length > 0 && summaryLines[summaryLines.length - 1]!.trim() === "") {
    summaryLines.pop();
  }
  const summary = summaryLines.join("\n").trim();

  const doc: DocComment = {
    raw: raw.replace(/\r\n/g, "\n"),
    summary,
    params: [],
    throws: [],
    examples: [],
    internal: false,
    private: false,
    see: [],
  };

  for (const tag of tags) {
    // Strip trailing blank lines in tag body
    while (tag.lines.length > 0 && tag.lines[tag.lines.length - 1]!.trim() === "") {
      tag.lines.pop();
    }
    const content = tag.lines.join("\n");

    switch (tag.name) {
      case "param":
      case "arg":
      case "argument": {
        const parsed = parseParamBody(content);
        if (parsed) {
          doc.params.push(parsed);
        }
        break;
      }
      case "returns":
      case "return": {
        const parsed = parseTypedTagBody(content);
        if (parsed.description || parsed.type) {
          doc.returns = parsed;
        }
        break;
      }
      case "throws":
      case "exception": {
        const parsed = parseTypedTagBody(content);
        if (parsed.description || parsed.type) {
          doc.throws.push(parsed);
        }
        break;
      }
      case "example": {
        const trimmedExample = content.replace(/^\n+|\n+$/g, "");
        if (trimmedExample.trim()) {
          doc.examples.push(trimmedExample);
        }
        break;
      }
      case "deprecated": {
        const message = content.trim();
        doc.deprecated = message.length > 0 ? message : true;
        break;
      }
      case "internal": {
        doc.internal = true;
        break;
      }
      case "private": {
        doc.private = true;
        break;
      }
      case "since": {
        const sinceText = content.trim();
        if (sinceText) doc.since = sinceText;
        break;
      }
      case "see": {
        const seeText = content.trim();
        if (seeText) doc.see.push(seeText);
        break;
      }
      case "default":
      case "defaultvalue": {
        const defaultText = content.trim();
        if (defaultText) doc.defaultValue = defaultText;
        break;
      }
      default:
        break;
    }
  }

  return doc;
}

export function extractJsDoc(
  node: ts.Node,
  sourceFile: ts.SourceFile,
): DocComment | undefined {
  const sourceText = sourceFile.getFullText();
  const ranges = ts.getLeadingCommentRanges(sourceText, node.getFullStart());
  if (!ranges || ranges.length === 0) {
    return undefined;
  }

  // Pick the closest preceding /** ... */ JSDoc comment
  for (let i = ranges.length - 1; i >= 0; i -= 1) {
    const range = ranges[i]!;
    if (range.kind !== ts.SyntaxKind.MultiLineCommentTrivia) {
      continue;
    }
    const raw = sourceText.slice(range.pos, range.end);
    if (raw.startsWith("/**") && !raw.startsWith("/***")) {
      return parseJsDocComment(raw);
    }
  }

  return undefined;
}

export function isInternalDoc(doc?: DocComment): boolean {
  return Boolean(doc && (doc.internal || doc.private));
}
