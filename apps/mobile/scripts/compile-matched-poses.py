"""Compile registered pose templates from traced, unchanged source masters."""

import hashlib
import importlib.util
import json
import re

import numpy as np
from PIL import Image, ImageDraw

from avatar_eye_material import paint_eyeballs
from avatar_nose_material import nose_image

spec = importlib.util.spec_from_file_location(
    "materials", __file__.replace("compile-matched-poses.py", "compile-avatar-materials.py")
)
mat = importlib.util.module_from_spec(spec)
spec.loader.exec_module(mat)

# All templates use the same rig coordinates. Extra margin admits jaw edits
# and retains the full width of the arms and feet.
FRAME = (0, 80, 400, 720)
DENSITY = 1.6


def palette(name):
    source = (mat.DATA.parent / "avatar-look.ts").read_text(encoding="utf8")
    block = re.search(rf"export const {name} = (\[[^\]]+\]);", source)[1]
    return re.findall(r"#[a-fA-F0-9]{6}", block)


def interpolate(value, first, second):
    """Linear between landmarks, with extrapolation for transparent padding."""
    result = np.interp(value, first, second)
    low = second[0] + (value - first[0]) * (second[1] - second[0]) / (first[1] - first[0])
    high = second[-1] + (value - first[-1]) * (second[-1] - second[-2]) / (first[-1] - first[-2])
    return np.where(value < first[0], low, np.where(value > first[-1], high, result))


def cropped(image):
    left, top, right, bottom = image.getchannel("A").getbbox()
    x, y, _, _ = FRAME
    return image.crop((left, top, right, bottom)), [
        x + left / DENSITY, y + top / DENSITY,
        (right - left) / DENSITY, (bottom - top) / DENSITY,
    ]


def masked(data, mask):
    result = data.copy()
    result[~mask] = 0
    return mat.sprite(result)


def frames(name, parts):
    sheet, rects = mat.atlas(name, parts)
    # Each slot refers to an ordinary registered sprite, usable by the same
    # renderer as the existing catalog.
    return "[" + ",".join(
        "{atlas:" + sheet + "," + json.dumps(rect)[1:-1] + "}" for rect in rects
    ) + "]"


