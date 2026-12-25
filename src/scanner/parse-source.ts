import fs from "node:fs";
import path from "node:path";
import ts from "typescript";

export interface ParsedSource {
  filePath: string;
  absolutePath: string;
  content: string;
  sourceFile: ts.SourceFile;
}

export function getScriptKindForFile(filePath: string): ts.ScriptKind {
  const ext = path.extname(filePath).toLowerCase();
  switch (ext) {
    case ".tsx":
      return ts.ScriptKind.TSX;
    case ".jsx":
      return ts.ScriptKind.JSX;
    case ".js":
    case ".mjs":
    case ".cjs":
      return ts.ScriptKind.JS;
    case ".ts":
    default:
      return ts.ScriptKind.TS;
  }
}

export function parseSourceText(
  filePath: string,
  content: string,
  absolutePath = filePath,
): ParsedSource {
  const normalizedPath = filePath.replace(/\\/g, "/");
  const scriptKind = getScriptKindForFile(normalizedPath);
  const sourceFile = ts.createSourceFile(
    normalizedPath,
    content,
    ts.ScriptTarget.Latest,
    true,
    scriptKind,
  );

  return {
    filePath: normalizedPath,
    absolutePath,
    content,
    sourceFile,
  };
}

export function parseSourceFile(cwd: string, filePath: string): ParsedSource {
  const normalizedPath = filePath.replace(/\\/g, "/");
  const absolutePath = path.resolve(cwd, normalizedPath);
  const content = fs.readFileSync(absolutePath, "utf8");
  return parseSourceText(normalizedPath, content, absolutePath);
}
