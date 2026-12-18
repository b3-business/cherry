import { describe, expect, it } from "bun:test";
import { expectTypeOf } from "expect-type";
import * as v from "valibot";
import {
  createCherryClient,
  param,
  path,
  route,
  ValidationError,
  type InferRouteInput,
} from "../src";

const publishers = v.array(
  v.object({
    name: v.pipe(v.string(), v.trim(), v.nonEmpty()),
  }),
);
const publish = route({
  method: "POST",
  path: path`/publishers`,
  bodyParams: publishers,
  response: v.boolean(),
});
const replace = route({
  method: "PUT",
  path: path`/packages/${param("id")}`,
  pathParams: v.strictObject({ id: v.string() }),
  queryParams: v.strictObject({ preview: v.boolean() }),
  inputMode: "grouped",
  bodyParams: publishers,
  response: v.boolean(),
});

/** Batch endpoints accept a JSON array, including when URL parameters are required. */
describe("top-level array bodies", () => {
  /** Both call styles require the element input type and preserve the array shape. */
  it("infers direct and grouped inputs", () => {
    type Publishers = { name: string }[];
    expectTypeOf<InferRouteInput<typeof publish>>().toEqualTypeOf<Publishers>();
    expectTypeOf<InferRouteInput<typeof replace>>().toEqualTypeOf<{
      path: { id: string };
      query: { preview: boolean };
      body: Publishers;
    }>();
  });

  /** Check raw HTTP payloads after validation, including empty batches and flat object routes. */
  it("sends only the parsed body through the default fetcher", async () => {
    const requests: unknown[] = [];
    const server = Bun.serve({
      hostname: "127.0.0.1",
      port: 0,
      async fetch(request) {
        const url = new URL(request.url);
        requests.push([
          request.method,
          url.pathname + url.search,
          request.headers.get("content-type"),
          await request.text(),
        ]);
        return Response.json(true);
      },
    });
    try {
      const client = createCherryClient({ baseUrl: server.url.href, routes: { publish } });
      expect((await client.publish([{ name: " a " }, { name: "b" }])).isOk()).toBe(true);
      expect((await client.call(publish, [])).isOk()).toBe(true);
      expect(
        (
          await client.call(replace, {
            path: { id: "x/y" },
            query: { preview: false },
            body: [{ name: " c " }],
          })
        ).isOk(),
      ).toBe(true);
      const edit = route({
        method: "PATCH",
        path: path`/items/${param("id")}`,
        pathParams: v.object({ id: v.number() }),
        bodyParams: v.object({ name: v.string() }),
        response: v.boolean(),
      });
      expect((await client.call(edit, { id: 1, name: "d" })).isOk()).toBe(true);
      expect(requests).toEqual([
        ["POST", "/publishers", "application/json", '[{"name":"a"},{"name":"b"}]'],
        ["POST", "/publishers", "application/json", "[]"],
        ["PUT", "/packages/x%2Fy?preview=false", "application/json", '[{"name":"c"}]'],
        ["PATCH", "/items/1", "application/json", '{"name":"d"}'],
      ]);
    } finally {
      await server.stop(true);
    }
  });

  /** Reject invalid elements and accidental wrappers before any network request. */
  it("returns request validation errors", async () => {
    let calls = 0;
    const client = createCherryClient({
      baseUrl: "https://example.com",
      routes: { publish },
      fetcher: async () => {
        calls++;
        return Response.json(true);
      },
    });
    for (const result of [
      await client.publish([{ name: "ok" }, { name: " " }]),
      // @ts-expect-error A body-only route takes the array directly.
      await client.call(publish, { body: [] }),
      await client.call(replace, {
        path: { id: "x" },
        query: { preview: true },
        // @ts-expect-error Grouped bodies also require string names.
        body: [{ name: 1 }],
      }),
    ]) {
      expect(result.isErr()).toBe(true);
      if (result.isErr()) {
        expect(result.error).toBeInstanceOf(ValidationError);
        expect(result.error).toMatchObject({ target: "request" });
      }
    }
    expect(calls).toBe(0);
  });
});
