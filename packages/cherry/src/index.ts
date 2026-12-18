export { createCherryClient, serializeQueryParams } from "./cherry_client";

export { route } from "./route";

export {
  path,
  param,
  optional,
  type PathParam,
  type OptionalParam,
  type AnyPathParam,
} from "./path";

export {
  CherryError,
  HttpError,
  ExpectedHttpError,
  isExpectedHttpError,
  type MatchFailure,
  ValidationError,
  NetworkError,
  SerializationError,
  UnknownCherryError,
  isCherryError,
  cherryErr,
} from "./errors";

export type {
  HttpMethod,
  PathTemplate,
  CherryRoute,
  QueryParamOptions,
  InferRouteInput,
  InferRouteOutput,
  CherryResult,
  ExpectedErrors,
  InferRouteError,
  InferRouteResult,
  FetchRequest,
  Fetcher,
  RouteTree,
  ClientConfig,
  Client,
  RoutesToClient,
} from "./types";
