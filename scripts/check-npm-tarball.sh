#!/usr/bin/env bash
set -euo pipefail

tarball="${1:?Pass the absolute path to the npm tarball}"
consumer=$(mktemp -d)
trap 'rm -rf "$consumer"' EXIT
cd "$consumer"
echo '{"private":true,"type":"module"}' > package.json
npm install --ignore-scripts --no-audit --no-fund "$tarball"
node --input-type=module <<'JS'
import assert from "node:assert/strict";
import { accessSync } from "node:fs";
import { createCherryClient } from "@b3-business/cherry";
import pkg from "@b3-business/cherry/package.json" with { type: "json" };

assert.equal(typeof createCherryClient, "function");
assert.match(import.meta.resolve("@b3-business/cherry"), /\/dist\/index\.js$/);
const manifest = import.meta.resolve("@b3-business/cherry/package.json");
assert.equal(pkg.exports["."].types, "./dist/index.d.ts");
accessSync(new URL(pkg.exports["."].types, manifest));
JS
