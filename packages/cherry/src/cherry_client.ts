import { serializeCookies, mergeCookies } from "./cookies";
import { checkHeaderNames, checkHeaderFields, mergeHeaders } from "./headers";
import { ResultAsync } from "neverthrow";
import * as v from "valibot";
import type {
  AnyCherryRoute,
  ExpectedErrors,
  CherryResult,
  InferRouteInput,
  InferRouteOutput,
  Fetcher,
  FetchRequest,
  ClientConfig,
  Client,
  RouteTree,
  RoutesToClient,
  QueryParamOptions,
} from "./types";
import {
  HttpError,
  ExpectedHttpError,
  type MatchFailure,
  ValidationError,
  NetworkError,
  SerializationError,
  UnknownCherryError,
} from "./errors";

const defaultFetcher: Fetcher = (req) => fetch(req.url, req.init);

function toQueryStringValue(value: unknown, key: string): string {
  if (typeof value === "string") return value;
  if (typeof value === "number" || typeof value === "boolean" || typeof value === "bigint") {
    return String(value);
  }
  if (value instanceof Date) return value.toISOString();

  throw new SerializationError(
    "query",
    key,
    new TypeError(`Unsupported query value type: ${typeof value}`),
  );
}

export function serializeQueryParams(
  params: Record<string, unknown>,
  options?: QueryParamOptions,
): string {
  if (options?.customSerializer) {
    return options.customSerializer(params);
  }

  const searchParams = new URLSearchParams();

  for (const [key, value] of Object.entries(params)) {
    if (value === undefined || value === null) continue;

    if (Array.isArray(value)) {
      switch (options?.arrayFormat ?? "repeat") {
        case "repeat":
          for (const item of value) {
            searchParams.append(key, toQueryStringValue(item, key));
          }
          break;
        case "comma":
          searchParams.set(key, value.map((item) => toQueryStringValue(item, key)).join(","));
          break;
        case "brackets":
          for (const item of value) {
            searchParams.append(`${key}[]`, toQueryStringValue(item, key));
          }
          break;
        case "json":
          try {
            searchParams.set(key, JSON.stringify(value));
          } catch (error) {
            throw new SerializationError("query", key, error);
          }
          break;
      }
    } else {
      searchParams.set(key, toQueryStringValue(value, key));
    }
  }

  return searchParams.toString();
}

async function readHttpError(response: Response, schemas?: ExpectedErrors): Promise<HttpError> {
  const { status } = response;
  const schema = schemas?.[status];
  const body = await response.text().catch(() => undefined);
  if (!schema) return new HttpError(status, response.statusText, body);

  // Neither server text nor parser diagnostics may expose a challenge or token.
  const fallback = (reason: MatchFailure) =>
    new HttpError(status, "", undefined, undefined, reason);
  if (body === undefined) return fallback("unreadable");
  if (!body.trim()) return fallback("empty");

  let json: unknown;
  try {
    json = JSON.parse(body);
  } catch {
    return fallback("invalid-json");
  }

  try {
    const parsed = v.safeParse(schema, json);
    if (parsed.success) return new ExpectedHttpError(status, parsed.output);
  } catch {
    // User checks and transformations can throw errors containing the input.
  }
  return fallback("schema-mismatch");
}

export function createCherryClient<TRoutes extends RouteTree | undefined = undefined>(
  config: ClientConfig<TRoutes>,
): Client<TRoutes> {
  const fetcher = config.fetcher ?? defaultFetcher;

  function call<T extends AnyCherryRoute>(
    route: T,
    params: InferRouteInput<T>,
  ): CherryResult<InferRouteOutput<T>> {
    return ResultAsync.fromPromise(executeRoute(route, params), (error) => {
      if (error instanceof HttpError) return error;
      if (error instanceof ValidationError) return error;
      if (error instanceof NetworkError) return error;
      if (error instanceof SerializationError) return error;
      return new UnknownCherryError(error);
    });
  }

  async function executeRoute<T extends AnyCherryRoute>(
    route: T,
    params: InferRouteInput<T>,
  ): Promise<InferRouteOutput<T>> {
    const grouped = route.inputMode === "grouped" || !!route.headerParams || !!route.cookieParams;
    const input = params as Record<string, unknown> | undefined;
    const cookies = route.cookieParams
      ? serializeCookies(route.cookieParams, input?.cookies)
      : undefined;
    let operationHeaders: Record<string, unknown> = {};
    if (route.headerParams) {
      const schema = route.headerParams;
      checkHeaderNames(schema.entries);
      const values = input?.headers;
      checkHeaderFields(schema.entries, values);
      const result = v.safeParse(schema, values);
      if (!result.success) throw new ValidationError("request", result.issues);
      checkHeaderFields(schema.entries, result.output);
      operationHeaders = result.output;
    }

    let pathParams: Record<string, unknown> = {};
    if (route.pathParams) {
      const result = v.safeParse(route.pathParams, grouped ? input?.path : params);
      if (!result.success) throw new ValidationError("request", result.issues);
      pathParams = result.output;
    }

    let queryParams: Record<string, unknown> = {};
    if (route.queryParams) {
      const result = v.safeParse(route.queryParams, grouped ? input?.query : params);
      if (!result.success) throw new ValidationError("request", result.issues);
      queryParams = result.output;
    }

    let bodyParams: unknown;
    if (route.bodyParams) {
      const result = v.safeParse(route.bodyParams, grouped ? input?.body : params);
      if (!result.success) throw new ValidationError("request", result.issues);
      bodyParams = result.output;
    }

    let url = route.path.template;
    for (const [key, value] of Object.entries(pathParams)) {
      url = url.replace(`:${key}`, encodeURIComponent(String(value)));
    }

    const fullUrl = new URL(url, config.baseUrl);

    if (Object.keys(queryParams).length > 0) {
      fullUrl.search = serializeQueryParams(queryParams, route.queryParamOptions);
    }

    const headers = mergeHeaders(
      await config.headers?.(),
      operationHeaders,
      config.reservedHeaders,
    );

    if (cookies) mergeCookies(headers, cookies, config.reservedHeaders);
    const init: RequestInit = {
      method: route.method,
      headers,
    };

    if (bodyParams && route.method !== "GET") {
      init.body = JSON.stringify(bodyParams);
    }

    const req: FetchRequest = {
      url: fullUrl.toString(),
      init,
    };

    let response: Response;
    try {
      response = await fetcher(req);
    } catch (error) {
      throw new NetworkError(error);
    }

    if (!response.ok) {
      throw await readHttpError(response, route.expectedErrors);
    }

    const json = await response.json();
    const result = v.safeParse(route.response, json);
    if (!result.success) throw new ValidationError("response", result.issues);

    return result.output;
  }

  function forgeRouteMethods<T extends RouteTree>(routes: T): RoutesToClient<T> {
    const out: any = {};

    for (const [key, value] of Object.entries(routes)) {
      if (value && typeof value === "object" && "method" in value && "path" in value) {
        out[key] = (params: any) => call(value as any, params);
      } else if (value && typeof value === "object") {
        out[key] = forgeRouteMethods(value as RouteTree);
      }
    }

    return out;
  }

  const routes = config.routes ? forgeRouteMethods(config.routes) : {};
  return { call, ...routes } as Client<TRoutes>;
}
