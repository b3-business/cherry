import * as v from "valibot";
import { SerializationError, ValidationError } from "./errors";
import type { CherryCookieSchema } from "./types";

const token = /^[!#$%&'*+.^_`|~0-9A-Za-z-]+$/;
// RFC 6265 cookie-octet, optionally surrounded by double quotes.
const valuePattern =
  /^(?:[\x21\x23-\x2b\x2d-\x3a\x3c-\x5b\x5d-\x7e]*|"[\x21\x23-\x2b\x2d-\x3a\x3c-\x5b\x5d-\x7e]*")$/;

function invalid(reason: string): never {
  throw new ValidationError("request", [{ message: reason }]);
}

export function checkCookieNames(entries: object): void {
  if (Object.keys(entries).some((name) => !token.test(name))) invalid("Invalid cookie name");
}

function checkFields(entries: object, values: unknown): void {
  if (
    !values ||
    typeof values !== "object" ||
    Array.isArray(values) ||
    Object.keys(values).some((name) => !Object.hasOwn(entries, name))
  ) {
    invalid("Expected an object with declared cookie names only");
  }
}

export function serializeCookies(schema: CherryCookieSchema, input: unknown): Map<string, string> {
  checkCookieNames(schema.entries);
  checkFields(schema.entries, input);
  const result = v.safeParse(schema, input);
  if (!result.success) invalid("Cookie validation failed");
  checkFields(schema.entries, result.output);
  const cookies = new Map<string, string>();
  for (const [name, value] of Object.entries(result.output)) {
    if (value === undefined) continue;
    if (typeof value !== "string") invalid("Expected a string cookie value");
    try {
      cookies.set(name, encodeURIComponent(value));
    } catch (cause) {
      throw new SerializationError("cookie", name, cause);
    }
  }
  return cookies;
}

export function mergeCookies(
  headers: Record<string, string>,
  cookies: Map<string, string>,
  reserved: readonly string[] = [],
): void {
  if (!cookies.size) return;
  if (reserved.some((name) => name.toLowerCase() === "cookie"))
    invalid("Cookie header reserved by fetcher");
  const key = Object.keys(headers).find((name) => name.toLowerCase() === "cookie") ?? "Cookie";
  const existing = headers[key];
  const pairs: string[] = [];
  if (existing !== undefined) {
    const seen = new Set(cookies.keys());
    for (const pair of existing.split(";")) {
      const field = pair.replace(/^[ \t]+|[ \t]+$/g, "");
      const separator = field.indexOf("=");
      const name = field.slice(0, separator);
      if (separator <= 0 || !token.test(name) || !valuePattern.test(field.slice(separator + 1))) {
        invalid("Malformed client Cookie header");
      }
      if (seen.has(name)) invalid("Duplicate cookie name");
      seen.add(name);
    }
    pairs.push(existing);
  }
  for (const [name, value] of cookies) pairs.push(name + "=" + value);
  headers[key] = pairs.join("; ");
}
