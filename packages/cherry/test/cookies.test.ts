import { describe, expect, it } from "bun:test";
import { expectTypeOf } from "expect-type";
import * as v from "valibot";
import {
  createCherryClient,
  path,
  param,
  route,
  ValidationError,
  SerializationError,
  type FetchRequest,
  type InferRouteInput,
} from "../src";

const read = route({
  method: "GET",
  path: path`/items`,
  response: v.string(),
  cookieParams: v.object({ locale: v.optional(v.string()) }),
});

function setup(cookie?: string, reservedHeaders: string[] = []) {
  const calls: FetchRequest[] = [];
  const client = createCherryClient({
    routes: { items: { read } },
    baseUrl: "https://example.com",
    reservedHeaders,
    headers: async (): Promise<Record<string, string>> =>
      cookie === undefined ? {} : { cOoKiE: cookie },
    fetcher: async (req) => {
      calls.push(req);
      return Response.json("ok");
    },
  });
  return { client, calls };
}

/** Operation cookies are scoped to one outgoing request. */
describe("operation cookies", () => {
  /** Independent id values survive loose schemas and transformed cookie inputs. */
  it("isolates all five parameter groups", async () => {
    const update = route({
      method: "PATCH",
      path: path`/items/${param("id")}`,
      response: v.string(),
      pathParams: v.object({ id: v.number() }),
      queryParams: v.looseObject({ id: v.string() }),
      bodyParams: v.looseObject({ id: v.string() }),
      headerParams: v.object({ id: v.string() }),
      cookieParams: v.object({
        id: v.pipe(v.number(), v.transform(String)),
        locale: v.optional(v.string()),
      }),
    });
    expectTypeOf<InferRouteInput<typeof update>["cookies"]>().toEqualTypeOf<{
      id: number;
      locale?: string | undefined;
    }>();
    const { client, calls } = setup();
    const result = await client.call(update, {
      path: { id: 1 },
      query: { id: "q" },
      body: { id: "b" },
      headers: { id: "h" },
      cookies: { id: 2 },
    });
    expect(result.isOk()).toBe(true);
    expect(calls[0].url).toBe("https://example.com/items/1?id=q");
    expect(calls[0].init.body).toBe('{"id":"b"}');
    expect(calls[0].init.headers).toMatchObject({ id: "h", Cookie: "id=2" });
  });

  /** Preserve quotes, padding and existing escapes while encoding raw values once. */
  it("merges case-sensitive names without persisting values", async () => {
    const initial = 'session=abc==; Locale="%2F"';
    const { client, calls } = setup(initial);
    expectTypeOf(client.items.read)
      .parameter(0)
      .toEqualTypeOf<{ cookies: { locale?: string | undefined } }>();
    for (const locale of ["ä ;=%", "", undefined]) await client.items.read({ cookies: { locale } });
    expect(calls.map((c) => (c.init.headers as Record<string, string>).cOoKiE)).toEqual([
      initial + "; locale=%C3%A4%20%3B%3D%25",
      initial + "; locale=",
      initial,
    ]);
  });

  /** Malformed client values and duplicates must never overwrite session cookies. */
  it("rejects conflicts before fetching", async () => {
    for (const header of [
      "locale=x",
      "a=b; a=c",
      "missing",
      "bad name=x",
      "x=a,b",
      'x="oops',
      "x=b;",
    ]) {
      const { client, calls } = setup(header);
      const result = await client.items.read({ cookies: { locale: "x" } });
      expect(result.isErr() && result.error).toBeInstanceOf(ValidationError);
      expect(calls).toHaveLength(0);
    }
  });

  /** An empty operation leaves even opaque client headers untouched. */
  it("skips merging when no values are supplied", async () => {
    const { client, calls } = setup("opaque", ["COOKIE"]);
    await client.items.read({ cookies: {} });
    expect(calls[0].init.headers).toMatchObject({ cOoKiE: "opaque" });
    const result = await client.items.read({ cookies: { locale: "x" } });
    expect(result.isErr() && result.error).toBeInstanceOf(ValidationError);
    expect(calls).toHaveLength(1);
  });

  /** Reject invalid names, undeclared fields, invalid types and broken Unicode. */
  it("validates before sending", async () => {
    const { client, calls } = setup();
    expect(() => route({ ...read, cookieParams: v.object({ "bad name": v.string() }) })).toThrow(
      ValidationError,
    );
    // @ts-expect-error Cookies require string outputs.
    route({ ...read, cookieParams: v.object({ locale: v.number() }) });
    for (const cookies of [{ locale: 1 }, { locale: "en", extra: "secret" }]) {
      // @ts-expect-error Simulate untyped input.
      const result = await client.call(read, { cookies });
      expect(result.isErr() && result.error).toBeInstanceOf(ValidationError);
    }
    const failure = (await client.call(read, { cookies: { locale: "\ud800" } })).match(
      () => undefined,
      (error) => error,
    );
    expect(failure).toBeInstanceOf(SerializationError);
    expect(calls).toHaveLength(0);
  });
});
