"""Bake the registered avatar materials into portable sRGB sprite atlases."""

from functools import lru_cache
import json
from pathlib import Path
import re
import subprocess
import sys

import numpy as np
from PIL import Image, ImageChops, ImageDraw, ImageFilter
from avatar_eye_material import paint_eyeballs

MOBILE = Path(__file__).resolve().parents[1]
OUTPUT = MOBILE / "assets/avatar/materials"
DATA = MOBILE / "src/features/profile/avatar-material-data.ts"
FEATURE_DATA = MOBILE / "src/features/profile/avatar-feature-data.ts"
LUMA = np.array([0.2126, 0.7152, 0.0722], dtype=np.float32)
POINT = re.compile(r"[ML](-?[\d.]+)[ ,]+(-?[\d.]+)")

# A material has its own shadow and light pigments, including the roots.
HAIR_SHADOWS = ["#17141B", "#42291E", "#916335", "#535661", "#532A25", "#101117", "#352534", "#243F3D"]
HAIR_LIGHTS = ["#746369", "#C5926D", "#F0D6A1", "#E9E8E5", "#E19B70", "#62616B", "#AD88A3", "#83ACA0"]


def rgb(hex_color):
    return np.array([int(hex_color[i:i+2], 16) for i in (1, 3, 5)], dtype=np.float32)


@lru_cache(maxsize=None)
def source_image(filename):
    with Image.open(filename) as image:
        return image.convert("RGBA")


def crop(frame):
    x, y, width, height = frame["region"]
    return source_image(frame["atlas"]["source"]["uri"]).crop((x, y, x + width, y + height))


def pixels(image):
    return np.array(image, dtype=np.float32)


def sprite(array):
    return Image.fromarray(np.rint(np.clip(array, 0, 255)).astype(np.uint8))


def blend_ramp(shade, shadow, midtone, highlight):
    position = shade[:, :, None]
    return (
        midtone
        + (midtone - shadow) * np.minimum(0, position)
        + (highlight - midtone) * np.maximum(0, position)
    )


def skin_pigment(colors, reference, tone):
    target = rgb(tone)
    gray = colors @ LUMA
    delta = gray - np.dot(reference, LUMA)
    shade = np.clip(np.where(delta < 0, delta / 110, delta / 100), -1, 1)
    shadow = target * [0.39, 0.39, 0.42]
    highlight = target + (255 - target) * [0.54, 0.47, 0.42]
    # Preserve some painted undertone and local blush, independently of lighting.
    chroma = colors - reference - delta[:, :, None]
    return blend_ramp(shade, shadow, target, highlight) + chroma * 0.29


def face_image(frame, tone, eyeball):
    return recolor_face(pixels(crop(frame)), frame, tone, eyeball)


def recolor_face(data, frame, tone, eyeball):
    data = data.copy()
    colors = data[:, :, :3]
    x, y, width, height = frame["region"]
    xx, yy = np.meshgrid(np.arange(x, x + width), np.arange(y, y + height))
    gray = colors @ LUMA
    influence = ease((gray - 37) / 48)
    # Skin in the orbit must take the same pigment as the cheek. Protect the
    # eye's center, neutral sclera and dark lid detail, not an oval of skin.
    warmth = colors[:, :, 0] - colors[:, :, 2]
    skin_in_orbit = ease((warmth - 11) / 24) * ease((gray - 42) / 52)
    trace = frame.get("traceScale", 1)
    for ex, ey in zip(frame["eyes"][::2], frame["eyes"][1::2]):
        aperture = np.sqrt(((xx - ex) / (27 * trace)) ** 2 + ((yy - ey) / (9 * trace)) ** 2)
        core = np.sqrt(((xx - ex) / (8 * trace)) ** 2 + ((yy - ey) / (6 * trace)) ** 2)
        keep_eye = np.maximum(1 - ease((core - 1) / 0.4),
                              (1 - ease((aperture - 0.8) / 0.45)) * (1 - skin_in_orbit))
        influence *= 1 - keep_eye
    # Preserve the painted eye underneath the translucent edge of its sprite.
    # Otherwise an antialiased sclera blends into the selected skin pigment.
    # Give the registered eyeball a one-source-pixel margin for resampling.
    matte = np.asarray(Image.fromarray(eyeball[:, :, 3].astype(np.uint8)).filter(ImageFilter.MaxFilter(3)))
    influence *= 1 - ease((matte.astype(np.float32) - 22) / 72)
    replacement = skin_pigment(colors, frame["skinReference"], tone)
    data[:, :, :3] = colors + (replacement - colors) * influence[:, :, None]
    return sprite(data)


