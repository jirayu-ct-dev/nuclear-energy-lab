/**
 * Educational, deterministic PWR energy-flow model.
 * shortcut: single-group kinetics and one thermal node per region, upgrade only when a validated multi-group model is in scope.
 */
export const FIXED_STEP_SECONDS = 0.05
export const MAX_FISSION_POWER_MW = 1000
export const FISSION_ENERGY_J = 200 * 1.602176634e-13
export const FISSIONS_PER_SECOND_PER_MW = 1e6 / FISSION_ENERGY_J
/** One-second illustrative phases; this is not a real fission timescale.
 * @param {number} elapsedSeconds
 */
export const fissionAnimationStage = (elapsedSeconds) =>
  Number.isFinite(elapsedSeconds) ? Math.floor(Math.max(0, elapsedSeconds) % 5) : 0
const ELECTRIC_EFFICIENCY = 0.33
const FUEL_HEAT_CAPACITY_MJ_PER_C = 5_000
const COOLANT_HEAT_CAPACITY_MJ_PER_C = 12_000

/** @typedef {{ timeSeconds: number, fissionMW: number, thermalMW: number, electricMW: number, coolantC: number, event?: string }} Sample */
/** @typedef {{ simTimeSeconds: number, fissionMW: number, residualMW: number, fuelC: number, coolantC: number, rodsPercent: number, flowPercent: number, scrammed: boolean, generatedMJ: number, electricMJ: number, rejectedMJ: number, storedMJ: number, thermalMW: number, electricMW: number, rejectedMW: number, coreToCoolantMW: number, kEff: number, rho: number }} SimulationState */

/** @returns {SimulationState} */
export const createInitialState = () => ({
  simTimeSeconds: 0,
  fissionMW: 300,
  residualMW: 0,
  fuelC: 285,
  coolantC: 285,
  rodsPercent: 50,
  flowPercent: 80,
  scrammed: false,
  generatedMJ: 0,
  electricMJ: 0,
  rejectedMJ: 0,
  storedMJ: 0,
  thermalMW: 300,
  electricMW: 0,
  rejectedMW: 0,
  coreToCoolantMW: 0,
  kEff: 1,
  rho: 0,
})

/** @param {SimulationState} state */
export const reproductionFactor = (state) => {
  if (state.scrammed) return 0.5
  const rodReactivity = (0.5 - state.rodsPercent / 100) * 0.12
  const temperatureFeedback = Math.max(0, state.fuelC - 285) * 0.0007
  return Math.max(0.7, Math.min(1.1, 1 + rodReactivity - temperatureFeedback))
}

/** @param {SimulationState} state */
export const reactionTrend = (state) => {
  if (state.scrammed) return 'decreasing'
  if (state.kEff > 1.005) return 'increasing'
  if (state.kEff < 0.995) return 'decreasing'
  return 'steady'
}

/** @param {SimulationState} state @param {number} seconds */
export const stepSimulation = (state, seconds = FIXED_STEP_SECONDS) => {
  if (!Number.isFinite(seconds) || seconds <= 0 || seconds > FIXED_STEP_SECONDS + 1e-9) {
    throw new RangeError(`Step must be between 0 and ${FIXED_STEP_SECONDS} seconds.`)
  }

  const kEff = reproductionFactor(state)
  const rho = kEff - 1
  const fissionMW = state.scrammed
    ? state.fissionMW * Math.exp((rho / 2.4) * seconds)
    : Math.min(MAX_FISSION_POWER_MW, state.fissionMW * Math.exp((rho / 4) * seconds))
  const residualMW = state.scrammed ? state.residualMW * Math.exp(-seconds / 180) : 0
  const flow = state.flowPercent / 100
  const thermalMW = fissionMW + residualMW
  const coreToCoolantMW = Math.max(0, Math.min(MAX_FISSION_POWER_MW, (state.fuelC - state.coolantC) * 90 * flow))
  const availableThisStepMW = thermalMW + state.storedMJ / seconds
  const secondaryHeatMW = Math.min(
    Math.max(0, Math.min(MAX_FISSION_POWER_MW, (state.coolantC - 285) * 70 * flow)),
    availableThisStepMW,
  )
  const electricMW = state.scrammed ? 0 : secondaryHeatMW * ELECTRIC_EFFICIENCY
  const rejectedMW = secondaryHeatMW - electricMW
  const generatedMJ = state.generatedMJ + thermalMW * seconds
  const electricMJ = state.electricMJ + electricMW * seconds
  const rejectedMJ = state.rejectedMJ + rejectedMW * seconds
  const storedMJ = Math.max(0, state.storedMJ + (thermalMW - secondaryHeatMW) * seconds)
  const fuelC = Math.max(285, state.fuelC + ((thermalMW - coreToCoolantMW) * seconds) / FUEL_HEAT_CAPACITY_MJ_PER_C)
  const coolantC = Math.max(
    285,
    state.coolantC + ((coreToCoolantMW - secondaryHeatMW) * seconds) / COOLANT_HEAT_CAPACITY_MJ_PER_C,
  )
  const next = {
    ...state,
    simTimeSeconds: state.simTimeSeconds + seconds,
    fissionMW,
    residualMW,
    fuelC,
    coolantC,
    generatedMJ,
    electricMJ,
    rejectedMJ,
    storedMJ,
    thermalMW,
    electricMW,
    rejectedMW,
    coreToCoolantMW,
  }
  next.kEff = reproductionFactor(next)
  next.rho = next.kEff - 1
  return next
}

/**
 * Advance by a wall-clock frame while preserving a fixed simulation step.
 * @param {SimulationState} state
 * @param {number} accumulatorSeconds
 * @param {number} wallSeconds
 * @param {number} speed
 * @returns {{ state: SimulationState, accumulatorSeconds: number, steps: number }}
 */
export const advanceFrame = (state, accumulatorSeconds, wallSeconds, speed) => {
  const pending = accumulatorSeconds + wallSeconds * speed
  const steps = Math.floor((pending + 1e-10) / FIXED_STEP_SECONDS)
  let next = state
  for (let i = 0; i < steps; i += 1) next = stepSimulation(next)
  return { state: next, accumulatorSeconds: Math.max(0, pending - steps * FIXED_STEP_SECONDS), steps }
}

/** @param {SimulationState} state */
export const tripReactor = (state) => {
  if (state.scrammed) return state
  return {
    ...state,
    rodsPercent: 100,
    scrammed: true,
    residualMW: Math.max(state.residualMW, state.fissionMW * 0.06),
    rho: -0.5,
    kEff: 0.5,
  }
}

/** @param {number} megawatts */
export const fissionsPerSecond = (megawatts) => Math.max(0, megawatts) * FISSIONS_PER_SECOND_PER_MW