def compile_template(path, skins, irises):
    data = json.loads(path.read_text(encoding="utf8"))
    source = data["source"]
    source_path = path.parent / source["file"]
    assert hashlib.sha256(source_path.read_bytes()).hexdigest() == source["sha256"], source_path
    art = Image.open(source_path).convert("RGBA")
    assert list(art.size) == source["dimensions"], source_path
    alpha = mat.pixels(art.getchannel("A"))
    # Ignore the generator's faint background haze in derived assets only.
    art.putalpha(mat.sprite(alpha * mat.ease((alpha - 40) / 35)))
    source_y, rig_y = zip(*source["verticalAnchors"])
    x, y, w, h = FRAME
    sw, sh = round(w * DENSITY), round(h * DENSITY)
    xx, yy = np.meshgrid(np.arange(sw), np.arange(sh))
    wx, wy = x + (xx + 0.5) / DENSITY, y + (yy + 0.5) / DENSITY
    sx = (wx - 200) / source["scaleX"] + source["centerX"]
    sy = interpolate(wy, rig_y, source_y)
    registered = mat.pixels(mat.sample_warp(art, xx, yy, sx, sy))
    registered[(sx < 0) | (sx >= art.width) | (sy < 0) | (sy >= art.height)] = 0
    anchors = {
        name: [round(200 + (ax - source["centerX"]) * source["scaleX"], 4),
               round(float(interpolate(ay, source_y, rig_y)), 4)]
        for name, (ax, ay) in data["anchors"].items()
    }

    # Exactly one owner per pixel. The default shirt gets the unmarked cloth;
    # traced skin and uppermost garments take ownership last.
    garments = sorted(data["garments"], key=lambda part: part["order"])
    labels = Image.new("L", art.size)
    draw = ImageDraw.Draw(labels)
    fallback, = [i for i, part in enumerate(garments, 1) if not part["regions"]]
    draw.rectangle((0, 0, art.width, art.height), fill=fallback)
    for index, garment in enumerate(garments, 1):
        for polygon in garment["regions"]:
            draw.polygon([tuple(p) for p in polygon], fill=index)
    for index, polygon in enumerate(data["skinRegions"], len(garments) + 1):
        draw.polygon([tuple(p) for p in polygon], fill=index)
    ownership = np.asarray(labels)[
        np.rint(sy).astype(int).clip(0, art.height - 1),
        np.rint(sx).astype(int).clip(0, art.width - 1),
    ]
    head_id = len(garments) + 1
    prefix = f"pose-{data['id'].replace('.', '-')}"
    clothing = frames(prefix + "-wardrobe", [
        cropped(masked(registered, ownership == index))
        for index in range(1, len(garments) + 1)
    ])
    eye_points = [(ex - x) * DENSITY - 0.5 if index % 2 == 0
                  else (ex - y) * DENSITY - 0.5
                  for index, ex in enumerate(anchors["leftEye"] + anchors["rightEye"])]
    trace_scale = np.hypot(eye_points[2] - eye_points[0], eye_points[3] - eye_points[1]) / 102
    face_frame = {
        "region": [0, 0, sw, sh], "placement": FRAME, "eyes": eye_points,
        "traceScale": trace_scale, "eyeTrace": data["eyeTrace"],
        "nose": [(anchors["nose"][0] - x) * DENSITY, (anchors["nose"][1] - y) * DENSITY],
        "skinReference": np.asarray(data["skinReference"]),
    }
    eyes = [mat.sprite(paint_eyeballs(registered, face_frame, 0, 0, color))
            for color in [None, *[mat.rgb(iris) for iris in irises[1:]]]]
    eyes = frames(prefix + "-irises", [
        mat.eye_image(eye, face_frame, shape) for shape in range(3) for eye in eyes
    ])
    underlay = paint_eyeballs(registered, face_frame, 0, 0, None)
    chin_x, chin_y = anchors["chin"]
    taper = mat.ease((wy - chin_y + 30) / 14) * mat.ease((chin_y + 2 - wy) / 10)
    square = mat.square_jaw_fade(chin_y - wy)
    distance = wx - chin_x
    jaw_x = (chin_x - x) * DENSITY - 0.5
    heads, arms, lids = [], [], []
    noses = {"rounded": [], "slim": []}
    for tone in skins:
        skin = mat.pixels(mat.recolor_face(registered, face_frame, tone, underlay))
        head = masked(skin, ownership == head_id)
        arms.append(cropped(masked(skin, ownership > head_id)))
        heads.append(cropped(head))
        for change, jaw_fade in zip(mat.JAW_WIDTH_CHANGE, (taper, square)):
            width = 1 + change * jaw_fade * mat.ease((abs(distance) - 3) / 11)
            source_x = np.where(width == 1, xx, jaw_x + (xx - jaw_x) / width)
            heads.append(cropped(mat.sample_warp(head, xx, yy, source_x, yy)))
        lids.extend(mat.eye_image(head, face_frame, shape) for shape in (1, 2))
        for style, patches in noses.items():
            patches.append(nose_image(head, face_frame, style, mat.sample_warp, mat.ease))
    metadata = {key: data[key] for key in ("id", "version", "match", "neckWidth")}
    metadata["hairWraps"] = data.get("hairWraps", {})
    return (
        "{..." + json.dumps(metadata) + ",anchors:" + json.dumps(anchors)
        + ",garmentSlots:" + json.dumps([part["slot"] for part in garments])
        + ",garments:" + clothing
        + ",arms:" + frames(prefix + "-arms", arms)
        + ",heads:" + frames(prefix + "-anatomy", heads)
        + ",noses:{" + ",".join(style + ":" + frames(prefix + "-nose-" + style, patches)
                              for style, patches in noses.items()) + "}"
        + ",eyelids:" + frames(prefix + "-eyelids", lids) + ",eyes:" + eyes + "}"
    )


def main():
    paths = sorted((mat.MOBILE / "assets/avatar").glob("matched-*/template.json"))
    templates = [compile_template(path, palette("skinTones"), palette("eyeColors")) for path in paths]
    selectors = [tuple(sorted(json.loads(path.read_text(encoding="utf8"))["match"].items()))
                 for path in paths]
    assert len(set(selectors)) == len(selectors), "Duplicate pose selector"
    (mat.DATA.parent / "avatar-matched-data.ts").write_text(
        "// Generated by scripts/compile-matched-poses.py.\n"
        "import type { PoseTemplate } from './avatar-pose-template';\n"
        "export const poseTemplates: readonly PoseTemplate[] = [\n"
        + ",\n".join(templates) + "\n];\n", encoding="utf8",
    )
    print(f"Compiled {len(templates)} registered pose template(s)")


if __name__ == "__main__":
    main()
