import { writing } from './ui/writing.mjs'
// Vary tilt, radius, sample count, starting angle and gap independently.
// Success requires all expected loops and no stray ink for positive cases.
let seed = Number(process.env.SEED || 823773)
const rng = () => (seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) / 4294967296
const samples = 800
const misses = {}
for (let n = 0; n < samples; n++) {
  const count = Math.floor(16 + rng() * 25)
  const rx = 25 + rng() * 30,
    ry = 22 + rng() * 32,
    tilt = -0.4 + 0.8 * rng(),
    a = 2 * Math.PI * rng()
  function make(f, noise = 0.024) {
    const x = (1 + noise * (2 * rng() - 1)) * rx * Math.cos(a + Math.PI * 2 * f)
    const y = (1 + noise * (2 * rng() - 1)) * ry * Math.sin(a + Math.PI * 2 * f)
    return [500 + x + tilt * y, 350 + y]
  }
  function arc(start, end, n = count) {
    return Array.from({ length: n + 1 }, (_, i) => make(start + ((end - start) * i) / n))
  }
  const loop = arc(0, 0.93 + rng() * 0.18)
  const split = Math.round(count * (0.35 + 0.3 * rng()))
  const start = rng()
  const span = 0.1 + 0.24 * rng()
  const sample = Array.from({ length: 10 }, (_, i) =>
    make(start + (span * i) / 9).map((p, j) => p + (j ? -1.5 : 2)),
  )
  const other = loop.map(([x, y]) => [x + 300, y + 100])
  for (const [name, lines, expected] of [
    ['ordinary', [loop], 1],
    ['twoArcs', [loop.slice(0, split), loop.slice(split)], 1],
    ['twoArcsReverse', [loop.slice(0, split), loop.slice(split).reverse()], 1],
    ['rim', [loop, sample], 1],
    ['late', [loop, other, sample], 2],
    [
      'cross',
      [
        loop,
        [
          [500, 300],
          [500, 320],
          [500, 340],
          [500, 370],
          [500, 400],
        ],
      ],
      0,
    ],
    ['arc', [arc(0, 0.53 + 0.12 * rng())], 0],
    [
      'letter',
      [
        loop,
        [
          [500 + rx, 350 - ry * 1.1],
          [500 + rx, 350 + ry * 1.15],
        ],
      ],
      0,
    ],
    [
      'box',
      [
        [
          [500 - rx, 350 - ry],
          [500, 350 - ry],
          [500 + rx, 350 - ry],
          [500 + rx, 350],
          [500 + rx, 350 + ry],
          [500, 350 + ry],
          [500 - rx, 350 + ry],
          [500 - rx, 350],
          [500 - rx, 350 - ry],
        ],
      ],
      0,
    ],
  ]) {
    const test = writing({ sketch: true, update() {}, paint() {} })
    for (const [i, l] of lines.entries()) {
      test.start(1, ...l[0], null, i * 760)
      for (const p of l.slice(1)) test.move(1, ...p)
      test.end(1)
    }
    const s = await test.scene(test.capture())
    if (!(name in misses)) misses[name] = 0
    if (s.loops !== expected || (expected && s.ink.length)) misses[name]++
  }
}
console.log({ samples, misses })
