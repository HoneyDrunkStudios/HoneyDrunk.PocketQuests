"""Paint the visible eyeball from a traced aperture, with no skin input.

Coordinates are in original atlas pixels relative to the registered eye
anchors. Each row is left/right: corners (x,y), upper/lower lid curvature,
and iris center and radii. The lid paint remains on the face sprites.
"""

import numpy as np


APERTURES = [
    [  # Angled, reused by At ease and Relaxed.
        [(-28, 1, 23, 6, 11, 6, 1, 0, 10.5, 10), (-27, 10, 29, -2, 12, 7, 0, 1, 10.5, 11)],
        [(-28, 2, 26, 5, 10, 6, 3, 0, 10.5, 10), (-28, 8, 30, -1, 11, 6, 1, 0, 11, 10)],
        [(-27, 1, 23, 6, 11, 6, 0, 0, 10, 10), (-28, 10, 29, 0, 12, 6, 1, 1, 10.5, 10)],
        [(-29, 0, 22, 6, 11, 7, 0, 0, 10.5, 11), (-27, 11, 29, -2, 12, 7, 0, 1, 11, 11)],
        [(-27, 2, 23, 6, 10, 4, 3, 0, 10, 8), (-26, 10, 29, 0, 11, 4, 0, 1, 9.5, 8.5)],
        [(-28, 0, 23, 6, 11, 6, 0, 0, 10, 10), (-28, 10, 28, -3, 13, 7, 0, 1, 10.5, 11)],
        [(-28, 1, 23, 6, 11, 6, 1, 0, 10, 10), (-27, 10, 29, -1, 12, 6, 0, 1, 10.5, 10)],
    ],
    [  # Front-facing.
        [(-27, 1, 23, 8, 13, 7, 1, 0, 11, 11), (-24, 9, 28, 1, 13, 6, 0, 0, 11, 11)],
        [(-27, 2, 26, 8, 12, 6, 1, 0, 10.5, 11), (-26, 9, 28, 1, 12, 6, 0, 0, 10.5, 11)],
        [(-27, 1, 24, 8, 13, 7, 1, 0, 11, 12), (-25, 9, 28, 0, 13, 7, -1, 0, 11, 12)],
        [(-28, 1, 23, 9, 14, 7, 1, 0, 11, 12), (-25, 10, 29, 0, 14, 7, 0, 0, 11, 12)],
        [(-28, 0, 22, 8, 11, 4, 2, 0, 10, 8), (-24, 8, 28, 0, 11, 4, 0, 0, 10, 8)],
        [(-28, 1, 24, 10, 14, 7, 1, 1, 11, 12), (-25, 10, 28, 0, 14, 8, 0, 0, 11, 12)],
        [(-28, 1, 25, 8, 13, 6, 1, 0, 11, 11), (-25, 8, 28, 0, 13, 6, -1, 0, 11, 11)],
    ],
]


def smooth(x):
    t = np.clip(x, 0, 1)
    return t * t * (3 - 2 * t)


def paint_eyeballs(data, frame, pose, face, color):
    """Build two transparent eyeballs. Palette changes only the iris."""
    result = np.zeros_like(data)
    sx, sy, width, height = frame["region"]
    xx, yy = np.meshgrid(np.arange(sx, sx + width), np.arange(sy, sy + height))
    raw = data[:, :, :3]
    lum = raw @ np.array([0.2126, 0.7152, 0.0722])
    warmth = raw[:, :, 0] - raw[:, :, 2]
    white = np.interp(lum, [0, 40, 85, 130, 180, 255], [26, 71, 130, 187, 228, 251])
    sclera = np.stack([white + 3, white + 1, white - 4], axis=-1)
    traces = frame.get("eyeTrace") or APERTURES[pose][face]
    for ex, ey, trace in zip(frame["eyes"][::2], frame["eyes"][1::2], traces):
        lx, ly, rx, ry, upper, lower, ix, iy, irx, iry = (
            v * frame.get("traceScale", 1) for v in trace
        )
        x, y = xx - ex, yy - ey
        t = np.clip((x - lx) / (rx - lx), 0, 1)
        chord = ly + t * (ry - ly)
        lid = np.sin(np.pi * t)
        inside = np.minimum.reduce([x - lx, rx - x, y - chord + upper * lid, chord + lower * lid - y])
        aperture = smooth((inside + 0.35) / 1.0)
        iris_distance = np.hypot((x - ix) / irx, (y - iy) / iry)
        iris = 1 - smooth((iris_distance - 0.80) / 0.25)
        # Keep skin and tear-duct pixels out of the whites. In the clear
        # sclera the material is opaque, so no pigment shows through.
        neutral = (1 - smooth((warmth - 41) / 21)) * smooth((lum - 40) / 26)
        alpha = smooth((aperture * np.maximum(neutral, iris) - 0.07) / 0.30)
        pigment = raw
        if color is not None:
            lit = np.interp(lum, [0, 19, 43, 80, 123, 190], [0.0, 0.18, 0.53, 1.0, 1.18, 1.25])
            tint = np.minimum(color * lit[:, :, None], 240)
            weight = (smooth((lum - 15) / 22) * (1 - smooth((lum - 135) / 57))
                      * smooth((iris_distance - 0.30) / 0.24))
            pigment = raw + (tint - raw) * weight[:, :, None]
        rgb = sclera + (pigment - sclera) * iris[:, :, None]
        on_eye = alpha > 0
        result[on_eye, :3] = rgb[on_eye]
        result[on_eye, 3] = alpha[on_eye] * smooth((data[on_eye, 3] - 128) / 72) * 255
    return result
