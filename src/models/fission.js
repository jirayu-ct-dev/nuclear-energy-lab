/**
 * Educational 2D fission cascade. Positions are field pixels; time is animation seconds, not real time.
 * Neutrons fly straight; hitting an intact U-235 splits it into two fragments plus 2-3 neutrons.
 * Fragments carry the fission energy and hand it to surrounding atoms (heat) as they slow down;
 * coolant carries heat away in proportion to how hot the material is.
 * Split nuclei are replaced after a while: real fuel holds vastly more U-235 than the drawn ones.
 * shortcut: one energy unit per fission and relative heat only, upgrade only if the page needs real temperatures.
 */
export const FIELD = { width: 640, height: 400 }
export const STEP = 1 / 120
export const FISSION_ENERGY_J = 200 * 1.602176634e-13
/** Absorption per second at the slider's 100%. */
export const MAX_ABSORB_RATE = 0.6
const NEUTRON_SPEED = 130
const FRAGMENT_SPEED = 70
const FRAGMENT_DRAG = 1.4 // 1/s: share of fragment energy turned into heat
const FRAGMENT_DONE = 0.01 // energy below which a fragment hands over the rest and leaves the picture
export const COOLING_RATE = 0.5 // 1/s: share of stored heat the coolant removes
const REFUEL_SECONDS = 3
const HIT_RADIUS = 13
const MARK_SECONDS = 0.8
const HEAT_SCALE = 30 // stored heat that fills the heat bar

/** @typedef {{ x: number, y: number, splitAt: number | null }} Nucleus */
/** @typedef {{ x: number, y: number, vx: number, vy: number, source?: boolean }} Neutron */
/** @typedef {{ x: number, y: number, dx: number, dy: number, energy: number, light: boolean }} Fragment */
/** @typedef {{ x: number, y: number, age: number, kind: 'absorbed' | 'flash' }} Mark */
/**
 * @typedef {{ time: number, rng: number, pending: number, absorbRate: number, nuclei: Nucleus[], atoms: { x: number, y: number }[],
 *   neutrons: Neutron[], fragments: Fragment[], marks: Mark[], heat: number, cooled: number, fissionTimes: number[],
 *   start: { y: number, ux: number, uy: number },
 *   counts: { fissions: number, emitted: number, absorbed: number, escaped: number } }} Sim
 */

/** mulberry32 on the sim's own seed so every run with the same seed is identical @param {Sim} sim */
const random = (sim) => {
  sim.rng = (sim.rng + 0x6d2b79f5) | 0
  let t = Math.imul(sim.rng ^ (sim.rng >>> 15), 1 | sim.rng)
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296
}

/** @param {number} absorbRate per second @param {number} seed @returns {Sim} */
export const createSim = (absorbRate = 0.12, seed = 7) => {
  /** @type {Sim} */
  const sim = {
    time: 0, rng: seed, pending: 0, absorbRate, nuclei: [], atoms: [], neutrons: [], fragments: [], marks: [],
    heat: 0, cooled: 0, fissionTimes: [], start: { y: 0, ux: 1, uy: 0 },
    counts: { fissions: 0, emitted: 0, absorbed: 0, escaped: 0 },
  }
  const cy = FIELD.height / 2
  for (let row = 0; row < 6; row += 1) {
    for (let col = 0; col < 10; col += 1) {
      sim.nuclei.push({ x: 50 + col * 60 + (random(sim) - 0.5) * 16, y: 38 + row * 65 + (random(sim) - 0.5) * 16, splitAt: null })
    }
  }
  const target = sim.nuclei.reduce((best, n) => (Math.hypot(n.x - 320, n.y - cy) < Math.hypot(best.x - 320, best.y - cy) ? n : best))
  // clear the first neutron's straight path from the left edge to the target
  const len = Math.hypot(target.x, target.y - cy)
  const ux = target.x / len
  const uy = (target.y - cy) / len
  sim.nuclei = sim.nuclei.filter((n) => {
    if (n === target) return true
    const along = n.x * ux + (n.y - cy) * uy
    const off = Math.abs(n.x * uy - (n.y - cy) * ux)
    return along < 0 || along > len || off > 24
  })
  for (let x = 16; x < FIELD.width; x += 32) {
    for (let y = 16; y < FIELD.height; y += 32) {
      if (sim.nuclei.every((n) => Math.hypot(n.x - x, n.y - y) > 18)) sim.atoms.push({ x, y })
    }
  }
  sim.start = { y: cy, ux, uy }
  addNeutron(sim)
  return sim
}

