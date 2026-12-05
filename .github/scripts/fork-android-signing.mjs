#!/usr/bin/env node
/* global console, process */

import { readFileSync, writeFileSync } from "node:fs";

// Expo prebuild generates a release build type signed with the debug key.
// This fork workflow replaces it with a keystore supplied through the
// OVERTCHAT_KEYSTORE_* environment variables on the ephemeral runner.

function findBlock(text, pattern, from = 0) {
  const regex = new RegExp(pattern, "g");
  regex.lastIndex = from;
  const match = regex.exec(text);
  if (!match) {
    throw new Error(`Missing Gradle block: ${pattern}`);
  }
  const open = text.indexOf("{", match.index);
  if (open === -1) {
    throw new Error(`Missing opening brace: ${pattern}`);
  }
  let depth = 0;
  for (let index = open; index < text.length; index += 1) {
    if (text[index] === "{") {
      depth += 1;
    } else if (text[index] === "}") {
      depth -= 1;
      if (depth === 0) {
        return { open, close: index };
      }
    }
  }
  throw new Error(`Unclosed Gradle block: ${pattern}`);
}

const path = process.argv[2] ?? "apps/mobile/android/app/build.gradle";
let source = readFileSync(path, "utf8");

const signing = findBlock(source, "signingConfigs\\s*\\{");
const signingBody = source.slice(signing.open, signing.close);
if (/\brelease\s*\{/.test(signingBody)) {
  throw new Error("A release signing config already exists.");
}

const releaseSigning = `
        release {
            storeFile file(System.getenv("OVERTCHAT_KEYSTORE_FILE"))
            storePassword System.getenv("OVERTCHAT_KEYSTORE_PASSWORD")
            keyAlias System.getenv("OVERTCHAT_KEY_ALIAS")
            keyPassword System.getenv("OVERTCHAT_KEY_PASSWORD")
        }`;
source = `${source.slice(0, signing.close).replace(/[ \t]*$/, "")}${releaseSigning}
    ${source.slice(signing.close)}`;

const buildTypes = findBlock(source, "buildTypes\\s*\\{");
const release = findBlock(source, "release\\s*\\{", buildTypes.open);
const releaseBody = source.slice(release.open, release.close + 1);
const patchedBody = releaseBody.replace(
  /signingConfig\s+signingConfigs\.debug/,
  "signingConfig signingConfigs.release",
);
if (patchedBody === releaseBody) {
  throw new Error("Could not find the release signingConfig line.");
}
source = `${source.slice(0, release.open)}${patchedBody}${source.slice(release.close + 1)}`;

writeFileSync(path, source);
console.log(`Patched release signing in ${path}`);
