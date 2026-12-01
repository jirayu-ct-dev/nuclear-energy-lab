/**
 * PWR fuel from one pellet up to the whole core, using typical round values for a
 * Westinghouse-style 17×17 design (~3,000–3,400 MW_th, 193 assemblies). Real plants differ in detail.
 * Energy per pellet uses an average discharge burnup of 45 MWd per kg of uranium, so it is lifetime heat.
 */
export const PELLET = { diameterMm: 8.19, heightMm: 9.83, density: 10.4 } // g/cm³, UO₂ at ~95% of theoretical density
export const U_SHARE = 238.03 / (238.03 + 2 * 16) // mass share of uranium in UO₂
export const ENRICHMENT = 0.04
export const ROD = { activeLengthM: 3.66, outerMm: 9.5 }
export const LATTICE = 17
export const RODS_PER_ASSEMBLY = 264
export const ASSEMBLY_WIDTH_CM = 21.4
export const ASSEMBLIES = 193
export const BURNUP_MWD_PER_KG = 45
export const COAL_MJ_PER_KG = 24
export const CORE_MW = 3000

/** Row widths of a 193-assembly core, top to bottom. */
export const CORE_ROWS = [7, 11, 13, 13, 15, 15, 15, 15, 15, 15, 15, 13, 13, 11, 7]

/** Guide tubes (control-rod fingers go here) in a 17×17 assembly as [row, col]; the centre is the instrument tube. */
export const GUIDE_TUBES = [
  [2, 5], [2, 8], [2, 11], [3, 3], [3, 13], [5, 2], [5, 5], [5, 8], [5, 11], [5, 14], [8, 2], [8, 5],
  [8, 11], [8, 14], [11, 2], [11, 5], [11, 8], [11, 11], [11, 14], [13, 3], [13, 13], [14, 5], [14, 8], [14, 11],
]
export const INSTRUMENT_TUBE = [8, 8]

export const PELLETS_PER_ROD = Math.floor((ROD.activeLengthM * 1000) / PELLET.heightMm)
const pelletVolumeCm3 = Math.PI * (PELLET.diameterMm / 20) ** 2 * (PELLET.heightMm / 10)
export const PELLET_GRAMS = pelletVolumeCm3 * PELLET.density
export const PELLET_URANIUM_G = PELLET_GRAMS * U_SHARE

/** @typedef {'pellet' | 'rod' | 'assembly' | 'core'} Level */
/** Pellets in one piece at each level. @type {Record<Level, number>} */
export const PELLETS = {
  pellet: 1,
  rod: PELLETS_PER_ROD,
  assembly: PELLETS_PER_ROD * RODS_PER_ASSEMBLY,
  core: PELLETS_PER_ROD * RODS_PER_ASSEMBLY * ASSEMBLIES,
}

/** Uranium, U-235, lifetime heat and the coal that would give the same heat. @param {Level} level */
export const inventory = (level) => {
  const uraniumKg = (PELLETS[level] * PELLET_URANIUM_G) / 1000
  const heatMWd = uraniumKg * BURNUP_MWD_PER_KG
  const heatGJ = heatMWd * 86.4
  return { pellets: PELLETS[level], uraniumKg, u235Kg: uraniumKg * ENRICHMENT, heatGJ, coalKg: (heatGJ * 1000) / COAL_MJ_PER_KG, fullPowerDays: heatMWd / CORE_MW }
}