/** Fire one free neutron from the left edge toward the middle. @param {Sim} sim */
export const addNeutron = (sim) => {
  // shortcut: the injected neutron is never absorbed, so the button always starts something; fine while it is a teaching trigger
  sim.neutrons.push({ x: 0, y: sim.start.y, vx: sim.start.ux * NEUTRON_SPEED, vy: sim.start.uy * NEUTRON_SPEED, source: true })
  sim.counts.emitted += 1
}

/** @param {Sim} sim @param {Nucleus} nucleus */
const fission = (sim, nucleus) => {
  nucleus.splitAt = sim.time
  sim.counts.fissions += 1
  sim.fissionTimes.push(sim.time)
  const a = random(sim) * Math.PI * 2
  for (const light of [true, false]) {
    const sign = light ? 1 : -1
    sim.fragments.push({ x: nucleus.x, y: nucleus.y, dx: Math.cos(a) * sign, dy: Math.sin(a) * sign, energy: 0.5, light })
  }
  const released = random(sim) < 0.45 ? 3 : 2 // U-235 averages about 2.4
  const start = random(sim) * Math.PI * 2
  for (let i = 0; i < released; i += 1) {
    const dir = start + (i * Math.PI * 2) / released + (random(sim) - 0.5)
    sim.neutrons.push({ x: nucleus.x, y: nucleus.y, vx: Math.cos(dir) * NEUTRON_SPEED, vy: Math.sin(dir) * NEUTRON_SPEED })
  }
  sim.counts.emitted += released
  sim.marks.push({ x: nucleus.x, y: nucleus.y, age: 0, kind: 'flash' })
}

/** @param {Sim} sim */
const step = (sim) => {
  const dt = STEP
  sim.time += dt
  for (const u of sim.nuclei) if (u.splitAt !== null && sim.time - u.splitAt >= REFUEL_SECONDS) u.splitAt = null
  const moving = sim.neutrons
  sim.neutrons = [] // survivors and neutrons released this step
  for (const n of moving) {
    n.x += n.vx * dt
    n.y += n.vy * dt
    if (n.x < 0 || n.y < 0 || n.x > FIELD.width || n.y > FIELD.height) {
      sim.counts.escaped += 1
      continue
    }
    if (!n.source && random(sim) < sim.absorbRate * dt) {
      sim.counts.absorbed += 1
      sim.marks.push({ x: n.x, y: n.y, age: 0, kind: 'absorbed' })
      continue
    }
    const hit = sim.nuclei.find((u) => u.splitAt === null && Math.hypot(u.x - n.x, u.y - n.y) < HIT_RADIUS)
    if (hit) {
      fission(sim, hit)
      continue
    }
    sim.neutrons.push(n)
  }
  sim.fragments = sim.fragments.filter((f) => {
    const lost = f.energy < FRAGMENT_DONE ? f.energy : f.energy * (1 - Math.exp(-FRAGMENT_DRAG * dt))
    f.energy -= lost
    sim.heat += lost
    const speed = FRAGMENT_SPEED * Math.sqrt(f.energy / 0.5) * (f.light ? 1.2 : 0.85)
    f.x += f.dx * speed * dt
    f.y += f.dy * speed * dt
    return f.energy > 0
  })
  const removed = sim.heat * (1 - Math.exp(-COOLING_RATE * dt))
  sim.heat -= removed
  sim.cooled += removed
  sim.fissionTimes = sim.fissionTimes.filter((t) => sim.time - t < 4)
  sim.marks = sim.marks.filter((m) => (m.age += dt) < MARK_SECONDS)
}

/** Advance by any amount of time in fixed steps, so frame rate and speed never change the result. @param {Sim} sim @param {number} seconds */
export const advance = (sim, seconds) => {
  sim.pending += seconds
  const steps = Math.floor(sim.pending / STEP + 1e-6)
  sim.pending -= steps * STEP
  for (let i = 0; i < steps; i += 1) step(sim)
  return sim
}

/** Fissions in the last `window` seconds (window + offset up to 4). @param {Sim} sim @param {number} window @param {number} offset */
export const fissionsIn = (sim, window, offset = 0) =>
  sim.fissionTimes.filter((t) => sim.time - t >= offset && sim.time - t < offset + window).length

/** Nothing left to show: no neutron moving, fragments gone and the material has cooled. @param {Sim} sim */
export const isSettled = (sim) => sim.neutrons.length === 0 && sim.fragments.length === 0 && heatFraction(sim) < 0.01

/** Stored heat on the heat bar's 0..1 scale. @param {Sim} sim */
export const heatFraction = (sim) => Math.min(1, sim.heat / HEAT_SCALE)
