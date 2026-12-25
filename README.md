# docdraft

[![npm version](https://img.shields.io/npm/v/docdraft.svg)](https://www.npmjs.com/package/docdraft)
[![CI](https://github.com/sumeethibare/autodocs/actions/workflows/ci.yml/badge.svg)](https://github.com/sumeethibare/autodocs/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)
[![Node >=18](https://img.shields.io/badge/node-%3E%3D18.0.0-brightgreen.svg)](package.json)

Generate a useful first draft of project documentation from the code that already exists.

`docdraft` is a deterministic CLI and programmatic library from **isuh & co**, powered by the TypeScript compiler API. It scans your TypeScript and JavaScript source files, extracts exported APIs and JSDoc/TSDoc comments, and generates structured Markdown or JSON documentation without an LLM, without inventing behavior, and without silently overwriting manually written sections.

## Why This Package Exists

Documentation often lags behind code because writing the first draft is tedious and keeping API references synchronized is easy to forget. `docdraft` produces a reliable baseline directly from your source AST so you can spend time explaining *why* your system works rather than copying signatures by hand.

- **Deterministic by design**: Repeated runs on unchanged files produce byte-for-byte identical output with no timestamps or locale-dependent sorting.
- **No hallucinated prose**: Undocumented exports keep a neutral placeholder (`"No description provided."` by default) instead of guessed descriptions.
- **Safe alongside manual docs**: Files without `<!-- autodocs:managed -->` and text outside `<!-- autodocs:start -->` / `<!-- autodocs:end -->` markers are never overwritten.

## Installation

Install as a development dependency (exposes the local `docdraft` binary):

```bash
npm install -D docdraft
```

Or run directly with `npx`:

```bash
npx docdraft --help
```

## Quick Start

1. Create a starter `autodocs.config.json`:

```bash
npx docdraft init
```

2. Preview what will be generated without writing any files:

```bash
npx docdraft generate --dry-run
```

3. Generate documentation into `docs/`:

```bash
npx docdraft generate
```

4. Check for undocumented exports, signature changes, or stale docs in CI:

```bash
npx docdraft check
```

## API Reference and CLI

### CLI Commands

| Command | Description |
| --- | --- |
| `generate` (default) | Scan source files and generate or update managed documentation. |
| `init` | Create a starter `autodocs.config.json` in the target directory (never overwrites an existing config). |
| `check` | Compare existing managed docs against current exports; exits `1` if undocumented exports, signature changes, added/removed exports, or stale/missing/outdated managed files are detected. |

### CLI Flags

| Flag | Description |
| --- | --- |
| `--cwd <path>` | Working directory to scan (defaults to `process.cwd()`). |
| `--config <path>` | Path to a JSON config file (defaults to `autodocs.config.json`). |
| `--out <dir>` | Output directory for generated documentation (defaults to `docs`). |
| `--include <glob>` | Include glob pattern (repeatable or comma-separated). |
| `--exclude <glob>` | Exclude glob pattern (repeatable or comma-separated). |
| `--format <markdown\|json>` | Output format (`markdown` or `json`, defaults to `markdown`). |
| `--dry-run` | Show planned changes and unified diffs without writing files. |
| `--watch` | Watch `srcDir` with `node:fs.watch` and regenerate on changes (debounced). |
| `--include-internal` | Include exports and members marked with `@internal` or `@private`. |
| `--json` | Emit a machine-readable JSON summary report (useful with `check` or `generate`). |
| `--help`, `-h` | Show help message and exit. |
| `--version`, `-v` | Show version number and exit. |

### Configuration Options (`autodocs.config.json`)

| Field | Type | Default | Description |
| --- | --- | --- | --- |
| `srcDir` | `string` | `"."` (`"src"` when created by `init` if `src/` exists) | Directory to scan relative to `cwd`. |
| `outDir` | `string` | `"docs"` | Directory for generated docs relative to `cwd`. |
| `include` | `string[]` | `["**/*.ts", "**/*.tsx", "**/*.js", "**/*.jsx", "**/*.mjs", "**/*.cjs"]` | Include glob patterns. |
| `exclude` | `string[]` | `["node_modules", "dist", "build", "coverage", ".git", "**/*.test.*", "**/*.spec.*", "**/__tests__/**", "**/__fixtures__/**", "**/*.d.ts"]` | Exclude glob patterns or directory names. |
| `title` | `string` | `package.json` `name`, folder basename, or `"Project Documentation"` | Documentation title. |
| `description` | `string` | `package.json` `description` or `""` | Project summary shown on the docs index. |
| `style` | `"minimal" \| "detailed"` | `"detailed"` | Output detail level. |
| `includeInternal` | `boolean` | `false` | Include `@internal` / `@private` symbols. |
| `generateReadme` | `boolean` | `false` | Safely update `README.md` between managed markers when `format` is `"markdown"`. |
| `format` | `"markdown" \| "json"` | `"markdown"` | Generated output format. |
| `undocumentedPlaceholder` | `string` | `"No description provided."` | Placeholder text for exports without a JSDoc summary. |

Source discovery also respects `.gitignore` files automatically.

### Supported Syntax and JSDoc/TSDoc Tags

Extracted declarations:

- Named and default exported functions (overloads, generics, parameters, defaults, rest parameters, return types, `async` modifiers).
- Exported classes (generics, `extends`/`implements`, constructors, public properties, public methods, getters/setters).
- Exported interfaces and type aliases (generics, heritage clauses, member signatures).
- Exported enums and `const enum` declarations.
- Exported constants and variables (`const`, `let`, `var`).
- Re-exports (`export { a, b } from "./mod"`, `export * from "./mod"`, `export * as ns from "./mod"`, and local `export { ... }` clauses).

Supported JSDoc/TSDoc tags:

- Multiline summary descriptions
- `@param` (also `@arg`, `@argument`)
- `@returns` / `@return`
- `@throws` / `@exception`
- `@example` (multiple blocks preserved)
- `@deprecated`
- `@internal` / `@private` (excluded by default)
- `@since`, `@see`, `@default` / `@defaultvalue`

### Programmatic API

All exports are available from `docdraft` (ESM with TypeScript declarations):

| Category | Exports |
| --- | --- |
| Configuration | `loadConfig`, `createStarterConfig`, `DEFAULT_CONFIG`, `DEFAULT_CONFIG_FILENAME`, `DEFAULT_INCLUDE`, `DEFAULT_EXCLUDE`, `DEFAULT_UNDOCUMENTED_PLACEHOLDER` |
| Scanning & Parsing | `discoverFiles`, `parseSourceFile`, `parseSourceText`, `getScriptKindForFile`, `extractExportsFromSource`, `extractJsDoc`, `parseJsDocComment`, `isInternalDoc` |
| Documentation Model | `buildDocumentationModel`, `isExportDocumented`, `compareStrings` |
| Generators | `generateMarkdownDocs`, `generateApiReference`, `generateJson`, `generateJsonFiles`, `generateReadmeSection`, `mergeReadme`, `MANAGED_MARKER`, `README_START_MARKER`, `README_END_MARKER` |
| Sync & Patch | `compareModelWithDocs`, `isManagedFile`, `buildSyncPlan`, `applySyncPlan`, `createUnifiedDiff` |
| Types | `AutodocsConfig`, `ResolvedConfig`, `DocStyle`, `OutputFormat`, `LoadConfigOptions`, `DiscoverFilesOptions`, `ParsedSource`, `ExtractExportsOptions`, `BuildModelInput`, `DocumentationModel`, `ModuleDoc`, `ExportDoc`, `ExportKind`, `MemberDoc`, `EnumMemberDoc`, `ParameterDoc`, `DocComment`, `ParamTag`, `TypedTag`, `ProjectStats`, `GeneratedFile`, `MergeReadmeResult`, `ComparisonReport`, `ExportIssue`, `SignatureChange`, `SyncPlan`, `PatchOperation`, `PatchOperationType`, `BuildSyncPlanOptions`, `ApplySyncPlanOptions` |

## Practical Examples

### Generate Machine-Readable JSON Docs

```bash
npx docdraft generate --format json --out docs-json
```

Outputs `docs-json/documentation.json` containing the deterministic intermediate model and coverage statistics.

### Enforce Docs in GitHub Actions

```yaml
- name: Check documentation drift
  run: npx docdraft check --json
```

`check` exits with code `0` when all exports are documented and managed files are up to date, and `1` when drift or undocumented exports are found.

### Safe `README.md` Section Updates

Set `"generateReadme": true` in `autodocs.config.json`. `docdraft` only updates content between:

```markdown
<!-- autodocs:start -->
<!-- autodocs:end -->
```

All content outside those markers is preserved untouched. If `README.md` does not yet contain the markers, the managed block is appended at the end without modifying existing sections. If malformed or duplicate markers exist, `README.md` is left untouched and a warning is written to stderr.

Files generated inside `docs/` carry:

```markdown
<!-- autodocs:managed -->
```

Files without that header are never overwritten or deleted.

### Programmatic Usage

```ts
import path from "node:path";
import {
  applySyncPlan,
  buildDocumentationModel,
  buildSyncPlan,
  discoverFiles,
  extractExportsFromSource,
  generateMarkdownDocs,
  loadConfig,
  parseSourceFile,
} from "docdraft";

const config = loadConfig({ cwd: process.cwd() });
const files = discoverFiles({
  cwd: config.cwd,
  srcDir: config.srcDir,
  include: config.include,
  exclude: config.exclude,
  respectGitignore: true,
});

const modules = files.map((filePath) => {
  const parsed = parseSourceFile(config.cwd, filePath);
  return {
    filePath: parsed.filePath,
    exports: extractExportsFromSource(parsed.sourceFile, {
      filePath: parsed.filePath,
      includeInternal: config.includeInternal,
    }),
  };
});

const model = buildDocumentationModel({
  project: {
    title: config.title,
    description: config.description,
    style: config.style,
    srcDir: config.srcDir,
    outDir: config.outDir,
    undocumentedPlaceholder: config.undocumentedPlaceholder,
  },
  modules,
});

const plan = buildSyncPlan({
  outDirAbs: path.resolve(config.cwd, config.outDir),
  generatedFiles: generateMarkdownDocs(model),
  removeStale: true,
});

applySyncPlan(plan, { dryRun: true });
```

### Generated Output Structure

With `--format markdown` (default):

```text
docs/
  index.md
  getting-started.md
  api/
    index.md
    <module>.md
```

With `--format json`:

```text
docs/
  documentation.json
```

## Framework Compatibility

`docdraft` parses source files statically using the TypeScript compiler API (`typescript ^5.9.3`) and does not depend on any runtime framework.

- **Languages & File Extensions**: `.ts`, `.tsx`, `.js`, `.jsx`, `.mjs`, `.cjs`.
- **Works with any TS/JS project layout**: libraries, CLIs, Node.js services, React/Next.js/Vite/Express/Fastify apps, and monorepo packages (use `--cwd` or `srcDir` per package).
- **Runtime**: Node.js `>=18.0.0` (CI verified on Node.js `22`, `24`, and `26` across Linux, macOS, and Windows).
- **Module Format**: Published as ESM (`"type": "module"`).

## Limitations

`docdraft` is intentionally deterministic and static:

- It extracts signatures, types, exports, source locations, and comments — it cannot infer business intent, domain rules, or architectural trade-offs.
- It parses files individually with `ts.createSourceFile` without full cross-file type checking, so inferred return types that lack explicit annotations are not resolved from other modules.
- CommonJS `module.exports` patterns and dynamically generated exports are not extracted.
- It generates a clean first draft and keeps reference docs synchronized; human authors should still write conceptual guides, rationale, and tutorials.

## Contributing

Contributions are welcome! See [CONTRIBUTING.md](CONTRIBUTING.md), [CODE_OF_CONDUCT.md](CODE_OF_CONDUCT.md), and [SECURITY.md](SECURITY.md) before opening a pull request or reporting an issue on [sumeethibare/autodocs](https://github.com/sumeethibare/autodocs).

## License

Released under the [MIT License](LICENSE) — Copyright (c) 2026 isuh & co.

---

Built by isuh & co — Small packages. Useful solutions.
