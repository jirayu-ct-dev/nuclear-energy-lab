/**
 * Educational PWR plant model: not an operating procedure and not a design tool.
 * - Neutrons: one-delayed-group point kinetics with the prompt-jump approximation (needs ρ < β; rods move at a
 *   finite speed and ρ is capped below β, so the reactor stays delayed-critical).
 * - Feedback: fuel (Doppler) and moderator temperature coefficients, both negative.
 * - Heat: fuel node -> primary coolant node -> steam generator -> turbine (33%) / condenser.
 * - Decay heat: three exponential groups that add up to 6.5% of fission power at steady state.
 * Nominal numbers are typical round values for a ~3,000 MW_th / ~1,000 MW_e PWR.
 * shortcut: lumped nodes and fixed secondary saturation temperature, upgrade only for quantitative lessons.
 */
export const STEP = 0.05
export const NOMINAL_MW = 3000
export const EFFICIENCY = 0.33
export const BETA = 0.0065
const LAMBDA = 0.08 // 1/s, one-group delayed-neutron decay constant
const ROD_WORTH = 0.012 // Δρ over the full 0..100% rod travel
const ROD_SPEED = 2 // % per second
const DOPPLER = -2.5e-5 // per °C of fuel
const MODERATOR = -2.0e-4 // per °C of coolant
const SCRAM_RHO = -0.05
export const T_SAT_SECONDARY = 285 // °C, steam side of the steam generator
export const T_SAT_PRIMARY = 345 // °C, boiling point at ~155 bar primary pressure
const FUEL_REF = 600
const COOLANT_REF = 307.5
const H_FUEL = NOMINAL_MW / (FUEL_REF - COOLANT_REF) // MW/°C fuel -> coolant
const C_FUEL = H_FUEL * 5 // MJ/°C, ~5 s fuel time constant
const UA_SG = NOMINAL_MW / (COOLANT_REF - T_SAT_SECONDARY) // MW/°C at full flow
const C_COOLANT = 1400 // MJ/°C primary water and metal
const MCP = NOMINAL_MW / 35 // MW/°C across the core at full flow (325 -> 290 °C)
const DECAY = [ // share of fission power, time constant s
  { share: 0.03, tau: 20 },
  { share: 0.025, tau: 500 },
  { share: 0.01, tau: 20000 },
]
export const TRIP_POWER = 1.18
export const TRIP_HOT_LEG = 340

/** @typedef {'power' | 'hot-leg' | 'manual'} TripReason */
/**
 * @typedef {{ time: number, pending: number, rodsTarget: number, rods: number, flow: number, power: number, precursors: number,
 *   decay: number[], fuelC: number, coolantC: number, scram: TripReason | null,
 *   energy: { generated: number, electric: number, rejected: number } }} Plant
 */

/** Steady full power with rods at 50% and full flow. @returns {Plant} */
export const createPlant = () => ({
  time: 0, pending: 0, rodsTarget: 50, rods: 50, flow: 100, power: 1, precursors: BETA / LAMBDA,
  decay: DECAY.map((g) => g.share), fuelC: FUEL_REF, coolantC: COOLANT_REF, scram: null,
  energy: { generated: 0, electric: 0, rejected: 0 },
})

/** Reactivity (Δk/k) from rods, temperatures and scram. @param {Plant} p */
export const reactivity = (p) => {
  const rho = (0.5 - p.rods / 100) * ROD_WORTH + DOPPLER * (p.fuelC - FUEL_REF) + MODERATOR * (p.coolantC - COOLANT_REF) + (p.scram ? SCRAM_RHO : 0)
  return Math.min(rho, 0.8 * BETA)
}

/** Thermal power in MW: fission (93.5%) plus decay heat. @param {Plant} p */
export const thermalMW = (p) => NOMINAL_MW * ((1 - 0.065) * p.power + p.decay.reduce((a, b) => a + b, 0))

/** Heat moved into the steam generator in MW. @param {Plant} p */
export const steamMW = (p) => Math.max(0, UA_SG * (p.flow / 100) ** 0.8 * (p.coolantC - T_SAT_SECONDARY))

/** Electric output: zero once the turbine has tripped with the reactor. @param {Plant} p */
export const electricMW = (p) => (p.scram ? 0 : steamMW(p) * EFFICIENCY)

/** Core outlet / inlet temperatures from the average and the flow. @param {Plant} p */
export const legTemps = (p) => {
  const half = thermalMW(p) / (2 * MCP * (p.flow / 100))
  return { hot: p.coolantC + half, cold: p.coolantC - half }
}

/** k_eff from reactivity. @param {Plant} p */
export const kEff = (p) => 1 / (1 - reactivity(p))

/** Stored heat above the zero-power state, for the energy balance. @param {Plant} p */
export const storedMJ = (p) => C_FUEL * (p.fuelC - T_SAT_SECONDARY) + C_COOLANT * (p.coolantC - T_SAT_SECONDARY)

/** @param {Plant} p */
const step = (p) => {
  const dt = STEP
  p.time += dt
  const move = Math.sign(p.rodsTarget - p.rods) * Math.min(Math.abs(p.rodsTarget - p.rods), ROD_SPEED * dt)
  p.rods += move
  const rho = reactivity(p)
  // prompt-jump: power follows the delayed-neutron precursors
  p.precursors += (BETA * p.power - LAMBDA * p.precursors) * dt
  p.power = (LAMBDA * p.precursors) / (BETA - rho)
  p.decay = p.decay.map((d, i) => d + ((DECAY[i].share * p.power - d) / DECAY[i].tau) * dt)
  const q = thermalMW(p)
  const toCoolant = H_FUEL * (p.fuelC - p.coolantC)
  const toSteam = steamMW(p)
  p.fuelC += ((q - toCoolant) * dt) / C_FUEL
  p.coolantC += ((toCoolant - toSteam) * dt) / C_COOLANT
  const electric = p.scram ? 0 : toSteam * EFFICIENCY
  p.energy.generated += q * dt
  p.energy.electric += electric * dt
  p.energy.rejected += (toSteam - electric) * dt
  // protection system (model thresholds, not real plant set points)
  if (!p.scram && p.power > TRIP_POWER) trip(p, 'power')
  if (!p.scram && legTemps(p).hot > TRIP_HOT_LEG) trip(p, 'hot-leg')
}

/** Drop all rods. @param {Plant} p @param {TripReason} reason */
export const trip = (p, reason = 'manual') => {
  if (p.scram) return
  p.scram = reason
  p.rodsTarget = 100
  p.rods = 100
}

/** Advance in fixed steps so speed and frame rate never change the result. @param {Plant} p @param {number} seconds */
export const advance = (p, seconds) => {
  p.pending += seconds
  const steps = Math.floor(p.pending / STEP + 1e-6)
  p.pending -= steps * STEP
  for (let i = 0; i < steps; i += 1) step(p)
  return p
}
