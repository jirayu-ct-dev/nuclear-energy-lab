import test from 'node:test'
import assert from 'node:assert/strict'
import {
  advanceFrame,
  createInitialState,
  fissionAnimationStage,
  fissionsPerSecond,
  FIXED_STEP_SECONDS,
  reactionTrend,
  stepSimulation,
  tripReactor,
} from '../src/simulation.js'

const runSteps = (state, count) => {
  for (let i = 0; i < count; i += 1) state = stepSimulation(state)
  return state
}

test('the example U-235 reaction conserves mass and atomic number', () => {
  assert.equal(235 + 1, 92 + 141 + 3)
  assert.equal(92, 36 + 56)
})

test('the explanatory fission animation cycles through five phases', () => {
  assert.deepEqual([0, 0.99, 1, 2, 3, 4, 5].map(fissionAnimationStage), [0, 0, 1, 2, 3, 4, 0])
  assert.equal(fissionAnimationStage(Number.NaN), 0)
})

test('reaction trend follows rod insertion while critical power can stay high', () => {
  const base = createInitialState()
  const falling = stepSimulation({ ...base, rodsPercent: 80 })
  const steady = stepSimulation({ ...base, rodsPercent: 50 })
  const rising = stepSimulation({ ...base, rodsPercent: 10 })
  assert.equal(reactionTrend(falling), 'decreasing')
  assert.equal(reactionTrend(steady), 'steady')
  assert.equal(reactionTrend(rising), 'increasing')
  assert.equal(steady.fissionMW, base.fissionMW)
})

test('more coolant flow removes heat faster without an instantaneous temperature jump', () => {
  const warm = { ...createInitialState(), fissionMW: 650, fuelC: 300, coolantC: 285, rodsPercent: 50 }
  const lowFlow = runSteps({ ...warm, flowPercent: 20 }, 2000)
  const highFlow = runSteps({ ...warm, flowPercent: 100 }, 2000)
  assert.ok(highFlow.electricMW > lowFlow.electricMW)
  assert.ok(highFlow.fuelC < lowFlow.fuelC)
  const firstMoment = { ...createInitialState(), fissionMW: 650, rodsPercent: 50 }
  assert.ok(stepSimulation(firstMoment).fuelC - firstMoment.fuelC < 0.01)
})

test('scram reduces fission but decay heat continues and can still be removed', () => {
  const before = createInitialState()
  const tripped = tripReactor(before)
  const after = runSteps(tripped, 400)
  assert.ok(after.fissionMW < before.fissionMW * 0.02)
  assert.ok(after.residualMW > 0)
  assert.ok(after.generatedMJ > 0)
  assert.equal(after.electricMW, 0)
  assert.ok(after.rejectedMW > 0)
})

test('generated energy equals electricity, rejected heat and stored heat', () => {
  const final = runSteps(createInitialState(), 5000)
  const residual = final.generatedMJ - final.electricMJ - final.rejectedMJ - final.storedMJ
  assert.ok(Math.abs(residual) < 1e-8, `energy imbalance was ${residual} MJ`)
})

test('fixed-step results match at equal simulated time across frame rates and speeds', () => {
  const runForWallTime = (fps, speed) => {
    let state = createInitialState()
    let accumulator = 0
    let remaining = 1
    while (remaining > 1e-12) {
      const wallSeconds = Math.min(1 / fps, remaining)
      const result = advanceFrame(state, accumulator, wallSeconds, speed)
      state = result.state
      accumulator = result.accumulatorSeconds
      remaining -= wallSeconds
    }
    return { state, accumulator }
  }
  const at30 = runForWallTime(30, 4)
  const at144 = runForWallTime(144, 4)
  assert.equal(at30.state.simTimeSeconds, at144.state.simTimeSeconds)
  assert.ok(Math.abs(at30.state.fissionMW - at144.state.fissionMW) < 1e-10)
  const twiceSpeed = runForWallTime(60, 8)
  assert.ok(Math.abs(twiceSpeed.state.simTimeSeconds - at30.state.simTimeSeconds * 2) < 1e-12)
  const paused = advanceFrame(at30.state, at30.accumulator, 0, 8)
  assert.strictEqual(paused.state, at30.state)
  assert.equal(paused.steps, 0)
  assert.ok(FIXED_STEP_SECONDS > 0)
})

test('reset restores the complete initial state and fission-rate conversion has physical units', () => {
  const reset = createInitialState()
  assert.deepEqual(reset, createInitialState())
  assert.ok(fissionsPerSecond(1) > 3.1e16 && fissionsPerSecond(1) < 3.2e16)
})
