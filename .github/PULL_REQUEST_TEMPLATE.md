## Summary

<!-- Describe what this pull request changes and why. -->

## Related Issue

<!-- e.g. Fixes #123 -->

## Checklist

- [ ] Output remains deterministic (no timestamps, locale-dependent ordering, or filesystem-order dependencies).
- [ ] Undocumented exports use a neutral placeholder (no invented prose).
- [ ] Manual files without `<!-- autodocs:managed -->` and content outside `<!-- autodocs:start -->` / `<!-- autodocs:end -->` remain protected.
- [ ] Added or updated focused Vitest tests for changed behavior.
- [ ] Updated `README.md` / `CHANGELOG.md` if CLI flags, config fields, or public API changed.
- [ ] Verified locally with:
  - [ ] `npm run typecheck`
  - [ ] `npm run build`
  - [ ] `npm test`
