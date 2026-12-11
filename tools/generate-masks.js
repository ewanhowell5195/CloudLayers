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

function packRows(mask, width) {
  const words = []
  for (const row of mask) {
    const w = [0, 0]
    for (let x = 0; x < width; x++) {
      if (row[x]) w[x >> 5] |= 1 << (31 - (x & 31))
    }
    words.push(w[0] >>> 0, w[1] >>> 0)
  }
  return words
}

function formatWords(words) {
  const lines = []
  for (let i = 0; i < words.length; i += 8) {
    lines.push("    " + words.slice(i, i + 8).map(w => "0x" + w.toString(16).padStart(8, "0") + "u").join(", "))
  }
  return lines.join(",\n")
}

const masks = LAYERS.map(layer => buildMask(layer.width, layer.seed))

const parts = []
parts.push("#ifndef CLOUD_LAYERS_GLSL")
parts.push("#define CLOUD_LAYERS_GLSL")
parts.push("")
parts.push(`const int LAYER_COUNT = ${LAYERS.length};`)
parts.push(`const int LAYER_WIDTH[LAYER_COUNT] = int[](${LAYERS.map(l => l.width).join(", ")});`)
parts.push("")
masks.forEach((mask, i) => {
  const words = packRows(mask, LAYERS[i].width)
  parts.push(`const uint CLOUD_MASK_${i}[${words.length}] = uint[](`)
  parts.push(formatWords(words))
  parts.push(");")
  parts.push("")
})
parts.push("uint mask_word(int layer, int i) {")
for (let i = 0; i < LAYERS.length - 1; i++) parts.push(`    if (layer == ${i}) return CLOUD_MASK_${i}[i];`)
parts.push(`    return CLOUD_MASK_${LAYERS.length - 1}[i];`)
parts.push("}")
parts.push("")
parts.push("bool cloud_cell(int layer, int x, int z) {")
parts.push("    int w = LAYER_WIDTH[layer];")
parts.push("    int mx = x - w * int(floor(float(x) / float(w)));")
parts.push("    int i = ((z & 255) << 1) | (mx >> 5);")
parts.push("    return ((mask_word(layer, i) >> uint(31 - (mx & 31))) & 1u) != 0u;")
parts.push("}")
parts.push("")
parts.push("#endif")
await fs.promises.writeFile(OUT, parts.join("\n") + "\n")

for (const [i, layer] of LAYERS.entries()) {
  const on = masks[i].flat().filter(Boolean).length
  console.log(`layer ${i}: ${layer.width}x${HEIGHT}, ${layer.width * 12} blocks per repeat, density ${(on / (layer.width * HEIGHT)).toFixed(3)}`)
}
