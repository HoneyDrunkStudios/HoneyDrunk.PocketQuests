"""Fit the six Trail tunic paintings to the original body silhouettes.

Requires Pillow and NumPy. Source paintings stay intact. Generated atlases and
material coordinates share the same row transform in the app's rig space.
"""
import json
import re
import subprocess
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw

MOBILE = Path(__file__).resolve().parents[1]
ART = MOBILE / "assets/avatar/trail-tunic"
SOURCE = ART / "sources"
DATA = MOBILE / "src/features/profile/trail-tunic-fits.json"
RIG_TOP, RIG_SOLE, RIG_CENTER = 164, 779, 200
TILE_W, TILE_H = 480, 738
TILE_GAP = 2
PIXELS_PER_UNIT = TILE_H / (RIG_SOLE - RIG_TOP)
SAMPLE_Y = np.array([164, 186, 204, 227, 254, 293, 331, 362, 399, 432, 465, 505, 545, 585, 625, 667, 711, 749, 775])
EPSILON = 1e-6
# Male Relaxed only. Move the actual painted collar and exposed neck together
# so the pose does not leave a long diagonal strip of skin under a shared head.
# The shoulder line and everything below it return to the original fit.
RELAXED_MALE_SOURCE_Y = [164, 182, 193, 205, 228, 253, 287, 779]
RELAXED_MALE_FITTED_Y = [164, 181, 188, 196, 215, 245, 287, 779]


def traced_span(polygon, y):
    intersections = [
        a[0] + (b[0] - a[0]) * (y - a[1]) / (b[1] - a[1])
        for a, b in zip(polygon, polygon[1:] + polygon[:1])
        if (a[1] <= y < b[1]) or (b[1] <= y < a[1])
    ]
    return (min(intersections), max(intersections)) if intersections else None


def softstep(t):
    t = np.clip(t, 0, 1)
    return t * t * (3 - 2 * t)


def reference_spans(frame):
    """Read robust cross-section widths and centers from the authored template."""
    image = Image.open(frame["file"]).convert("RGBA")
    sx, sy, sw, sh = frame["region"]
    left, top, width, height = frame["placement"]
    alpha = np.asarray(image.getchannel("A"))[sy:sy+sh, sx:sx+sw]
    spans = []
    for y in SAMPLE_Y:
        row = round((y - top) * sh / height)
        bounds = []
        for j in range(max(0, row - 4), min(sh, row + 5)):
            visible = np.flatnonzero(alpha[j] >= 192)
            if len(visible) > 5:
                bounds.append([visible[0], visible[-1] + 1])
        lo, hi = np.median(bounds, axis=0)
        spans.append((left + lo * width / sw, left + hi * width / sw))
    return np.array(spans)


def polygons_from_approved_fit():
    source = (MOBILE / "src/features/profile/trail-tunic-art.ts").read_text(encoding="utf-8-sig")
    return [list(zip(values[::2], values[1::2]))
            for line in re.findall(r'"(M[0-9 LZ]+)"', source)
            if (values := list(map(int, re.findall(r'\d+', line))))]


def source_geometry(pose, body_type):
    if (pose, body_type) == (0, 1):
        image = Image.open(ART / "at-ease-female-balanced.png").convert("RGBA")
        return image, 298, 1351, 326 + (RIG_CENTER - 100) * 1053 / 615, polygons_from_approved_fit()
    name = f"{pose}-{body_type}"
    image = Image.open(SOURCE / f"master-{name}.png").convert("RGBA")
    alpha = np.asarray(image.getchannel("A"))
    visible_y = np.flatnonzero((alpha[:, 285:760] >= 180).sum(axis=1) >= 6)
    top = 298
    # The source atlas uses the same upper neck cut as the original pose.
    # Match the inspected pose guides at the sole and across the neck.
    polygons = list(MATERIALS[name].values())
    return image, top, int(visible_y[-1] + 1), 512, polygons


def trace_skin_edge(image, polygon):
    """Include warm skin highlights that run just outside the traced arm."""
    mask = Image.new("1", image.size)
    ImageDraw.Draw(mask).polygon([tuple(point) for point in polygon], fill=1)
    rows = np.asarray(mask)
    red, green, blue, alpha = np.asarray(image, dtype=np.int16).transpose(2, 0, 1)
    warm = (alpha > 110) & (red >= 145) & (red - green >= 24) & (green - blue >= 15)
    left, right = [], []
    for y in range(min(p[1] for p in polygon), max(p[1] for p in polygon) + 1):
        inside = np.flatnonzero(rows[y])
        if not len(inside):
            continue
        lo, hi = int(inside[0]), int(inside[-1])
        # A contiguous trace excludes nearby warm belt hardware and seams.
        for _ in range(17):
            if lo <= 1 or not warm[y, lo - 1]:
                break
            lo -= 1
        for _ in range(17):
            if hi >= image.width - 2 or not warm[y, hi + 1]:
                break
            hi += 1
        left.append((lo, y))
        right.append((hi + 1, y))
    # Retain corners without emitting hundreds of almost identical vertices.
    return left[::3] + left[-1:] + right[-1:] + right[::-3]


