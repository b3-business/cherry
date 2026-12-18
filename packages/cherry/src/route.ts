import { checkCookieNames } from "./cookies";
import * as v from "valibot";
import { checkHeaderNames } from "./headers";
import type { ExpectedErrors, CherryRoute, CherryHeaderSchema, CherryCookieSchema } from "./types";

const HttpMethodSchema = v.picklist(["GET", "POST", "PUT", "PATCH", "DELETE"]);

export function route<
  TPathParams extends v.BaseSchema<any, any, any> | undefined = undefined,
  TQueryParams extends v.BaseSchema<any, any, any> | undefined = undefined,
  TBodyParams extends v.BaseSchema<any, any, any> | undefined = undefined,
  TResponse extends v.BaseSchema<any, any, any> = v.BaseSchema<any, any, any>,
  THeaders extends CherryHeaderSchema | undefined = undefined,
  TMode extends "grouped" | undefined = undefined,
  TCookies extends CherryCookieSchema | undefined = undefined,
  TErrors extends ExpectedErrors | undefined = undefined,
>(
  config: CherryRoute<
    TPathParams,
    TQueryParams,
    TBodyParams,
    TResponse,
    THeaders,
    TMode,
    TCookies,
    TErrors
  >,
): CherryRoute<
  TPathParams,
  TQueryParams,
  TBodyParams,
  TResponse,
  THeaders,
  TMode,
  TCookies,
  TErrors
> {
  // validate HTTP method
  v.parse(HttpMethodSchema, config.method);

  for (const status of Object.keys(config.expectedErrors ?? {})) {
    if (!/^[45]\d{2}$/.test(status)) {
      throw new Error(
        `Invalid expectedErrors status "${status}". Use an HTTP status from 400 to 599.`,
      );
    }
  }

  // validate availability and content of pathParams schema, if needed
  if (config.path.paramNames.length > 0) {
    if (!config.pathParams) {
      throw new Error(
        `Route has path params [${config.path.paramNames.join(", ")}] but no pathParams schema`,
      );
    }

    const schemaKeys = getSchemaKeys(config.pathParams);

    for (const paramName of config.path.paramNames) {
      if (!schemaKeys.includes(paramName)) {
        throw new Error(
          `Path param ":${paramName}" not found in pathParams schema. ` +
            `Available: [${schemaKeys.join(", ")}]`,
        );
      }
    }

    for (const schemaKey of schemaKeys) {
      if (!config.path.paramNames.includes(schemaKey)) {
        throw new Error(
          `pathParams schema key "${schemaKey}" not present in path template. ` +
            `Template params: [${config.path.paramNames.join(", ")}]`,
        );
      }
    }
  }

  if (config.headerParams) checkHeaderNames(config.headerParams.entries);
  if (config.cookieParams) checkCookieNames(config.cookieParams.entries);
  return config;
}

function getSchemaKeys(schema: v.BaseSchema<any, any, any>): string[] {
  if (
    "entries" in schema &&
    typeof (schema as any).entries === "object" &&
    (schema as any).entries !== null
  ) {
    return Object.keys((schema as any).entries);
  }
  return [];
}
