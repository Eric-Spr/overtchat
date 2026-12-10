import assert from "node:assert/strict";
import test from "node:test";
import { parseVerdictRaw } from "../src/rich-blocks.ts";

test("a verdict body follows any short rule, not only three hyphens", () => {
  for (const rule of ["---", "-", "–", "—", "----"]) {
    const raw = parseVerdictRaw(`title: Ja\ntag: eins\ntag: zwei\n${rule}\nBegründung.`);
    assert.equal(raw.title, "Ja");
    assert.deepEqual(raw.tag, ["eins", "zwei"]);
    assert.equal(raw.body, "Begründung.");
  }
});

test("a verdict without a rule has no body", () => {
  assert.equal(parseVerdictRaw("title: Ja\ntag: eins").body, "");
});