def fit_art(pose, body_type, build, templates):
    image, top, bottom, center_x, skin = source_geometry(pose, body_type)
    skin = [skin[0], *(trace_skin_edge(image, polygon) for polygon in skin[1:])]
    base = reference_spans(templates[pose][body_type][0])
    target = reference_spans(templates[pose][body_type][build])
    factors = np.clip(np.diff(target, axis=1)[:, 0] / np.diff(base, axis=1)[:, 0], 0.78, 1.44)
    centers = base.mean(axis=1)
    shifts = np.clip(target.mean(axis=1) - centers, -18, 18)
    # Keep the interchangeable head fixed. Morph toward the selected
    # proportions from the upper neck down to the shoulders and boots.
    factors[0] = 1
    shifts[0] = 0
    shifts[1] *= 0.5
    scale = (bottom - top) / (RIG_SOLE - RIG_TOP)
    src = np.asarray(image).astype(np.float32)
    src[:, :, :3] *= src[:, :, 3:] / 255
    output_x = (np.arange(TILE_W) + 0.5) / PIXELS_PER_UNIT
    output_y = RIG_TOP + (np.arange(TILE_H) + 0.5) / PIXELS_PER_UNIT
    relaxed_male = (pose, body_type) == (1, 0)
    source_rig_y = (np.interp(output_y, RELAXED_MALE_FITTED_Y, RELAXED_MALE_SOURCE_Y)
                    if relaxed_male else output_y)
    factor = np.interp(source_rig_y, SAMPLE_Y, factors)[:, None]
    # Taper the broad top cuts under the jaw before opening into the collar.
    # The angled relaxed painting needs clearance at both sides of the chin.
    neck_rows = [164, 173, 182, 195]
    neck_fit = [
        [0.74, 0.78, 0.92, 1.0],
        [0.54, 0.62, 0.82, 1.0],
        [0.60, 0.66, 0.84, 1.0],
    ][pose]
    if pose == 0 and body_type == 1:
        neck_fit = [1.0] * len(neck_rows)
    elif relaxed_male:
        # The runtime jaw fit already hides the upper neck behind the face.
        # Keep more of the painted muscle shape below it instead of pinching twice.
        neck_fit = [0.70, 0.77, 0.91, 1.0]
    factor *= np.interp(source_rig_y, neck_rows, neck_fit)[:, None]
    center = np.interp(source_rig_y, SAMPLE_Y, centers)[:, None]
    shift = np.interp(source_rig_y, SAMPLE_Y, shifts)[:, None]
    def throat_warp(y, c, f, offset):
        if not relaxed_male:
            return None
        fitted_y = np.interp(y, RELAXED_MALE_SOURCE_Y, RELAXED_MALE_FITTED_Y)
        # Only the visible throat and inside cowl move. The outside folds,
        # shoulders, and the apex where the neckline closes stay anchored.
        strength = softstep((fitted_y - 186) / 7) * softstep((220 - fitted_y) / 11)
        if not strength:
            return None
        span = traced_span(skin[0], top + (y - RIG_TOP) * scale)
        if span is None:
            return None
        left, right = [c + (RIG_CENTER + (p - center_x) / scale - c) * f + offset for p in span]
        opening = right - left
        if opening < 3:
            return None
        middle = (left + right) / 2
        seat = RIG_CENTER + np.interp(186, SAMPLE_Y, shifts)
        fitted_middle = middle + strength * np.clip((seat + 4 - middle) * .75, -12, 9)
        fitted_width = opening + strength * np.clip(38 - opening, 0, 13)
        return ([left - 32, left, right, right + 32],
                [left - 32, fitted_middle - fitted_width / 2,
                 fitted_middle + fitted_width / 2, right + 32])

    unwarped_x = np.broadcast_to(output_x, (TILE_H, TILE_W)).copy()
    if relaxed_male:
        for i, y in enumerate(source_rig_y):
            warp = throat_warp(y, center[i, 0], factor[i, 0], shift[i, 0])
            if warp is not None:
                original, fitted = warp
                band = (output_x > fitted[0]) & (output_x < fitted[-1])
                unwarped_x[i, band] = np.interp(output_x[band], fitted, original)
    source_x = (center + (unwarped_x - center - shift) / factor - RIG_CENTER) * scale + center_x - 0.5
    source_y = top + (source_rig_y[:, None] - RIG_TOP) * scale - 0.5
    x0 = np.clip(np.floor(source_x).astype(int), 0, src.shape[1] - 2)
    y0 = np.clip(np.floor(source_y).astype(int), 0, src.shape[0] - 2)
    dx, dy = (source_x - x0)[:, :, None], (source_y - y0)[:, :, None]
    row_top = src[y0, x0] * (1 - dx) + src[y0, x0 + 1] * dx
    row_bottom = src[y0 + 1, x0] * (1 - dx) + src[y0 + 1, x0 + 1] * dx
    pixels = row_top * (1 - dy) + row_bottom * dy
    pixels[:, :, :3] *= 255 / np.maximum(EPSILON, pixels[:, :, 3:])
    pixels[pixels[:, :, 3] < 18] = 0
    sprite = Image.fromarray(np.clip(np.rint(pixels), 0, 255).astype(np.uint8))
    assert sprite.getchannel("A").getextrema()[0] == 0, "Missing alpha"
    left, _, right, sole = sprite.getchannel("A").point(lambda v: 255 if v > 140 else 0).getbbox()
    assert 0 < left < right < TILE_W and sole >= TILE_H - 4, "Clipped pose or sole"

    def transform(point):
        px, py = point
        y = RIG_TOP + (py - top) / scale
        x = RIG_CENTER + (px - center_x) / scale
        c = np.interp(y, SAMPLE_Y, centers)
        width = np.interp(y, SAMPLE_Y, factors) * np.interp(y, neck_rows, neck_fit)
        offset = np.interp(y, SAMPLE_Y, shifts)
        fitted_x = c + (x - c) * width + offset
        warp = throat_warp(y, c, width, offset)
        if warp is not None:
            original, fitted = warp
            if original[0] < fitted_x < original[-1]:
                fitted_x = np.interp(fitted_x, original, fitted)
        fitted_y = (np.interp(y, RELAXED_MALE_SOURCE_Y, RELAXED_MALE_FITTED_Y)
                    if relaxed_male else y)
        return round(fitted_x * PIXELS_PER_UNIT, 2), round((fitted_y - RIG_TOP) * PIXELS_PER_UNIT, 2)

    def contour(polygon, tile_x, tile_y):
        # Insert intermediate points so a long polygon edge follows the warp.
        points = []
        for a, b in zip(polygon, polygon[1:] + polygon[:1]):
            steps = max(1, round(np.linalg.norm(np.subtract(b, a)) / 12))
            for i in range(steps):
                point = [a[d] + (b[d] - a[d]) * i / steps for d in (0, 1)]
                x, y = transform(point)
                points.append(f"{x + tile_x:.2f} {y + tile_y:.2f}")
        return "M" + "L".join(points) + "Z"

    return sprite, lambda x, y: "".join(contour(polygon, x, y) for polygon in skin)


