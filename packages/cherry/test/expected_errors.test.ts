import { describe, expect, it } from "bun:test";
import { expectTypeOf } from "expect-type";
import * as v from "valibot";
import {
  createCherryClient,
  route,
  path,
  HttpError,
  ExpectedHttpError,
  isExpectedHttpError,
  type CherryResult,
  type InferRouteResult,
  type InferRouteError,
} from "../src";

const base = { method: "GET", path: path`/trust`, response: v.string() } as const;
const trust = route({
  ...base,
  expectedErrors: {
    401: v.pipe(
      v.object({ token: v.string() }),
      v.check(({ token }) => token.startsWith("secret")),
    ),
    "429": v.pipe(v.string(), v.transform(Number)),
  },
});

function clientFor(response: Response) {
  return createCherryClient({
    baseUrl: "https://example.org",
    routes: { npm: { trust }, legacy: route(base) },
    fetcher: async () => response,
  });
}

/** Expected HTTP errors remain failures even when their JSON matches the route. */
describe("expectedErrors", () => {
  /** Direct and nested methods preserve each status's transformed data type. */
  it("narrows the error union and retains retryability", async () => {
    const client = clientFor(Response.json("42", { status: 429 }));
    expectTypeOf(client.legacy).returns.toEqualTypeOf<CherryResult<string>>();
    expectTypeOf(client.npm.trust).returns.toEqualTypeOf<InferRouteResult<typeof trust>>();
    const call = client.call(trust);
    expectTypeOf(call).toEqualTypeOf<InferRouteResult<typeof trust>>();
    const result = await call;
    if (result.isOk()) throw Error("expected failure");
    const error = result.error;
    expectTypeOf(error).toEqualTypeOf<InferRouteError<typeof trust>>();
    if (!isExpectedHttpError(error)) throw Error("missing expected error");
    expectTypeOf(error.status).toEqualTypeOf<401 | 429>();
    if (error.status === 401) {
      expectTypeOf(error.data).toEqualTypeOf<{ token: string }>();
    } else {
      expectTypeOf(error.data).toEqualTypeOf<number>();
    }
    expect(error.status).toBe(429);
    expect(error.data).toBe(42);
    expect(error.retryable).toBe(true);
  });

  /** Only the explicit data getter exposes challenge fields, even during inspection. */
  it("keeps matched payloads out of logs", async () => {
    const response = Response.json(
      { token: "secret123", extra: true },
      { status: 401, statusText: "secret" },
    );
    const result = await clientFor(response).npm.trust();
    if (result.isOk()) throw Error("expected failure");
    const error = result.error;
    expect(error).toBeInstanceOf(HttpError);
    if (!(error instanceof ExpectedHttpError)) throw Error("missing challenge");
    expect(error.data).toEqual({ token: "secret123" });
    expect(error.body).toBeUndefined();
    expect(error.retryable).toBe(false);
    expect(JSON.stringify(error)).not.toContain("secret");
    expect(Bun.inspect(error)).not.toContain("secret");
    expect(String(error)).not.toContain("secret");
  });

  /** Ordinary 401s, failed checks and malformed bodies preserve status without leaking input. */
  it.each([
    ["", "empty"],
    ["secret!", "invalid-json"],
    ['{"token":"other-secret"}', "schema-mismatch"],
    ['{"reason":"secret"}', "schema-mismatch"],
    ["secret", "unreadable"],
  ])("returns a safe HTTP fallback for %s (%s)", async (body, reason) => {
    const response = new Response(body, { status: 401, statusText: "secret" });
    if (reason === "unreadable") await response.text();
    const result = await clientFor(response).npm.trust();
    if (result.isOk()) throw Error("expected failure");
    const error = result.error;
    if (!(error instanceof HttpError)) throw Error("missing HTTP status");
    expect(isExpectedHttpError(error)).toBe(false);
    expect(error.status).toBe(401);
    expect(error.matchFailure).toEqual<string | undefined>(reason);
    expect(error.body).toBeUndefined();
    expect(JSON.stringify(error)).not.toContain("secret");
    expect(Bun.inspect(error)).not.toContain("secret");
  });

  /** A throwing transform cannot leak its input through an UnknownCherryError cause. */
  it("discards exceptions from schema callbacks", async () => {
    const schema = v.pipe(
      v.string(),
      v.transform((value) => {
        throw Error(value);
      }),
    );
    const endpoint = route({ ...base, expectedErrors: { 401: schema } });
    const result = await clientFor(Response.json("secret", { status: 401 })).call(endpoint);
    if (result.isOk() || !(result.error instanceof HttpError)) throw Error("missing HTTP status");
    expect(result.error.matchFailure).toBe("schema-mismatch");
    expect(result.error.cause).toBeUndefined();
  });

  /** A status outside the map keeps the original response text for existing consumers. */
  it("leaves unconfigured errors alone", async () => {
    const result = await clientFor(new Response("denied", { status: 403 })).npm.trust();
    if (result.isOk()) throw Error("expected failure");
    const error = result.error;
    if (!(error instanceof HttpError)) throw Error("missing HTTP status");
    expect(error.body).toBe("denied");
    expect(error.matchFailure).toBeUndefined();
  });

  /** Reject non-error status codes and wildcards at route definition time. */
  it.each(["200", "4XX", "600"])("rejects %s", (status) => {
    expect(() => route({ ...base, expectedErrors: { [status]: v.string() } })).toThrow(
      "expectedErrors",
    );
  });
});
