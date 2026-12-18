import { describe, expect, it } from "bun:test";
import { expectTypeOf } from "expect-type";
import * as v from "valibot";
import {
  createCherryClient,
  param,
  path,
  route,
  ValidationError,
  type FetchRequest,
  type InferRouteInput,
} from "../src";

const update = route({
  method: "PATCH",
  path: path`/items/${param("id")}`,
  pathParams: v.strictObject({ id: v.number() }),
  queryParams: v.looseObject({ id: v.string() }),
  bodyParams: v.looseObject({ id: v.string() }),
  headerParams: v.object({
    "If-Match": v.pipe(
      v.number(),
      v.transform((n) => `"${n}"`),
    ),
    "Idempotency-Key": v.optional(v.string()),
  }),
  response: v.boolean(),
});
const args = { path: { id: 1 }, query: { id: "q" }, body: { id: "b" }, headers: { "If-Match": 3 } };

function setup(headers: Record<string, string> = {}, reservedHeaders: string[] = []) {
  const calls: FetchRequest[] = [];
  const client = createCherryClient({
    baseUrl: "https://example.com",
    routes: { items: { update } },
    headers: async () => headers,
    reservedHeaders,
    fetcher: async (req) => {
      calls.push(req);
      return Response.json(true);
    },
  });
  return { calls, client };
}

/** Operation headers use their own schema and share the wire with client credentials. */
describe("operation headers", () => {
  /** The caller supplies numbers before transformation and never needs a client token. */
  it("infers grouped inputs for nested methods and call", () => {
    const { client } = setup();
    expectTypeOf<InferRouteInput<typeof update>>().toEqualTypeOf<{
      path: { id: number };
      query: v.InferInput<NonNullable<typeof update.queryParams>>;
      body: v.InferInput<NonNullable<typeof update.bodyParams>>;
      headers: { "If-Match": number; "Idempotency-Key"?: string | undefined };
    }>();
    const invalidCalls = () => {
      // @ts-expect-error Missing required operation header
      client.items.update({ ...args, headers: {} });
      // @ts-expect-error Transformed wire value is not a valid input
      client.call(update, { ...args, headers: { "If-Match": "3" } });
      // @ts-expect-error Credentials are not operation parameters
      client.items.update({ ...args, headers: { "If-Match": 1, Authorization: "token" } });
    };
    expectTypeOf(invalidCalls).toBeFunction();
  });

  /** Loose schemas keep unknown fields, so equal ids must be isolated before parsing. */
  it("sends transformed headers once and isolates all four locations", async () => {
    const { calls, client } = setup({
      Authorization: "token",
      "content-type": "application/merge-patch+json",
    });
    expect((await client.items.update(args)).isOk()).toBe(true);
    expect(calls[0].url).toBe("https://example.com/items/1?id=q");
    expect(calls[0].init.body).toBe('{"id":"b"}');
    expect(calls[0].init.headers).toEqual({
      Authorization: "token",
      "content-type": "application/merge-patch+json",
      "If-Match": '"3"',
    });
    expect(
      (
        await client.call(update, { ...args, headers: { "If-Match": 2, "Idempotency-Key": "abc" } })
      ).isOk(),
    ).toBe(true);
    expect(calls[1].init.headers).toHaveProperty("Idempotency-Key", "abc");
  });

  /** A route without headers can opt into grouping to separate conflicting id types. */
  it("supports explicit grouping without headers", async () => {
    const edit = route({
      method: "PUT",
      path: update.path,
      pathParams: update.pathParams,
      bodyParams: v.object({ id: v.string() }),
      inputMode: "grouped",
      response: v.boolean(),
    });
    const { client, calls } = setup();
    await client.call(edit, { path: { id: 2 }, body: { id: "new" } });
    expect(calls[0].init.body).toBe('{"id":"new"}');
  });

  /** Reject invalid values, unknown fields and casing variants before the fetcher sees them. */
  it("returns request validation errors for malformed headers", async () => {
    const { calls, client } = setup();
    for (const headers of [
      {},
      { "If-Match": "wrong" },
      { "If-Match": 1, "Idempotency-Key": "a\r\nb" },
      { "If-Match": 1, "if-match": 2 },
      { "If-Match": 1, Authorization: "token" },
    ]) {
      const result = await client.call(update, { ...args, headers } as typeof args);
      expect(result.isErr() && result.error).toMatchObject({
        type: "ValidationError",
        target: "request",
      });
    }
    expect(calls).toHaveLength(0);
  });

  /** A schema transform cannot add credentials outside its declared header keys. */
  it("checks the transformed output against the declaration", async () => {
    const read = route({
      method: "GET",
      path: path`/`,
      headerParams: v.pipe(
        v.object({ "If-Match": v.string() }),
        v.transform((fields) => ({ ...fields, Authorization: "unexpected" })),
      ),
      response: v.boolean(),
    });
    const { client, calls } = setup();
    const result = await client.call(read, { headers: { "If-Match": "etag" } });
    expect(result.isErr() && result.error).toBeInstanceOf(ValidationError);
    expect(calls).toHaveLength(0);
  });

  /** A client or fetcher may own an arbitrary header name, independent of casing. */
  it("rejects collisions without replacing client or fetcher values", async () => {
    for (const { client, calls } of [
      setup({ "IF-match": "old" }),
      setup({}, ["if-match"]),
      setup({ Authorization: "a", authorization: "b" }),
    ]) {
      const result = await client.items.update(args);
      expect(result.isErr() && result.error).toBeInstanceOf(ValidationError);
      expect(calls).toHaveLength(0);
    }
  });

  /** Invalid declarations fail at definition time, including duplicate HTTP field names. */
  it("reserves credentials and content type for the client", () => {
    for (const name of [
      "authorization",
      "Proxy-Authorization",
      "COOKIE",
      "X-API-Key",
      "CONTENT-type",
      "bad name",
      "if-match",
    ]) {
      expect(() =>
        route({
          method: "GET",
          path: path`/`,
          headerParams: v.object({ "If-Match": v.string(), [name]: v.string() }),
          response: v.boolean(),
        }),
      ).toThrow(ValidationError);
    }
  });
});
