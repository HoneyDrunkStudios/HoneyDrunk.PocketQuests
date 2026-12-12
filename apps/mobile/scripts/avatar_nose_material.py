"""Local nose material warp, sharing the source paint and skin pigments."""

import numpy as np


def nose_image(image, frame, style, sample_warp, ease):
    sx, sy, sw, sh = frame["region"]
    x, y, width, height = frame["placement"]
    scale_x, scale_y = image.width / sw, image.height / sh
    nx, ny = frame["nose"]
    cx, cy = (nx - sx) * scale_x - 0.5, (ny - sy) * scale_y - 0.5
    scale = frame.get("traceScale", 1)
    rx, up, down = 46 * scale_x * scale, 43 * scale_y * scale, 24 * scale_y * scale
    left, right = max(0, int(cx - rx) - 1), min(image.width, int(cx + rx) + 2)
    top, bottom = max(0, int(cy - up) - 1), min(image.height, int(cy + down) + 2)
    xx, yy = np.meshgrid(np.arange(left, right), np.arange(top, bottom))
    dx, dy = xx - cx, yy - cy
    # Fade before the eye sockets, mouth and cheeks. The original pixels
    # meet the base paint on all four edges of the patch.
    influence = ease((1 - np.abs(dx) / rx) / 0.64)
    influence *= ease((dy + up) / (0.72 * up)) * ease((down - dy) / (0.78 * down))
    breadth, tip = (0.33, 0.18) if style == "rounded" else (-0.29, -0.15)
    patch = sample_warp(image, xx, yy, xx - dx * breadth * influence,
                        yy + down * tip * influence)
    placement = [x + left * width / image.width, y + top * height / image.height,
                 (right - left) * width / image.width, (bottom - top) * height / image.height]
    return patch, placement
