const { mkdirSync, readFileSync, writeFileSync } = require("node:fs");
const Module = require("node:module");
const path = require("node:path");
const { createElement } = require("react");
const { renderToStaticMarkup } = require("react-dom/server");
const { loadAvatarModules } = require("./avatar-modules.cjs");

const target = process.argv[2];
const flag = process.argv[3];
const itemId = flag === "--item" ? process.argv[4] : undefined;
const fitReport = flag === "--item" ? undefined : flag;
if (flag === "--item" && !itemId)
  throw new Error("--item requires an avatar item ID");
if (!target)
  throw new Error(
    "Usage: npm run avatar:review -- <output-directory> [fit-report.json | --item <id>]",
  );
const output = path.resolve(target);
const assetRoot = path.resolve(__dirname, "../assets/avatar");
const assets = new Set();
const app = loadAvatarModules((filename) => {
  const relative = path.relative(assetRoot, filename);
  if (relative.startsWith("..") || path.isAbsolute(relative))
    throw new Error(`Unexpected artwork source: ${filename}`);
  assets.add(relative);
  return `art/${relative.split(path.sep).join("/")}`;
});
const load = Module._load;
Module._load = function (name, ...args) {
  if (name === "react-native") return require("react-native-web");
  if (name === "react-native-svg")
    return require("react-native-svg/lib/commonjs/elements.web.js");
  if (name.endsWith("/resolveAssetUri"))
    return { resolveAssetUri: (source) => ({ uri: source.uri }) };
  return load.call(this, name, ...args);
};
const { AvatarFigure } = app("./src/features/profile/avatar-figure.tsx");
const { avatarItems } = app("./src/features/profile/avatar-item-data");
const { avatarItemAnchors, avatarItemFit } = app(
  "./src/features/profile/avatar-item-catalog",
);
const { poseTemplateFor } = app("./src/features/profile/avatar-pose-template");
const reviewItem = itemId && avatarItems.find(({ id }) => id === itemId);
if (itemId && !reviewItem) throw new Error(`Unknown item: ${itemId}`);
const { avatarRig, kitFace } = app("./src/features/profile/avatar-kit.ts");
const { glassesFit } = app("./src/features/profile/avatar-glasses.tsx");
const { fittedNeck } = app("./src/features/profile/avatar-fit.ts");
const { facesForBody } = app(
  "./src/features/profile/avatar-creator-choices.ts",
);
const {
  bodyTypeNames,
  buildNames,
  decodeAvatar,
  encodeAvatar,
  faceNames,
  hairColors,
  hairNames,
  hairStyles,
  jawShapes,
  outfits,
  poses,
  scarfNames,
  skinTones,
  starterAvatar,
} = app("./src/features/profile/avatar-look.ts");
const starter = { ...decodeAvatar(starterAvatar), face: facesForBody(0)[0] };
const bodyForFace = (face) =>
  bodyTypeNames.findIndex((_, body) => facesForBody(body).includes(face));
const pages = [];
const escape = (value) =>
  String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll('"', "&quot;");

function render(options, id, mode) {
  const code = encodeAvatar({ ...starter, ...options });
  return renderToStaticMarkup(
    createElement(AvatarFigure, {
      code,
      itemIds: reviewItem ? [reviewItem.id] : undefined,
      creatorCloseUp: mode !== "full",
      size: mode === "head" ? 148 : mode === "neck" ? 188 : 282,
    }),
    { identifierPrefix: `review-${id}-` },
  );
}

function page(filename, title, rows, mode, columns) {
  const cards = rows
    .map(([label, options], index) => {
      const code = encodeAvatar({ ...starter, ...options });
      return `<figure>${render(options, index, mode)}<figcaption>${escape(label)}<br><code>${escape(code)}</code></figcaption></figure>`;
    })
    .join("\n");
  pages.push({
    filename,
    title,
    count: rows.length,
    content: `<main style="--columns:${columns}">${cards}</main>`,
  });
}

