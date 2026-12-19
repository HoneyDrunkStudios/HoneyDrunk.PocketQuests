import "./artwork-fixture.mjs";
import test from "node:test";
import assert from "node:assert/strict";
import Module, { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const { JSDOM } = require("jsdom");
const dom = new JSDOM("<!doctype html><html><body></body></html>");
global.window = dom.window;
global.document = dom.window.document;
global.ShadowRoot = dom.window.ShadowRoot;
global.HTMLElement = dom.window.HTMLElement;
global.IS_REACT_ACT_ENVIRONMENT = true;
const React = require("react"),
  { act } = React;
const { createRoot } = require("react-dom/client");
const nativeWeb = require("react-native-web");
const ts = require("typescript");
let session, sent, navigation, params, canGoBack;
const load = Module._load;
Module._load = function (name, ...rest) {
  if (name === "react-native") return nativeWeb;
  if (name.endsWith("/session"))
    return {
      useSession: () => session,
      useSessionActions: () => session,
      useSessionStatus: () => session,
      useAccountSnapshot: () => session,
    };
  if (name.endsWith("/session-page"))
    return {
      Page: ({ children }) => React.createElement("main", null, children),
    };
  if (name === "expo-crypto") return { randomUUID: () => "new-series" };
  if (name.endsWith("/profile-editor"))
    return {
      ProfileEditor: () => React.createElement("span", null, "Onboarding"),
    };
  if (name === "expo-router")
    return {
      useLocalSearchParams: () => params,
      useRouter: () => ({
        push: (href) => navigation.push(href),
        back: () => navigation.push("back"),
        replace: (href) => navigation.push(href),
        canGoBack: () => canGoBack,
      }),
      Link: ({ children }) => React.createElement("a", null, children),
      Redirect: ({ href }) =>
        React.createElement("span", { "data-redirect": href }),
    };
  return load.call(this, name, ...rest);
};
for (const extension of [".ts", ".tsx"])
  require.extensions[extension] = (module, file) =>
    module._compile(
      ts.transpileModule(require("node:fs").readFileSync(file, "utf8"), {
        fileName: file,
        compilerOptions: {
          inlineSourceMap: true,
          inlineSources: true,
          module: ts.ModuleKind.CommonJS,
          jsx: ts.JsxEmit.ReactJSX,
          target: ts.ScriptTarget.ES2022,
        },
      }).outputText,
      file,
    );
const { ThemeProvider } = require("@honeydrunk/ui-native");
const { pocketQuestsTheme } = require("../../src/shared/theme.ts");
const { QuestEditor } = require("../../src/features/quests/quest-editor.tsx");
const {
  SeriesEditor,
} = require("../../src/features/quests/series-editor.tsx");
const {
  AvailableQuestDetails,
} = require("../../src/features/quests/available-quest-details.tsx");
const {
  DefinitionManagement,
} = require("../../src/features/quests/definition-management.tsx");
const QuestScreen = require("../../src/app/quest/[id].tsx").default;
const basic = {
  id: "q",
  title: "Practice",
  criterion: "Finish one practice",
  description: "A deliberate session",
  categoryId: "c01",
  rank: "F",
  effort: "Small",
  baseXp: 10,
  attributes: [{ id: "a01", basisPoints: 10000 }],
  skills: [],
  isCustom: false,
  penaltyPercent: 0,
};
function reset() {
  sent = [];
  navigation = [];
  params = { id: "q" };
  canGoBack = true;
  session = {
    signedIn: true,
    busy: false,
    pending: false,
    offline: true,
    command: async (command) => sent.push(command),
    catalog: {
      quests: [{ ...basic }],
      categories: [
        { id: "c01", name: "Health" },
        { id: "c02", name: "Recreation" },
      ],
      attributes: [{ id: "a01", name: "Strength" }],
      skills: [],
    },
    state: {
      today: "2026-10-18",
      zone: "America/New_York",
      profile: { onboardingComplete: true, interests: ["c02"] },
      definitions: [],
      occurrences: [],
      schedule: { series: [] },
      categories: [
        { id: "c01", level: 1 },
        { id: "c02", level: 1 },
      ],
      skills: [],
    },
  };
}
async function mount(Component, props = {}) {
  const element = document.createElement("div");
  document.body.append(element);
  const root = createRoot(element);
  const view = {
    element,
    async render() {
      // Real account/catalog publications replace their outer snapshot objects.
      if (session.state) session.state = { ...session.state };
      if (session.catalog) session.catalog = { ...session.catalog };
      await act(async () =>
        root.render(
          React.createElement(
            ThemeProvider,
            { theme: pocketQuestsTheme },
            React.createElement(Component, props),
          ),
        ),
      );
    },
    button(name) {
      return [
        ...element.querySelectorAll(
          '[role="button"],button,[role="radio"],[role="checkbox"]',
        ),
      ].find(
        (item) =>
          item.getAttribute("aria-label") === name || item.textContent === name,
      );
    },
    async click(name) {
      const button = view.button(name);
      assert.ok(button, name);
      await act(async () => button.click());
    },
    field(label) {
      return element.querySelector(`[aria-label="${label}"]`);
    },
    async fill(label, value) {
      await act(async () => {
        const field = view.field(label);
        // Multi-line fields render as a textarea.
        Object.getOwnPropertyDescriptor(
          Object.getPrototypeOf(field),
          "value",
        ).set.call(field, value);
        field.dispatchEvent(new dom.window.Event("input", { bubbles: true }));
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

const custom = { ...basic, isCustom: true };
const series = {
  id: "running",
  quest: custom,
  anchor: "2026-10-20",
  cadence: "Weeks",
  interval: 2,
  plannedTime: "07:30",
  version: 4,
  stopped: false,
};

test("a saved custom quest can be edited and saved again without reloading it", async () => {
  reset();
  session.state.definitions = [{ quest: custom, revision: 2, archived: false }];
  const view = await mount(QuestEditor, {
    initial: session.state.definitions[0],
    onClose() {},
  });
  const save = () => view.button("Save custom quest");
  try {
    await view.fill("Quest title", "Practice scales");
    await view.click("Save custom quest");
    assert.equal(sent[0].expectedRevision, 2);
    // The server confirms exactly what was sent as the next revision.
    session.state.definitions = [
      { quest: sent[0].definition, revision: 3, archived: false },
    ];
    await view.render();
    assert.equal(!!view.button("Load saved revision"), false);
    assert.equal(view.field("Quest title").value, "Practice scales");
    await view.fill("Quest title", "Practice scales daily");
    assert.notEqual(save().getAttribute("aria-disabled"), "true");
    await view.click("Save custom quest");
    assert.equal(sent[1].expectedRevision, 3);
    assert.equal(sent[1].definition.title, "Practice scales daily");
    // Another device's different revision still needs an explicit reload.
    session.state.definitions = [
      { quest: { ...custom, title: "Elsewhere" }, revision: 9, archived: false },
    ];
    await view.render();
    assert.ok(view.button("Load saved revision"));
    assert.equal(save().getAttribute("aria-disabled"), "true");
    assert.equal(view.field("Quest title").value, "Practice scales daily");
  } finally {
    await view.close();
  }
});

test("a save that is still waiting, or was turned down, never moves the editor ahead of the server", async () => {
  reset();
  session.state.definitions = [{ quest: custom, revision: 2, archived: false }];
  const view = await mount(QuestEditor, {
    initial: session.state.definitions[0],
    onClose() {},
  });
  const save = () => view.button("Save custom quest");
  try {
    await view.fill("Quest title", "Practice scales");
    await view.click("Save custom quest");
    // The device shows its own unconfirmed copy as the next revision.
    session.state.definitions = [
      {
        quest: sent[0].definition,
        revision: 3,
        archived: false,
        pendingSave: true,
      },
    ];
    await view.render();
    assert.equal(!!view.button("Load saved revision"), false);
    assert.equal(save().getAttribute("aria-disabled"), "true");
    // The server turned it down: the saved quest is still revision 2.
    session.state.definitions = [{ quest: custom, revision: 2, archived: false }];
    await view.render();
    assert.equal(view.field("Quest title").value, "Practice scales");
    assert.notEqual(save().getAttribute("aria-disabled"), "true");
    await view.click("Save custom quest");
    assert.equal(sent[1].expectedRevision, 2);
  } finally {
    await view.close();
  }
  // A new quest whose first save was turned down still saves as new.
  reset();
  const fresh = await mount(QuestEditor, { onClose() {} });
  try {
    await fresh.fill("Quest title", "New quest");
    await fresh.fill("Completion criterion", "Done once");
    await fresh.click("Save custom quest");
    assert.equal(sent[0].expectedRevision, 0);
    session.state.definitions = [
      {
        quest: sent[0].definition,
        revision: 1,
        archived: false,
        pendingSave: true,
      },
    ];
    await fresh.render();
    session.state.definitions = [];
    await fresh.render();
    await fresh.click("Save custom quest");
    assert.equal(sent[1].expectedRevision, 0);
  } finally {
    await fresh.close();
  }
});

test("a repeating plan waits for a readable time", async () => {
  reset();
  const view = await mount(SeriesEditor, { quest: custom, onClose() {} });
  const start = () => view.button("Start recurring deliveries");
  try {
    assert.notEqual(start().getAttribute("aria-disabled"), "true");
    await view.fill("Recurring planned time HH:mm", "9am");
    assert.equal(start().getAttribute("aria-disabled"), "true");
    assert.match(view.element.textContent, /planned time from 00:00 to 23:59/);
    await view.fill("Recurring planned time HH:mm", " 07:30 ");
    await view.click("Start recurring deliveries");
    assert.equal(sent[0].plannedTime, "07:30");
    assert.equal(sent.length, 1);
  } finally {
    await view.close();
  }
});

test("setting recurrence from a quest edits its running plan instead of adding a second one", async () => {
  reset();
  session.state.definitions = [{ quest: custom, revision: 2, archived: false }];
  session.state.schedule.series = [
    { ...series, id: "stopped", stopped: true },
    series,
  ];
  for (const [Component, props] of [
    [AvailableQuestDetails, { quest: custom, initialDate: "", onBack() {} }],
    [DefinitionManagement, { questId: custom.id }],
  ]) {
    sent = [];
    const view = await mount(Component, props);
    try {
      await view.click("Set recurrence: Practice");
      assert.equal(view.field("Recurring planned time HH:mm").value, "07:30");
      await view.click("Save future schedule");
      assert.equal(sent[0].seriesId, "running");
      assert.equal(sent[0].expectedRevision, 4);
      // Once saved, the editor says so and will not write a second version.
      session.state.schedule.series = [
        { ...series, id: "stopped", stopped: true },
        { ...series, version: 5 },
      ];
      await view.render();
      assert.match(view.element.textContent, /Schedule saved/);
      assert.equal(
        view.button("Save future schedule").getAttribute("aria-disabled"),
        "true",
      );
      session.state.schedule.series = [
        { ...series, id: "stopped", stopped: true },
        series,
      ];
    } finally {
      await view.close();
    }
  }
  session.state.schedule.series = [{ ...series, stopped: true }];
  const view = await mount(DefinitionManagement, { questId: custom.id });
  try {
    await view.click("Set recurrence: Practice");
    await view.click("Start recurring deliveries");
    assert.equal(sent.at(-1).seriesId, "new-series");
  } finally {
    await view.close();
  }
});

test("giving up asks first, says what it costs in plain words, and can be cancelled", async () => {
  reset();
  params = { id: "o" };
  const occurrence = (lifecycle) => ({
    occurrence: {
      id: "o",
      quest: basic,
      dueDate: null,
      plannedTime: null,
      parentId: null,
      acceptedAt: "2026-10-03T12:00:00Z",
      lifecycle,
    },
    status: "Active",
    canUndo: false,
    completion: null,
  });
  session.state.penalties = [];
  session.state.occurrences = [occurrence(null)];
  const view = await mount(QuestScreen);
  try {
    assert.doesNotMatch(view.element.textContent, /costs nothing/);
    await view.click("Give up this quest");
    assert.match(view.element.textContent, /earns nothing and costs nothing/);
    await view.click("Keep this quest");
    assert.equal(sent.length, 0);
    await view.click("Give up this quest");
    await view.click("Yes, give up");
    assert.equal(sent[0].occurrenceId, "o");
    assert.equal(sent[0].confirmPenalty, true);
    assert.equal(sent[0].acceptedLoss, undefined);
    sent = [];
    session.state.occurrences = [occurrence({ lockedLoss: 3 })];
    await view.render();
    // The confirmation is still open, now showing the real cost.
    assert.match(view.element.textContent, /takes 3 XP from Health/);
    await view.click("Give up and lose 3 XP");
    assert.equal(sent[0].acceptedLoss, 3);
  } finally {
    await view.close();
  }
});

test("editing a schedule that accepts penalties automatically says saving turns that off", async () => {
  reset();
  const risky = { ...custom, penaltyPercent: 25 };
  const view = await mount(SeriesEditor, {
    quest: risky,
    initial: { ...series, quest: risky, autoAcceptPenalty: true },
    onClose() {},
  });
  try {
    assert.match(view.element.textContent, /turns automatic acceptance off/);
    await view.click(
      "Opt in to automatically accepting 3 XP loss per occurrence",
    );
    assert.doesNotMatch(
      view.element.textContent,
      /turns automatic acceptance off/,
    );
  } finally {
    await view.close();
  }
});
