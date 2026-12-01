/**
 * The life of one neutron in a PWR fuel lattice, for a step-by-step scene.
 * Fate shares come from the DOE Fundamentals Handbook (DOE-HDBK-1019/2-93, Module 3, page NP-03-13) worked example:
 * 10,000 neutrons start a generation; fast fission of U-238 adds 310 (ε = 1.031), then
 * Lf = 0.889, p = 0.803, Lt = 0.905, f = 0.751, η = 2.012.
 * The fuel absorptions (5,002) are split into fission / no fission with η/ν, taking ν = 2.43 for U-235.
 * Geometry, path and collision count are illustrative, not to scale.
 */

const NU = 2.43
const FUEL_ABSORBED = 5002
const FISSIONS = Math.round((FUEL_ABSORBED * 2.012) / NU)

/** @typedef {'fast-leak' | 'resonance' | 'thermal-leak' | 'non-fuel' | 'fuel-capture' | 'fission'} FateId */
/** Per 10,310 neutrons (10,000 + 310 from fast fission) in the DOE example. */
export const FATES = /** @type {const} */ ([
  { id: 'fission', count: FISSIONS, title: 'U-235 จับแล้วเกิดฟิชชัน', short: 'ฟิชชัน' },
  { id: 'resonance', count: 9166 - 7360, title: 'U-238 จับไว้ระหว่างกำลังช้าลง', short: 'U-238 จับ (ระหว่างชะลอ)' },
  { id: 'non-fuel', count: 6661 - 5002, title: 'ถูกจับในสิ่งที่ไม่ใช่เชื้อเพลิง (แท่งควบคุม โบรอน น้ำ โครงสร้าง)', short: 'แท่งควบคุม/น้ำ จับ' },
  { id: 'fast-leak', count: 10310 - 9166, title: 'หลุดออกนอกแกนขณะยังเร็ว', short: 'หลุดออก (เร็ว)' },
  { id: 'fuel-capture', count: FUEL_ABSORBED - FISSIONS, title: 'ถูกจับในเชื้อเพลิงแต่ไม่แตก (ส่วนใหญ่ U-238)', short: 'จับในเชื้อเพลิง ไม่แตก' },
  { id: 'thermal-leak', count: 7360 - 6661, title: 'หลุดออกนอกแกนหลังช้าแล้ว', short: 'หลุดออก (ช้า)' },
])
export const FATE_TOTAL = FATES.reduce((sum, f) => sum + f.count, 0)

export const FIELD = { width: 640, height: 400 }
export const ROD_RADIUS = 34
/** Fuel rods and one control-rod position in a cross-section of the lattice. */
export const RODS = [
  { x: 100, y: 110, kind: 'fuel' }, { x: 250, y: 110, kind: 'fuel' }, { x: 400, y: 110, kind: 'control' }, { x: 550, y: 110, kind: 'fuel' },
  { x: 100, y: 290, kind: 'fuel' }, { x: 250, y: 290, kind: 'fuel' }, { x: 400, y: 290, kind: 'fuel' }, { x: 550, y: 290, kind: 'fuel' },
]
export const BIRTH_ROD = RODS[4]
export const BIRTH_EV = 2e6
export const THERMAL_EV = 0.025
export const RESONANCE_EV = 6.67 // the strongest low-energy U-238 capture resonance

/** Speed in km/s for a neutron of the given kinetic energy in eV. @param {number} ev */
export const speedKmS = (ev) => 13.83 * Math.sqrt(ev)

/** @param {number} seed */
const rng = (seed) => () => {
  seed = (seed + 0x6d2b79f5) | 0
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296
}

/** Pick a fate with the DOE shares. @param {number} r in [0, 1) @returns {FateId} */
export const pickFate = (r) => {
  let left = r * FATE_TOTAL
  for (const f of FATES) {
    if (left < f.count) return f.id
    left -= f.count
  }
  return FATES[0].id
}