for (const [pose, poseEntry] of reviewItem ? [] : poses.entries()) {
  for (const glasses of [false, true]) {
    const rows = faceNames.flatMap((face, faceIndex) =>
      hairStyles.map((hair, hairStyle) => [
        `${face} / ${hair}`,
        {
          pose,
          face: faceIndex,
          bodyType: bodyForFace(faceIndex),
          hairStyle,
          accessory: glasses ? 4 : 0,
        },
      ]),
    );
    const suffix = glasses ? " with glasses" : "";
    page(
      `heads-${pose}-${Number(glasses)}.html`,
      `${poseEntry.name} faces and hair${suffix}`,
      rows,
      "head",
      8,
    );
  }
  const frames = bodyTypeNames.flatMap((body, bodyType) =>
    buildNames.flatMap((build, buildIndex) =>
      outfits.map((outfit, outfitIndex) => [
        `${body} / ${build} / ${outfit.name}`,
        {
          pose,
          bodyType,
          build: buildIndex,
          outfit: outfitIndex,
          face: bodyType ? 0 : 6,
        },
      ]),
    ),
  );
  page(
    `wardrobe-${pose}.html`,
    `${poseEntry.name} outfit and body fit`,
    frames,
    "full",
    6,
  );
  for (const [skin, color] of skinTones.entries()) {
    page(
      `body-material-${pose}-${skin}.html`,
      `${poseEntry.name} neck and hands / tone ${skin + 1} (${color})`,
      frames.map(([label, options]) => [label, { ...options, skin }]),
      "full",
      6,
    );
  }
  page(
    `scarves-${pose}.html`,
    `${poseEntry.name} scarf and collar fit`,
    frames.map(([label, options]) => [label, { ...options, accessory: 5 }]),
    "neck",
    6,
  );
  page(
    `skin-${pose}.html`,
    `${poseEntry.name} skin materials`,
    faceNames.flatMap((face, faceIndex) =>
      skinTones.map((color, skin) => [
        `${face} / tone ${skin + 1} / ${color}`,
        {
          pose,
          face: faceIndex,
          bodyType: bodyForFace(faceIndex),
          skin,
          hairStyle: 7,
          outfit: 4,
        },
      ]),
    ),
    "neck",
    6,
  );
  page(
    `hair-colors-${pose}.html`,
    `${poseEntry.name} hair materials`,
    hairStyles
      .slice(0, -1)
      .flatMap((style, hairStyle) =>
        hairNames.map((name, hairColor) => [
          `${style} / ${name} / ${hairColors[hairColor]}`,
          { pose, hairStyle, hairColor },
        ]),
      ),
    "head",
    8,
  );
  page(
    `gear-${pose}.html`,
    `${poseEntry.name} gear layers`,
    bodyTypeNames.flatMap((body, bodyType) =>
      buildNames.flatMap((build, buildIndex) =>
        [1, 2, 3].map((accessory) => [
          `${body} / ${build} / ${["", "Satchel", "Toolkit", "Cape"][accessory]}`,
          { pose, bodyType, build: buildIndex, accessory, extra: 2, outfit: 1 },
        ]),
      ),
    ),
    "full",
    6,
  );
}
if (!reviewItem)
  page(
    "scarf-colors.html",
    "Scarf materials",
    scarfNames.map((name, scarfColor) => [
      name,
      { pose: 2, scarfColor, accessory: 5, extra: 1 },
    ]),
    "neck",
    4,
  );
