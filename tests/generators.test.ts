import { describe, expect, it } from "vitest";
import {
  buildDocumentationModel,
  extractExportsFromSource,
  generateJson,
  generateMarkdownDocs,
  MANAGED_MARKER,
  parseSourceText,
} from "../src/index.js";

function makeSampleModel(placeholder?: string) {
  const mathParsed = parseSourceText(
    "src/math.ts",
    `
    /** Adds two numbers. */
    export function add(a: number, b: number): number { return a + b; }
    export function undocumented(x: string): string { return x; }
    `,
  );
  const strParsed = parseSourceText(
    "src/strings.ts",
    `
    /** Trims whitespace from a string. */
    export function trim(value: string): string { return value.trim(); }
    `,
  );

  // Deliberately pass modules out of order to verify deterministic sorting
  return buildDocumentationModel({
    project: {
      title: "sample-lib",
      description: "Sample library",
      style: "detailed",
      srcDir: "src",
      outDir: "docs",
      undocumentedPlaceholder: placeholder,
    },
    modules: [
      {
        filePath: strParsed.filePath,
        exports: extractExportsFromSource(strParsed.sourceFile, {
          filePath: strParsed.filePath,
        }),
      },
      {
        filePath: mathParsed.filePath,
        exports: extractExportsFromSource(mathParsed.sourceFile, {
          filePath: mathParsed.filePath,
        }),
      },
    ],
  });
}

describe("generators", () => {
  it("generates index, getting-started, api index, and module pages with managed markers", () => {
    const model = makeSampleModel();
    const files = generateMarkdownDocs(model);

    expect(files.map((f) => f.relativePath)).toEqual([
      "api/index.md",
      "api/math.md",
      "api/strings.md",
      "getting-started.md",
      "index.md",
    ]);

    for (const file of files) {
      expect(file.managed).toBe(true);
      expect(file.content.startsWith(MANAGED_MARKER)).toBe(true);
    }

    const mathPage = files.find((f) => f.relativePath === "api/math.md")!;
    expect(mathPage.content).toContain("Adds two numbers.");
    expect(mathPage.content).toContain("No description provided.");
    expect(mathPage.content).toContain("src/math.ts:");
  });

  it("supports custom undocumented placeholder", () => {
    const model = makeSampleModel("TODO: Add description.");
    const files = generateMarkdownDocs(model);
    const mathPage = files.find((f) => f.relativePath === "api/math.md")!;
    expect(mathPage.content).toContain("TODO: Add description.");
  });

  it("produces byte-for-byte identical markdown and JSON across repeated runs", () => {
    const run1Model = makeSampleModel();
    const run2Model = makeSampleModel();

    expect(generateJson(run1Model)).toBe(generateJson(run2Model));

    const run1Docs = generateMarkdownDocs(run1Model);
    const run2Docs = generateMarkdownDocs(run2Model);
    expect(run1Docs).toEqual(run2Docs);
  });

  it("produces byte-for-byte identical output for CRLF and LF source files", () => {
    const lfSource =
      "/**\n * Adds two numbers.\n * @param a - First operand.\n */\nexport function add(a: number, b: number): number {\n  return a + b;\n}\n";
    const crlfSource = lfSource.replace(/\n/g, "\r\n");

    const buildFromSource = (source: string) => {
      const parsed = parseSourceText("src/math.ts", source);
      return buildDocumentationModel({
        project: {
          title: "eol-test",
          description: "EOL test",
          style: "detailed",
          srcDir: "src",
          outDir: "docs",
        },
        modules: [
          {
            filePath: parsed.filePath,
            exports: extractExportsFromSource(parsed.sourceFile, {
              filePath: parsed.filePath,
            }),
          },
        ],
      });
    };

    const lfModel = buildFromSource(lfSource);
    const crlfModel = buildFromSource(crlfSource);
    expect(generateJson(crlfModel)).toBe(generateJson(lfModel));
    expect(generateMarkdownDocs(crlfModel)).toEqual(generateMarkdownDocs(lfModel));
  });

  it("escapes Markdown table pipes and backticks in union and template literal types", () => {
    const code = `
      /**
       * Normalizes an identifier.
       * @param input - Input identifier value.
       * @returns Normalized string or number.
       */
      export function normalize(
        input: string | number,
        prefix: \`id_\${string}\` | null = null,
      ): string | number {
        return input;
      }

      /** Wildcard re-export should not emit a broken empty anchor. */
      export * from "./other.js";
    `;
    const parsed = parseSourceText("src/escape.ts", code);
    const exports = extractExportsFromSource(parsed.sourceFile, {
      filePath: parsed.filePath,
    });
    const model = buildDocumentationModel({
      project: {
        title: "escape-test",
        description: "",
        style: "detailed",
        srcDir: "src",
        outDir: "docs",
      },
      modules: [{ filePath: parsed.filePath, exports }],
    });

    const md = generateMarkdownDocs(model).find(
      (f) => f.relativePath === "api/escape.md",
    )!.content;

    expect(md).toContain("| `input` | `string \\| number` | No | — | Input identifier value. |");
    expect(md).toContain("`` `id_${string}` \\| null ``");
    expect(md).not.toContain("(#)");
  });
});
