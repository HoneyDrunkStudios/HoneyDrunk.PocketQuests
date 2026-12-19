import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const ts = require("typescript");
for (const extension of [".ts", ".tsx"])
  require.extensions[extension] = (module, file) =>
    module._compile(
      ts.transpileModule(require("node:fs").readFileSync(file, "utf8"), {
        fileName: file,
        compilerOptions: {
          module: ts.ModuleKind.CommonJS,
          target: ts.ScriptTarget.ES2022,
          esModuleInterop: true,
        },
      }).outputText,
      file,
    );
const {
  canWear,
  decodeAvatar,
  hairColors,
  randomAvatar,
  seededRandom,
  skinTones,
} = require("../../src/features/profile/avatar-look.ts");
const {
  randomizeAvatarSection,
} = require("../../src/features/profile/avatar-customization.ts");

const starter = "v2:1:1:1:4:4:3:1";
const rolls = 4000;
const full = (seed) =>
  decodeAvatar(
    randomizeAvatarSection(starter, "All", [], {}, seededRandom(seed)),
  );
const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
const distance = (a, b) =>
  Math.hypot(...rgb(a).map((value, i) => value - rgb(b)[i]));

test("a seed always gives the same traveler, and different seeds differ", () => {
  assert.equal(
    randomAvatar([], seededRandom(7)),
    randomAvatar([], seededRandom(7)),
  );
  const seen = new Set();
  for (let seed = 0; seed < 200; seed++)
    seen.add(randomAvatar([], seededRandom(seed)));
  assert.ok(seen.size > 190, `${seen.size} distinct of 200`);
});

test("every rolled traveler is wearable with starter items only", () => {
  for (let seed = 0; seed < rolls; seed++)
    assert.equal(canWear(full(seed), []), true, `seed ${seed}`);
});

test("most rolled travelers wear one accessory or none", () => {
  let none = 0;
  let both = 0;
  for (let seed = 0; seed < rolls; seed++) {
    const look = full(seed);
    const worn = (look.accessory ? 1 : 0) + (look.extra ? 1 : 0);
    if (worn === 0) none++;
    if (worn === 2) both++;
  }
  assert.ok(none / rolls > 0.3, `none ${none / rolls}`);
  assert.ok(none / rolls < 0.55, `none ${none / rolls}`);
  assert.ok(both / rolls < 0.2, `both ${both / rolls}`);
});

test("rolled hair never blends into the skin, and unusual colours stay a treat", () => {
  let unusual = 0;
  for (let seed = 0; seed < rolls; seed++) {
    const look = full(seed);
    assert.ok(
      distance(skinTones[look.skin], hairColors[look.hairColor]) >= 32,
      `seed ${seed}: skin ${look.skin} hair ${look.hairColor}`,
    );
    // Silver, Plum and Teal.
    if ([3, 6, 7].includes(look.hairColor)) unusual++;
  }
  assert.ok(unusual / rolls > 0.08, `unusual ${unusual / rolls}`);
  assert.ok(unusual / rolls < 0.25, `unusual ${unusual / rolls}`);
});

test("a shuffle that can change something always does", () => {
  for (const section of ["All", "Body", "Face", "Hair", "Clothing", "Accessories", "Scene"]) {
    let same = 0;
    for (let seed = 0; seed < 500; seed++) {
      let code = starter;
      const random = seededRandom(seed);
      const next = randomizeAvatarSection(code, section, [], {}, random);
      if (next === code) same++;
    }
    assert.equal(same, 0, `${section}: ${same} of 500 shuffles changed nothing`);
  }
});
