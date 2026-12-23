const { createHash } = require("node:crypto");
const { readFileSync, readdirSync, writeFileSync } = require("node:fs");
const { basename, join } = require("node:path");
const { PNG } = require("pngjs");
const { loadAvatarModules } = require("./avatar-modules.cjs");

const mobile = join(__dirname, "..");
const root = join(mobile, "assets/avatar/items");
const output = join(mobile, "src/features/profile/avatar-item-data.ts");
const rulesOutput = join(mobile, "src/features/profile/avatar-item-rules.json");
const domainOutput = join(
  mobile,
  "../../src/PocketQuests.Domain/Models/Accounts/AvatarItemRules.g.cs",
);
const app = loadAvatarModules((filename) => filename);
const { avatarPoseSlots, avatarAttachmentSides } = app(
  "./src/features/profile/avatar-pose-slots",
);
const { poseTemplates } = app("./src/features/profile/avatar-matched-data");
const { poses, skinTones, outfits } = app("./src/features/profile/avatar-look");
const templates = new Set(poseTemplates.map(({ id }) => id));
const stableId = /^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/;
const isPoint = (v) =>
  Array.isArray(v) && v.length === 2 && v.every(Number.isFinite);
const isRecord = (v) => v && typeof v === "object" && !Array.isArray(v);
const keysAre = (v, keys) =>
  isRecord(v) && Object.keys(v).every((key) => keys.includes(key));

