---
# cherry-nhcz
title: Typed operation cookies
status: completed
type: feature
priority: normal
created_at: 2026-12-18T21:05:14Z
updated_at: 2026-12-18T21:13:15Z
---

Validate grouped cookies, merge request Cookie headers, test and document.


## Summary of Changes
Added grouped cookieParams and safe request Cookie merging with duplicate checks. Documented fetcher responsibilities. 175 tests, build and DOM-enabled typecheck pass. Existing lint and URLSearchParams diagnostics remain.

Aligned CherryCookieSchema with the reviewed CherryHeaderSchema naming convention.