/** @typedef {'born' | 'exit' | 'slowing' | 'thermal' | 'end'} Stage */
/** @typedef {{ x: number, y: number, ev: number, stage: Stage, collision?: boolean }} Point */

const inWater = (/** @type {number} */ x, /** @type {number} */ y) =>
  x > 15 && x < FIELD.width - 40 && y > 15 && y < FIELD.height - 15 && RODS.every((r) => Math.hypot(r.x - x, r.y - y) > ROD_RADIUS + 14)

/**
 * A path for one neutron that ends in the given fate.
 * Each corner in the water is a collision with hydrogen; about 18 real collisions are shown as 7.
 * @param {FateId} fate @param {number} seed
 * @returns {{ fate: FateId, points: Point[], collisions: number, target: { x: number, y: number, kind: string } | null }}
 */
export const buildJourney = (fate, seed = 1) => {
  const rand = rng(seed)
  const shown = fate === 'fast-leak' ? 2 : fate === 'resonance' ? 4 : 7
  /** @type {Point[]} */
  const points = [{ x: BIRTH_ROD.x, y: BIRTH_ROD.y, ev: BIRTH_EV, stage: 'born' }]
  const angle0 = -Math.PI / 4 + rand() * 0.6
  points.push({ x: BIRTH_ROD.x + Math.cos(angle0) * (ROD_RADIUS + 22), y: BIRTH_ROD.y + Math.sin(angle0) * (ROD_RADIUS + 22), ev: BIRTH_EV, stage: 'exit' })
  // energy drops by about a factor of e per hydrogen collision (2 MeV -> 0.025 eV in ~18 collisions)
  const evAt = (/** @type {number} */ i) => BIRTH_EV * (THERMAL_EV / BIRTH_EV) ** (i / 7)
  for (let i = 1; i <= shown; i += 1) {
    const prev = points[points.length - 1]
    let next = null
    for (let tries = 0; tries < 200 && !next; tries += 1) {
      const a = rand() * Math.PI * 2
      const d = 60 + rand() * 70
      const x = prev.x + Math.cos(a) * d
      const y = prev.y + Math.sin(a) * d
      if (inWater(x, y)) next = { x, y }
    }
    next ??= { x: prev.x, y: prev.y }
    points.push({ ...next, ev: fate === 'resonance' && i === shown ? RESONANCE_EV * 1.6 : evAt(i), stage: 'slowing', collision: true })
  }
  const last = points[points.length - 1]
  const nearest = (/** @type {string} */ kind) =>
    RODS.filter((r) => r.kind === kind && r !== BIRTH_ROD).reduce((a, b) => (Math.hypot(a.x - last.x, a.y - last.y) < Math.hypot(b.x - last.x, b.y - last.y) ? a : b))
  /** @type {{ x: number, y: number, kind: string } | null} */
  let target = null
  if (fate === 'fast-leak') {
    points.push({ x: FIELD.width + 10, y: last.y + (rand() - 0.5) * 80, ev: evAt(shown), stage: 'end' })
  } else if (fate === 'thermal-leak') {
    points.push({ x: last.x + 30, y: last.y + 20, ev: THERMAL_EV, stage: 'thermal' })
    points.push({ x: FIELD.width + 10, y: last.y - 30, ev: THERMAL_EV, stage: 'end' })
  } else if (fate === 'resonance') {
    target = nearest('fuel')
    points.push({ x: target.x, y: target.y, ev: RESONANCE_EV, stage: 'end' })
  } else {
    target = fate === 'non-fuel' ? RODS[2] : nearest('fuel')
    // thermal neutrons wander a little before entering a rod
    points.push({ x: last.x + (target.x - last.x) * 0.4 + 18, y: last.y + (target.y - last.y) * 0.4 - 14, ev: THERMAL_EV, stage: 'thermal' })
    points.push({ x: target.x, y: target.y, ev: THERMAL_EV, stage: 'end' })
  }
  return { fate, points, collisions: fate === 'fast-leak' ? 3 : fate === 'resonance' ? 13 : 18, target }
}
