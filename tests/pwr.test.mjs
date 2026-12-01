import test from 'node:test'
import assert from 'node:assert/strict'
import { advance, createPlant, electricMW, kEff, legTemps, NOMINAL_MW, storedMJ, thermalMW, trip, TRIP_HOT_LEG, TRIP_POWER, STEP } from '../src/models/pwr.js'

const run = (setup, seconds) => {
  const p = createPlant()
  setup(p)
  return advance(p, seconds)
}

test('starts and stays at steady full power: 3,000 MW_th, ~1,000 MW_e, k = 1', () => {
  const p = run(() => {}, 120)
  assert.ok(Math.abs(thermalMW(p) - NOMINAL_MW) < 1)
  assert.ok(Math.abs(electricMW(p) - 990) < 1)
  assert.ok(Math.abs(kEff(p) - 1) < 1e-6)
  const { hot, cold } = legTemps(p)
  assert.ok(Math.abs(hot - 325) < 0.5 && Math.abs(cold - 290) < 0.5)
})

test('energy is conserved: generated = electric + rejected + change in stored heat', () => {
  for (const setup of [(p) => { p.rodsTarget = 70 }, (p) => { p.flow = 60 }, (p) => trip(p)]) {
    const p = createPlant()
    const stored0 = storedMJ(p)
    setup(p)
    advance(p, 300)
    const { generated, electric, rejected } = p.energy
    assert.ok(Math.abs(generated - electric - rejected - (storedMJ(p) - stored0)) < generated * 1e-3)
  }
})

test('inserting rods lowers power to a new steady level; negative feedback settles it', () => {
  const p = run((p) => { p.rodsTarget = 70 }, 400)
  assert.ok(p.power > 0.7 && p.power < 0.9)
  assert.ok(Math.abs(kEff(p) - 1) < 1e-5)
  assert.equal(p.scram, null)
})

test('withdrawing rods a little raises power and holds below the trip limit', () => {
  const p = run((p) => { p.rodsTarget = 40 }, 400)
  assert.ok(p.power > 1.05 && p.power < TRIP_POWER)
  assert.equal(p.scram, null)
})

test('withdrawing rods too far trips the reactor on high power', () => {
  const p = run((p) => { p.rodsTarget = 0 }, 400)
  assert.equal(p.scram, 'power')
  assert.equal(electricMW(p), 0)
})

test('low coolant flow heats the hot leg; too low trips on hot-leg temperature', () => {
  const low = run((p) => { p.flow = 60 }, 300)
  assert.ok(legTemps(low).hot > 330 && legTemps(low).hot < TRIP_HOT_LEG)
  assert.ok(low.power < 1)
  assert.equal(run((p) => { p.flow = 30 }, 60).scram, 'hot-leg')
})

test('after a scram fission stops fast but decay heat stays and fades slowly', () => {
  const p = createPlant()
  trip(p)
  advance(p, 60)
  assert.ok(p.power < 0.01)
  const at60 = thermalMW(p)
  assert.ok(at60 > 0.02 * NOMINAL_MW && at60 < 0.05 * NOMINAL_MW)
  advance(p, 3540)
  assert.ok(thermalMW(p) > 0.005 * NOMINAL_MW && thermalMW(p) < at60)
})

test('frame rate does not change the result', () => {
  const a = run((p) => { p.rodsTarget = 70 }, 30)
  const b = createPlant()
  b.rodsTarget = 70
  for (let i = 0; i < 1000; i += 1) advance(b, 0.03)
  assert.equal(Math.round(a.time / STEP), Math.round(b.time / STEP))
  assert.equal(a.power, b.power)
})
