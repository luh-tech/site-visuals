import { test } from "node:test";
import assert from "node:assert/strict";
import { findings, packEntry } from "../scripts/check-public-text.mjs";

const rules = (text) => findings("f", text).map((f) => f.split(": ")[1]);

test("a clean text passes", () => assert.deepEqual(rules("A figure record (schemas.luh.tech content/figure)."), []));
test("an internal deliverable id is refused", () => assert.deepEqual(rules("see d-2026-09-01-sr-precision-dimension-ruling"), ["internal record id"]));
test("a follow-up id is refused", () => assert.deepEqual(rules("per FU-SILTANA-REPO-1"), ["internal record id"]));
test("a private repository is refused", () => assert.deepEqual(rules("moved to luh-tech/luhtech-vault"), ["private repository"]));
test("a private repository by bare name is refused", () => assert.deepEqual(rules("from schema-registry"), ["private repository"]));
test("this repository is allowed", () => assert.deepEqual(rules("git+https://github.com/luh-tech/site-visuals.git"), []));
test("the kit's two public ids are allowed", () => assert.deepEqual(rules("(d-2026-10-16-bt-figure-kit)"), []));
test("a venture enum list is refused", () => assert.ok(rules(`type V = "ectropy" | "pelto" | "jscone";`).every((r) => r === "venture enum value")));

test("npm 11's pack output (an array) is read", () => assert.equal(packEntry([{ files: [{ path: "a" }] }]).files.length, 1));
test("npm 12's pack output (keyed by name) is read", () => assert.equal(packEntry({ "@luhtech/figures": { files: [{ path: "a" }] } }).files.length, 1));
test("pack output with no files is refused", () => assert.throws(() => packEntry({})));
