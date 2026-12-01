import test from 'node:test'
import assert from 'node:assert/strict'
import { ASSEMBLIES, CORE_ROWS, GUIDE_TUBES, INSTRUMENT_TUBE, inventory, LATTICE, PELLET_GRAMS, PELLETS_PER_ROD, RODS_PER_ASSEMBLY } from '../src/models/fuel.js'

test('17×17 assembly: 264 fuel rods + 24 guide tubes + 1 instrument tube, all inside the grid and distinct', () => {
  const cells = new Set([...GUIDE_TUBES, INSTRUMENT_TUBE].map(([r, c]) => `${r},${c}`))
  assert.equal(GUIDE_TUBES.length, 24)
  assert.equal(cells.size, 25)
  assert.ok([...GUIDE_TUBES, INSTRUMENT_TUBE].every(([r, c]) => r >= 0 && r < LATTICE && c >= 0 && c < LATTICE))
  assert.equal(LATTICE * LATTICE - cells.size, RODS_PER_ASSEMBLY)
})

test('core layout holds 193 assemblies', () => {
  assert.equal(CORE_ROWS.reduce((a, b) => a + b, 0), ASSEMBLIES)
})

test('one pellet: a few grams, ~370 per rod, heat close to a tonne of coal', () => {
  assert.ok(PELLET_GRAMS > 5 && PELLET_GRAMS < 6)
  assert.ok(PELLETS_PER_ROD > 360 && PELLETS_PER_ROD < 380)
  const { coalKg } = inventory('pellet')
  assert.ok(coalKg > 700 && coalKg < 1000)
})

test('whole core: ~90 t of uranium, enough for a few years at full power (fuel stays ~3 cycles)', () => {
  const core = inventory('core')
  assert.ok(core.uraniumKg > 80000 && core.uraniumKg < 100000)
  assert.ok(core.fullPowerDays / 365 > 3 && core.fullPowerDays / 365 < 5)
  assert.ok(Math.abs(core.u235Kg / core.uraniumKg - 0.04) < 1e-12)
})