def hair_image(frame, index, color):
    data = pixels(crop(frame))
    gray = data[:, :, :3] @ LUMA
    opaque = gray[data[:, :, 3] > 220]
    low, middle, high = np.percentile(opaque, [5, 52, 98])
    shade = np.clip(
        np.where(gray < middle, (gray - middle) / max(middle - low, 1),
                 (gray - middle) / max(high - middle, 1)),
        -1,
        1,
    )
    data[:, :, :3] = blend_ramp(shade, rgb(HAIR_SHADOWS[index]), rgb(color), rgb(HAIR_LIGHTS[index]))
    return sprite(data)


def skin_mask(frame):
    x, y, w, h = frame["region"]
    mask = Image.new("1", (w, h))
    for path in frame["skinMask"].split("Z"):
        points = [(float(px) - x, float(py) - y) for px, py in POINT.findall(path)]
        if len(points) < 3:
            continue
        contour = Image.new("1", mask.size)
        ImageDraw.Draw(contour).polygon(points, fill=1)
        mask = ImageChops.logical_xor(mask, contour)
    return np.asarray(mask)


def body_input(frame):
    image = pixels(crop(frame))
    image[:, :, 3] *= skin_mask(frame)
    if frame.get("protectCowl"):
        # Resampling a broad neckline can blend skin and the dark inside
        # fold onto the same contour pixel. Leave the painted lining intact.
        x, y, w, h = frame["placement"]
        rows = y + (np.arange(image.shape[0]) + 0.5) * h / image.shape[0]
        columns = x + (np.arange(image.shape[1]) + 0.5) * w / image.shape[1]
        neck = (rows[:, None] >= 188) & (rows[:, None] <= 224) & (columns[None, :] >= 209)
        red, blue = image[:, :, 0], image[:, :, 2]
        skin_confidence = np.maximum(ease((red - blue - 20) / 15), ease((red - 120) / 22))
        # The overlay atlas is lower density than the outfit. Protect the
        # neighboring antialias sample too, so dye can't spread into the fold.
        skin_confidence = np.asarray(Image.fromarray(
            np.rint(skin_confidence * 255).astype(np.uint8)
        ).filter(ImageFilter.MinFilter(3))) / 255
        image[:, :, 3] *= np.where(neck, skin_confidence, 1)
    rows, columns = np.where(image[:, :, 3] > 0)
    left, right = columns.min(), columns.max() + 1
    top, bottom = rows.min(), rows.max() + 1
    _, _, source_w, source_h = frame["region"]
    x, y, w, h = frame["placement"]
    placement = [x + left * w / source_w, y + top * h / source_h,
                 (right - left) * w / source_w, (bottom - top) * h / source_h]
    return image[top:bottom, left:right], [round(value, 5) for value in placement]


@lru_cache(maxsize=1)
def approved_throat():
    """Sample the continuous neck painting from the approved relaxed study."""
    folder = MOBILE / "assets/avatar/matched-relaxed"
    manifest = json.loads((folder / "template.json").read_text(encoding="utf-8"))
    image = pixels(source_image(str(folder / manifest["source"]["file"])))
    return image[:, :, :3] @ LUMA


