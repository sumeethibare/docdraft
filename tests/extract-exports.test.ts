import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
  discoverFiles,
  extractExportsFromSource,
  parseSourceText,
} from "../src/index.js";

const tempDirs: string[] = [];

function createTempDir(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "autodocs-exports-"));
  tempDirs.push(dir);
  return dir;
}

function writeFiles(root: string, files: Record<string, string>): void {
  for (const [rel, content] of Object.entries(files)) {
    const full = path.join(root, rel);
    fs.mkdirSync(path.dirname(full), { recursive: true });
    fs.writeFileSync(full, content, "utf8");
  }
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop()!;
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

describe("extractExportsFromSource", () => {
  it("extracts named and default exported functions including async, generics, and defaults", () => {
    const code = `
      /** Adds two numbers. */
      export function add(a: number, b: number = 0): number {
        return a + b;
      }

      /** Fetches data for a generic entity. */
      export async function fetchEntity<T extends { id: string }>(id: string): Promise<T> {
        throw new Error(id);
      }

      /** Default exported helper. */
      export default function greet(name?: string): string {
        return name ?? "world";
      }
    `;
    const parsed = parseSourceText("src/functions.ts", code);
    const exports = extractExportsFromSource(parsed.sourceFile, {
      filePath: parsed.filePath,
    });

    expect(exports).toHaveLength(3);

    const add = exports.find((e) => e.name === "add")!;
    expect(add.kind).toBe("function");
    expect(add.isDefault).toBe(false);
    expect(add.line).toBe(3);
    expect(add.parameters).toHaveLength(2);
    expect(add.parameters?.[1]?.defaultValue).toBe("0");
    expect(add.parameters?.[1]?.optional).toBe(true);
    expect(add.returnType).toBe("number");

    const fetchEntity = exports.find((e) => e.name === "fetchEntity")!;
    expect(fetchEntity.isAsync).toBe(true);
    expect(fetchEntity.typeParameters).toEqual(["T extends { id: string }"]);
    expect(fetchEntity.returnType).toBe("Promise<T>");

    const greet = exports.find((e) => e.name === "greet")!;
    expect(greet.isDefault).toBe(true);
    expect(greet.signature).toContain("export default function greet");
    expect(greet.parameters?.[0]?.optional).toBe(true);
  });

  it("groups function overloads into a single export entry", () => {
    const code = `
      /** Parses a string or number. */
      export function parse(input: string): number;
      export function parse(input: number): string;
      export function parse(input: string | number): string | number {
        return typeof input === "string" ? Number(input) : String(input);
      }
    `;
    const parsed = parseSourceText("src/overload.ts", code);
    const exports = extractExportsFromSource(parsed.sourceFile, {
      filePath: parsed.filePath,
    });

    expect(exports).toHaveLength(1);
    const fn = exports[0]!;
    expect(fn.name).toBe("parse");
    expect(fn.overloads).toEqual([
      "export function parse(input: string): number",
      "export function parse(input: number): string",
    ]);
    expect(fn.doc?.summary).toBe("Parses a string or number.");
    expect(fn.signature).toContain("export function parse(input: string): number");
    expect(fn.signature).toContain("export function parse(input: number): string");
  });

  it("extracts classes with generics, heritage, constructors, and only public members", () => {
    const code = `
      /** A generic repository. */
      export class Repo<T> extends BaseRepo implements Disposable {
        /** Current item count. */
        public readonly count: number = 0;
        private secret: string = "";
        protected internalState: boolean = false;
        #nativeSecret = 42;

        /** Creates a new Repo instance. */
        constructor(public name: string) {
          super();
        }

        /** Finds an item by id. */
        public async find(id: string): Promise<T | null> {
          return null;
        }

        private helper(): void {}
        protected hook(): void {}
      }
    `;
    const parsed = parseSourceText("src/repo.ts", code);
    const exports = extractExportsFromSource(parsed.sourceFile, {
      filePath: parsed.filePath,
    });

    expect(exports).toHaveLength(1);
    const cls = exports[0]!;
    expect(cls.kind).toBe("class");
    expect(cls.typeParameters).toEqual(["T"]);
    expect(cls.heritage).toEqual(["extends BaseRepo", "implements Disposable"]);

    const memberNames = cls.members?.map((m) => m.name) ?? [];
    expect(memberNames).toContain("count");
    expect(memberNames).toContain("constructor");
    expect(memberNames).toContain("find");
    expect(memberNames).not.toContain("secret");
    expect(memberNames).not.toContain("internalState");
    expect(memberNames).not.toContain("#nativeSecret");
    expect(memberNames).not.toContain("helper");
    expect(memberNames).not.toContain("hook");
  });

  it("extracts interfaces, type aliases, enums, and constants", () => {
    const code = `
      /** User profile shape. */
      export interface User<Meta = Record<string, unknown>> extends Entity {
        /** Unique id. */
        readonly id: string;
        email?: string;
        toJSON(): string;
      }

      /** Identifier type. */
      export type UserId<Prefix extends string = "usr"> = \`\${Prefix}_\${string}\`;

      /** Available roles. */
      export enum Role {
        Admin = "admin",
        Member = "member",
      }

      /** Maximum retry count. */
      export const MAX_RETRIES = 3;
    `;
    const parsed = parseSourceText("src/types.ts", code);
    const exports = extractExportsFromSource(parsed.sourceFile, {
      filePath: parsed.filePath,
    });

    expect(exports.map((e) => `${e.kind}:${e.name}`)).toEqual([
      "interface:User",
      "type:UserId",
      "enum:Role",
      "constant:MAX_RETRIES",
    ]);

    const iface = exports.find((e) => e.name === "User")!;
    expect(iface.heritage).toEqual(["extends Entity"]);
    expect(iface.members?.map((m) => m.name)).toEqual(["id", "email", "toJSON"]);

    const enumExp = exports.find((e) => e.name === "Role")!;
    expect(enumExp.enumMembers?.map((m) => [m.name, m.value])).toEqual([
      ["Admin", '"admin"'],
      ["Member", '"member"'],
    ]);

    const constant = exports.find((e) => e.name === "MAX_RETRIES")!;
    expect(constant.variableKind).toBe("const");
    expect(constant.initializer).toBe("3");
  });

  it("extracts re-exports and barrel files", () => {
    const code = `
      export { add, sub as subtract } from "./math.js";
      export * from "./utils.js";
      export * as strings from "./strings.js";
      export type { Config } from "./config.js";
    `;
    const parsed = parseSourceText("src/index.ts", code);
    const exports = extractExportsFromSource(parsed.sourceFile, {
      filePath: parsed.filePath,
    });

    expect(exports.map((e) => e.name)).toEqual([
      "add",
      "subtract",
      "*",
      "strings",
      "Config",
    ]);
    expect(exports.every((e) => e.kind === "re-export")).toBe(true);
    expect(exports.find((e) => e.name === "subtract")?.localName).toBe("sub");
    expect(exports.find((e) => e.name === "*")?.isWildcard).toBe(true);
    expect(exports.find((e) => e.name === "Config")?.isTypeOnly).toBe(true);
  });

  it("discovers nested source files while respecting default ignores, test files, and .gitignore", () => {
    const root = createTempDir();
    writeFiles(root, {
      ".gitignore": "generated/\n*.ignored.ts\n",
      "src/index.ts": "export const a = 1;\n",
      "src/nested/helper.ts": "export function help(): void {}\n",
      "src/nested/helper.test.ts": "export const t = 1;\n",
      "src/nested/helper.spec.ts": "export const s = 1;\n",
      "src/__tests__/suite.ts": "export const suite = 1;\n",
      "src/__fixtures__/sample.ts": "export const fixture = 1;\n",
      "src/generated/auto.ts": "export const gen = 1;\n",
      "src/secret.ignored.ts": "export const sec = 1;\n",
      "dist/index.js": "export const built = 1;\n",
      "node_modules/pkg/index.js": "export const pkg = 1;\n",
      "coverage/report.js": "export const cov = 1;\n",
    });

    const files = discoverFiles({ cwd: root });
    expect(files).toEqual(["src/index.ts", "src/nested/helper.ts"]);
  });

  it("handles generic constraints, arrow functions, anonymous default exports, and re-export variants", () => {
    const code = `
      /** Merges two constrained records. */
      export function merge<T extends Record<string, unknown> = {}, U extends Record<string, unknown> = {}>(
        a: T,
        b: U,
      ): T & U {
        return { ...a, ...b };
      }

      /** Generic arrow identity helper. */
      export const identity = <T extends Record<string, unknown> = {}>(value: T): T => {
        const copy = { ...value };
        return copy;
      };

      export default (x: number): number => {
        return x * 2;
      };
    `;
    const parsed = parseSourceText("src/generics.ts", code);
    const exports = extractExportsFromSource(parsed.sourceFile, {
      filePath: parsed.filePath,
    });

    const merge = exports.find((e) => e.name === "merge")!;
    expect(merge.typeParameters).toEqual([
      "T extends Record<string, unknown> = {}",
      "U extends Record<string, unknown> = {}",
    ]);
    expect(merge.signature).toContain(
      "<T extends Record<string, unknown> = {}, U extends Record<string, unknown> = {}>",
    );

    const identity = exports.find((e) => e.name === "identity")!;
    expect(identity.typeParameters).toEqual(["T extends Record<string, unknown> = {}"]);
    expect(identity.parameters?.[0]?.name).toBe("value");
    expect(identity.returnType).toBe("T");
    expect(identity.signature).toBe(
      "export const identity = <T extends Record<string, unknown> = {}>(value: T): T => ...",
    );
    expect(identity.signature).not.toContain("const copy");

    const def = exports.find((e) => e.name === "default")!;
    expect(def.isDefault).toBe(true);
    expect(def.parameters?.[0]?.type).toBe("number");
    expect(def.returnType).toBe("number");
    expect(def.signature).toBe("export default (x: number): number => ...");

    // Re-export variants
    const barrel = parseSourceText(
      "src/barrel.ts",
      `
        export { foo as bar } from "./mod.js";
        export type { Foo } from "./types.js";
        export * as ns from "./ns.js";
      `,
    );
    const reExports = extractExportsFromSource(barrel.sourceFile, {
      filePath: barrel.filePath,
    });
    expect(reExports.map((e) => e.name)).toEqual(["bar", "Foo", "ns"]);
    expect(reExports.find((e) => e.name === "bar")?.localName).toBe("foo");
    expect(reExports.find((e) => e.name === "Foo")?.isTypeOnly).toBe(true);
    expect(reExports.find((e) => e.name === "ns")?.isWildcard).toBe(true);
  });

  it("captures overloaded functions with JSDoc and omits the implementation signature", () => {
    const code = `
      /** Formats a string input. */
      export function format(value: string): string;
      /** Formats a numeric input with precision. */
      export function format(value: number, digits?: number): string;
      export function format(value: string | number, digits = 2): string {
        return typeof value === "number" ? value.toFixed(digits) : value.trim();
      }
    `;
    const parsed = parseSourceText("src/format.ts", code);
    const exports = extractExportsFromSource(parsed.sourceFile, {
      filePath: parsed.filePath,
    });

    expect(exports).toHaveLength(1);
    const fn = exports[0]!;
    expect(fn.overloads).toEqual([
      "export function format(value: string): string",
      "export function format(value: number, digits?: number): string",
    ]);
    expect(fn.signature).not.toContain("string | number");
    expect(fn.doc?.summary).toBe("Formats a string input.");
  });
});
