---
# cherry-yoyu
title: Typed operation headers and isolated route inputs
status: completed
type: feature
priority: normal
created_at: 2026-12-18T20:15:35Z
updated_at: 2026-12-18T21:12:52Z
---

- [x] Design and implementation
- [x] Tests and docs

## Summary of Changes
Added grouped input inference and isolated validation, typed operation headers, collision checks and reservedHeaders for fetcher credentials. Documented behavior and added seven tests. 170 core tests and build pass. Both typecheckers pass with --lib es2022,dom. Default check retains nine baseline diagnostics.

- [x] Rename HeaderSchema to CherryHeaderSchema
