import test from 'node:test'
import assert from 'node:assert/strict'
import { addNeutron, advance, createSim, fissionsIn, heatFraction, isSettled, MAX_ABSORB_RATE, STEP } from '../src/models/fission.js'

const at = (percent) => (percent / 100) * MAX_ABSORB_RATE

test('example fission conserves mass number and atomic number', () => {
  // U-235 + n -> Kr-92 + Ba-141 + 3n
  assert.equal(235 + 1, 92 + 141 + 3)
  assert.equal(92 + 0, 36 + 56 + 0)
})

test('the first neutron reaches the middle nucleus and starts a cascade', () => {
  const sim = advance(createSim(at(20)), 6)
  assert.ok(sim.counts.fissions > 3)
})

test('every neutron ends up causing fission, absorbed, escaped or still moving', () => {
  const sim = createSim(at(20))
  for (let i = 0; i < 80; i += 1) {
    advance(sim, 0.1)
    if (i === 40) addNeutron(sim)
    const { emitted, fissions, absorbed, escaped } = sim.counts
    assert.equal(emitted, fissions + absorbed + escaped + sim.neutrons.length)
  }
})

test('each fission releases 2 or 3 neutrons', () => {
  const sim = advance(createSim(at(20)), 10)
  const released = sim.counts.emitted - 1
  assert.ok(released >= 2 * sim.counts.fissions && released <= 3 * sim.counts.fissions)
})

test('fission energy is conserved: stored heat + fragments + cooled away = fissions', () => {
  const sim = createSim(at(20))
  for (let i = 0; i < 100; i += 1) {
    advance(sim, 0.1)
    const inFragments = sim.fragments.reduce((sum, f) => sum + f.energy, 0)
    assert.ok(Math.abs(sim.heat + inFragments + sim.cooled - sim.counts.fissions) < 1e-9)
  }
  assert.ok(heatFraction(sim) > 0 && heatFraction(sim) <= 1)
})

test('absorption controls the chain: low keeps it going, high makes it die out', () => {
  const low = advance(createSim(at(10)), 30)
  const high = advance(createSim(at(80)), 30)
  assert.ok(low.neutrons.length > 0 && fissionsIn(low, 3) > 0)
  assert.equal(high.neutrons.length, 0)
  assert.ok(high.counts.fissions < low.counts.fissions)
})

test('changing absorption mid-run takes effect', () => {
  const sim = advance(createSim(at(10)), 15)
  assert.ok(sim.neutrons.length > 0)
  sim.absorbRate = MAX_ABSORB_RATE * 2
  advance(sim, 15)
  assert.equal(sim.neutrons.length, 0)
})

test('after the chain stops the material cools down', () => {
  const sim = advance(createSim(at(10)), 15)
  const hot = heatFraction(sim)
  sim.absorbRate = MAX_ABSORB_RATE * 2
  advance(sim, 30)
  assert.ok(hot > 0.2)
  assert.ok(isSettled(sim))
})

test('frame rate does not change the result', () => {
  const a = advance(createSim(at(20)), 3)
  const b = createSim(at(20))
  for (let i = 0; i < 300; i += 1) advance(b, 0.01)
  assert.equal(Math.round(a.time / STEP), Math.round(b.time / STEP))
  assert.deepEqual(a.counts, b.counts)
  assert.equal(a.heat, b.heat)
})
