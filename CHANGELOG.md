# Changelog

All notable changes to `docdraft` (`isuh & co`) will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [0.1.0-beta.0] - 2026-12-25

Initial beta pre-release published under the unscoped npm package name `docdraft` (CLI binary: `docdraft`).

### Added

- Deterministic TypeScript and JavaScript source scanner using the TypeScript compiler API (`ts.createSourceFile`).
- Extraction for named/default functions (including overloads and generics), classes, interfaces, type aliases, enums, constants, and re-exports.
- JSDoc/TSDoc comment parser supporting multiline summaries, `@param`, `@returns`, `@throws`, `@example`, `@deprecated`, `@internal`, and `@private`.
- `.gitignore` and configurable `include`/`exclude` glob filtering with safe defaults.
- Deterministic intermediate documentation model and JSON export (`--format json`).
- Markdown documentation generators (`docs/index.md`, `docs/getting-started.md`, `docs/api/index.md`, `docs/api/<module>.md`).
- Safe `README.md` updating restricted strictly to `<!-- autodocs:start -->` and `<!-- autodocs:end -->` markers.
- Synchronization engine comparing generated output against existing docs to detect undocumented exports, removed/stale docs, added exports, and changed signatures.
- Unified diff preview (`--dry-run`) and protection for manually authored files.
- CLI with `init`, `generate`, and `check` commands, `--watch` mode, and `--json` summary output.
