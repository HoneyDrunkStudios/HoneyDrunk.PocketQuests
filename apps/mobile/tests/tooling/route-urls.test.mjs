import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const app = fileURLToPath(new URL("../../src/app", import.meta.url));

function routeFiles(directory) {
  return fs.readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const file = path.join(directory, entry.name);
    if (entry.isDirectory()) return routeFiles(file);
    return /\.tsx?$/.test(entry.name) && !entry.name.startsWith("_")
      ? [file]
      : [];
  });
}

// Pathless groups such as (tabs) do not appear in the address.
function address(file) {
  const segments = path
    .relative(app, file)
    .replace(/\.tsx?$/, "")
    .split(path.sep)
    .filter((segment) => !/^\(.+\)$/.test(segment) && segment !== "index");
  return "/" + segments.join("/");
}

test("every screen has its own address", () => {
  const owners = new Map();
  for (const file of routeFiles(app)) {
    const url = address(file);
    owners.set(url, [...(owners.get(url) ?? []), path.relative(app, file)]);
  }
  assert.ok(owners.size > 5, "no route files were discovered");
  // A guard that redirects to a shared address can resolve to the guarded
  // screen again: signed out on a tab, "/" led back to the Home tab forever.
  const shared = [...owners].filter(([, files]) => files.length > 1);
  assert.deepEqual(shared, []);
});

test("signed-out redirects name the sign-in screen", () => {
  for (const file of [...routeFiles(app), path.join(app, "_layout.tsx")]) {
    const source = fs.readFileSync(file, "utf8");
    assert.doesNotMatch(
      source,
      /href="\/"|: "\/"\}|redirectTo="\/"|\.(replace|push|navigate)\("\/"\)/,
      path.relative(app, file) + " redirects signed-out visitors to Home",
    );
  }
});