def apply_throat_lighting(data, placement, chin_y, reference):
    """Register the painted throat lighting to each interchangeable collar."""
    _, y, _, height = placement
    rows = y + (np.arange(data.shape[0]) + 0.5) * height / data.shape[0]
    study = approved_throat()
    gray = data[:, :, :3] @ LUMA
    for i in np.flatnonzero((rows >= chin_y - 6) & (rows <= chin_y + 33)):
        columns = np.flatnonzero(data[i, :, 3] >= 150)
        if len(columns) < 8:
            continue
        # The concept's neck turns with the head. Its left edge opens into
        # the cowl before the right edge does. This band stays on painted skin.
        y_offset = rows[i] - chin_y
        source_y = int(np.interp(y_offset, [-6, 4, 19, 33], [213, 229, 262, 297]))
        edges = [
            np.interp(source_y, [213, 245, 280, 297], [456, 456, 501, 518]),
            np.interp(source_y, [213, 245, 280, 297], [553, 557, 578, 583]),
        ]
        source_x = np.linspace(*edges, num=len(columns))
        light = np.interp(source_x, np.arange(study.shape[1]), study[source_y])
        strength = 0.84 * ease((y_offset + 6) / 10) * ease((33 - y_offset) / 12)
        delta = light - gray[i, columns] + np.dot(reference, LUMA) - 143
        data[i, columns, :3] += np.clip(delta, -58, 35)[:, None] * strength
    return data


def body_image(data, reference, tone, placement, chin_y, angled, use_study=False):
    colored = data.copy()
    if use_study:
        colored = apply_throat_lighting(colored, placement, chin_y, reference)
    colored[:, :, :3] = skin_pigment(colored[:, :, :3], reference, tone)
    if angled and not use_study:
        # The angled bodies were painted with an exposed throat. Add the
        # missing jaw's cast shadow; the frontal art already has that shadow.
        # Fade into the collar lighting without recoloring clothing or hands.
        y = placement[1] + (np.arange(data.shape[0]) + 0.5) * placement[3] / data.shape[0]
        shadow = ease((y - chin_y + 11) / 11) * ease((chin_y + 33 - y) / 24)
        colored[:, :, :3] *= (1 - 0.125 * shadow[:, None, None])
    colored[colored[:, :, 3] == 0] = 0
    return sprite(colored)


def resize(image, placement, density):
    size = tuple(max(1, round(length * density)) for length in placement[2:])
    return image.resize(size, Image.Resampling.LANCZOS)


def atlas(name, parts):
    # One transparent pixel between crops prevents neighbor sampling.
    width_limit = 1536
    x = y = row_height = used_width = 0
    frames = []
    for image, placement in parts:
        w, h = image.size
        if x + w > width_limit:
            x, y, row_height = 0, y + row_height + 1, 0
        frames.append({"region": [x, y, w, h], "placement": placement})
        used_width = max(used_width, x + w)
        x += w + 1
        row_height = max(row_height, h)
    height = y + row_height
    assert height <= 2048, f"{name}: atlas too tall ({height})"
    result = Image.new("RGBA", (used_width, height))
    for (image, _), frame in zip(parts, frames):
        result.paste(image, tuple(frame["region"][:2]))
    result.save(OUTPUT / f"{name}.png")
    registration = (
        '{source:require("../../../assets/avatar/materials/'
        + f'{name}.png"),width:{used_width},height:{height}'
        + "}"
    )
    return registration, frames


def sample_warp(image, xx, yy, source_x, source_y):
    """Bilinear sampling in premultiplied alpha, retaining unchanged pixels."""
    width, height = image.size
    source_x = np.clip(source_x, 0, width - 1)
    source_y = np.clip(source_y, 0, height - 1)
    x0, y0 = np.floor(source_x).astype(int), np.floor(source_y).astype(int)
    x1, y1 = np.minimum(x0 + 1, width - 1), np.minimum(y0 + 1, height - 1)
    dx, dy = (source_x - x0)[:, :, None], (source_y - y0)[:, :, None]
    data = pixels(image.convert("RGBa"))
    top = data[y0, x0] * (1 - dx) + data[y0, x1] * dx
    bottom = data[y1, x0] * (1 - dx) + data[y1, x1] * dx
    interpolated = np.rint(top * (1 - dy) + bottom * dy).astype(np.uint8)
    result = np.array(Image.fromarray(interpolated, "RGBa").convert("RGBA"))
    fixed = (source_x == xx) & (source_y == yy)
    result[fixed] = np.asarray(image)[yy[fixed], xx[fixed]]
    return Image.fromarray(result)


def ease(value):
    value = np.clip(value, 0, 1)
    return value * value * (3 - 2 * value)


