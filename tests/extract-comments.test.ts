import { describe, expect, it } from "vitest";
import {
  buildDocumentationModel,
  extractExportsFromSource,
  generateMarkdownDocs,
  parseJsDocComment,
  parseSourceText,
} from "../src/index.js";

describe("extract-comments", () => {
  it("parses multiline JSDoc with @param, @returns, @throws, @example, and @deprecated", () => {
    const raw = `/**
     * Divides two numbers safely.
     *
     * Handles floating-point division and validates the divisor.
     *
     * @param a - Numerator value.
     * @param {number} b Divisor value.
     * @returns {number} The quotient of a and b.
     * @throws {RangeError} When b is zero.
     * @example
     * \`\`\`ts
     * divide(10, 2); // 5
     * \`\`\`
     * @deprecated Use safeDivide instead.
     */`;

    const doc = parseJsDocComment(raw);
    expect(doc.summary).toBe(
      "Divides two numbers safely.\n\nHandles floating-point division and validates the divisor.",
    );
    expect(doc.params).toEqual([
      { name: "a", description: "Numerator value." },
      { name: "b", type: "number", description: "Divisor value." },
    ]);
    expect(doc.returns).toEqual({
      type: "number",
      description: "The quotient of a and b.",
    });
    expect(doc.throws).toEqual([
      { type: "RangeError", description: "When b is zero." },
    ]);
    expect(doc.examples).toHaveLength(1);
    expect(doc.examples[0]).toContain("divide(10, 2); // 5");
    expect(doc.deprecated).toBe("Use safeDivide instead.");
  });

  it("uses neutral placeholder for missing comments and never invents descriptions", () => {
    const code = `export function mystery(x: number): number { return x * 2; }`;
    const parsed = parseSourceText("src/mystery.ts", code);
    const exports = extractExportsFromSource(parsed.sourceFile, {
      filePath: parsed.filePath,
    });
    const model = buildDocumentationModel({
      project: {
        title: "demo",
        description: "",
        style: "detailed",
        srcDir: "src",
        outDir: "docs",
      },
      modules: [{ filePath: parsed.filePath, exports }],
    });

    const docs = generateMarkdownDocs(model);
    const moduleDoc = docs.find((f) => f.relativePath === "api/mystery.md")!;
    expect(moduleDoc.content).toContain("No description provided.");
    expect(model.stats.undocumentedExports).toBe(1);
    expect(model.stats.documentedExports).toBe(0);
  });

  it("excludes @internal and @private exports by default and includes them when enabled", () => {
    const code = `
      /** Public API. */
      export function publicFn(): void {}

      /**
       * Internal helper.
       * @internal
       */
      export function internalFn(): void {}

      /**
       * Private helper.
       * @private
       */
      export function privateFn(): void {}
    `;
    const parsed = parseSourceText("src/visibility.ts", code);

    const defaultExports = extractExportsFromSource(parsed.sourceFile, {
      filePath: parsed.filePath,
      includeInternal: false,
    });
    expect(defaultExports.map((e) => e.name)).toEqual(["publicFn"]);

    const allExports = extractExportsFromSource(parsed.sourceFile, {
      filePath: parsed.filePath,
      includeInternal: true,
    });
    expect(allExports.map((e) => e.name)).toEqual([
      "publicFn",
      "internalFn",
      "privateFn",
    ]);
    expect(allExports.find((e) => e.name === "internalFn")?.isInternal).toBe(true);
    expect(allExports.find((e) => e.name === "privateFn")?.isInternal).toBe(true);
  });

  it("parses single-line JSDoc tags like @internal, @private, and @deprecated", () => {
    const code = `
      /** @internal */
      export function hidden(): void {}

      /** @private */
      export function secret(): void {}

      /** @deprecated Use newFn instead. */
      export function oldFn(): void {}
    `;
    const parsed = parseSourceText("src/single-line-tags.ts", code);

    const publicExports = extractExportsFromSource(parsed.sourceFile, {
      filePath: parsed.filePath,
      includeInternal: false,
    });
    expect(publicExports.map((e) => e.name)).toEqual(["oldFn"]);
    expect(publicExports[0]?.doc?.deprecated).toBe("Use newFn instead.");
    expect(publicExports[0]?.doc?.summary).toBe("");

    const allExports = extractExportsFromSource(parsed.sourceFile, {
      filePath: parsed.filePath,
      includeInternal: true,
    });
    expect(allExports.find((e) => e.name === "hidden")?.isInternal).toBe(true);
    expect(allExports.find((e) => e.name === "secret")?.isInternal).toBe(true);
  });

  it("renders @throws, @example, and @deprecated sections in generated markdown", () => {
    const code = `
      /**
       * Parses a raw JSON payload.
       * @param input - Raw string input.
       * @returns Parsed value.
       * @throws {SyntaxError} When input is invalid JSON.
       * @example
       * parseJson('{"ok":true}');
       * @deprecated Use safeParseJson instead.
       */
      export function parseJson(input: string): unknown {
        return JSON.parse(input);
      }
    `;
    const parsed = parseSourceText("src/json-helper.ts", code);
    const exports = extractExportsFromSource(parsed.sourceFile, {
      filePath: parsed.filePath,
    });
    const model = buildDocumentationModel({
      project: {
        title: "demo",
        description: "",
        style: "detailed",
        srcDir: "src",
        outDir: "docs",
      },
      modules: [{ filePath: parsed.filePath, exports }],
    });
    const md = generateMarkdownDocs(model).find(
      (f) => f.relativePath === "api/json-helper.md",
    )!.content;

    expect(md).toContain("> **Deprecated:** Use safeParseJson instead.");
    expect(md).toContain("**Throws**");
    expect(md).toContain("`SyntaxError` — When input is invalid JSON.");
    expect(md).toContain("**Examples**");
    expect(md).toContain("parseJson('{\"ok\":true}');");
  });
});
