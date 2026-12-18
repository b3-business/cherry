import { ValidationError } from "./errors";

const reserved = new Set([
  "authorization",
  "proxy-authorization",
  "cookie",
  "x-api-key",
  "content-type",
]);

function invalidHeader(name: string, reason: string): never {
  throw new ValidationError("request", [{ message: `Header "${name}": ${reason}` }]);
}

function checkName(name: string): string {
  if (!/^[!#$%&'*+.^_`|~0-9A-Za-z-]+$/.test(name)) invalidHeader(name, "invalid name");
  return name.toLowerCase();
}

export function checkHeaderNames(entries: object): void {
  const seen = new Set<string>();
  for (const name of Object.keys(entries)) {
    const key = checkName(name);
    if (reserved.has(key)) invalidHeader(name, "reserved for the client");
    if (seen.has(key)) invalidHeader(name, "duplicate name");
    seen.add(key);
  }
}

export function checkHeaderFields(
  entries: object,
  values: unknown,
): asserts values is Record<string, unknown> {
  if (!values || typeof values !== "object" || Array.isArray(values))
    invalidHeader("headers", "expected an object");
  for (const name of Object.keys(values)) {
    if (!Object.hasOwn(entries, name)) invalidHeader(name, "undeclared name");
  }
}

export function mergeHeaders(
  client: Record<string, string> = {},
  operation: Record<string, unknown>,
  reservedHeaders: readonly string[] = [],
): Record<string, string> {
  const headers: Record<string, string> = Object.create(null);
  const seen = new Set<string>();
  function add(name: string, value: unknown) {
    const key = checkName(name);
    if (seen.has(key)) invalidHeader(name, "duplicate name");
    if (typeof value !== "string" || /[^\t\x20-\x7e\x80-\xff]/.test(value))
      invalidHeader(name, "invalid value");
    seen.add(key);
    headers[name] = value;
  }
  for (const [name, value] of Object.entries(client)) add(name, value);
  if (!seen.has("content-type")) add("Content-Type", "application/json");
  for (const name of reservedHeaders) seen.add(checkName(name));
  for (const [name, value] of Object.entries(operation)) {
    if (value !== undefined) add(name, value);
  }
  return headers;
}
