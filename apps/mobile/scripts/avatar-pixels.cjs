const { readFileSync } = require("node:fs");
const { PNG } = require("pngjs");

// Sample registered atlas pixels in the same rig space as AvatarSprite. Scan
// the original alpha to detect clipped edges a coarse thumbnail would miss.
function createPixelReader() {
  const atlases = new Map();
  const bounds = new Map();
  function atlas(sprite) {
    const { width, height, source } = sprite.atlas;
    const filename = source.uri;
    let png = atlases.get(filename);
    if (!png) png = PNG.sync.read(readFileSync(filename));
    if (png.width !== width || png.height !== height)
      throw new Error(`Wrong atlas dimensions: ${filename}`);
    atlases.delete(filename);
    atlases.set(filename, png);
    if (atlases.size > 32) atlases.delete(atlases.keys().next().value);
    return png;
  }

  function sourceBounds(sprite) {
    const [sx, sy, sw, sh] = sprite.region;
    const key = [sprite.atlas.source.uri, ...sprite.region].join(":");
    if (bounds.has(key)) return bounds.get(key);
    const { width, height, data } = atlas(sprite);
    if (
      sx < 0 ||
      sy < 0 ||
      sw <= 0 ||
      sh <= 0 ||
      sx + sw > width ||
      sy + sh > height
    )
      throw new Error(`Invalid atlas crop: ${key}`);
    let left = sx + sw,
      right = sx,
      top = sy + sh,
      bottom = sy;
    for (let y = Math.ceil(sy); y < sy + sh; y++) {
      for (let x = Math.ceil(sx); x < sx + sw; x++) {
        if (data[(y * width + x) * 4 + 3] < 128) continue;
        left = Math.min(left, x);
        right = Math.max(right, x + 1);
        top = Math.min(top, y);
        bottom = y + 1;
      }
    }
    if (left >= right || top >= bottom) throw new Error(`Empty sprite: ${key}`);
    const result = [left, top, right, bottom];
    bounds.set(key, result);
    return result;
  }

  function sampler(sprite, mask) {
    const { data, width } = atlas(sprite);
    const [sx, sy, sw, sh] = sprite.region;
    const [left, top, w, h] = sprite.placement;
    if (![left, top, w, h].every(Number.isFinite) || w <= 0 || h <= 0)
      throw new Error(`Invalid rig placement: ${sprite.placement}`);
    const [l, t, r, b] = sourceBounds(sprite);
    const insideMask = mask && maskTester(mask);
    const x0 = Math.floor(sx);
    const y0 = Math.floor(sy);
    return {
      bounds: [
        left + ((l - sx) * w) / sw,
        top + ((t - sy) * h) / sh,
        left + ((r - sx) * w) / sw,
        top + ((b - sy) * h) / sh,
      ],
      pixel(x, y) {
        const localX = ((x - left) * sw) / w;
        const localY = ((y - top) * sh) / h;
        if (
          localX < 0 ||
          localX >= sw ||
          localY < 0 ||
          localY >= sh ||
          (insideMask && !insideMask(sx + localX, sy + localY))
        )
          return 0;
        // Round inside the crop before adding its atlas offset. A sample on a
        // texel boundary must not pick a different texel in another palette.
        const px = x0 + Math.floor(sx - x0 + localX);
        const py = y0 + Math.floor(sy - y0 + localY);
        const i = (py * width + px) * 4;
        return (
          ((data[i] << 24) |
            (data[i + 1] << 16) |
            (data[i + 2] << 8) |
            data[i + 3]) >>>
          0
        );
      },
    };
  }
  return { sampler };
}

// Our fitted scarf and hair paths use absolute M/L/H/V/Q/Z. Fail on a new
// command so a renderer change cannot silently invalidate the geometry check.
function maskPolygon(path) {
  const tokens = path.match(/[a-zA-Z]|-?(?:\d*\.\d+|\d+)(?:[eE][+-]?\d+)?/g);
  const points = [];
  let x = 0,
    y = 0,
    i = 0;
  const next = () => {
    const value = Number(tokens[i++]);
    if (!Number.isFinite(value)) throw new Error(`Invalid mask: ${path}`);
    return value;
  };
  while (i < tokens.length) {
    switch (tokens[i++]) {
      case "M":
      case "L":
        x = next();
        y = next();
        break;
      case "H":
        x = next();
        break;
      case "V":
        y = next();
        break;
      case "Q": {
        const cx = next(),
          cy = next(),
          ex = next(),
          ey = next();
        for (let j = 1; j < 12; j++) {
          const t = j / 12,
            u = 1 - t;
          points.push([
            u * u * x + 2 * u * t * cx + t * t * ex,
            u * u * y + 2 * u * t * cy + t * t * ey,
          ]);
        }
        x = ex;
        y = ey;
        break;
      }
      case "Z":
        if (i !== tokens.length)
          throw new Error(`Unexpected mask subpath: ${path}`);
        return points;
      default:
        throw new Error(`Unsupported mask: ${path}`);
    }
    points.push([x, y]);
  }
  throw new Error(`Unclosed mask: ${path}`);
}

const opaque = (rgba) => (rgba & 255) >= 128;
const channels = (rgba) => [
  rgba >>> 24,
  (rgba >>> 16) & 255,
  (rgba >>> 8) & 255,
];
const luminance = (rgba) => {
  const [r, g, b] = channels(rgba);
  return (299 * r + 587 * g + 114 * b) / 1000;
};

function maskTester(path) {
  const points = maskPolygon(path);
  const scanlines = new Map();
  return (x, y) => {
    let edges = scanlines.get(y);
    if (!edges) {
      edges = [];
      for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
        const [ax, ay] = points[i],
          [bx, by] = points[j];
        if (ay > y !== by > y)
          edges.push(((bx - ax) * (y - ay)) / (by - ay) + ax);
      }
      edges.sort((a, b) => a - b);
      scanlines.set(y, edges);
    }
    for (let i = 0; i < edges.length; i += 2) {
      if (x >= edges[i] && x < edges[i + 1]) return true;
    }
    return false;
  };
}

module.exports = { createPixelReader, opaque, channels, luminance, maskTester };
