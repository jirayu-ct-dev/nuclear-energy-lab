import test from 'node:test'
import assert from 'node:assert/strict'
import { buildJourney, FATE_TOTAL, FATES, pickFate, RESONANCE_EV, RODS, speedKmS, THERMAL_EV } from '../src/models/neutron.js'

test('fate shares add up to the DOE example generation (10,000 + 310 fast-fission neutrons)', () => {
  assert.equal(FATE_TOTAL, 10310)
  const fissions = FATES.find((f) => f.id === 'fission').count
  // fissions × ν (2.43) give back about the 10,065 neutrons of the next generation in the example
  assert.ok(Math.abs(fissions * 2.43 - 10065) < 5)
})

test('pickFate follows the shares and covers [0, 1)', () => {
  assert.equal(pickFate(0), 'fission')
  assert.equal(pickFate(0.999999), FATES.at(-1).id)
  const tally = Object.fromEntries(FATES.map((f) => [f.id, 0]))
  for (let i = 0; i < 10310; i += 1) tally[pickFate((i + 0.5) / 10310)] += 1
  for (const f of FATES) assert.equal(tally[f.id], f.count)
})

test('neutron speed: about 20,000 km/s when born, about 2.2 km/s when thermal', () => {
  assert.ok(Math.abs(speedKmS(2e6) - 19558) < 50)
  assert.ok(Math.abs(speedKmS(THERMAL_EV) - 2.19) < 0.02)
})

test('every fate gets a path that ends where it should, with energy only going down', () => {
  for (const { id } of FATES) {
    for (const seed of [1, 2, 3, 4, 5]) {
      const j = buildJourney(id, seed)
      const end = j.points.at(-1)
      assert.equal(end.stage, 'end')
      for (let i = 1; i < j.points.length; i += 1) assert.ok(j.points[i].ev <= j.points[i - 1].ev)
      if (id.endsWith('leak')) assert.ok(end.x > 640)
      if (id === 'resonance') assert.equal(end.ev, RESONANCE_EV)
      if (id === 'non-fuel') assert.equal(j.target.kind, 'control')
      if (id === 'fission' || id === 'fuel-capture') {
        assert.equal(end.ev, THERMAL_EV)
        assert.equal(j.target.kind, 'fuel')
        assert.ok(RODS.includes(j.target))
      }
    }
  }
})
