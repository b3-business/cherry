import type { BaseSchema, InferInput, InferOutput } from "valibot";
import type { ResultAsync } from "neverthrow";
import type {
  CherryError,
  ExpectedHttpError,
  HttpError,
  NetworkError,
  SerializationError,
  UnknownCherryError,
  ValidationError,
} from "./errors";

type AnySchema = BaseSchema<any, any, any>;

export type ExpectedErrors = Record<number, AnySchema>;

export type CherryHeaderSchema = BaseSchema<any, Record<string, string | undefined>, any> & {
  entries: object;
};

export type CherryCookieSchema = CherryHeaderSchema;

/** HTTP methods supported by Cherry */
export type HttpMethod = "GET" | "POST" | "PUT" | "PATCH" | "DELETE";

/** Path template result from path() tagged template */
export type PathTemplate = {
  template: string; // "/users/:id/posts/:postId"
  paramNames: string[]; // ["id", "postId"]
};

/** Route definition with separated parameter schemas */
export type CherryRoute<
  TPathParams extends AnySchema | undefined = undefined,
  TQueryParams extends AnySchema | undefined = undefined,
  TBodyParams extends AnySchema | undefined = undefined,
  TResponse extends AnySchema = AnySchema,
  THeaders extends CherryHeaderSchema | undefined = undefined,
  TMode extends "grouped" | undefined = undefined,
  TCookies extends CherryCookieSchema | undefined = undefined,
  TErrors extends ExpectedErrors | undefined = undefined,
> = {
  method: HttpMethod;
  path: PathTemplate;
  pathParams?: TPathParams;
  queryParams?: TQueryParams;
  /** Schema for the entire JSON body. Use grouped input for arrays with path or query params. */
  bodyParams?: TBodyParams;
  headerParams?: THeaders;
  cookieParams?: TCookies;
  inputMode?: TMode;
  response: TResponse;
  expectedErrors?: TErrors;
  queryParamOptions?: QueryParamOptions;
  description?: string;
};

/** Options for query parameter serialization */
export type QueryParamOptions = {
  arrayFormat?: "repeat" | "comma" | "brackets" | "json";
  customSerializer?: (params: Record<string, unknown>) => string;
};

export type AnyCherryRoute = CherryRoute<any, any, any, any, any, any, any, any>;

type Prettify<T> = { [K in keyof T]: T[K] } & {};

type IsEmptyObject<T> = keyof T extends never ? true : false;

type InferSchemaInput<T> = T extends AnySchema ? InferInput<T> : {};

type BuildRouteInputFromProps<TPathParams, TQueryParams, TBodyParams> =
  InferSchemaInput<TPathParams> & InferSchemaInput<TQueryParams> & InferSchemaInput<TBodyParams>;

type Group<Key extends string, Schema> = Schema extends AnySchema
  ? { [K in Key]: InferInput<Schema> }
  : {};

type GroupedInput<P, Q, B, H, C> = Prettify<
  Group<"path", P> &
    Group<"query", Q> &
    Group<"body", B> &
    Group<"headers", H> &
    Group<"cookies", C>
>;

type FlatInput<P, Q, B> =
  IsEmptyObject<BuildRouteInputFromProps<P, Q, B>> extends true
    ? void
    : Prettify<BuildRouteInputFromProps<P, Q, B>>;

export type InferRouteInput<T> = T extends {
  pathParams?: infer TPath;
  queryParams?: infer TQuery;
  bodyParams?: infer TBody;
  headerParams?: infer H;
  cookieParams?: infer C;
  inputMode?: infer Mode;
}
  ? H extends CherryHeaderSchema
    ? GroupedInput<TPath, TQuery, TBody, H, C>
    : C extends CherryCookieSchema
      ? GroupedInput<TPath, TQuery, TBody, H, C>
      : Mode extends "grouped"
        ? GroupedInput<TPath, TQuery, TBody, H, C>
        : FlatInput<TPath, TQuery, TBody>
  : never;

/** Infer response output from a route */
export type InferRouteOutput<T extends AnyCherryRoute> = T["response"] extends AnySchema
  ? InferOutput<T["response"]>
  : never;

/** Cherry result type - always ResultAsync */
export type CherryResult<T, E extends CherryError = CherryError> = ResultAsync<T, E>;

type StatusCode<K> = K extends number ? K : K extends `${infer S extends number}` ? S : never;

type ExpectedErrorUnion<M> = {
  [K in keyof M]-?: M[K] extends AnySchema
    ? ExpectedHttpError<StatusCode<K>, InferOutput<M[K]>>
    : never;
}[keyof M];

export type InferRouteError<T extends AnyCherryRoute> = T extends { expectedErrors?: infer M }
  ? [M] extends [undefined]
    ? CherryError
    : | HttpError
      | NetworkError
      | SerializationError
      | ValidationError
      | UnknownCherryError
      | ExpectedErrorUnion<NonNullable<M>>
  : CherryError;

export type InferRouteResult<T extends AnyCherryRoute> = CherryResult<
  InferRouteOutput<T>,
  InferRouteError<T>
>;

/** Fetcher request shape (extensible for middleware) */
export type FetchRequest = {
  url: string;
  init: RequestInit;
};

/** Fetcher function signature */
export type Fetcher = (req: FetchRequest) => Promise<Response>;

/** Route tree (supports namespacing via nested objects) */
export type RouteTree = {
  [key: string]: AnyCherryRoute | RouteTree;
};

/** Client configuration */
export type ClientConfig<TRoutes extends RouteTree | undefined = undefined> = {
  baseUrl: string;
  headers?: () => Record<string, string> | Promise<Record<string, string>>;
  reservedHeaders?: readonly string[];
  fetcher?: Fetcher;
  routes?: TRoutes;
};

export type Client<TRoutes extends RouteTree | undefined = undefined> = {
  call: <T extends AnyCherryRoute>(
    route: T,
    ...args: InferRouteInput<T> extends void ? [] : [params: InferRouteInput<T>]
  ) => InferRouteResult<T>;
} & (TRoutes extends RouteTree ? RoutesToClient<TRoutes> : {});

/** Convert a nested route tree into a nested client method tree */
export type RoutesToClient<TRoutes extends RouteTree> = {
  [K in keyof TRoutes]: TRoutes[K] extends AnyCherryRoute
    ? InferRouteInput<TRoutes[K]> extends void
      ? () => InferRouteResult<TRoutes[K]>
      : (params: InferRouteInput<TRoutes[K]>) => InferRouteResult<TRoutes[K]>
    : TRoutes[K] extends RouteTree
      ? RoutesToClient<TRoutes[K]>
      : never;
};
