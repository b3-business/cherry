# cherry

> Cherry-pick your API routes.

A tree-shakeable, minimal API client factory. Import only the routes you need — nothing more.

[![npm](https://img.shields.io/npm/v/@b3-business/cherry)](https://www.npmjs.com/package/@b3-business/cherry)
[![JSR](https://jsr.io/badges/@b3-business/cherry)](https://jsr.io/@b3-business/cherry)
[![GitHub](https://img.shields.io/badge/GitHub-b3--business%2Fcherry-blue?logo=github)](https://github.com/b3-business/cherry)

---

## Latest Changelog - 0.3.4

### Patch Changes

- Fix direct Node.js imports by exporting compiled JavaScript and its TypeScript declarations from the npm package.
- Support typed request headers and cookies in route definitions.
- Restrict the Valibot peer dependency from `>=1.2.0` to `^1.2.0` to avoid accepting untested future major versions.

See [CHANGELOG.md](https://github.com/b3-business/cherry/blob/main/packages/cherry/CHANGELOG.md) for full history.

---

## What is Cherry?

Cherry is a lightweight API client library that separates **route definitions** from the **client runtime**. Routes are plain objects with validation schemas — import only what you use, bundle only what you import.

```ts
import { createCherryClient } from "@b3b/cherry";
import { listZones, getZone } from "./routes/cloudflare";

const cf = createCherryClient({
  baseUrl: "https://api.cloudflare.com/client/v4",
  headers: () => ({ Authorization: `Bearer ${process.env.CF_TOKEN}` }),
  routes: { listZones, getZone },
});

// Fully typed, fully tree-shakeable
const zones = await cf.listZones({ account_id: "abc" });
```

---

## Why Cherry?

### The Problem

Official API clients (e.g., Cloudflare, AWS) bundle **everything**:

- Every endpoint, even ones you'll never use
- Massive web shims for Node.js compatibility
- Complex class hierarchies that defeat tree-shaking

The result? A simple "list DNS records" call pulls in megabytes of unused code, bloating serverless deployments and slowing cold starts.

```
# Real-world bundle size comparison (hypothetical)
cloudflare-sdk:     2.4 MB (bundled)
cherry + 3 routes:   12 KB (bundled)
```

### The Solution

Cherry inverts the architecture:

| Traditional SDK | Cherry |
|-----------------|--------|
| Monolithic client class | Minimal client factory (~50 lines) |
| All endpoints registered | Routes are plain imports |
| Tree-shaking impossible | Only imported routes are bundled |
| Runtime schema validation optional | Validation built-in (Valibot) |

**Routes are data, not code.** They're plain objects describing endpoints — completely decoupled from the client that executes them.

---

## Installation

Cherry requires Valibot `^1.2.0` as a peer dependency.

```bash
# npm
npm install @b3b/cherry valibot

# pnpm
pnpm add @b3b/cherry valibot

# bun
bun add @b3b/cherry valibot

# jsr (Deno)
deno add jsr:@b3b/cherry
```

---

## Quick Start

### 1. Define a Route

```ts
import * as v from "valibot";
import { route, path, param } from "@b3b/cherry";

export const listZones = route({
  method: "GET",
  path: path`/zones`,
  queryParams: v.object({
    account_id: v.string(),
    page: v.optional(v.number()),
  }),
  response: v.object({
    result: v.array(v.object({ id: v.string(), name: v.string() })),
  }),
});
```

### 2. Create a Client

```ts
import { createCherryClient } from "@b3b/cherry";
import { listZones, getZone, createDnsRecord } from "./routes/cloudflare";

const cf = createCherryClient({
  baseUrl: "https://api.cloudflare.com/client/v4",
  headers: () => ({ Authorization: `Bearer ${process.env.CF_TOKEN}` }),
  routes: { listZones, getZone, createDnsRecord },
});
```

### 3. Call Your API

```ts
// Named method — discoverable, autocomplete-friendly
const zones = await cf.listZones({ account_id: "abc" });

// Generic call — works with any route, even ones not in `routes`
const zones = await cf.call(listZones, { account_id: "abc" });
```

---

## Features

### Extend an API package with a local route

Suppose your DNS provider adds a zone history endpoint before its Cherry SDK exports a route for it. Keep the SDK's existing routes and define just the new one locally.

```ts
import { createCherryClient, param, path, route } from "@b3-business/cherry";
import { getZone, listZones } from "@example/dns-sdk";
import * as v from "valibot";

const getZoneHistory = route({
  method: "GET",
  path: path`/zones/${param("id")}/history`,
  pathParams: v.object({ id: v.string() }),
  response: v.array(v.object({ timestamp: v.string(), action: v.string() })),
});

const dns = createCherryClient({
  baseUrl: "https://api.example.com",
  routes: { getZone, listZones, getZoneHistory },
});

const history = await dns.getZoneHistory({ id: "zone-123" });
```

Once the SDK exports a compatible `getZoneHistory`, add it to the SDK import and delete the local definition. The client configuration and call sites stay the same.

### Path Parameters

Use `path` tagged template with `param()` markers for dynamic URL segments:

```ts
import { route, path, param } from "@b3b/cherry";

export const getUser = route({
  method: "GET",
  path: path`/users/${param("id")}`,
  pathParams: v.object({ id: v.number() }),
  response: UserSchema,
});

// Multiple params
export const getComment = route({
  method: "GET",
  path: path`/posts/${param("postId")}/comments/${param("commentId")}`,
  pathParams: v.object({ postId: v.number(), commentId: v.number() }),
  response: CommentSchema,
});
```

### Optional Path Parameters

Use `optional()` for optional URL segments:

```ts
import { route, path, optional } from "@b3b/cherry";

export const getApiResource = route({
  method: "GET",
  path: path`/api${optional("version")}/resource`,
  pathParams: v.object({ version: v.optional(v.string()) }),
  response: ResourceSchema,
});
```

### Query Parameters

Define query string parameters with their own schema:

```ts
export const listUsers = route({
  method: "GET",
  path: path`/users`,
  queryParams: v.object({
    page: v.optional(v.number()),
    limit: v.optional(v.number()),
    search: v.optional(v.string()),
  }),
  response: v.array(UserSchema),
});

// Usage: client.listUsers({ page: 1, limit: 10, search: "john" })
// → GET /users?page=1&limit=10&search=john
```

### Query Array Formats

Configure how arrays are serialized in query strings:

```ts
export const filterItems = route({
  method: "GET",
  path: path`/items`,
  queryParams: v.object({ tags: v.array(v.string()) }),
  queryParamOptions: { arrayFormat: "comma" }, // or "repeat" | "brackets" | "json"
  response: v.array(ItemSchema),
});

// arrayFormat examples for tags=["a","b"]:
// "repeat"   → ?tags=a&tags=b        (default)
// "comma"    → ?tags=a,b
// "brackets" → ?tags[]=a&tags[]=b
// "json"     → ?tags=["a","b"]
```

### Body Parameters

Define request body schema for POST/PUT/PATCH:

```ts
export const createPost = route({
  method: "POST",
  path: path`/posts`,
  bodyParams: v.object({
    title: v.string(),
    body: v.string(),
    userId: v.number(),
  }),
  response: PostSchema,
});
```

### Namespaced Routes

Group related routes into nested objects for better organization:

```ts
// routes.ts
export const posts = {
  list: route({ method: "GET", path: path`/posts`, response: v.array(PostSchema) }),
  get: route({ method: "GET", path: path`/posts/${param("id")}`, pathParams: v.object({ id: v.number() }), response: PostSchema }),
  create: route({ method: "POST", path: path`/posts`, bodyParams: PostInputSchema, response: PostSchema }),
};

export const users = {
  list: route({ method: "GET", path: path`/users`, response: v.array(UserSchema) }),
  get: route({ method: "GET", path: path`/users/${param("id")}`, pathParams: v.object({ id: v.number() }), response: UserSchema }),
};

// client.ts
const api = createCherryClient({
  baseUrl: "https://api.example.com",
  routes: { posts, users },
});

// Usage with namespacing
await api.posts.list({});
await api.posts.get({ id: 1 });
await api.users.get({ id: 42 });
```

### Top-level JSON arrays

Use `v.array(...)` as the entire `bodyParams` schema. If the body is the only
input, pass the array directly to the registered method or to `client.call()`.

```typescript
const publishers = v.array(v.object({ name: v.string() }));
const publish = route({
  method: "POST",
  path: path`/publishers`,
  bodyParams: publishers,
  response: v.boolean(),
});

const api = createCherryClient({ baseUrl: "https://api.example.com", routes: { publish } });
await api.publish([{ name: "ci" }]); // Sends [{"name":"ci"}]
await api.call(publish, []); // Sends []
```

With path or query parameters, use `inputMode: "grouped"` so each schema gets
its own value. Header and cookie schemas already enable grouped input.

```typescript
const replace = route({
  method: "PUT",
  path: path`/packages/${param("id")}`,
  pathParams: v.object({ id: v.string() }),
  queryParams: v.object({ preview: v.boolean() }),
  inputMode: "grouped",
  bodyParams: publishers,
  response: v.boolean(),
});

await api.call(replace, {
  path: { id: "demo" },
  query: { preview: false },
  body: [{ name: "ci" }],
});
```

This sends `[{"name":"ci"}]` to `/packages/demo?preview=false`. Cherry serializes
the validated array, including any schema transformations. Invalid elements
produce a request `ValidationError` before the fetcher runs.

### Operation headers and grouped inputs

Declare caller-supplied headers with a Valibot object schema. Adding `headerParams`
switches that route to grouped input for both registered methods and `client.call()`.

```ts
const update = route({
  method: "PATCH",
  path: path`/items/${param("id")}`,
  pathParams: v.object({ id: v.number() }),
  bodyParams: v.object({ id: v.string() }),
  headerParams: v.object({
    "If-Match": v.string(),
    "Idempotency-Key": v.optional(v.string()),
  }),
  response: v.object({ id: v.string() }),
});

const api = createCherryClient({
  baseUrl: "https://api.example.com",
  routes: { update },
  headers: () => ({ Authorization: `Bearer ${token}` }),
  reservedHeaders: ["X-Service-Token"], // supplied by a custom fetcher
});

await api.update({
  path: { id: 42 },
  body: { id: "replacement" },
  headers: { "If-Match": '"v3"' },
});
```

Each declared schema receives only its own group (`path`, `query`, `body`, or
`headers`). Pass an empty object for a group with only optional fields.
Use `inputMode: "grouped"` for the same isolation on routes without headers.
Existing routes default to flat input, where each schema receives the entire
object. Use grouped input when names overlap or schemas preserve unknown keys.

- Use the exact declared spelling in TypeScript. Cherry rejects undeclared
  header keys before and after validation. Schema outputs must be strings.
  Optional values of `undefined` are omitted.
- HTTP name comparisons ignore case. Duplicate declarations, invalid names,
  and declarations of `Authorization`, `Proxy-Authorization`, `Cookie`,
  `X-API-Key`, or `Content-Type` fail when defining the route.
- Supply credentials through client `headers()` or a custom fetcher. List
  additional fetcher-owned names in `reservedHeaders` because Cherry cannot
  inspect headers added inside a fetcher. The fetcher controls the final request.
- Client `Content-Type` replaces the default `application/json` regardless of
  casing. Cherry still serializes the body as JSON. Duplicate client names,
  operation values colliding with client or reserved names, invalid header
  values, and schema failures return a request `ValidationError` before fetch.

### Operation cookies

Declare caller-supplied cookies with `cookieParams`. Like `headerParams`,
this enables grouped input for the entire route.

```ts
const getItem = route({
  method: "GET",
  path: path`/items/${param("id")}`,
  pathParams: v.object({ id: v.number() }),
  cookieParams: v.object({ locale: v.optional(v.string()) }),
  response: v.object({ id: v.number() }),
});

const client = createCherryClient({
  baseUrl: "https://api.example.com",
  headers: () => ({ Cookie: "session=abc==" }),
});

await client.call(getItem, { path: { id: 1 }, cookies: { locale: "de DE" } });
// The fetcher receives Cookie: session=abc==; locale=de%20DE
```

Pass raw values. Cherry applies `encodeURIComponent` to each validated string
and preserves existing client values. Use `cookies: {}` to omit optional cookies.
Undefined values are skipped and empty strings produce `name=`.
When merging, malformed client cookies, duplicate cookie names (case-sensitive)
and a fetcher reservation for `Cookie` fail before fetch. If no operation cookies
are emitted, Cherry leaves the client header alone.

Use a server runtime or a fetcher that supports sending the request header.
Browser Fetch controls cookies itself and can silently omit a manually supplied
`Cookie` header. Cherry does not change `credentials`, store cookies, or process
`Set-Cookie` responses. Manage sessions in the client or fetcher.

### Dynamic Headers

Provide headers dynamically (supports async for token refresh):

```ts
const client = createCherryClient({
  baseUrl: "https://api.example.com",
  headers: async () => ({
    Authorization: `Bearer ${await getAccessToken()}`,
    "X-Request-ID": crypto.randomUUID(),
  }),
  routes: { /* ... */ },
});
```

### Generic `call()` Method

Call any route without registering it in the client:

```ts
import { createCherryClient } from "@b3b/cherry";
import { getUser, listPosts } from "./routes";

const client = createCherryClient({ baseUrl: "https://api.example.com" });

// Works with any route - useful for one-off calls or dynamic route selection
const user = await client.call(getUser, { id: 1 });
const posts = await client.call(listPosts, {});
```

### Custom Fetcher

Replace the underlying fetch logic for logging, retries, auth refresh, etc.:

```ts
createCherryClient({
  baseUrl: "...",
  fetcher: async (req) => {
    console.log(`→ ${req.init.method} ${req.url}`);
    const res = await fetch(req.url, req.init);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return res;
  },
});
```

### Composable Middleware

Composition is userland — no magic middleware system:

```ts
import type { Fetcher } from "@b3b/cherry";

const withRetry = (fetcher: Fetcher, attempts = 3): Fetcher =>
  async (req) => {
    for (let i = 0; i < attempts; i++) {
      try { return await fetcher(req); }
      catch (e) { if (i === attempts - 1) throw e; }
    }
    throw new Error("unreachable");
  };

const withLogging = (fetcher: Fetcher): Fetcher =>
  async (req) => {
    console.log(`→ ${req.init.method} ${req.url}`);
    return fetcher(req);
  };

const baseFetcher: Fetcher = (req) => fetch(req.url, req.init);

createCherryClient({
  baseUrl: "...",
  fetcher: withLogging(withRetry(baseFetcher)),
});
```

### Railway-Oriented Error Handling

All client methods return `ResultAsync<T, CherryError>` from [neverthrow](https://github.com/supermacro/neverthrow):

```ts
const result = await client.posts.get({ id: 1 });

// Pattern 1: Check and unwrap
if (result.isOk()) {
  console.log(result.value); // typed as Post
} else {
  console.error(result.error); // typed as CherryError
}

// Pattern 2: Map/chain operations
const title = await client.posts.get({ id: 1 })
  .map(post => post.title)
  .unwrapOr("Unknown");

// Pattern 3: Match both cases
result.match(
  (post) => console.log(`Got: ${post.title}`),
  (error) => console.error(`Failed: ${error.message}`),
);
```

### Typed Error Hierarchy

All errors extend `CherryError` with `type` and `retryable` properties:

```ts
import {
  CherryError,
  HttpError,        // HTTP 4xx/5xx (retryable for 5xx and 429)
  ValidationError,  // Valibot schema validation failed
  NetworkError,     // fetch() threw (always retryable)
  SerializationError, // JSON serialization failed
  UnknownCherryError, // Catch-all
  isCherryError,
} from "@b3b/cherry";

const result = await client.posts.get({ id: 1 });

if (result.isErr()) {
  const err = result.error;
  
  if (err instanceof HttpError) {
    console.log(err.status, err.statusText, err.body);
    if (err.retryable) { /* retry logic */ }
  }
  
  if (err instanceof ValidationError) {
    console.log(err.target); // "request" or "response"
    console.log(err.issues); // Valibot issues array
  }
}
```

### Expected HTTP errors

Use `expectedErrors` to recognize JSON responses for individual HTTP statuses
from 400 through 599. A match stays in the `Err` branch and is also an
`instanceof HttpError`. Both `client.call()` and generated methods infer
the validated output for each status.

```ts
import { isExpectedHttpError, path, route } from "@b3-business/cherry";
import * as v from "valibot";

const getProfile = route({
  method: "GET",
  path: path`/profile`,
  response: v.object({ name: v.string() }),
  expectedErrors: {
    401: v.object({ challengeId: v.pipe(v.string(), v.nonEmpty()) }),
    429: v.object({ retryAfterSeconds: v.number() }),
  },
});

const result = await client.call(getProfile);
if (result.isErr() && isExpectedHttpError(result.error)) {
  const error = result.error;
  if (error.status === 401) {
    // error.data.challengeId is a string
  } else {
    // error.data.retryAfterSeconds is a number
  }
}
```

Use `v.check()` for additional conditions and `v.union()` or `v.variant()`
for multiple payloads at one status. Cherry parses JSON regardless of the
Content-Type header. A failed match returns a regular `HttpError` with
`matchFailure` set to `empty`, `unreadable`, `invalid-json`, or
`schema-mismatch`. The latter includes exceptions from schema callbacks.

For configured statuses Cherry discards the raw body and clears `statusText`
even on a failed match. Validated `data` is excluded from JSON serialization
but may contain secrets. Avoid logging it. Unconfigured statuses retain
the original text in `body` and `statusText`.

Use `InferRouteError<typeof getProfile>` and `InferRouteResult<typeof getProfile>`
to preserve the error types in wrappers.

### Type Inference Utilities

Extract input/output types from route definitions:

```ts
import type { InferRouteInput, InferRouteOutput } from "@b3b/cherry";
import { getUser } from "./routes";

type GetUserInput = InferRouteInput<typeof getUser>;
// { id: number }

type GetUserOutput = InferRouteOutput<typeof getUser>;
// { id: number; name: string; email: string; ... }
```

### Route Validation at Definition Time

Routes validate configuration immediately — catch mistakes during development:

```ts
// ❌ Throws: "Route has path params [id] but no pathParams schema"
const bad = route({
  method: "GET",
  path: path`/users/${param("id")}`,
  response: UserSchema,
  // Missing pathParams!
});

// ❌ Throws: "Path param ':userId' not found in pathParams schema"
const mismatch = route({
  method: "GET",
  path: path`/users/${param("userId")}`,
  pathParams: v.object({ id: v.number() }), // Wrong key!
  response: UserSchema,
});
```

---

## Design Principles

1. **Tree-shakeable by default** — Routes are plain imports, not registered in a global client
2. **Minimal runtime** — Client is ~50 lines, no dependencies beyond Valibot
3. **User owns composition** — No built-in middleware, just a replaceable fetcher
4. **Type-safe end-to-end** — Params validated in, response validated out
5. **No magic** — Everything is explicit and inspectable

---

## Stack

- **Runtime:** Bun
- **Validation:** Valibot
- **Language:** TypeScript (strict)
- **Formatting:** Prettier (100 char width)
- **Bundling:** tsdown

---

## Dev Info

### Publishing

Publishing to npm and JSR uses **trusted OIDC publishing** via GitHub Actions - no tokens required. Manual `npm publish` or `jsr publish` will not work locally.

1. Run `bun run changeset` at the repository root for each user-facing change. Select
   `@b3-business/cherry`, choose the bump and commit the generated Markdown file.
   Private examples are excluded.
2. To prepare a release, run `bun run version-packages` locally at the repository root.
   Review the consumed changesets and the updates to the package version, changelog,
   JSR manifest, README and lockfile. Commit the changes and merge them into `main`.
3. Tag the merged release commit with the exact package version (without a v prefix)
   and push that tag, e.g. `git tag 0.3.4 <commit>` then `git push origin 0.3.4`.
   Tags matching `0.*` or `1.*` trigger npm and JSR publication.

### Dry-run Scripts

```bash
npm run dry-npm   # Verify npm package contents
npm run dry-jsr   # Verify JSR package contents
```

---

## License

MIT
