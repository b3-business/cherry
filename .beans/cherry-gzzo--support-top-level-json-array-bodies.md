---
# cherry-gzzo
title: Support top-level JSON array bodies
status: completed
type: feature
priority: normal
created_at: 2026-12-18T22:45:03Z
updated_at: 2026-12-18T22:46:03Z
---

Verify array inference, validation and HTTP encoding with flat and grouped routes. Document usage.

## Summary of Changes
Confirmed direct arrays and grouped path/query requests already work with the default fetcher. Corrected the internal body type, documented both call shapes and added inference, validation and loopback HTTP regression tests. All 178 core tests, lint, TypeScript and build passed.
