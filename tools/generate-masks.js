import { writeMasks } from "./masks.js"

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

const masks = LAYERS.map(layer => buildMask(layer.width, layer.seed))

await writeMasks(masks)
