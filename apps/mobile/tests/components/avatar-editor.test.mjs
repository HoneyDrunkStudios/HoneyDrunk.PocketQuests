import { avatarDraftFixture } from "./avatar-draft-fixture.mjs";
import "./artwork-fixture.mjs";
import test, { mock } from "node:test";
import assert from "node:assert/strict";
import Module, { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const { JSDOM } = require("jsdom");
const dom = new JSDOM("<!doctype html><html><body></body></html>");
global.window = dom.window;
global.document = dom.window.document;
global.HTMLElement = dom.window.HTMLElement;
global.Node = dom.window.Node;
global.ShadowRoot = dom.window.ShadowRoot;
global.IS_REACT_ACT_ENVIRONMENT = true;
const React = require("react");
const { act } = React;
const { createRoot } = require("react-dom/client");
const nativeWeb = require("react-native-web");
const ts = require("typescript");
mock.timers.enable({ apis: ["setTimeout"] });
let session, sent;
let playtest = false;
const load = Module._load;
Module._load = function (name, ...rest) {
  if (name === "react-native") return nativeWeb;
  if (name === "../../config/client") {
    const config = load.call(this, name, ...rest);
    return {
      ...config,
      get developmentSignInEnabled() {
        return playtest;
      },
    };
  }
  if (name === "expo-crypto") return { randomUUID: () => "new-skill" };
  if (name.endsWith("/session")) {
    const read = () => session;
    return {
      useSession: read,
      useAccountSnapshot: read,
      useSessionStatus: read,
      useSessionActions: read,
    };
  }
  return load.call(this, name, ...rest);
};
for (const extension of [".ts", ".tsx"])
  require.extensions[extension] = (module, file) =>
    module._compile(
      ts.transpileModule(require("node:fs").readFileSync(file, "utf8"), {
        fileName: file,
        compilerOptions: {
          module: ts.ModuleKind.CommonJS,
          jsx: ts.JsxEmit.ReactJSX,
          target: ts.ScriptTarget.ES2022,
        },
      }).outputText,
      file,
    );
const {
  AppearanceAutosaveProvider,
  AppearanceSaveNotice,
} = require("../../src/features/profile/appearance-autosave.tsx");
const { ThemeProvider } = require("@honeydrunk/ui-native");
const {
  pocketQuestsTheme,
  pocketQuestsDarkTheme,
} = require("../../src/shared/theme.ts");
const {
  AvatarEditor,
} = require("../../src/features/profile/avatar-editor.tsx");
const {
  AvatarFigure,
} = require("../../src/features/profile/avatar-figure.tsx");
const {
  decodeAvatar,
  encodeAvatar,
  canWear,
  starterLooks,
  outfitPreview,
  randomAvatar,
  hairNames,
  hairStyles,
  faceNames,
  buildNames,
  outfits,
  accessories,
} = require("../../src/features/profile/avatar-look.ts");
const {
  avatarSectionSlots,
  keptTraits,
  randomizeAvatarSection,
  restoreAvatarSection,
} = require("../../src/features/profile/avatar-customization.ts");

function reset() {
  sent = [];
  session = {
    ...avatarDraftFixture(),
    signedIn: true,
    appearanceOwnerId: "traveler",
    busy: false,
    pending: false,
    offline: false,
    queuedCount: 0,
    state: {
      profile: { avatarCode: null },
      entitlements: [
        { id: "PQ-CAT-A01", name: "A Quest of My Own", earned: false },
        { id: "PQ-RANK-C", name: "Rank C", earned: false },
        { id: "PQ-CAT-B01", name: "Curious Explorer", earned: false },
      ],
    },
    command: async (input) => {
      sent.push(input);
    },
  };
}
async function mount(Component, props = {}) {
  const element = document.createElement("div");
  document.body.append(element);
  const root = createRoot(element);
  const view = {
    element,
    theme: pocketQuestsTheme,
    async render() {
      await act(async () =>
        root.render(
          React.createElement(
            ThemeProvider,
            { theme: view.theme },
            React.createElement(
              AppearanceAutosaveProvider,
              null,
              React.createElement(Component, props),
              React.createElement(AppearanceSaveNotice),
            ),
          ),
        ),
      );
    },
    button(name) {
      return [
        ...element.querySelectorAll(
          '[role="button"], [role="radio"], [role="checkbox"]',
        ),
        ...document.querySelectorAll(
          '[data-testid="room-options"] [role="button"], [data-testid="room-options"] [role="radio"]',
        ),
      ].find(
        (button) =>
          button.textContent === name ||
          button.getAttribute("aria-label") === name ||
          button.getAttribute("aria-label")?.endsWith(": " + name) ||
          (name.startsWith("Wear: ") && button.textContent === name.slice(6)),
      );
    },
    async tab(name) {
      name =
        { Identity: "Body", Clothing: "Outfit", Looks: "Outfit" }[name] ?? name;
      const tab = [...element.querySelectorAll('[role="tab"]')].find(
        (node) => node.textContent === name,
      );
      assert.ok(tab, name);
      await act(async () => tab.click());
    },
    async click(name) {
      name =
        {
          "Undo preview edit": "Undo",
          "Redo preview edit": "Redo",
          "Surprise me": "Randomize",
          "Add linen scarf": "Linen scarf",
          "Add round glasses": "Round glasses",
        }[name] ?? name;
      if (name === "Choose a starting look") return view.tab("Outfit");
      if (
        name.startsWith("Change pose,") ||
        name.startsWith("Change background,")
      )
        return view.tab("Scene");
      if (name.startsWith("Wear: ")) name = name.slice(6);
      if (!view.button(name)) {
        const section =
          hairNames.includes(name) || hairStyles.includes(name)
            ? "Hair"
            : faceNames.includes(name) || name.startsWith("Tone ")
              ? "Face"
              : buildNames.includes(name) || ["Male", "Female"].includes(name)
                ? "Body"
                : outfits.some((item) => item.name === name)
                  ? "Outfit"
                  : accessories.some((item) => item.name === name)
                    ? "Accessories"
                    : null;
        if (section) await view.tab(section);
      }
      const button = view.button(name);
      assert.ok(button, name);
      await act(async () => button.click());
    },
    async flush() {
      await act(async () => {
        mock.timers.tick(700);
      });
    },
    async close() {
      await act(async () => root.unmount());
      element.remove();
    },
  };
  await view.render();
  return view;
}

test("rapid look edits coalesce into one quiet automatic save", async () => {
  reset();
  const view = await mount(AvatarEditor);
  try {
    await view.click("Tone 6");
    await view.click("Silver");
    await view.click("Curls");
    assert.equal(sent.length, 0);
    assert.match(view.element.textContent, /Changes save automatically/);
    assert.ok(view.element.querySelector("svg"));
    await view.click("Undo");
    await view.click("Undo");
    await view.click("Undo");
    assert.equal(view.button("Save avatar"), undefined);
    await view.click("Tone 6");
    await view.flush();
    assert.deepEqual(sent, [
      { action: "save-avatar", avatarCode: "v2:5:0:0:0:0:1:0" },
    ]);
    session.state.profile.avatarCode = sent[0].avatarCode;
    await view.render();
    assert.match(view.element.textContent, /Changes save automatically/);
  } finally {
    await view.close();
  }
});

test("only earned cosmetics are shown; revocation blocks an already edited draft", async () => {
  reset();
  const view = await mount(AvatarEditor);
  try {
    await view.tab("Clothing");
    assert.doesNotMatch(
      view.element.textContent,
      /Preview locked|Scholar’s coat/,
    );
    assert.equal(sent.length, 0);
    session.state.entitlements[1].earned = true;
    await view.render();
    await view.click("Wear: Scholar’s coat");
    session.state.entitlements[1].earned = false;
    await view.render();
    assert.equal(view.button("Wear: Scholar’s coat"), undefined);
    assert.equal(view.button("Save avatar"), undefined);
    await view.flush();
    assert.equal(sent.length, 0);
    await view.click("Wear: Trail tunic");
    session.state.entitlements[1].earned = true;
    await view.render();
    await view.click("Wear: Scholar’s coat");
    await view.flush();
    assert.equal(sent[0].avatarCode, "v2:2:0:0:3:0:1:0");
  } finally {
    await view.close();
  }
});

test("failed saves preserve previews; pending and offline states prevent duplicate writes", async () => {
  reset();
  let finish;
  session.command = (input) => {
    sent.push(input);
    return new Promise((_, reject) => {
      finish = reject;
    });
  };
  const view = await mount(AvatarEditor);
  try {
    await view.click("Chestnut");
    await view.flush();
    await view.flush();
    assert.equal(sent.length, 1);
    await act(async () => finish(new Error("unavailable")));
    assert.match(view.element.textContent, /have not saved/);
    assert.ok(
      view.element.querySelector(
        '[aria-label="Selected: Hair color: Chestnut"]',
      ),
    );
    session.offline = true;
    await view.render();
    await view.click("Silver");
    await view.flush();
    assert.equal(sent.length, 1);
    assert.match(view.element.textContent, /Reconnect to sync/);
    session.offline = false;
    session.pending = true;
    await view.render();
    assert.equal(view.button("Save avatar"), undefined);
    session.pending = false;
    session.command = async (input) => sent.push(input);
    await view.render();
    await view.flush();
    assert.equal(sent[1].avatarCode, "v2:2:3:0:0:0:1:0");
  } finally {
    await view.close();
  }
});

test("late save acknowledgement keeps a newer preview and account unloading clears it", async () => {
  reset();
  const view = await mount(AvatarEditor);
  try {
    await view.click("Chestnut");
    await view.flush();
    session.queuedCount = 1;
    await view.click("Silver");
    session.state.profile.avatarCode = "v1:2:1:0:0:0";
    session.queuedCount = 0;
    await view.render();
    assert.ok(
      view.element.querySelector('[aria-label="Selected: Hair color: Silver"]'),
    );
    assert.match(view.element.textContent, /Changes save automatically/);
    session.state = null;
    session.appearanceOwnerId = null;
    await view.render();
    assert.equal(view.element.textContent, "");
    reset();
    await view.render();
    await view.tab("Hair");
    assert.ok(
      view.element.querySelector(
        '[aria-label="Selected: Hair color: Midnight"]',
      ),
    );
  } finally {
    await view.close();
  }
});

test("versioned appearances round-trip every slot and all six cosmetic gates", () => {
  const look = {
    skin: 5,
    hairColor: 3,
    hairStyle: 2,
    outfit: 3,
    accessory: 3,
    face: 0,
    eyeShape: 0,
    eyeColor: 6,
    jaw: 0,
    build: 0,
    bodyType: 0,
    extra: 0,
    scarfColor: 0,
    pose: 0,
    backdrop: 0,
    room: 0,
    upperLeft: 0,
    upperRight: 0,
    lowerLeft: 0,
    lowerRight: 0,
  };
  assert.deepEqual(decodeAvatar(encodeAvatar(look)), look);
  assert.equal(encodeAvatar(decodeAvatar("v2:5:3:2:3:3")), "v1:2:0:0:0:0");
  const outfitRewards = [null, "PQ-RANK-E", "PQ-RANK-D", "PQ-RANK-C"];
  const accessoryRewards = [null, "PQ-CAT-B01", "PQ-CAT-B02", "PQ-CAT-F02"];
  for (let index = 1; index < 4; index++) {
    assert.equal(canWear({ ...look, outfit: index, accessory: 0 }, []), false);
    assert.equal(
      canWear({ ...look, outfit: index, accessory: 0 }, [
        { id: outfitRewards[index], earned: true },
      ]),
      true,
    );
    assert.equal(
      canWear({ ...look, outfit: 0, accessory: index }, [
        { id: accessoryRewards[index], earned: true },
      ]),
      true,
    );
  }
});

test("expanded appearances validate every boundary and preserve legacy codes", () => {
  for (const code of [
    "v1:0:0:0:0:0",
    "v1:5:3:3:3:3",
    "v2:5:7:7:5:5:2:2",
    "v2:5:7:7:5:5:6:2",
    "v8:200000300201125:00000",
  ])
    assert.equal(encodeAvatar(decodeAvatar(code)), code);
  for (const code of [
    "v2:6:0:0:0:0:0:0",
    "v2:0:8:0:0:0:0:0",
    "v2:0:0:8:0:0:0:0",
    "v2:0:0:0:6:0:0:0",
    "v2:0:0:0:0:6:0:0",
    "v2:0:0:0:0:0:7:0",
    "v2:0:0:0:0:0:0:3",
    "v2:0:0:0:0:0:0:0 ",
    "v2:0:0:0:0:0:0:0\n",
    "v1:0:0:0:0:0\n",
    "v8:200000300201127:00000",
    null,
  ])
    assert.equal(encodeAvatar(decodeAvatar(code)), "v1:2:0:0:0:0");
});

test("all starter presets are free and randomization respects current ownership", () => {
  assert.equal(starterLooks.length, 3);
  const { facesForBody } = require("../../src/features/profile/avatar-look.ts");
  for (const body of [0, 1]) {
    const faces = facesForBody(body);
    const rolled = faces.map((_, i) => {
      let first = true;
      const next = decodeAvatar(
        randomAvatar([], () => {
          if (first) {
            first = false;
            return body * 0.5 + 0.1;
          }
          return (i + 0.5) / faces.length;
        }),
      );
      assert.equal(next.bodyType, body);
      return next.face;
    });
    assert.deepEqual(rolled, faces);
  }
  for (const preset of starterLooks) {
    assert.equal(encodeAvatar(decodeAvatar(preset.code)), preset.code);
    assert.equal(canWear(decodeAvatar(preset.code), []), true);
  }
  const rewards = [
    { id: "PQ-RANK-E", earned: true },
    { id: "PQ-CAT-B01", earned: true },
  ];
  for (const value of [0, 0.1, 0.25, 0.4, 0.6, 0.75, 0.9, 0.999]) {
    const free = decodeAvatar(randomAvatar([], () => value));
    assert.ok([0, 4, 5].includes(free.outfit));
    assert.ok([0, 4, 5].includes(free.accessory));
    assert.equal(canWear(free, []), true);
    assert.equal(
      canWear(decodeAvatar(randomAvatar(rewards, () => value)), rewards),
      true,
    );
  }
  assert.equal(decodeAvatar(randomAvatar(rewards, () => 0.3)).outfit, 1);
  rewards.forEach((reward) => {
    reward.earned = false;
  });
  assert.equal(decodeAvatar(randomAvatar(rewards, () => 0.3)).outfit, 0);
});

test("outfit changes preserve identity and one accessory collection saves both worn items", async () => {
  reset();
  const view = await mount(AvatarEditor);
  try {
    await view.click("Angular");
    await view.click("Full");
    await view.click("Braided");
    await view.click("Teal");
    await view.click("City jacket");
    await view.click("Round glasses");
    await view.click("Linen scarf");
    await view.flush();
    const look = decodeAvatar(sent.at(-1).avatarCode);
    assert.deepEqual(
      [
        look.face,
        look.build,
        look.hairStyle,
        look.hairColor,
        look.outfit,
        look.accessory,
        look.extra,
      ],
      [1, 2, 5, 7, 5, 4, 2],
    );
    await view.click("Trail tunic");
    await view.flush();
    assert.deepEqual(
      { ...decodeAvatar(sent.at(-1).avatarCode), outfit: 5 },
      look,
    );
    session.offline = true;
    await view.render();
    await view.click("Randomize");
    await view.flush();
    assert.equal(sent.length, 2);
    assert.match(view.element.textContent, /Reconnect to sync/);
  } finally {
    await view.close();
  }
});

test("wardrobe swaps independent kit parts while skin changes only palette", async () => {
  reset();
  const view = await mount(AvatarEditor);
  try {
    const image = (part) =>
      view.element.querySelector(`g[id$="-${part}"] image`);
    const transform = (part) =>
      image(part).parentElement.getAttribute("transform");
    const bodySource = image("body").getAttribute("href");
    const beforeSkin = transform("face");
    await view.click("Tone 6");
    assert.notEqual(transform("face"), beforeSkin);
    assert.equal(view.element.querySelectorAll("filter").length, 0);
    const faceCrop = transform("face");
    const beforeHair = transform("hair-layer");
    await view.click("Long");
    assert.notEqual(transform("hair-layer"), beforeHair);
    assert.equal(image("body").getAttribute("href"), bodySource);
    session.state.entitlements[1].earned = true;
    await view.render();
    await view.click("Wear: " + outfits[3].name);
    assert.equal(image("body").getAttribute("href"), "outfit-3.png");
    assert.equal(
      image("face").parentElement.getAttribute("transform"),
      faceCrop,
    );
    assert.equal(sent.length, 0);
  } finally {
    await view.close();
  }
});

test("multiple avatar previews keep independent clip references", async () => {
  reset();
  const view = await mount(() =>
    React.createElement(
      React.Fragment,
      null,
      React.createElement(AvatarFigure, { code: "v1:0:0:0:0:0" }),
      React.createElement(AvatarFigure, {
        code: "v1:5:3:3:3:3",
        portrait: true,
      }),
    ),
  );
  try {
    const ids = [...view.element.querySelectorAll("[id]")].map(
      (node) => node.id,
    );
    assert.equal(new Set(ids).size, ids.length);
    assert.equal(view.element.querySelectorAll("filter, svg svg").length, 0);
    for (const node of view.element.querySelectorAll("[filter], [clip-path]")) {
      const ref = node.getAttribute("filter") ?? node.getAttribute("clip-path");
      assert.ok(ids.includes(ref.slice(5, -1)));
    }
  } finally {
    await view.close();
  }
});

test("all heads and hair use one skull registration for every skin choice", () => {
  const {
    kitFace,
    kitHair,
    avatarRig,
  } = require("../../src/features/profile/avatar-kit.ts");
  const {
    avatarKitData,
  } = require("../../src/features/profile/avatar-kit-data.ts");
  for (let face = 0; face < 7; face++) {
    const part = kitFace(face);
    assert.ok(
      Math.abs(part.placement[2] / part.region[2] - avatarRig.headScale) <
        1e-12,
    );
    assert.ok(
      Math.abs(part.placement[3] / part.region[3] - avatarRig.headScale) <
        1e-12,
    );
    assert.ok(part.placement[1] + part.placement[3] >= 180);
  }
  for (let hair = 0; hair < 7; hair++) assert.ok(kitHair(hair));
  assert.equal(kitHair(7), null);
  for (const outfits of avatarKitData.bodies)
    for (const body of outfits) {
      assert.equal(body.placement[1], avatarRig.bodyTop);
      assert.equal(body.placement[1] + body.placement[3], avatarRig.soleY);
      assert.ok(body.skinMask.length > 100);
      assert.ok(body.skinReference.every((v) => v > 40 && v < 255));
    }
});

test("every outfit build and pose retains face and hair and contains its own neck and hands", async () => {
  reset();
  const props = { code: "v1:2:0:0:0:0" };
  const view = await mount(AvatarFigure, props);
  try {
    const part = (name) =>
      view.element.querySelector(`g[id$="-${name}"] image`);
    const face = part("face").parentElement.getAttribute("transform");
    const hair = part("hair-layer").parentElement.getAttribute("transform");
    for (let pose = 0; pose < 2; pose++)
      for (let build = 0; build < 3; build++)
        for (let outfit = 0; outfit < 6; outfit++) {
          props.code = encodeAvatar({
            ...decodeAvatar(props.code),
            pose,
            build,
            outfit,
          });
          await view.render();
          assert.equal(
            part("body").getAttribute("href"),
            outfit === 0 ? `fits-${pose}-0.png` : `outfit-${outfit}.png`,
          );
          assert.equal(
            part("face").parentElement.getAttribute("transform"),
            face,
          );
          assert.equal(
            part("hair-layer").parentElement.getAttribute("transform"),
            hair,
          );
          assert.equal(
            view.element.querySelectorAll('image[href^="hands-"]').length,
            0,
          );
          assert.equal(
            view.element.querySelectorAll('image[href^="undershirt-"]').length,
            0,
          );
        }
    assert.deepEqual(sent, []);
  } finally {
    await view.close();
  }
});

test("the starter scene switches day/night with the theme without saving an appearance", async () => {
  reset();
  const {
    TravelerBackdrop,
  } = require("../../src/features/profile/avatar-backdrop.tsx");
  const props = { avatarCode: "v1:2:0:0:0:0", width: 390, height: 356 };
  const view = await mount(TravelerBackdrop, props);
  try {
    assert.match(view.element.innerHTML, /home-scene-day-v1/);
    assert.doesNotMatch(view.element.innerHTML, /home-scene-night/);
    view.theme = pocketQuestsDarkTheme;
    await view.render();
    assert.match(view.element.innerHTML, /home-scene-night-v1/);
    assert.doesNotMatch(view.element.innerHTML, /home-scene-day-v1/);
    props.avatarCode = "v4:2:0:0:0:0:0:0:0:0:0:1";
    await view.render();
    assert.match(view.element.innerHTML, /unlockable-stages-v1/);
    assert.doesNotMatch(view.element.innerHTML, /home-scene-night/);
    view.theme = pocketQuestsTheme;
    props.avatarCode = "v1:2:0:0:0:0";
    await view.render();
    assert.match(view.element.innerHTML, /home-scene-day-v1/);
    assert.deepEqual(sent, []);
  } finally {
    await view.close();
  }
});

test("changing face never refits or replaces the shared hairstyle", async () => {
  reset();
  const props = { code: "v1:2:0:0:0:0" };
  const view = await mount(AvatarFigure, props);
  try {
    let fixed;
    for (let face = 0; face < 7; face++) {
      props.code = encodeAvatar({ ...decodeAvatar(props.code), face });
      await view.render();
      const hair = view.element.querySelector('g[id$="-hair-layer"] image');
      const placement = hair.parentElement.getAttribute("transform");
      fixed ??= placement;
      assert.equal(placement, fixed);
      assert.equal(hair.getAttribute("href"), "hair-0.png");
    }
  } finally {
    await view.close();
  }
});

test("the scarf filter covers the canvas independently of transformed atlas bounds", async () => {
  reset();
  const platform = nativeWeb.Platform.OS;
  nativeWeb.Platform.OS = "android";
  const view = await mount(() =>
    React.createElement(AvatarFigure, {
      code: "v3:2:1:4:1:1:2:1:2:1",
      portrait: true,
    }),
  );
  try {
    const filters = [...view.element.querySelectorAll("filter")];
    assert.equal(filters.length, 1);
    for (const filter of filters) {
      assert.equal(filter.getAttribute("filterUnits"), "userSpaceOnUse");
      assert.equal(filter.getAttribute("x"), "-10%");
      assert.equal(filter.getAttribute("y"), "-10%");
      assert.equal(filter.getAttribute("width"), "120%");
      assert.equal(filter.getAttribute("height"), "120%");
      const matrix = filter
        .querySelector("feColorMatrix")
        .getAttribute("values")
        .trim()
        .split(/[\s,]+/)
        .map(Number);
      assert.equal(matrix.length, 20);
      assert.deepEqual(
        matrix.slice(15),
        [0, 0, 0, 1, 0],
        "transparent artwork must retain its alpha",
      );
    }
  } finally {
    await view.close();
    nativeWeb.Platform.OS = platform;
  }
});

test("the neck follows the selected jaw and stays between both scarf folds", async () => {
  const look = {
    ...decodeAvatar("v1:2:0:0:0:0"),
    accessory: 5,
    bodyType: 1,
    face: 2,
    pose: 2,
  };
  const props = { code: encodeAvatar(look), creatorCloseUp: true };
  const view = await mount(AvatarFigure, props);
  try {
    const body = () => view.element.querySelector('g[id$="-body"]');
    const face = () => view.element.querySelector('g[id$="-face"]');
    const clip = () => {
      const id = /^url\(#(.+)\)$/.exec(body().getAttribute("clip-path"))[1];
      return view.element.querySelector(`[id="${id}"] path`).getAttribute("d");
    };
    const original = clip();
    props.code = encodeAvatar({ ...look, jaw: 1 });
    await view.render();
    assert.notEqual(clip(), original);
    const folds = [...view.element.querySelectorAll("image")].filter((image) =>
      image.getAttribute("href").includes("accessories-starters.png"),
    );
    assert.equal(folds.length, 3);
    const following = dom.window.Node.DOCUMENT_POSITION_FOLLOWING;
    assert.ok(folds[0].compareDocumentPosition(body()) & following);
    assert.ok(folds[1].compareDocumentPosition(body()) & following);
    assert.ok(body().compareDocumentPosition(folds[2]) & following);
    assert.ok(folds[2].compareDocumentPosition(face()) & following);
  } finally {
    await view.close();
  }
});

test("Android swaps baked hair and skin sprites without runtime color filters", async () => {
  reset();
  const platform = nativeWeb.Platform.OS;
  nativeWeb.Platform.OS = "android";
  const props = { code: "v1:2:0:0:0:0" };
  const view = await mount(AvatarFigure, props);
  try {
    const hair = () => view.element.querySelector('g[id$="-hair-layer"] image');
    const initial = hair().parentElement.getAttribute("transform");
    props.code = "v2:5:3:4:1:4:2:1";
    await view.render();
    assert.notEqual(hair().parentElement.getAttribute("transform"), initial);
    assert.equal(view.element.querySelectorAll("filter").length, 0);
    assert.equal(view.element.querySelectorAll("svg svg").length, 0);
    assert.deepEqual(sent, []);
  } finally {
    await view.close();
    nativeWeb.Platform.OS = platform;
  }
});

test("hair filters, rerolls and history keep the other piece and gear", async () => {
  reset();
  const base = {
    ...decodeAvatar("v2:2:1:1:0:0:0:0"),
    itemIds: ["amber-hoops", "nose-slim", "trail-boots"],
  };
  session.state.profile.avatarCode = encodeAvatar(base);
  const view = await mount(AvatarEditor);
  async function savedEdit(button) {
    const before = sent.length;
    await view.click(button);
    await view.flush();
    assert.equal(sent.length, before + 1);
    session.state.profile.avatarCode = sent.at(-1).avatarCode;
    await view.render();
    return decodeAvatar(sent.at(-1).avatarCode);
  }
  try {
    await view.tab("Hair");
    await view.click("Show hair style");
    assert.equal(view.button("Selected: Hair color: Chestnut"), undefined);
    assert.equal(sent.length, 0);
    const styled = await savedEdit("Shuffle hair style");
    assert.notEqual(styled.hairStyle, base.hairStyle);
    assert.deepEqual(styled, { ...base, hairStyle: styled.hairStyle });
    await view.click("Show hair color");
    const dyed = await savedEdit("Shuffle hair color");
    assert.notEqual(dyed.hairColor, base.hairColor);
    assert.deepEqual(dyed, { ...styled, hairColor: dyed.hairColor });
    await view.click("Compare previous look");
    assert.ok(view.button("Show hair color").textContent.includes(hairNames[dyed.hairColor]));
    await view.click("Show current look");
    assert.deepEqual(await savedEdit("Undo"), styled);
    assert.deepEqual(await savedEdit("Redo"), dyed);
    assert.deepEqual(await savedEdit("Restore starting hair color"), styled);
    await view.click("Show hair style");
    assert.deepEqual(await savedEdit("Restore starting hair style"), base);
    await view.tab("Face");
    await view.tab("Hair");
    assert.ok(view.button("Shuffle hair"));
  } finally {
    await view.close();
  }
});

test("shuffle and restore change only the focused face feature", async () => {
  reset();
  const base = {
    ...decodeAvatar("v2:2:1:1:0:0:0:0"),
    itemIds: ["amber-hoops", "nose-slim", "trail-boots"],
  };
  session.state.profile.avatarCode = encodeAvatar(base);
  const view = await mount(AvatarEditor);
  async function acknowledge() {
    const previous = sent.length;
    await view.flush();
    assert.equal(sent.length, previous + 1);
    session.state.profile.avatarCode = sent.at(-1).avatarCode;
    await view.render();
  }
  try {
    await view.tab("Face");
    await view.click("Tone 6");
    await acknowledge();
    const starting = decodeAvatar(sent.at(-1).avatarCode);
    for (const [feature, keys] of [
      ["jaw", ["jaw"]],
      ["eyes", ["eyeShape", "eyeColor"]],
      ["face shape", ["face"]],
      ["nose", ["itemIds"]],
      ["skin", ["skin"]],
    ]) {
      await view.click("Show " + feature);
      if (feature === "skin") {
        await view.click("Restore starting skin");
        await acknowledge();
        assert.deepEqual(decodeAvatar(sent.at(-1).avatarCode), base);
      }
      await view.click("Shuffle " + feature);
      await acknowledge();
      const rolled = decodeAvatar(sent.at(-1).avatarCode);
      const before = feature === "skin" ? base : starting;
      const expected = { ...before };
      for (const key of keys) {
        assert.notDeepEqual(rolled[key], before[key], feature);
        expected[key] = rolled[key];
      }
      assert.deepEqual(rolled, expected);
      assert.ok(rolled.itemIds.includes("amber-hoops"));
      assert.ok(rolled.itemIds.includes("trail-boots"));
      await view.click("Restore starting " + feature);
      await acknowledge();
      assert.deepEqual(decodeAvatar(sent.at(-1).avatarCode), before);
    }
  } finally {
    await view.close();
  }
});

test("face filters narrow the choices without saving or losing edits", async () => {
  reset();
  const view = await mount(AvatarEditor);
  const groups = () =>
    [...view.element.querySelectorAll('[role="radiogroup"]')].map((group) =>
      group.getAttribute("aria-label"),
    );
  try {
    await view.tab("Face");
    for (const [label, titles] of [
      ["skin", ["Skin tone"]],
      ["eyes", ["Eyes", "Eye color"]],
      ["nose", ["Nose"]],
      ["face shape", ["Face"]],
      ["jaw", ["Jaw"]],
    ]) {
      await view.click("Show " + label);
      assert.deepEqual(groups(), titles);
    }
    await view.flush();
    assert.deepEqual(sent, []);
    await view.click("Jaw: Square");
    await view.click("Show eyes");
    await view.click("Eyes: More open");
    await view.click("Show all face features");
    assert.equal(groups()[0], "Face presets");
    assert.ok(view.button("Selected: Jaw: Square"));
    assert.ok(view.button("Selected: Eyes: More open"));
    await view.click("Show jaw");
    await view.click("Undo");
    assert.deepEqual(groups(), ["Jaw"]);
    assert.ok(view.button("Selected: Jaw: Square"));
    await view.tab("Hair");
    await view.tab("Face");
    assert.equal(groups()[0], "Face presets");
    assert.ok(view.button("Eyes: More open"));
  } finally {
    await view.close();
  }
});

test("face presets come first, keep the chosen body and hairstyle, and can be fine-tuned", async () => {
  reset();
  const view = await mount(AvatarEditor);
  try {
    await view.click("Female");
    await view.click("Full");
    await view.click("Silver");
    await view.tab("Face");
    const groups = [...view.element.querySelectorAll('[role="radiogroup"]')];
    assert.equal(groups[0].getAttribute("aria-label"), "Face presets");
    assert.equal(groups[0].querySelectorAll('[role="radio"]').length, 4);
    await view.click("Golden");
    await view.flush();
    const preset = decodeAvatar(sent.at(-1).avatarCode);
    assert.deepEqual(
      [
        preset.bodyType,
        preset.build,
        preset.hairColor,
        preset.face,
        preset.skin,
        preset.eyeShape,
      ],
      [1, 2, 3, 3, 2, 2],
    );
    assert.equal(view.button("Golden").getAttribute("aria-checked"), "true");
    await view.click("Tone 6");
    await view.flush();
    assert.deepEqual(decodeAvatar(sent.at(-1).avatarCode), {
      ...preset,
      skin: 5,
    });
    assert.equal(view.button("Golden").getAttribute("aria-checked"), "false");
  } finally {
    await view.close();
  }
});

test("a saved legacy face survives opening Wardrobe, unrelated edits, and Undo of an explicit face change", async () => {
  reset();
  const saved = "v1:2:0:0:0:0";
  session.state.profile.avatarCode = saved;
  const wardrobe = await mount(AvatarEditor, { equipmentOnly: true });
  try {
    await wardrobe.flush();
    assert.deepEqual(sent, []);
    await wardrobe.click("Field shirt");
    await wardrobe.flush();
    assert.deepEqual(decodeAvatar(sent[0].avatarCode), {
      ...decodeAvatar(saved),
      outfit: 4,
    });
    session.state.profile.avatarCode = sent[0].avatarCode;
    await wardrobe.render();
  } finally {
    await wardrobe.close();
  }
  const view = await mount(AvatarEditor);
  try {
    await view.tab("Face");
    assert.ok(view.button("Selected: Face: Soft"));
    await view.click("Silver");
    await view.click("Female");
    await view.click("Male");
    await view.flush();
    assert.equal(decodeAvatar(sent.at(-1).avatarCode).face, 0);
    await view.click("Oval");
    await view.flush();
    assert.equal(decodeAvatar(sent.at(-1).avatarCode).face, 6);
    await view.click("Undo");
    await view.flush();
    assert.equal(decodeAvatar(sent.at(-1).avatarCode).face, 0);
    assert.ok(view.button("Selected: Face: Soft"));
  } finally {
    await view.close();
  }
});

test("face sets follow body type and remain independently editable", async () => {
  reset();
  const view = await mount(AvatarEditor);
  try {
    await view.tab("Face");
    assert.ok(view.button("Angular"));
    assert.equal(view.button("Heart"), undefined);
    await view.click("Oval");
    await view.click("Female");
    await view.tab("Face");
    assert.ok(view.button("Selected: Face: Soft"));
    assert.equal(view.button("Angular"), undefined);
    await view.click("Heart");
    await view.click("Silver");
    await view.click("Full");
    await view.flush();
    let look = decodeAvatar(sent.at(-1).avatarCode);
    assert.deepEqual(
      [look.bodyType, look.face, look.hairColor, look.build],
      [1, 5, 3, 2],
    );
    await view.click("Male");
    await view.flush();
    look = decodeAvatar(sent.at(-1).avatarCode);
    assert.deepEqual(
      [look.bodyType, look.face, look.hairColor, look.build],
      [0, 1, 3, 2],
    );
  } finally {
    await view.close();
  }
});

test("creator exposes every category without advanced modes and Undo restores the previous edit", async () => {
  reset();
  const view = await mount(AvatarEditor);
  try {
    assert.deepEqual(
      [...view.element.querySelectorAll('[role="tab"]')].map(
        (node) => node.textContent,
      ),
      ["Body", "Face", "Hair", "Outfit", "Accessories", "Scene"],
    );
    assert.doesNotMatch(
      view.element.textContent,
      /More editing options|Fewer options|Keep .*randomizing|Looks/,
    );
    await view.click("Oval");
    await view.click("Silver");
    await view.click("Undo");
    await view.tab("Face");
    assert.ok(view.button("Selected: Face: Oval"));
    await view.flush();
    assert.equal(sent.at(-1).avatarCode, "v2:2:0:0:0:0:6:0");
  } finally {
    await view.close();
  }
});

test("one Randomize action respects ownership and the selected body face set", async () => {
  reset();
  const view = await mount(AvatarEditor);
  const {
    facesForBody,
  } = require("../../src/features/profile/avatar-creator-choices.ts");
  try {
    session.state.entitlements[1].earned = true;
    await view.render();
    await view.click("Scholar’s coat");
    session.state.entitlements[1].earned = false;
    await view.render();
    await view.click("Randomize");
    await view.flush();
    const look = decodeAvatar(sent.at(-1).avatarCode);
    assert.ok(canWear(look, session.state.entitlements));
    assert.ok(facesForBody(look.bodyType).includes(look.face));
    assert.equal(
      view.element.querySelectorAll('[role="button"][aria-label*="Keep"]')
        .length,
      0,
    );
  } finally {
    await view.close();
  }
});

test("save acknowledgement retains the same visible face and current controls", async () => {
  reset();
  const view = await mount(AvatarEditor);
  try {
    await view.click("Oval");
    await view.flush();
    session.state.profile.avatarCode = sent.at(-1).avatarCode;
    await view.render();
    assert.ok(view.button("Selected: Face: Oval"));
    assert.match(view.element.textContent, /Changes save automatically/);
  } finally {
    await view.close();
  }
});

function GuidedAvatar({ onConfirm }) {
  const [draft, onChange] = React.useState(null);
  return React.createElement(AvatarEditor, {
    setup: { draft, onChange, onConfirm },
  });
}

test("onboarding keeps a look local until it is chosen and waits for confirmation", async () => {
  reset();
  session.state.profile.onboardingComplete = false;
  let continued = 0;
  const view = await mount(GuidedAvatar, {
    onConfirm: () => {
      continued++;
    },
  });
  try {
    await view.click("Female");
    await view.click("Next: Face");
    await view.flush();
    assert.deepEqual(sent, []);
    await view.click("Use this traveler");
    await view.flush();
    assert.equal(sent.length, 1);
    assert.equal(decodeAvatar(sent[0].avatarCode).bodyType, 1);
    assert.equal(continued, 0);
    session.state.profile.avatarCode = sent[0].avatarCode;
    await view.render();
    assert.equal(continued, 1);
  } finally {
    await view.close();
  }
});

test("face zoom changes only the view and keeps the selected appearance", async () => {
  reset();
  const view = await mount(AvatarEditor);
  try {
    await view.click("Oval");
    assert.equal(
      view.element
        .querySelector(
          '[data-testid="creator-preview"] [data-testid="traveler-avatar"] svg',
        )
        .getAttribute("viewBox"),
      "102 74 196 176",
    );
    assert.equal(sent.length, 0);
    await view.click("Show full traveler");
    assert.equal(
      view.element
        .querySelector(
          '[data-testid="creator-preview"] [data-testid="traveler-avatar"] svg',
        )
        .getAttribute("viewBox"),
      "0 -20 400 840",
    );
    await view.flush();
    assert.equal(decodeAvatar(sent[0].avatarCode).face, 6);
  } finally {
    await view.close();
  }
});

test("focused styling changes only the selected group and preserves kept traits", () => {
  const code = "v2:1:1:1:4:4:3:1";
  const before = decodeAvatar(code);
  for (const [section, slots] of Object.entries(avatarSectionSlots)) {
    const next = decodeAvatar(
      randomizeAvatarSection(code, section, [], {}, () => 0.99),
    );
    for (const slot of Object.keys(before))
      if (!slots.includes(slot))
        assert.equal(next[slot], before[slot], `${section}/${slot}`);
    assert.equal(canWear(next, []), true);
  }
  const kept = decodeAvatar(
    randomizeAvatarSection(code, "Hair", [], { hairStyle: true }, () => 0.99),
  );
  assert.equal(kept.hairStyle, before.hairStyle);
  assert.equal(kept.hairColor, 7);
  const locked = decodeAvatar(
    randomizeAvatarSection(
      "v2:1:1:1:3:4:3:1",
      "Clothing",
      [],
      { outfit: true },
      () => 0.99,
    ),
  );
  assert.equal(locked.outfit, 5);
  assert.equal(locked.face, 3);
  const unrelatedLocked = decodeAvatar(
    randomizeAvatarSection("v2:1:1:1:3:4:3:1", "Hair", [], {}, () => 0.99),
  );
  assert.equal(
    unrelatedLocked.outfit,
    3,
    "editing hair never silently changes an unrelated clothing preview",
  );
  assert.equal(canWear(unrelatedLocked, []), false);
});

test("restoring a saved group keeps every other draft choice and both inputs unchanged", () => {
  const saved = "v1:2:0:0:0:0";
  const draft = "v2:5:7:6:5:4:6:2";
  for (const [section, slots] of Object.entries(avatarSectionSlots)) {
    const restored = decodeAvatar(restoreAvatarSection(draft, saved, section));
    const expected = decodeAvatar(draft);
    for (const slot of slots) expected[slot] = decodeAvatar(saved)[slot];
    assert.deepEqual(restored, expected);
  }
  assert.equal(saved, "v1:2:0:0:0:0");
  assert.equal(draft, "v2:5:7:6:5:4:6:2");
});

test("Redo restores an undone choice and a new edit clears the redo branch", async () => {
  reset();
  const view = await mount(AvatarEditor);
  try {
    await view.click("Oval");
    await view.click("Silver");
    await view.click("Undo");
    await view.click("Redo");
    await view.flush();
    assert.equal(decodeAvatar(sent.at(-1).avatarCode).hairColor, 3);
    await view.click("Undo");
    await view.click("Teal");
    assert.equal(view.button("Redo"), undefined);
  } finally {
    await view.close();
  }
});

test("offline edits stay visible and resume saving without changing body or room", async () => {
  reset();
  session.offline = true;
  session.state.profile.avatarCode = "v6:200006000200:00000";
  const view = await mount(AvatarEditor);
  try {
    await view.click("Teal");
    await view.flush();
    assert.equal(sent.length, 0);
    assert.ok(view.button("Selected: Hair color: Teal"));
    session.offline = false;
    await view.render();
    await view.flush();
    const look = decodeAvatar(sent.at(-1).avatarCode);
    assert.deepEqual(
      [look.face, look.bodyType, look.room, look.hairColor],
      [6, 0, 0, 7],
    );
  } finally {
    await view.close();
  }
});

test("layered appearances retain legacy meanings and reject unsupported extra/color ordinals", () => {
  const code = "v3:5:7:6:5:1:6:2:2:7";
  const look = decodeAvatar(code);
  assert.equal(encodeAvatar(look), code);
  assert.equal(look.extra, 2);
  assert.equal(look.scarfColor, 7);
  assert.equal(decodeAvatar("v2:5:7:6:5:1:6:2").extra, 0);
  for (const invalid of [
    "v3:5:7:6:5:1:6:2:3:7",
    "v3:5:7:6:5:1:6:2:2:8",
    code + " ",
  ])
    assert.equal(encodeAvatar(decodeAvatar(invalid)), "v1:2:0:0:0:0");
});

test("accessories toggle in one list without replacing another item silently", async () => {
  reset();
  session.state.profile.avatarCode = "v2:1:1:1:4:4:1:1";
  session.state.entitlements[2].earned = true;
  const view = await mount(AvatarEditor);
  try {
    await view.tab("Accessories");
    await view.click("Linen scarf");
    await view.click("Ocean");
    await view.flush();
    const look = decodeAvatar(sent.at(-1).avatarCode);
    assert.deepEqual([look.accessory, look.extra, look.scarfColor], [4, 2, 2]);
    await view.click("Explorer’s satchel");
    assert.ok(view.button("Replace Round glasses"));
    assert.ok(view.button("Replace Linen scarf"));
    await view.click("Cancel swap");
    await view.flush();
    assert.equal(sent.length, 1);
    await view.click("Explorer’s satchel");
    await view.click("Replace Round glasses");
    await view.flush();
    const next = decodeAvatar(sent.at(-1).avatarCode);
    assert.deepEqual([next.accessory, next.extra, next.scarfColor], [1, 2, 2]);
    await view.click("Remove accessories");
    await view.flush();
    assert.equal(decodeAvatar(sent.at(-1).avatarCode).accessory, 0);
  } finally {
    await view.close();
  }
});

test("kit pose 0 uses integrated anatomy in every outfit and build", async () => {
  reset();
  const props = { code: "v1:2:0:0:0:0" };
  const view = await mount(AvatarFigure, props);
  try {
    for (let build = 0; build < 3; build++)
      for (let outfit = 0; outfit < 6; outfit++) {
        props.code = encodeAvatar({
          ...decodeAvatar("v2:5:7:5:0:4:6:0"),
          build,
          outfit,
          pose: 0,
        });
        await view.render();
        assert.equal(
          view.element
            .querySelector('g[id$="-body"] image')
            .getAttribute("href"),
          outfit === 0 ? "fits-0-0.png" : `outfit-${outfit}.png`,
        );
        assert.equal(
          view.element
            .querySelector('g[id$="-face"] image')
            .getAttribute("href"),
          "faces-0.png",
        );
        assert.equal(
          view.element
            .querySelector('g[id$="-hair-layer"] image')
            .getAttribute("href"),
          "hair-0.png",
        );
        assert.equal(
          view.element.querySelectorAll('image[href^="hands-"]').length,
          0,
        );
      }
    assert.deepEqual(sent, []);
  } finally {
    await view.close();
  }
});

test("stage codes retain identity, require exact earned rewards and reject malformed choices", () => {
  const legacy = "v3:5:7:6:5:4:6:2:2:7";
  assert.deepEqual(
    { ...decodeAvatar(legacy), pose: 0, backdrop: 0 },
    decodeAvatar(legacy),
  );
  for (const [pose, backdrop, rewardId] of [
    [1, 0, "PQ-CAT-B01"],
    [0, 1, "PQ-CAT-A01"],
    [0, 2, "PQ-CAT-F02"],
  ]) {
    const code = `v4:5:7:6:5:4:6:2:2:7:${pose}:${backdrop}`;
    const look = decodeAvatar(code);
    assert.equal(encodeAvatar(look), code);
    assert.equal(canWear(look, []), false);
    assert.equal(canWear(look, [{ id: rewardId, earned: true }]), true);
    assert.equal(canWear(look, [{ id: rewardId, earned: false }]), false);
    assert.equal(canWear(look, [{ id: "different", earned: true }]), false);
    assert.equal(
      outfitPreview(code, "v1:2:0:0:0:0").split(":").slice(-2).join(":"),
      `${pose}:${backdrop}`,
    );
  }
  for (const code of [
    "v4:5:7:6:5:4:6:2:2:7:2:0",
    "v4:5:7:6:5:4:6:2:2:7:0:3",
    "v4:5:7:6:5:4:6:2:2:7:0:0 ",
    "v4:5:7:6:5:4:6:2:2:8:0:0",
  ])
    assert.equal(encodeAvatar(decodeAvatar(code)), "v1:2:0:0:0:0");
});

test("Wardrobe hides unearned stage choices and coalesces owned pose/background changes", async () => {
  reset();
  session.state.profile.avatarCode = "v2:2:1:1:4:0:1:0";
  const view = await mount(AvatarEditor, { equipmentOnly: true });
  try {
    await view.click("Change pose, equipped: At ease");
    assert.equal(view.button("Relaxed stance"), undefined);
    await view.click("Change background, equipped: Floating islands");
    assert.equal(view.button("Golden horizon"), undefined);
    assert.equal(view.button("Moonlit sky"), undefined);
    session.state.entitlements[0].earned = true;
    session.state.entitlements[2].earned = true;
    await view.render();
    await view.click("Golden horizon");
    await view.click("Change pose, equipped: At ease");
    await view.click("Relaxed stance");
    assert.equal(
      view.element
        .querySelector('[role="radio"][aria-label="Relaxed stance"]')
        .getAttribute("aria-checked"),
      "true",
    );
    assert.equal(sent.length, 0);
    await view.flush();
    assert.deepEqual(sent, [
      { action: "save-avatar", avatarCode: "v4:2:1:1:4:0:1:0:0:0:1:1" },
    ]);
    assert.equal(view.button("Save avatar"), undefined);
  } finally {
    await view.close();
  }
});

test("kit pose 1 uses integrated anatomy in every outfit and build", async () => {
  reset();
  const props = { code: "v1:2:0:0:0:0" };
  const view = await mount(AvatarFigure, props);
  try {
    for (let build = 0; build < 3; build++)
      for (let outfit = 0; outfit < 6; outfit++) {
        props.code = encodeAvatar({
          ...decodeAvatar("v2:5:7:5:0:4:6:0"),
          build,
          outfit,
          pose: 1,
        });
        await view.render();
        assert.equal(
          view.element
            .querySelector('g[id$="-body"] image')
            .getAttribute("href"),
          outfit === 0 ? "fits-1-0.png" : `outfit-${outfit}.png`,
        );
        assert.equal(
          view.element
            .querySelector('g[id$="-face"] image')
            .getAttribute("href"),
          "faces-0.png",
        );
        assert.equal(
          view.element
            .querySelector('g[id$="-hair-layer"] image')
            .getAttribute("href"),
          "hair-0.png",
        );
        assert.equal(
          view.element.querySelectorAll('image[href^="hands-"]').length,
          0,
        );
      }
    assert.deepEqual(sent, []);
  } finally {
    await view.close();
  }
});

test("the playtest previews the locked Trail tunic pose without equipping it", async () => {
  reset();
  playtest = true;
  session.state.profile.avatarCode = "v2:2:0:0:0:0:1:0";
  const view = await mount(AvatarEditor, { equipmentOnly: true });
  try {
    await view.click("Change pose, equipped: At ease");
    const body = () =>
      view.element.querySelector('g[id$="-body"] image').getAttribute("href");
    assert.equal(body(), "fits-0-0.png");
    await view.click("Preview Relaxed stance");
    assert.equal(body(), "fits-1-0.png");
    await view.flush();
    assert.deepEqual(sent, []);
    await view.click("Return to equipped pose");
    assert.equal(body(), "fits-0-0.png");
    assert.deepEqual(sent, []);
  } finally {
    playtest = false;
    await view.close();
  }
});

test("Wardrobe equips the free front-facing pose and saves its registered layers", async () => {
  reset();
  session.state.profile.avatarCode = "v1:2:0:0:0:0";
  const view = await mount(AvatarEditor, { equipmentOnly: true });
  try {
    await view.click("Change pose, equipped: At ease");
    await view.click("Front-facing");
    assert.equal(
      view.element.querySelector('g[id$="-body"] image').getAttribute("href"),
      "fits-2-0.png",
    );
    assert.equal(
      view.element.querySelector('g[id$="-face"] image').getAttribute("href"),
      "faces-1.png",
    );
    assert.equal(
      view.element
        .querySelector('g[id$="-hair-layer"] image')
        .getAttribute("href"),
      "hair-1.png",
    );
    await view.flush();
    assert.deepEqual(sent, [
      { action: "save-avatar", avatarCode: "v6:200000000200:00000" },
    ]);
  } finally {
    await view.close();
  }
});

test("Female starts with Petite and body type can change independently of build", async () => {
  reset();
  const view = await mount(GuidedAvatar, { onConfirm: () => {} });
  try {
    await view.click("Female");
    assert.ok(view.button("Selected: Build: Petite"));
    await view.click("Broad");
    await view.click("Male");
    assert.ok(view.button("Selected: Build: Broad"));
    await view.click("Female");
    assert.ok(view.button("Selected: Build: Broad"));
    await view.click("Use this traveler");
    await view.flush();
    assert.equal(decodeAvatar(sent.at(-1).avatarCode).bodyType, 1);
    assert.equal(decodeAvatar(sent.at(-1).avatarCode).build, 1);
  } finally {
    await view.close();
  }
});

test("room layout round-trips without losing any avatar choice and obeys exact reward gates", () => {
  const { roomSlots } = require("../../src/features/profile/avatar-look.ts");
  const {
    randomizeAvatarSection,
  } = require("../../src/features/profile/avatar-customization.ts");
  const rewards = [
    "PQ-RANK-E",
    "PQ-LEVEL-02",
    "PQ-LEVEL-04",
    "PQ-LEVEL-05",
    "PQ-LEVEL-07",
    "PQ-CAT-B01",
    "PQ-CAT-B02",
    "PQ-CAT-F02",
  ].map((id) => ({ id, earned: true }));
  const base = decodeAvatar("v4:5:7:6:5:4:6:2:2:7:1:2");
  const look = {
    ...base,
    room: 1,
    upperLeft: 1,
    upperRight: 3,
    lowerLeft: 4,
    lowerRight: 6,
  };
  const code = encodeAvatar(look);
  assert.equal(code.length, 20);
  assert.equal(code.slice(0, 3), "v5:");
  assert.deepEqual(decodeAvatar(code), look);
  assert.equal(canWear(look, rewards), true);
  assert.equal(canWear(look, []), false);
  const edited = decodeAvatar(
    randomizeAvatarSection(code, "All", rewards, {}, () => 0.8),
  );
  for (const slot of ["room", ...roomSlots])
    assert.equal(edited[slot], look[slot]);
  for (const invalid of [
    code + " ",
    code.replace(":1", ":8"),
    "v5:20000000000:07000",
    "v5:20000000000:30000",
  ])
    assert.equal(encodeAvatar(decodeAvatar(invalid)), "v1:2:0:0:0:0");
});

test("room shows owned choices and quietly saves room and placements while preserving identity", async () => {
  reset();
  session.state.profile = {
    avatarCode: "v2:2:0:0:4:0:0:0",
    onboardingComplete: true,
  };
  const {
    TravelerRoom,
  } = require("../../src/features/profile/room-screen.tsx");
  const {
    roomStyles,
    roomDecorations,
  } = require("../../src/features/profile/avatar-look.ts");
  const view = await mount(TravelerRoom);
  try {
    await view.click("Change room");
    assert.equal(view.button(roomStyles[1].name), undefined);
    await view.click("Done with room options");
    await view.click("Decorate room");
    await view.click("Upper left shelf: Empty display");
    assert.match(
      document.querySelector('[data-testid="room-options"]').textContent,
      /Reach level 2 to earn your first room decoration/,
    );
    await view.click("Done with room options");
    session.state.entitlements.push(
      { id: "PQ-LEVEL-02", earned: true },
      { id: "PQ-RANK-E", earned: true },
    );
    await view.render();
    await view.click("Change room");
    await view.click(roomStyles[1].name);
    await view.click("Upper left shelf: Empty display");
    await view.click("Place " + roomDecorations[1].name);
    assert.deepEqual(sent, []);
    await view.flush();
    assert.equal(sent.length, 1);
    const saved = decodeAvatar(sent[0].avatarCode);
    assert.equal(saved.room, 1);
    assert.equal(saved.upperLeft, 1);
    assert.equal(saved.outfit, 4);
    assert.equal(saved.face, 0);
    session.state.profile.avatarCode = sent[0].avatarCode;
    await view.render();
    await view.click("Right display table: Empty display");
    await view.click("Place " + roomDecorations[1].name);
    await view.flush();
    const moved = decodeAvatar(sent[1].avatarCode);
    assert.equal(moved.upperLeft, 0);
    assert.equal(moved.lowerRight, 1);
    assert.equal(moved.room, 1);
  } finally {
    await view.close();
  }
});

test("avatar Undo cannot discard a pending room change", async () => {
  reset();
  session.state.profile = {
    avatarCode: "v2:2:0:0:0:0:1:0",
    onboardingComplete: true,
  };
  session.state.entitlements.push({ id: "PQ-RANK-E", earned: true });
  const {
    TravelerRoom,
  } = require("../../src/features/profile/room-screen.tsx");
  const { roomStyles } = require("../../src/features/profile/avatar-look.ts");
  const view = await mount(() =>
    React.createElement(
      React.Fragment,
      null,
      React.createElement(TravelerRoom),
      React.createElement(AvatarEditor),
    ),
  );
  try {
    await view.click("Change room");
    await view.click(roomStyles[1].name);
    await view.click("Oval");
    await view.click("Undo");
    await view.flush();
    const look = decodeAvatar(sent.at(-1).avatarCode);
    assert.equal(look.face, 1);
    assert.equal(look.room, 1);
  } finally {
    await view.close();
  }
});

test("baked skin tones leave the registered eye pixels alone", () => {
  const { PNG } = require("pngjs");
  const { readFileSync } = require("node:fs");
  const {
    faceSprite,
  } = require("../../src/features/profile/avatar-materials.ts");
  const {
    glassesFit,
  } = require("../../src/features/profile/avatar-glasses.tsx");
  for (const pose of [0, 2]) {
    const sheet = PNG.sync.read(
      readFileSync(
        new URL(
          pose === 2
            ? "../../assets/avatar/materials/faces-1.png"
            : "../../assets/avatar/materials/faces-0.png",
          import.meta.url,
        ),
      ),
    );
    for (let face = 0; face < 7; face++) {
      const { left, right } = glassesFit(face, pose);
      const sample = (tone, [px, py]) => {
        const {
          region: [sx, sy, sw, sh],
          placement: [x, y, w, h],
        } = faceSprite(face, pose, tone);
        const pixel =
          ((sy + Math.floor(((py - y) * sh) / h)) * sheet.width +
            sx +
            Math.floor(((px - x) * sw) / w)) *
          4;
        return [...sheet.data.subarray(pixel, pixel + 4)];
      };
      for (const eye of [left, right]) {
        const original = sample(0, eye);
        assert.ok(original[3] >= 248);
        for (let tone = 1; tone < 6; tone++)
          assert.deepEqual(sample(tone, eye), original);
      }
      const cheek = [left[0] + 2, left[1] + 12];
      assert.ok(sample(0, cheek)[0] - sample(5, cheek)[0] > 55);
      // Skin beside the pupil used to remain orange on the light palettes
      // even though the pupil itself was correctly preserved.
      if (face === 2 || (face === 6 && pose === 2)) {
        const underEye = [left[0] + 4, left[1] + 4];
        assert.ok(sample(0, underEye)[1] - sample(2, underEye)[1] > 20);
      }
    }
  }
});

test("baked Honey blonde has gold in the roots as well as the highlights", () => {
  const { PNG } = require("pngjs");
  const { readFileSync } = require("node:fs");
  const {
    hairSprite,
  } = require("../../src/features/profile/avatar-materials.ts");
  for (const pose of [0, 2]) {
    const sheet = PNG.sync.read(
      readFileSync(
        new URL(
          pose === 2
            ? "../../assets/avatar/materials/hair-1.png"
            : "../../assets/avatar/materials/hair-0.png",
          import.meta.url,
        ),
      ),
    );
    for (let style = 0; style < 7; style++) {
      const [x, y, w, h] = hairSprite(style, pose, 2).region;
      const reds = [];
      for (let row = y; row < y + h; row++)
        for (let col = x; col < x + w; col++) {
          const i = (row * sheet.width + col) * 4;
          if (sheet.data[i + 3] >= 220) reds.push(sheet.data[i]);
        }
      reds.sort((a, b) => a - b);
      const root = reds[Math.floor(reds.length * 0.05)];
      const light = reds[Math.floor(reds.length * 0.9)];
      assert.ok(
        root >= 140 && light - root > 40,
        "roots should be gold with visible strand detail",
      );
    }
  }
});

test("eye shape, iris color and jaw save independently across body and pose changes", async () => {
  reset();
  let continued = 0;
  const view = await mount(GuidedAvatar, { onConfirm: () => continued++ });
  try {
    await view.tab("Face");
    await view.click("More open");
    await view.click("Square");
    await view.click("Blue");
    await view.click("Female");
    await view.tab("Scene");
    await view.click("Front-facing");
    await view.tab("Face");
    assert.ok(view.button("Selected: Eyes: More open"));
    assert.ok(view.button("Selected: Eye color: Blue"));
    assert.ok(view.button("Selected: Jaw: Square"));
    await view.click("Narrower");
    assert.ok(view.button("Selected: Jaw: Square"));
    await view.click("Use this traveler");
    await view.flush();
    const [command] = sent;
    const look = decodeAvatar(command.avatarCode);
    assert.match(command.avatarCode, /^v8:/);
    assert.deepEqual(
      [look.bodyType, look.pose, look.eyeShape, look.jaw, look.eyeColor],
      [1, 2, 2, 2, 5],
    );
    assert.equal(continued, 0);
    session.state.profile.avatarCode = command.avatarCode;
    await view.render();
    assert.equal(continued, 1);
    assert.equal(decodeAvatar("v6:200000300201:00000").jaw, 0);
    assert.equal(decodeAvatar("v7:20000030020112:00000").eyeColor, 0);
  } finally {
    await view.close();
  }
});

test("pictured face choices and catalog accessories save as stable IDs", async () => {
  reset();
  const view = await mount(AvatarEditor);
  try {
    await view.tab("Face");
    const outline = (name) =>
      view.button(name)?.querySelector("svg path[d]")?.getAttribute("d");
    const sources = (name) =>
      Array.from(view.button(name).querySelectorAll("svg image"), (node) =>
        node.getAttribute("href"),
      );
    const blue = () =>
      view.button("Eye color: Blue")?.querySelector("svg circle");
    assert.ok(sources("Eyes: More open").includes("eyeballs-0-1.png"));
    assert.ok(sources("Eyes: Narrower").includes("eyeballs-0-2.png"));
    assert.ok(sources("Jaw: Square").includes("jaws-0-2.png"));
    assert.ok(sources("Jaw: Tapered").includes("jaws-0-1.png"));
    assert.ok(
      sources("Jaw: Square").some((name) => name.startsWith("body-0-")),
    );
    assert.equal(
      view.button("Jaw: Square").querySelector("svg").getAttribute("viewBox"),
      "164 155 72 54",
    );
    assert.equal(sent.length, 0, "rendering options does not save a preview");
    assert.equal(blue()?.getAttribute("fill"), "#567DA4");
    assert.equal(
      view.button("Eye color: Blue")?.querySelector("svg image"),
      null,
    );
    assert.ok(view.button("Nose: Rounded")?.querySelector("svg image"));
    await view.click("More open");
    await view.click("Blue");
    await view.click("Rounded");
    await view.click("Female");
    assert.ok(outline("Body type: Female"));
    assert.notEqual(outline("Build: Broad"), outline("Build: Petite"));
    await view.tab("Scene");
    assert.ok(outline("Front-facing"));
    assert.notEqual(outline("Front-facing"), outline("At ease"));
    assert.equal(view.element.querySelector('[aria-label="Background"]'), null);
    await view.click("Front-facing");
    await view.tab("Face");
    assert.ok(
      sources("Selected: Eyes: More open").includes("eyeballs-1-1.png"),
    );
    assert.ok(sources("Jaw: Square").includes("jaws-1-2.png"));
    assert.ok(
      sources("Jaw: Square").some((name) => name.includes("nose-rounded")),
    );
    assert.ok(
      sources("Jaw: Square").some((name) => name.startsWith("body-2-")),
    );
    assert.equal(blue()?.getAttribute("fill"), "#567DA4");
    await view.tab("Accessories");
    assert.equal(view.button("Trail sword"), undefined);
    assert.ok(view.button("Round glasses")?.querySelector("svg circle"));
    assert.ok(view.button("Linen scarf")?.querySelector("svg image"));
    await view.click("Amber hoops");
    await view.click("Compass charm");
    session.state.entitlements.push({
      id: "PQ-RANK-E",
      name: "Rank E",
      earned: true,
    });
    await view.render();
    await view.click("Trail sword");
    await view.flush();
    const code = sent.at(-1).avatarCode;
    assert.match(code, /^v9:/);
    const look = decodeAvatar(code);
    assert.deepEqual(look.itemIds, [
      "amber-hoops",
      "compass-charm",
      "nose-rounded",
      "trail-sword",
    ]);
    assert.deepEqual(
      [look.bodyType, look.pose, look.eyeShape, look.eyeColor],
      [1, 2, 1, 5],
    );
    assert.equal(canWear(look, []), false);
    assert.equal(encodeAvatar(look), code);
    const cleared = encodeAvatar({ ...look, itemIds: [] });
    assert.match(cleared, /^v9:.*:$/);
    assert.deepEqual(decodeAvatar(cleared).itemIds, []);
    session.state.profile.avatarCode = code;
  } finally {
    await view.close();
  }

  const restored = await mount(AvatarEditor);
  try {
    await restored.tab("Face");
    assert.ok(restored.button("Selected: Nose: Rounded"));
    assert.ok(restored.button("Selected: Eye color: Blue"));
    await restored.tab("Accessories");
    assert.equal(
      restored.button("Amber hoops")?.getAttribute("aria-checked"),
      "true",
    );
    await restored.click("Remove accessories");
    await restored.flush();
    assert.deepEqual(decodeAvatar(sent.at(-1).avatarCode).itemIds, [
      "nose-rounded",
    ]);
  } finally {
    await restored.close();
  }
});

test("jaw sprites preserve every pixel above the lower jaw", () => {
  const { PNG } = require("pngjs");
  const { readFileSync } = require("node:fs");
  const {
    faceSprite,
    faceEyeSprite,
  } = require("../../src/features/profile/avatar-materials.ts");
  const load = (name) =>
    PNG.sync.read(
      readFileSync(
        new URL(`../../assets/avatar/materials/${name}.png`, import.meta.url),
      ),
    );
  const rows = (sheet, [x, y, w, h]) =>
    Buffer.concat(
      Array.from({ length: h }, (_, row) => {
        const start = ((y + row) * sheet.width + x) * 4;
        return sheet.data.subarray(start, start + w * 4);
      }),
    );
  for (const [pose, sheet] of [
    [0, 0],
    [2, 1],
  ]) {
    const original = load(`faces-${sheet}`);
    for (const jaw of [1, 2]) {
      const variant = load(`jaws-${sheet}-${jaw}`);
      for (const face of [0, 1, 4, 5]) {
        const base = faceSprite(face, pose, 2);
        const changed = faceSprite(face, pose, 2, jaw);
        assert.deepEqual(changed.placement, base.placement);
        const unchangedHeight = Math.floor(
          ((162 - base.placement[1]) * base.region[3]) / base.placement[3],
        );
        assert.deepEqual(
          rows(variant, [...changed.region.slice(0, 3), unchangedHeight]),
          rows(original, [...base.region.slice(0, 3), unchangedHeight]),
        );
        assert.notDeepEqual(
          rows(variant, changed.region),
          rows(original, base.region),
        );
        const eye = faceEyeSprite(face, pose, 2, 1);
        assert.ok(eye.placement[1] + eye.placement[3] < 162);
      }
    }
  }
});

test("all face/pose eye registrations keep transparent glasses within the face", () => {
  const {
    glassesFit,
  } = require("../../src/features/profile/avatar-glasses.tsx");
  const { kitFace } = require("../../src/features/profile/avatar-kit.ts");
  for (const pose of [0, 1, 2])
    for (let face = 0; face < 7; face++) {
      const { left, right, radius } = glassesFit(face, pose);
      const [x, y, w, h] = kitFace(face, pose).placement;
      for (const eye of [left, right]) {
        assert.ok(eye[0] - radius > x);
        assert.ok(eye[0] + radius < x + w);
        assert.ok(eye[1] > y + h * 0.35 && eye[1] < y + h * 0.55);
      }
    }
});

test("scarf lining and rear fold sit behind the body, with the knot in front", async () => {
  reset();
  const view = await mount(AvatarFigure, { code: "v3:2:0:7:0:5:1:0:0:0" });
  try {
    const body = view.element.querySelector('g[id$="-body"]');
    const face = view.element.querySelector('g[id$="-face"]');
    const scarf = [
      ...view.element.querySelectorAll(
        'image[href="accessories-starters.png"]',
      ),
    ];
    assert.equal(scarf.length, 3);
    assert.ok(
      scarf[0].compareDocumentPosition(body) & Node.DOCUMENT_POSITION_FOLLOWING,
    );
    assert.ok(
      scarf[1].compareDocumentPosition(body) & Node.DOCUMENT_POSITION_FOLLOWING,
    );
    assert.ok(
      body.compareDocumentPosition(scarf[2]) & Node.DOCUMENT_POSITION_FOLLOWING,
    );
    assert.ok(
      scarf[2].compareDocumentPosition(face) & Node.DOCUMENT_POSITION_FOLLOWING,
    );
  } finally {
    await view.close();
  }
});

test("gear swaps are atomic, reversible and preserve catalog IDs and room", async () => {
  reset();
  session.state.entitlements[2].earned = true;
  session.state.entitlements.push(
    { id: "PQ-CAT-B02", earned: true },
    { id: "PQ-LEVEL-02", earned: true },
  );
  const initial = {
    ...decodeAvatar("v2:2:1:1:4:1:1:0"),
    extra: 1,
    upperLeft: 1,
    itemIds: ["compass-charm", "nose-slim"],
  };
  session.state.profile.avatarCode = encodeAvatar(initial);
  const view = await mount(AvatarEditor);
  try {
    await view.tab("Accessories");
    assert.equal(
      view.button("Explorer’s satchel").getAttribute("aria-checked"),
      "true",
    );
    await view.click("Everyday toolkit");
    assert.match(
      view.element.textContent,
      /Everyday toolkit replaced Explorer’s satchel/,
    );
    await view.flush();
    assert.deepEqual(decodeAvatar(sent.at(-1).avatarCode), {
      ...initial,
      accessory: 2,
    });
    await view.click("Compare previous look");
    await view.flush();
    assert.equal(sent.length, 1);
    await view.click("Show current look");
    await view.click("Undo");
    assert.equal(
      view.button("Explorer’s satchel").getAttribute("aria-checked"),
      "true",
    );
    await view.click("Redo");
    await view.click("Linen scarf");
    await view.flush();
    assert.deepEqual(decodeAvatar(sent.at(-1).avatarCode), {
      ...initial,
      accessory: 2,
      extra: 2,
    });
  } finally {
    await view.close();
  }
});

test("section shuffles never duplicate glasses or scarves, or lose the chosen nose", () => {
  const base = { ...decodeAvatar("v2:2:1:1:4:0:1:0"), itemIds: ["nose-slim"] };
  for (let i = 0; i < 90; i++) {
    const result = decodeAvatar(
      randomizeAvatarSection(encodeAvatar(base), "All", [], {}, () => i / 90),
    );
    assert.ok(!result.extra || result.extra + 3 !== result.accessory);
    assert.deepEqual(result.itemIds, base.itemIds);
  }
});
test("style tiles use a portrait and shuffling hair leaves the outfit and face alone", async () => {
  reset();
  session.state.profile.avatarCode = "v2:2:1:1:4:0:1:0";
  const view = await mount(AvatarEditor);
  try {
    await view.tab("Hair");
    assert.ok(view.button("Braided").querySelector("svg image"));
    await view.click("Braided");
    await view.click("Shuffle hair");
    await view.flush();
    const actual = decodeAvatar(
      sent.at(-1)?.avatarCode ?? session.state.profile.avatarCode,
    );
    assert.deepEqual([actual.face, actual.skin, actual.outfit], [1, 2, 4]);
  } finally {
    await view.close();
  }
});

test("trouser dye survives a coat and boot change and resets on its own", async () => {
  reset();
  const base = { ...decodeAvatar("v2:2:1:1:4:0:1:0"), itemIds: ["nose-slim"] };
  session.state.profile.avatarCode = encodeAvatar(base);
  const view = await mount(AvatarEditor);
  try {
    await view.tab("Outfit");
    await view.click("Trousers");
    const previewFrame = () =>
      view.element
        .querySelector(
          '[data-testid="creator-preview"] [data-testid="traveler-avatar"] svg',
        )
        .getAttribute("viewBox");
    assert.equal(previewFrame(), "48 334 304 466");
    await view.click("Show full traveler");
    assert.equal(previewFrame(), "0 -20 400 840");
    await view.click("Zoom in on trousers");
    await view.flush();
    assert.equal(sent.length, 0);
    await view.click("Wine trousers");
    await view.click("Boots");
    assert.equal(previewFrame(), "45 490 310 310");
    await view.click("Trail boots");
    await view.click("Looks");
    assert.equal(previewFrame(), "0 -20 400 840");
    await view.click("City jacket");
    await view.click("Trousers");
    await view.click("Pine trousers");
    await view.flush();
    assert.deepEqual(decodeAvatar(sent.at(-1).avatarCode), {
      ...base,
      outfit: 5,
      itemIds: ["nose-slim", "pine-dye", "trail-boots"],
    });
    await view.click("Original trousers");
    await view.flush();
    assert.deepEqual(decodeAvatar(sent.at(-1).avatarCode).itemIds, [
      "nose-slim",
      "trail-boots",
    ]);
  } finally {
    await view.close();
  }
});

test("boots stay on through an outfit change, replace only each other and can follow the outfit again", async () => {
  reset();
  const base = { ...decodeAvatar("v2:2:1:1:4:0:1:0"), itemIds: ["nose-slim"] };
  session.state.profile.avatarCode = encodeAvatar(base);
  const view = await mount(AvatarEditor);
  try {
    await view.tab("Outfit");
    await view.click("Boots");
    await view.click("Trail boots");
    await view.click("Looks");
    await view.click("City jacket");
    await view.flush();
    assert.deepEqual(decodeAvatar(sent.at(-1).avatarCode), {
      ...base,
      outfit: 5,
      itemIds: ["nose-slim", "trail-boots"],
    });
    await view.click("Boots");
    await view.click("Field boots");
    await view.flush();
    assert.deepEqual(decodeAvatar(sent.at(-1).avatarCode).itemIds, [
      "field-boots",
      "nose-slim",
    ]);
    await view.click("Match outfit");
    await view.flush();
    assert.deepEqual(
      decodeAvatar(sent.at(-1).avatarCode).itemIds,
      base.itemIds,
    );
  } finally {
    await view.close();
  }
});

test("restoring trousers after autosave keeps the current boots and face and can be undone", async () => {
  reset();
  const base = { ...decodeAvatar("v2:2:1:1:4:0:1:0"), itemIds: ["indigo-dye", "nose-slim"] };
  session.state.profile.avatarCode = encodeAvatar(base);
  const view = await mount(AvatarEditor);
  try {
    await view.tab("Outfit");
    await view.click("Trousers");
    assert.equal(view.button("Restore starting trousers"), undefined);
    await view.click("Wine trousers");
    await view.click("Boots");
    await view.click("Trail boots");
    await view.flush();
    const edited = sent.at(-1).avatarCode;
    session.state.profile.avatarCode = edited;
    await view.render();
    await view.click("Trousers");
    await view.click("Restore starting trousers");
    await view.flush();
    assert.deepEqual(decodeAvatar(sent.at(-1).avatarCode), {
      ...base, itemIds: ["indigo-dye", "nose-slim", "trail-boots"],
    });
    assert.equal(view.button("Restore starting trousers"), undefined);
    await view.click("Undo");
    assert.ok(view.button("Restore starting trousers"));
    await view.click("Redo");
    assert.equal(view.button("Restore starting trousers"), undefined);
  } finally {
    await view.close();
  }
});

test("face and gear restoration respect separate catalog slots, pose and room", () => {
  const original = encodeAvatar({ ...decodeAvatar("v1:2:0:0:0:0"), itemIds: ["nose-rounded", "amber-hoops"] });
  const now = { ...decodeAvatar("v2:2:1:1:4:0:1:0"), room: 1, pose: 1, itemIds: ["compass-charm", "field-boots", "nose-slim"] };
  const edited = encodeAvatar(now);
  const face = decodeAvatar(restoreAvatarSection(edited, original, "Face"));
  assert.deepEqual(face.itemIds, ["compass-charm", "field-boots", "nose-rounded"]);
  assert.equal(face.room, 1);
  assert.equal(face.pose, 1);
  const gear = decodeAvatar(restoreAvatarSection(edited, original, "Accessories"));
  assert.deepEqual(gear.itemIds, ["amber-hoops", "field-boots", "nose-slim"]);
  assert.equal(gear.face, now.face);
});

test("detail shuffle changes only the focused piece and skips visually identical boots", async () => {
  reset();
  const base = { ...decodeAvatar("v2:2:1:1:0:0:0:0"), itemIds: ["nose-slim"] };
  session.state.profile.avatarCode = encodeAvatar(base);
  const view = await mount(AvatarEditor);
  try {
    await view.tab("Outfit");
    await view.click("Boots");
    assert.equal(view.button("Shuffle outfit"), undefined);
    await view.click("Shuffle boots");
    await view.flush();
    const boots = decodeAvatar(sent.at(-1).avatarCode);
    assert.deepEqual(boots, { ...base, itemIds: ["field-boots", "nose-slim"] });
    await view.click("Trousers");
    await view.click("Shuffle dye");
    await view.flush();
    const dyed = decodeAvatar(sent.at(-1).avatarCode);
    const dye = dyed.itemIds.find((id) => id.endsWith("-dye"));
    assert.ok(dye);
    assert.deepEqual(dyed, { ...boots, itemIds: [...boots.itemIds, dye].sort() });
    await view.click("Undo");
    assert.equal(view.button("Restore starting trousers"), undefined);
  } finally {
    await view.close();
  }
});

test("face locks keep the matched head and skin across body rolls, even after a direct edit", async () => {
  reset();
  const base = { ...decodeAvatar("v2:2:1:1:4:0:1:0"), itemIds: ["field-boots", "nose-slim", "pine-dye"] };
  session.state.profile.avatarCode = encodeAvatar(base);
  const view = await mount(AvatarEditor);
  try {
    await view.click("Randomize options");
    assert.equal(view.button("Randomize options").getAttribute("aria-expanded"), "true");
    assert.equal(view.button("Lock face").getAttribute("aria-checked"), "false");
    await view.click("Lock face");
    await view.click("Lock hair");
    assert.equal(view.button("Lock face").getAttribute("aria-checked"), "true");
    assert.equal(view.button("Lock hair").getAttribute("aria-checked"), "true");
    await view.click("Done");
    await view.flush();
    assert.equal(sent.length, 0);
    await view.click("Teal");
    await view.click("Randomize");
    await view.flush();
    const look = decodeAvatar(sent.at(-1).avatarCode);
    for (const key of [...avatarSectionSlots.Face, "bodyType", "hairStyle"])
      assert.equal(look[key], base[key], key);
    assert.equal(hairNames[look.hairColor], "Teal");
    assert.deepEqual(look.itemIds, base.itemIds);
    await view.click("Randomize options");
    await view.click("Lock body");
    await view.click("Lock outfit");
    await view.click("Lock accessories");
    await view.click("Done");
    assert.ok(view.button("Unlock features"));
    await view.click("Unlock features");
    await view.click("Unlock all");
    assert.equal(view.button("Lock face").getAttribute("aria-checked"), "false");
    await view.click("Done");
    assert.equal(view.button("Randomize options").getAttribute("aria-expanded"), "false");
    assert.ok(view.button("Randomize"));
    assert.equal(sent.length, 1);
  } finally {
    await view.close();
  }
});

test("a body lock refits generated faces and outfit locks cannot retain a revoked reward", () => {
  const base = { ...decodeAvatar("v2:2:1:1:4:0:1:0"), outfit: 3 };
  const { facesForBody } = require("../../src/features/profile/avatar-creator-choices.ts");
  for (const random of [0, 0.12, 0.75, 0.99]) {
    const look = decodeAvatar(randomizeAvatarSection(encodeAvatar(base), "All", [],
      keptTraits(["Body", "Clothing"]), () => random));
    assert.equal(look.bodyType, base.bodyType);
    assert.equal(look.build, base.build);
    assert.ok(facesForBody(base.bodyType).includes(look.face));
    assert.ok(canWear(look, []));
  }
});
