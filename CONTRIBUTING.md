# Contributing to docdraft

Thank you for considering contributing to `docdraft`, maintained by **isuh & co**. Contributions of bug reports, documentation improvements, tests, and carefully scoped features are welcome.

Repository: [github.com/sumeethibare/autodocs](https://github.com/sumeethibare/autodocs)

## Development Setup

CI runs on Node.js `22`, `24`, and `26` (the published package specifies `engines.node >=18.0.0`). Use Node.js `22`, `24`, or `26` locally for development and verification:

```bash
git clone https://github.com/sumeethibare/autodocs.git
cd autodocs
npm install
```

## Available Scripts

- `npm run typecheck` — Run TypeScript type checking (`tsc --noEmit`).
- `npm run build` — Build the library and CLI bundles into `dist/` using `tsup`.
- `npm test` — Run the Vitest test suite.
- `npm run prepublishOnly` — Run typecheck, build, and tests in sequence.

## Guidelines

1. **Stay deterministic**: Output ordering must not depend on filesystem traversal order, locale settings, or timestamps.
2. **Never invent documentation**: Undocumented exports must keep a neutral placeholder rather than guessed prose.
3. **Protect manual work**: Never silently overwrite files that lack the `<!-- autodocs:managed -->` header or content outside `<!-- autodocs:start -->` / `<!-- autodocs:end -->` markers.
4. **Add tests**: Every change to scanning, extraction, generation, sync, or CLI behavior should include focused Vitest tests using temporary directories cleaned up in `afterEach`.
5. **Keep changes focused**: Follow the existing directory layout and TypeScript strictness rules.

## Submitting a Pull Request

1. Create a branch for your change.
2. Run `npm run typecheck`, `npm run build`, and `npm test`.
3. Open a pull request against `sumeethibare/autodocs` using the pull request template, describing what changed and why.
4. If you spot a security issue, do not open a public issue or PR — report it via [GitHub Security Advisories](https://github.com/sumeethibare/autodocs/security/advisories/new).