# Tapered and square share one range across both pose pipelines.
JAW_WIDTH_CHANGE = (-0.11, 0.045)


def square_jaw_fade(above_chin):
    # The painted ramus is nearly vertical below the ear. Widening that
    # stretch produces a ledge. Shift the corner down into the taper and
    # return to the original silhouette before reaching the chin pad.
    return ease((23 - above_chin) / 13) * ease((above_chin - 3) / 8)


def jaw_image(image, placement, choice, head_seat, chin_y):
    # Move the sides of the lower face. Keep the upper face and the center
    # of the mouth fixed, and retain the original vertical neck attachment.
    alpha = np.asarray(image.getchannel("A"))
    xx, yy = np.meshgrid(np.arange(image.width), np.arange(image.height))
    ys = placement[1] + (yy[:, :1] + 0.5) * placement[3] / image.height
    # Shape the mandibular angle, then return to the painted chin. Scaling
    # the tip with the cheek makes square jaws balloon and tapered jaws pinch.
    depth = ys - head_seat
    angle = (square_jaw_fade(chin_y - depth) if choice == 2 else
             ease((depth - 157) / 14) * ease((184 - depth) / 12))
    amount = JAW_WIDTH_CHANGE[choice - 1] * angle
    center = np.full((image.height, 1), image.width / 2)
    for row in np.flatnonzero(amount[:, 0]):
        visible = np.flatnonzero(alpha[row] > 180)
        if visible.size:
            center[row] = (visible[0] + visible[-1]) / 2
    distance = xx - center
    strength = ease((np.abs(distance) - 9) / 18)
    source_x = center + distance / (1 + amount * strength)
    source_x[amount[:, 0] == 0] = xx[amount[:, 0] == 0]
    return sample_warp(image, xx, yy, source_x, yy)


def eye_image(image, frame, choice):
    # Work from the same eye anchors as the lenses. Only the aperture and
    # nearby eyelids move; the outer blend reaches zero before the brows.
    sx, sy, sw, sh = frame["region"]
    x, y, w, h = frame["placement"]
    scale_x, scale_y = image.width / sw, image.height / sh
    centers = [
        ((ex - sx) * scale_x - 0.5, (ey - sy) * scale_y - 0.5)
        for ex, ey in zip(frame["eyes"][::2], frame["eyes"][1::2])
    ]
    trace = frame.get("traceScale", 1)
    rx, ry = 37 * trace * scale_x, 19 * trace * scale_y
    left = max(0, int(min(cx - rx for cx, _ in centers)) - 1)
    right = min(image.width, int(max(cx + rx for cx, _ in centers)) + 2)
    top = max(0, int(min(cy - ry for _, cy in centers)) - 1)
    bottom = min(image.height, int(max(cy + ry for _, cy in centers)) + 2)
    xx, yy = np.meshgrid(np.arange(left, right), np.arange(top, bottom))
    source_y = yy.astype(float)
    aperture = {0: 1, 1: 1.39, 2: 0.66}[choice]
    for cx, cy in centers:
        radial = np.sqrt(((xx - cx) / rx) ** 2 + ((yy - cy) / ry) ** 2)
        weight = ease((1 - radial) / 0.52)
        source_y += (yy - cy) * (1 / aperture - 1) * weight
    patch = sample_warp(image, xx, yy, xx, source_y)
    placement = [x + left * w / image.width, y + top * h / image.height,
                 (right - left) * w / image.width, (bottom - top) * h / image.height]
    return patch, placement


