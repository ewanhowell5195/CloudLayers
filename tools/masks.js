import fs from "node:fs"
import path from "node:path"
import { fileURLToPath } from "node:url"

export const GLSL = path.join(path.dirname(fileURLToPath(import.meta.url)), "../assets/minecraft/shaders/include/cloud_layers.glsl")

function formatWords(words) {
  const lines = []
  for (let i = 0; i < words.length; i += 8) {
    lines.push("    " + words.slice(i, i + 8).map(w => "0x" + w.toString(16).padStart(8, "0") + "u").join(", "))
  }
  return lines.join(",\n")
}

export async function writeMasks(masks) {
  const height = masks[0].length
  if (masks.some(mask => mask.length !== height)) throw new Error("every layer must be the same height")
  if ((height & (height - 1)) !== 0) throw new Error(`layer height ${height} is not a power of two, cloud_cell wraps z with a bitmask`)
  const widths = masks.map(mask => mask[0].length)
  const rowWords = Math.ceil(Math.max(...widths) / 32)

  const maskArrays = masks.map((mask, i) => {
    const words = mask.flatMap(row => {
      const out = new Array(rowWords).fill(0)
      row.forEach((on, x) => {
        if (on) out[x >> 5] |= 1 << (31 - (x & 31))
      })
      return out.map(w => w >>> 0)
    })
    return `const uint CLOUD_MASK_${i}[${words.length}] = uint[](\n${formatWords(words)}\n);\n`
  })
  const maskBranches = masks.slice(0, -1).map((mask, i) => `    if (layer == ${i}) return CLOUD_MASK_${i}[i];\n`)

  await fs.promises.writeFile(GLSL, `#ifndef CLOUD_LAYERS_GLSL
#define CLOUD_LAYERS_GLSL

const int LAYER_COUNT = ${masks.length};
const int LAYER_WIDTH[LAYER_COUNT] = int[](${widths.join(", ")});
const int MASK_HEIGHT = ${height};
const int ROW_WORDS = ${rowWords};

${maskArrays.join("\n")}
uint mask_word(int layer, int i) {
${maskBranches.join("")}    return CLOUD_MASK_${masks.length - 1}[i];
}

bool cloud_cell(int layer, int x, int z) {
    int mx = int(mod(float(x), float(LAYER_WIDTH[layer])));
    int i = (z & (MASK_HEIGHT - 1)) * ROW_WORDS + (mx >> 5);
    return ((mask_word(layer, i) >> uint(31 - (mx & 31))) & 1u) != 0u;
}

#endif
`)

  for (const [i, mask] of masks.entries()) {
    const on = mask.flat().filter(Boolean).length
    console.log(`layer ${i}: ${widths[i]}x${height}, ${widths[i] * 12} blocks per repeat, density ${(on / (widths[i] * height)).toFixed(3)}`)
  }
}

export async function readMasks() {
  const glsl = await fs.promises.readFile(GLSL, "utf8")
  const widths = glsl.match(/LAYER_WIDTH\[LAYER_COUNT\] = int\[\]\(([^)]*)\)/)[1].split(",").map(Number)
  const height = Number(glsl.match(/MASK_HEIGHT = (\d+)/)[1])
  const rowWords = Number(glsl.match(/ROW_WORDS = (\d+)/)[1])
  return widths.map((width, i) => {
    const words = glsl.match(new RegExp(`CLOUD_MASK_${i}\\[\\d+\\] = uint\\[\\]\\(([\\s\\S]*?)\\);`))[1].match(/0x[0-9a-f]+/g).map(h => parseInt(h, 16))
    return Array.from({ length: height }, (_, z) => Array.from({ length: width }, (_, x) => ((words[z * rowWords + (x >> 5)] >>> (31 - (x & 31))) & 1) === 1))
  })
}