function compile(folder) {
  const id = basename(folder);
  const item = JSON.parse(readFileSync(join(folder, "item.json"), "utf8"));
  const check = (value, message) => {
    if (!value) throw new Error(`${id}: ${message}`);
  };
  check(
    keysAre(item, [
      "id",
      "name",
      "slot",
      "rewardId",
      "material",
      "footwear",
      "trouserDye",
      "art",
      "variants",
    ]),
    "unknown item field",
  );
  check(
    stableId.test(id) && id.length <= 31 && item.id === id,
    "folder and stable ID must match",
  );
  check(typeof item.name === "string" && item.name.trim(), "name is required");
  check(Object.hasOwn(avatarPoseSlots, item.slot), "unknown slot");
  check(
    item.rewardId === null || /^PQ-[A-Z0-9-]+$/.test(item.rewardId),
    "invalid reward ID",
  );
  const rule = {
    id,
    name: item.name,
    slot: item.slot,
    rewardId: item.rewardId,
  };
  if (item.trouserDye !== undefined) {
    check(
      item.slot === "pants" &&
        ["indigo", "pine", "wine"].includes(item.trouserDye) &&
        !item.art &&
        !item.variants &&
        !item.material &&
        item.footwear === undefined,
      "invalid trouser dye",
    );
    return {
      rule,
      source: `  { ...${JSON.stringify(rule)}, trouserDye: ${JSON.stringify(item.trouserDye)}, variants: [] },`,
    };
  }
  if (item.footwear !== undefined) {
    check(
      item.slot === "shoes" &&
        [0, 4].includes(item.footwear) &&
        outfits[item.footwear].rewardId === null &&
        !item.art &&
        !item.variants &&
        !item.material,
      "footwear requires a registered starter kit",
    );
    return {
      rule,
      source: `  { ...${JSON.stringify(rule)}, footwear: ${item.footwear}, variants: [] },`,
    };
  }
  if (item.material !== undefined) {
    check(
      item.slot === "nose" &&
        ["rounded", "slim"].includes(item.material) &&
        !item.art &&
        !item.variants,
      "invalid nose material",
    );
    return {
      rule,
      source: `  { ...${JSON.stringify(rule)}, material: ${JSON.stringify(item.material)}, variants: [] },`,
    };
  }
  const slot = avatarPoseSlots[item.slot];
  check(isRecord(item.art) && Object.keys(item.art).length, "art is required");
  const art = new Map();
  for (const [key, entry] of Object.entries(item.art)) {
    check(
      stableId.test(key) &&
        keysAre(entry, ["file", "sha256", "crop", "size", "shared"]),
      `invalid art ${key}`,
    );
    const { file, sha256, crop, size, shared } = entry;
    check(
      typeof file === "string" && /^[a-z0-9][a-z0-9._-]*\.png$/i.test(file),
      `invalid file for ${key}`,
    );
    check(
      shared === undefined || shared === true,
      "shared must be true when specified",
    );
    const pngBytes = readFileSync(
      join(shared ? join(root, "../item-art") : folder, file),
    );
    check(
      sha256 === createHash("sha256").update(pngBytes).digest("hex"),
      `source hash changed for ${file}`,
    );
    const { width, height, data } = PNG.sync.read(pngBytes);
    check(
      Array.isArray(crop) && crop.length === 4 && crop.every(Number.isInteger),
      `invalid crop for ${key}`,
    );
    const [x, y, w, h] = crop;
    check(
      x >= 0 && y >= 0 && w > 0 && h > 0 && x + w <= width && y + h <= height,
      `crop outside ${file}`,
    );
    check(
      isPoint(size) && size.every((n) => n > 0),
      `invalid rig size for ${key}`,
    );
    let visible = false;
    let clear = false;
    for (let row = y; row < y + h; row++) {
      for (let column = x; column < x + w; column++) {
        const alpha = data[(row * width + column) * 4 + 3];
        visible ||= alpha >= 128;
        clear ||= alpha < 8;
      }
    }
    check(visible, `empty crop for ${key}`);
    if (slot.kind === "attachment" || slot.kind === "wrap") {
      check(clear, `attachment ${key} requires transparent padding`);
    }
    art.set(key, { file, crop, size, width, height, shared });
  }

  function sprite(key, origin) {
    const entry = art.get(key);
    check(entry && isPoint(origin), `unknown art or invalid origin for ${key}`);
    const { file, crop, size, width, height, shared } = entry;
    const source = JSON.stringify(
      `../../../assets/avatar/${shared ? "item-art" : `items/${id}`}/${file}`,
    );
    return `{ atlas: { source: require(${source}), width: ${width}, height: ${height} }, region: ${JSON.stringify(crop)}, placement: ${JSON.stringify([...origin, ...size])} }`;
  }

  check(
    Array.isArray(item.variants) && item.variants.length > 0,
    "at least one variant is required",
  );
  const seen = new Set();
  const variants = item.variants.map((variant) => {
    const { pose, template, attachments, garment, skins } = variant;
    check(
      keysAre(variant, ["pose", "template", "attachments", "garment", "skins"]),
      "unknown variant field",
    );
    check(
      pose === undefined ||
        (Number.isInteger(pose) && pose >= 0 && pose < poses.length),
      "unknown pose",
    );
    check(
      template === undefined || templates.has(template),
      "unknown template",
    );
    check(
      pose === undefined || template === undefined,
      "specify either a pose or a template",
    );
    const selector = template ?? pose ?? "default";
    check(!seen.has(selector), `duplicate variant ${selector}`);
    seen.add(selector);
    const parts = [];
    const part = `{ slot: ${JSON.stringify(item.slot)}, `;
    if (slot.kind === "attachment" || slot.kind === "wrap") {
      check(
        Array.isArray(attachments) &&
          attachments.length &&
          garment === undefined &&
          skins === undefined,
        "attachment variants require attachments",
      );
      for (const attachment of attachments) {
        check(
          keysAre(attachment, ["anchor", "layers"]),
          "invalid attachment fields",
        );
        const { anchor, layers } = attachment;
        check(
          slot.anchors.includes(anchor),
          `invalid ${item.slot} anchor ${anchor}`,
        );
        check(
          Array.isArray(layers) && layers.length,
          "attachment requires layers",
        );
        const layersCode = layers.map((layer) => {
          check(
            keysAre(layer, ["side", "art", "pin", "angle"]),
            "invalid layer fields",
          );
          const { side, art: key, pin, angle } = layer;
          check(
            avatarAttachmentSides.includes(side),
            "unknown attachment layer side",
          );
          check(isPoint(pin), "attachment layer requires a pin");
          check(
            angle === undefined ||
              (Number.isFinite(angle) && Math.abs(angle) <= 180),
            "invalid attachment angle",
          );
          return `{ side: "${side}", pin: ${JSON.stringify(pin)}${angle === undefined ? "" : `, angle: ${angle}`}, sprite: ${sprite(key, [0, 0])} }`;
        });
        parts.push(
          `${part}anchor: ${JSON.stringify(anchor)}, layers: [${layersCode.join(", ")}] }`,
        );
      }
    } else if (slot.kind === "garment") {
      check(
        template &&
          keysAre(garment, ["art", "origin"]) &&
          attachments === undefined &&
          skins === undefined,
        "garment variants require registered art and a template",
      );
      const fitted = poseTemplates.find(({ id }) => id === template);
      check(
        fitted.garmentSlots.includes(item.slot),
        "template lacks this garment slot",
      );
      parts.push(`${part}sprite: ${sprite(garment.art, garment.origin)} }`);
    } else if (slot.kind === "replacement") {
      check(
        template &&
          Array.isArray(skins) &&
          skins.length === skinTones.length &&
          attachments === undefined &&
          garment === undefined,
        "face variants require a template and a patch for each skin tone",
      );
      const patches = skins.map((skin) => {
        check(keysAre(skin, ["art", "origin"]), "invalid face patch");
        return sprite(skin.art, skin.origin);
      });
      parts.push(`${part}skinSprites: [${patches.join(", ")}] }`);
    } else {
      check(false, `slot ${item.slot} uses the base material system`);
    }
    const selection =
      pose === undefined
        ? template === undefined
          ? ""
          : `template: ${JSON.stringify(template)}, `
        : `pose: ${pose}, `;
    return `    { ${selection}parts: [\n      ${parts.join(",\n      ")}\n    ] },`;
  });
  return {
    rule,
    source: `  { ...${JSON.stringify(rule)},\n    variants: [\n${variants.join("\n")}\n    ],\n  },`,
  };
}