for (const scarf of reviewItem ? [] : [false, true]) {
  page(
    scarf ? "playtest-scarf.html" : "playtest-regressions.html",
    `Playtest regressions: glasses, teal hair and jaw${scarf ? " with scarf" : ""}`,
    poses.flatMap(({ name }, pose) =>
      [0, 1].flatMap((bodyType) =>
        [5, 6].flatMap((hairStyle) =>
          jawShapes.map((jawName, jaw) => [
            `${name} / ${bodyTypeNames[bodyType]} / ${hairStyles[hairStyle]} / ${jawName}`,
            {
              bodyType,
              pose,
              jaw,
              hairStyle,
              build: 3,
              face: bodyType ? 2 : 6,
              accessory: 4,
              extra: scarf ? 2 : 0,
              hairColor: 7,
            },
          ]),
        ),
      ),
    ),
    "neck",
    4,
  );
}

if (reviewItem) {
  const close = [
    "eyebrow",
    "nose",
    "lips",
    "facialHair",
    "earrings",
    "glasses",
    "hair",
    "scarf",
  ].includes(reviewItem.slot);
  for (const [pose, { name }] of poses.entries()) {
    const rows = bodyTypeNames.flatMap((body, bodyType) =>
      buildNames.flatMap((build, buildIndex) =>
        outfits.flatMap((outfit, outfitIndex) =>
          facesForBody(bodyType).flatMap((face) => {
            const look = {
              ...starter,
              pose,
              bodyType,
              build: buildIndex,
              outfit: outfitIndex,
              face,
            };
            const template = poseTemplateFor(look, pose);
            if (
              !avatarItemFit(
                reviewItem,
                look,
                pose,
                avatarItemAnchors(look, pose, template),
                template,
              )
            )
              return [];
            return [
              [
                `${body} / ${build} / ${outfit.name} / ${faceNames[face]}`,
                look,
              ],
            ];
          }),
        ),
      ),
    );
    // A face only affects gear fit when it switches the registered rig.
    const seen = new Set();
    const cases = rows.filter(([, look]) => {
      const template = poseTemplateFor(look, pose);
      const headFit =
        reviewItem.slot === "nose" || reviewItem.slot === "earrings";
      const key =
        template?.id ??
        [look.bodyType, look.build, look.outfit, headFit ? look.face : ""].join(
          ":",
        );
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
    if (cases.length)
      page(
        `${itemId}-${pose}.html`,
        `${reviewItem.name} / ${name}`,
        cases,
        close ? "neck" : "full",
        6,
      );
  }
  if (!pages.length)
    throw new Error(`No compatible templates found for ${itemId}`);
}

let fitLink = "";
if (fitReport) {
  const fit = JSON.parse(readFileSync(fitReport, "utf8"));
  const counts = new Map();
  const shown = new Set();
  const groups = new Map();
  for (const { rule, code, evidence } of fit.issues) {
    counts.set(rule, (counts.get(rule) ?? 0) + 1);
    const look = decodeAvatar(code);
    const key = [
      rule,
      look.pose,
      look.bodyType,
      look.outfit,
      look.hairStyle,
      look.accessory,
    ].join(":");
    const group = groups.get(rule) ?? [];
    if (shown.has(key) || group.length >= 18) continue;
    shown.add(key);
    group.push([
      `${poses[look.pose].name} / ${bodyTypeNames[look.bodyType]} / ${outfits[look.outfit].name} / ${JSON.stringify(evidence)}`,
      look,
    ]);
    groups.set(rule, group);
  }
  for (const [rule, rows] of groups) {
    page(
      `fit-${rule.replaceAll(/[^a-z0-9]+/g, "-")}.html`,
      `${rule} (${counts.get(rule)} findings; ${rows.length} examples)`,
      rows,
      rule.includes("full frame") || rule.startsWith("gear") ? "full" : "neck",
      4,
    );
  }
  mkdirSync(output, { recursive: true });
  writeFileSync(
    path.join(output, "fit-report.json"),
    JSON.stringify(fit, null, 2) + "\n",
  );
  fitLink = `<p><a href="fit-report.json">Complete fit report</a> (${fit.issues.length} findings). The fit sheets show examples; the JSON lists every flagged look.</p>`;
}

function document(title, content) {
  return `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${escape(title)}</title><style>
  body{margin:24px;background:#101c29;color:#f3e6d0;font:16px system-ui}a{color:#c4dbf2}h1{font:32px Georgia,serif}main{display:grid;grid-template-columns:repeat(var(--columns),minmax(156px,1fr));gap:10px}figure{margin:0;padding:8px;background:#1d3342;border-radius:12px;text-align:center;display:grid;justify-items:center;align-content:start}figcaption{margin-top:6px;font-size:13px;overflow-wrap:anywhere;min-width:0}figure svg{display:block}li{margin:8px 0}
  </style><body><h1>${escape(title)}</h1>${content}</body></html>`;
}

function template(pose, bodyType, build) {
  const look = {
    ...starter,
    pose,
    bodyType,
    build,
    hairStyle: 7,
    face: bodyType ? 0 : 1,
  };
  const figure = render(look, pose, "full");
  const svg = figure.match(/<svg[\s\S]*<\/svg>/)[0];
  const [x, y, width, height] = kitFace(look.face, pose).placement;
  const { left, right } = glassesFit(look.face, pose);
  const collar = fittedNeck(look, pose);
  const figureTransform =
    svg.match(/<g\b([^>]*)>/)?.[1].match(/transform="[^"]+"/)?.[0] ?? "";
  const guides = `<g id="registration-guides" ${figureTransform} fill="none" stroke="#64ead1" stroke-width="1.4"><path d="M200 66V779 M65 ${avatarRig.soleY}H335 M132 ${avatarRig.chinY}H268" stroke-dasharray="4 5"/><rect x="${x}" y="${y}" width="${width}" height="${height}"/><path d="M${collar.center - collar.width / 2} ${collar.y}h${collar.width}"/><circle cx="${left[0]}" cy="${left[1]}" r="3"/><circle cx="${right[0]}" cy="${right[1]}" r="3"/></g>`;
  return svg
    .replace(
      "<svg ",
      '<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" ',
    )
    .replace(/width="[^\"]+" height="[^\"]+"/, 'width="400" height="840"')
    .replace("</svg>", `${guides}</svg>`);
}

mkdirSync(output, { recursive: true });
const templateLinks = [];
for (const [pose, entry] of reviewItem ? [] : poses.entries()) {
  for (const [bodyType, body] of bodyTypeNames.entries()) {
    for (const [build, name] of buildNames.entries()) {
      const filename = `template-${pose}-${bodyType}-${build}.svg`;
      writeFileSync(
        path.join(output, filename),
        template(pose, bodyType, build),
      );
      templateLinks.push(
        `<li><a href="${filename}">${escape(entry.name)} / ${body} / ${name}</a></li>`,
      );
    }
  }
}
for (const relative of assets) {
  const destination = path.join(output, "art", relative);
  mkdirSync(path.dirname(destination), { recursive: true });
  writeFileSync(destination, readFileSync(path.join(assetRoot, relative)));
}
for (const item of pages)
  writeFileSync(
    path.join(output, item.filename),
    document(
      item.title,
      `<p><a href="index.html">All review sheets</a></p>${item.content}`,
    ),
  );
const count = pages.reduce((total, item) => total + item.count, 0);
const links = pages
  .map(
    ({ filename, title, count }) =>
      `<li><a href="${filename}">${escape(title)}</a> (${count})</li>`,
  )
  .join("");
writeFileSync(
  path.join(output, "index.html"),
  document(
    "Pocket Quests avatar workshop",
    `<p>${count} rendered cases. Each sheet varies the pieces that meet at the same attachment points.</p>${fitLink}${templateLinks.length ? `<h2>Pose templates</h2><p>Open the matching template for its eye, jaw, collar and floor guides.</p><ul>${templateLinks.join("")}</ul>` : ""}<h2>Review sheets</h2><ul>${links}</ul>`,
  ),
);
console.log(
  `Wrote ${count} production-renderer cases and ${templateLinks.length} pose templates to ${output}`,
);
