import assert from "node:assert/strict";
import test from "node:test";
import {
  CHAT_RESPONSE_PROFILES,
  DEFAULT_RESPONSE_PROFILE,
  RESPONSE_PROFILE_STORAGE_KEY,
  isChatResponseProfile,
} from "../src/response-profile.ts";

test("the shared profile ids are the four clients and the server agree on", () => {
  assert.deepEqual([...CHAT_RESPONSE_PROFILES], ["auto", "brief", "technical", "visual"]);
  assert.ok(isChatResponseProfile(DEFAULT_RESPONSE_PROFILE));
});

test("only a known id is a profile", () => {
  for (const id of CHAT_RESPONSE_PROFILES) assert.equal(isChatResponseProfile(id), true);
  for (const value of ["", "Auto", "auto-v2", "ornate", null, undefined, 1, {}]) {
    assert.equal(isChatResponseProfile(value), false);
  }
});

test("the stored key is a valid SecureStore key", () => {
  // SecureStore allows only letters, digits, ".", "-" and "_".
  assert.match(RESPONSE_PROFILE_STORAGE_KEY, /^[A-Za-z0-9._-]+$/);
});
