import { readFileSync, writeFileSync } from "node:fs";

const root = new URL("../packages/cherry/", import.meta.url);
const read = (name: string) => readFileSync(new URL(name, root), "utf8");
const { version } = JSON.parse(read("package.json"));
const jsr = read("jsr.json");
const readme = read("README.md");
const section = /^## Latest Changelog - .*?^See \[CHANGELOG\.md\]/ms;
const entry = read("CHANGELOG.md")
  .split(/^## /m)
  .find((text) => text.startsWith(version + "\n"));

if (!entry) {
  throw new Error(`Missing changelog entry for ${version}`);
}
if (!section.test(readme)) throw new Error("Missing README changelog section");

const updated = jsr.replace(/"version":\s*"[^"]+"/, `"version": "${version}"`);
if (JSON.parse(updated).version !== version) throw new Error("Missing JSR version");
writeFileSync(new URL("jsr.json", root), updated);
writeFileSync(
  new URL("README.md", root),
  readme.replace(section, () => `## Latest Changelog - ${entry.trim()}\n\nSee [CHANGELOG.md]`),
);