def compile_features(inputs):
    lines = ["// Generated by scripts/compile-avatar-materials.py."]
    feature_frames = {}
    for key in ("jaws", "eyes"):
        poses = []
        feature_frames[key] = []
        for pose, sources in enumerate(inputs["faces"]):
            underlays = [paint_eyeballs(pixels(crop(frame)), frame, pose, face, None)
                         for face, frame in enumerate(sources)]
            faces = [
                (resize(face_image(frame, tone, underlay), frame["placement"], 2), frame)
                for tone in inputs["skinTones"] for frame, underlay in zip(sources, underlays)
            ]
            options = []
            feature_frames[key].append([])
            for choice in (1, 2):
                if key == "jaws":
                    parts = [(jaw_image(image, frame["placement"], choice, inputs["headSeat"], inputs["chinY"]), frame["placement"])
                             for image, frame in faces]
                else:
                    parts = [eye_image(image, frame, choice) for image, frame in faces]
                entry, tiles = atlas(f"{key}-{pose}-{choice}", parts)
                options.append(entry)
                feature_frames[key][pose].append(tiles)
            poses.append("[" + ",".join(options) + "]")
        lines.append(f"export const {key} = [" + ",".join(poses) + "] as const;")
    # The same opaque white/pupil pixels are reused on every skin palette.
    # Bake shape and iris pigments on their own transparent atlases.
    registrations = []
    feature_frames["eyeballs"] = []
    for pose, sources in enumerate(inputs["faces"]):
        options = []
        feature_frames["eyeballs"].append([])
        artwork = [
            (resize(sprite(paint_eyeballs(pixels(crop(frame)), frame, pose, face,
                rgb(color) if index else None)), frame["placement"], 2), frame)
            for index, color in enumerate(inputs["eyeColors"]) for face, frame in enumerate(sources)
        ]
        for choice in range(3):
            entry, tiles = atlas(f"eyeballs-{pose}-{choice}",
                [eye_image(image, frame, choice) for image, frame in artwork])
            options.append(entry)
            feature_frames["eyeballs"][pose].append(tiles)
        registrations.append("[" + ",".join(options) + "]")
    lines.append("export const eyeballs = [" + ",".join(registrations) + "] as const;")
    lines.append("export const featureFrames = " + json.dumps(feature_frames, separators=(",", ":")) + " as const;")
    FEATURE_DATA.write_text("\n".join(lines) + "\n", encoding="utf-8")
    print("Baked 168 jaw variants and 168 independent eye patches.")


def compile_materials(inputs):
    OUTPUT.mkdir(exist_ok=True)
    lines = ["// Generated by scripts/compile-avatar-materials.py."]
    frames = {}
    skin = inputs["skinTones"]
    for key in ("faces", "hair", "bodies"):
        registrations = []
        frames[key] = []
        for pose, sources in enumerate(inputs[key]):
            if key == "bodies":
                pieces = [body_input(frame) for frame in sources]
                bank = []
                for tone, color in enumerate(skin):
                    parts = [
                        (resize(body_image(data, frame["skinReference"], color, placement, inputs["chinY"], pose != inputs["frontPose"], frame.get("protectCowl", False)), placement, 0.77), placement)
                        for frame, (data, placement) in zip(sources, pieces)
                    ]
                    entry, tiles = atlas(f"body-{pose}-{tone}", parts)
                    bank.append(entry)
                    if tone == 0:
                        frames[key].append(tiles)
                    else:
                        assert frames[key][pose] == tiles, "Body tone changed registration"
                registrations.append("[" + ",".join(bank) + "]")
                continue
            parts = []
            colors = skin if key == "faces" else inputs["hairColors"]
            density = 2 if key == "faces" else 1.5
            underlays = ([paint_eyeballs(pixels(crop(frame)), frame, pose, face, None)
                          for face, frame in enumerate(sources)] if key == "faces" else [])
            for index, color in enumerate(colors):
                for face, frame in enumerate(sources):
                    image = face_image(frame, color, underlays[face]) if key == "faces" else hair_image(frame, index, color)
                    placement = frame["placement"]
                    parts.append((resize(image, placement, density), placement))
            entry, tiles = atlas(f"{key}-{pose}", parts)
            registrations.append(entry)
            frames[key].append(tiles)
        lines.append(f"export const {key} = [" + ",".join(registrations) + "] as const;")
    lines.append("export const materialFrames = " + json.dumps(frames, separators=(",", ":")) + " as const;")
    DATA.write_text("\n".join(lines) + "\n", encoding="utf-8")
    print("Baked 864 body skin overlays, 84 faces and 112 hairstyle colors.")


if __name__ == "__main__":
    inputs = json.loads(subprocess.check_output(
        ["node", "scripts/avatar-material-inputs.cjs"], cwd=MOBILE, text=True
    ))
    if "--features-only" not in sys.argv:
        compile_materials(inputs)
    compile_features(inputs)
