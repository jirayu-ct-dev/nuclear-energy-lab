/**
 * Uranium enrichment as a conceptual mass balance only: how much natural uranium makes 1 kg of power-reactor fuel.
 * No process or equipment detail; the U-235 balance alone fixes the answer.
 */
export const NATURAL = 0.00711 // U-235 share of natural uranium by mass
export const UF6_MASS = { u235: 235 + 6 * 19, u238: 238 + 6 * 19 } // 349 vs 352

/**
 * Feed and tails per 1 kg of product, from feed = product + tails and the same balance for U-235.
 * @param {number} product U-235 share wanted in the product (e.g. 0.04)
 * @param {number} tails U-235 share left in the tails (e.g. 0.0025)
 */
export const massBalance = (product, tails, feed = NATURAL) => {
  if (!(tails < feed && feed < product)) throw new RangeError('need tails < feed < product')
  const feedKg = (product - tails) / (feed - tails)
  return { feedKg, tailsKg: feedKg - 1 }
}

/**
 * Illustrative stage gain: each pass multiplies the U-235 : U-238 ratio by this factor.
 * Chosen so the climb is visible step by step; not the performance of any real machine or plant.
 */
export const STAGE_GAIN = 1.1
export const MAX_TARGET = 0.05 // power-reactor fuel range only (see requirements: conceptual, no weapon-relevant values)
const ratio = (/** @type {number} */ x) => x / (1 - x)

/** U-235 share after `passes` stages (may be fractional), capped at MAX_TARGET. @param {number} start @param {number} passes */
export const shareAfter = (start, passes) => {
  const r = ratio(start) * STAGE_GAIN ** passes
  return Math.min(MAX_TARGET, 1 / (1 + 1 / r))
}

/** Stages needed to go from `start` to `target` (target must be within the power-fuel range). @param {number} start @param {number} target */
export const passesTo = (start, target) => {
  if (!(start < target && target <= MAX_TARGET)) throw new RangeError('need start < target <= MAX_TARGET')
  return Math.log(ratio(target) / ratio(start)) / Math.log(STAGE_GAIN)
}
