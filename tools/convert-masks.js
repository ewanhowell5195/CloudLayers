import fs from "node:fs"
import path from "node:path"
import { fileURLToPath } from "node:url"
import { PNG } from "pngjs"
import { readMasks, writeMasks } from "./masks.js"

const DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), "layers")
const file = i => path.join(DIR, `layer_${i}.png`)

async function toPng() {
  const masks = await readMasks()
  await fs.promises.mkdir(DIR, { recursive: true })
  for (const [i, mask] of masks.entries()) {
    const png = new PNG({ width: mask[0].length, height: mask.length })
    mask.forEach((row, z) => row.forEach((on, x) => {
      const o = (z * png.width + x) * 4
      png.data[o] = png.data[o + 1] = png.data[o + 2] = 255
      png.data[o + 3] = on ? 255 : 0
    }))
    await fs.promises.writeFile(file(i), PNG.sync.write(png))
    console.log(`wrote ${path.relative(process.cwd(), file(i))}`)
  }
}

async function fromPng() {
  const masks = []
  while (fs.existsSync(file(masks.length))) {
    const png = PNG.sync.read(await fs.promises.readFile(file(masks.length)))
    masks.push(Array.from({ length: png.height }, (_, z) => Array.from({ length: png.width }, (_, x) => png.data[(z * png.width + x) * 4 + 3] >= 128)))
  }
  if (!masks.length) throw new Error(`no layer_0.png in ${DIR}`)
  await writeMasks(masks)
}

const mode = process.argv[2]
if (mode === "to-png") await toPng()
else if (mode === "from-png") await fromPng()
else throw new Error("usage: node convert-masks.js to-png | from-png")
