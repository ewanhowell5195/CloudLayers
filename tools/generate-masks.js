import fs from "node:fs"
import path from "node:path"
import { fileURLToPath } from "node:url"

const OUT = path.join(path.dirname(fileURLToPath(import.meta.url)), "../assets/minecraft/shaders/include/cloud_layers.glsl")

const HEIGHT = 256
const DENSITY = 0.276
const OCTAVES = [[8, 1], [4, 0.4], [2, 0.15]]

const LAYERS = [
  { width: 48, seed: 1 },
  { width: 36, seed: 2 }
]

const ROW_WORDS = Math.ceil(Math.max(...LAYERS.map(layer => layer.width)) / 32)

function random(seed) {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

const smooth = t => t * t * (3 - 2 * t)
const grid = (width, height, fill) => Array.from({ length: height }, () => Array.from({ length: width }, fill))

function latticeNoise(width, height, nx, nz, rnd) {
  const lat = grid(nx, nz, rnd)
  const out = grid(width, height, () => 0)
  for (let z = 0; z < height; z++) {
    const v = (z + 0.5) / height * nz
    const z0 = Math.floor(v)
    const fz = smooth(v - z0)
    const z1 = (z0 + 1) % nz
    for (let x = 0; x < width; x++) {
      const u = (x + 0.5) / width * nx
      const x0 = Math.floor(u)
      const fx = smooth(u - x0)
      const x1 = (x0 + 1) % nx
      const a = lat[z0][x0] + (lat[z0][x1] - lat[z0][x0]) * fx
      const b = lat[z1][x0] + (lat[z1][x1] - lat[z1][x0]) * fx
      out[z][x] = a + (b - a) * fz
    }
  }
  return out
}

function buildMask(width, seed) {
  const rnd = random(seed)
  const field = grid(width, HEIGHT, () => 0)
  for (const [spacing, weight] of OCTAVES) {
    const n = latticeNoise(width, HEIGHT, Math.max(2, Math.round(width / spacing)), Math.round(HEIGHT / spacing), rnd)
    for (let z = 0; z < HEIGHT; z++) {
      for (let x = 0; x < width; x++) field[z][x] += n[z][x] * weight
    }
  }
  const flat = field.flat().sort((a, b) => a - b)
  const threshold = flat[Math.floor(flat.length * (1 - DENSITY))]
  return field.map(row => row.map(v => v >= threshold))
}

function packRows(mask) {
  return mask.flatMap(row => {
    const words = new Array(ROW_WORDS).fill(0)
    row.forEach((on, x) => {
      if (on) words[x >> 5] |= 1 << (31 - (x & 31))
    })
    return words.map(w => w >>> 0)
  })
}

function formatWords(words) {
  const lines = []
  for (let i = 0; i < words.length; i += 8) {
    lines.push("    " + words.slice(i, i + 8).map(w => "0x" + w.toString(16).padStart(8, "0") + "u").join(", "))
  }
  return lines.join(",\n")
}

const masks = LAYERS.map(layer => buildMask(layer.width, layer.seed))

const maskArrays = masks.map((mask, i) => {
  const words = packRows(mask)
  return `const uint CLOUD_MASK_${i}[${words.length}] = uint[](\n${formatWords(words)}\n);\n`
})
const maskBranches = LAYERS.slice(0, -1).map((layer, i) => `    if (layer == ${i}) return CLOUD_MASK_${i}[i];\n`)

await fs.promises.writeFile(OUT, `#ifndef CLOUD_LAYERS_GLSL
#define CLOUD_LAYERS_GLSL

const int LAYER_COUNT = ${LAYERS.length};
const int LAYER_WIDTH[LAYER_COUNT] = int[](${LAYERS.map(layer => layer.width).join(", ")});
const int MASK_HEIGHT = ${HEIGHT};
const int ROW_WORDS = ${ROW_WORDS};

${maskArrays.join("\n")}
uint mask_word(int layer, int i) {
${maskBranches.join("")}    return CLOUD_MASK_${LAYERS.length - 1}[i];
}

bool cloud_cell(int layer, int x, int z) {
    int mx = int(mod(float(x), float(LAYER_WIDTH[layer])));
    int i = (z & (MASK_HEIGHT - 1)) * ROW_WORDS + (mx >> 5);
    return ((mask_word(layer, i) >> uint(31 - (mx & 31))) & 1u) != 0u;
}

#endif
`)

for (const [i, layer] of LAYERS.entries()) {
  const on = masks[i].flat().filter(Boolean).length
  console.log(`layer ${i}: ${layer.width}x${HEIGHT}, ${layer.width * 12} blocks per repeat, density ${(on / (layer.width * HEIGHT)).toFixed(3)}`)
}
