---
# cherry-bnin
title: Fix npm Node exports and smoke-test release tarball
status: completed
type: bug
priority: normal
created_at: 2026-12-18T21:06:54Z
updated_at: 2026-12-18T21:07:44Z
---

Verify Node import from packed JS before publication.

## Summary of Changes
Export built JS and declarations. Verify the exact release tarball in a clean Node consumer before publishing. Examples resolve workspace sources. Passed Node 24 and 26, 181 tests, typechecks, lint and simulated 0.3.4 npm dry-run.