def compile_atlases():
    templates = json.loads(subprocess.check_output(
        ["node", "scripts/trail-tunic-templates.cjs"], cwd=MOBILE, text=True))
    all_fits = []
    for pose, bodies in enumerate(templates):
        fits_by_body = []
        for body_type, builds in enumerate(bodies):
            atlas = Image.new("RGBA", (TILE_W * 2 + TILE_GAP * 3, TILE_H * 2 + TILE_GAP * 3))
            fits = []
            for build in range(len(builds)):
                x = TILE_GAP + (build % 2) * (TILE_W + TILE_GAP)
                y = TILE_GAP + (build // 2) * (TILE_H + TILE_GAP)
                sprite, contour = fit_art(pose, body_type, build, templates)
                atlas.paste(sprite, (x, y))
                fits.append({
                    "region": [x, y, TILE_W, TILE_H],
                    "placement": [0, RIG_TOP, TILE_W / PIXELS_PER_UNIT, RIG_SOLE - RIG_TOP],
                    "skinReference": [193, 130, 94],
                    "skinMask": contour(x, y),
                })
            atlas.save(ART / f"fits-{pose}-{body_type}.png", optimize=True)
            fits_by_body.append(fits)
        all_fits.append(fits_by_body)
    DATA.write_text(json.dumps(all_fits, separators=(",", ":")) + "\n", encoding="utf-8")
    print("Compiled 24 Trail tunic frames from six pose paintings.")


MATERIALS = json.loads((SOURCE / "material-polygons.json").read_text(encoding="utf-8-sig"))
compile_atlases()