const folders = readdirSync(root, { withFileTypes: true })
  .filter((entry) => entry.isDirectory())
  .map((entry) => entry.name)
  .sort();
const entries = folders.map((folder) => compile(join(root, folder)));
const rules = entries.map(({ rule }) => rule);
const generated = `// Generated by scripts/compile-avatar-items.cjs.\nimport type { AvatarItem } from "./avatar-item-catalog";\n\nexport const avatarItems: readonly AvatarItem[] = [\n${entries.map(({ source }) => source).join("\n")}\n];\n`;
const domainRules = rules
  .map(
    ({ id, slot, rewardId }) =>
      `        [${JSON.stringify(id)}] = (${JSON.stringify(slot)}, ${JSON.stringify(rewardId)}),`,
  )
  .join("\n");
const domain = `// Generated by apps/mobile/scripts/compile-avatar-items.cjs.\n#nullable enable\n\nnamespace PocketQuests.Domain.Models.Accounts;\n\ninternal static class AvatarItemRules\n{\n    internal static readonly IReadOnlyDictionary<string, (string Slot, string? RewardId)> Items = new Dictionary<string, (string, string?)>(StringComparer.Ordinal)\n    {\n${domainRules}\n    };\n}\n`;
for (const [filename, content] of [
  [output, generated],
  [rulesOutput, JSON.stringify(rules, null, 2) + "\n"],
  [domainOutput, domain],
]) {
  if (process.argv.includes("--check")) {
    if (readFileSync(filename, "utf8").replaceAll("\r\n", "\n") !== content)
      throw new Error(
        `${basename(filename)} is out of date. Run npm run avatar:items.`,
      );
  } else {
    writeFileSync(filename, content);
  }
}
console.log(`${entries.length} avatar item manifest(s) verified.`);
