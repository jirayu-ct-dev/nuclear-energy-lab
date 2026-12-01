import test from 'node:test'
import assert from 'node:assert/strict'
import { massBalance, NATURAL, UF6_MASS } from '../src/models/enrichment.js'

test('4% fuel with 0.25% tails needs about 8 kg of natural uranium per kg', () => {
  const { feedKg, tailsKg } = massBalance(0.04, 0.0025)
  assert.ok(Math.abs(feedKg - 8.13) < 0.01)
  assert.ok(Math.abs(tailsKg - 7.13) < 0.01)
})

test('U-235 is conserved: feed = product + tails', () => {
  for (const [p, t] of [[0.03, 0.002], [0.045, 0.003], [0.05, 0.0015]]) {
    const { feedKg, tailsKg } = massBalance(p, t)
    assert.ok(Math.abs(feedKg * NATURAL - (p + tailsKg * t)) < 1e-12)
  }
})

test('richer product or richer tails change the feed the expected way', () => {
  assert.ok(massBalance(0.05, 0.0025).feedKg > massBalance(0.03, 0.0025).feedKg)
  assert.ok(massBalance(0.04, 0.003).feedKg > massBalance(0.04, 0.002).feedKg)
})

test('impossible inputs are rejected; UF6 molecules differ by under 1%', () => {
  assert.throws(() => massBalance(0.04, 0.008))
  assert.throws(() => massBalance(0.005, 0.002))
  assert.ok((UF6_MASS.u238 - UF6_MASS.u235) / UF6_MASS.u238 < 0.01)
})

test('time model: passes and share agree, richer targets take longer, nothing above the fuel range', async () => {
  const { MAX_TARGET, passesTo, shareAfter } = await import('../src/models/enrichment.js')
  const n = passesTo(NATURAL, 0.04)
  assert.ok(Math.abs(shareAfter(NATURAL, n) - 0.04) < 1e-12)
  assert.ok(passesTo(NATURAL, 0.05) > n && n > passesTo(NATURAL, 0.03))
  assert.ok(Math.abs(shareAfter(NATURAL, 0) - NATURAL) < 1e-15)
  assert.equal(shareAfter(NATURAL, 1e6), MAX_TARGET)
  assert.throws(() => passesTo(NATURAL, 0.2))
})
