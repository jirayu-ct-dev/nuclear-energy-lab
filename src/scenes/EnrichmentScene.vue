<script setup lang="ts">
import { computed, onDeactivated, onUnmounted, ref, watch } from 'vue'
import { massBalance, MAX_TARGET, NATURAL, passesTo, shareAfter, STAGE_GAIN, UF6_MASS } from '../models/enrichment.js'
import { inventory } from '../models/fuel.js'

const fmt = (n: number, d = 1) => n.toLocaleString('th-TH', { maximumFractionDigits: d, minimumFractionDigits: d })
const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches

// ---- time run: gas goes through stage after stage until the target ----
const STAGE_SECONDS = 4 // one stage takes 4 s on screen at 1×, so every step of it can be followed
const targetPct = ref(4)
const passes = ref(0)
const playing = ref(false)
const speed = ref(1)
const needed = computed(() => passesTo(NATURAL, targetPct.value / 100))
const reached = computed(() => passes.value >= needed.value - 1e-9)
const currentPct = computed(() => shareAfter(NATURAL, passes.value) * 100)
const targetFeedKg = computed(() => massBalance(targetPct.value / 100, 0.0025).feedKg)

let frameId = 0
let lastFrame = 0
const tick = (now: number) => {
  if (lastFrame) passes.value = Math.min(needed.value, passes.value + (Math.min(0.1, (now - lastFrame) / 1000) * speed.value) / STAGE_SECONDS)
  lastFrame = now
  if (reached.value) return pause()
  frameId = requestAnimationFrame(tick)
}
const pause = () => {
  cancelAnimationFrame(frameId)
  playing.value = false
}
const play = () => {
  if (reached.value) passes.value = 0
  playing.value = true
  lastFrame = 0
  frameId = requestAnimationFrame(tick)
}
const skip = () => {
  pause()
  passes.value = needed.value
}
const resetRun = () => {
  pause()
  passes.value = 0
}
watch(needed, (n) => (passes.value = Math.min(passes.value, n)))
onDeactivated(pause)
onUnmounted(pause)

// ---- drum: top view of one spinning cylinder; U-235 share drawn ×10 so it can be seen ----
const VIS = 10
const CX = 200
const CY = 165
const R = 118
const N = 80
const OUT_TOP = { x: CX, y: 14 }
const OUT_BOTTOM = { x: CX, y: 318 }
const noise = (i: number) => {
  const x = Math.sin(i * 12.9898) * 43758.5453
  return x - Math.floor(x)
}
const spot = (rank: number) => {
  const r = (R - 10) * Math.sqrt((rank + 0.5) / N)
  const a = rank * 2.399963229728653
  return { x: r * Math.cos(a), y: r * Math.sin(a) }
}
const byNoise = (seed: number) => Array.from({ length: N }, (_, i) => i).sort((a, b) => noise(a + seed) - noise(b + seed))
const place = (order: number[]) => {
  const at: { x: number; y: number }[] = []
  order.forEach((m, rank) => (at[m] = spot(rank)))
  return at
}
const mixedAt = place(byNoise(1))
const orangeOrder = byNoise(7) // the first k of these are drawn as U-235
const orangeRank = orangeOrder.reduce<number[]>((acc, m, rank) => ((acc[m] = rank), acc), [])
// gas mix of one stage: which molecules are U-235 and where they settle when spun.
// It is fixed for the whole stage so nothing reshuffles mid-spin; the next stage's mix shows as the next drum fills.
const mixAt = (stage: number) => {
  const pct = shareAfter(NATURAL, Math.min(stage, needed.value)) * 100
  const count = Math.max(1, Math.round((N * Math.min(100, pct * VIS)) / 100))
  const orange = orangeRank.map((rank) => rank < count)
  // spun: lighter molecules tend to sit nearer the middle; overlap is kept on purpose (the real effect is small)
  const rank = Array.from({ length: N }, (_, i) => i).sort((a, b) => (orange[a] ? 0 : 0.3) + noise(a + 99) - ((orange[b] ? 0 : 0.3) + noise(b + 99)))
  return { orange, spunAt: place(rank), inner: new Set(rank.slice(0, N / 2)) }
}
const stageNo = computed(() => Math.floor(passes.value))
const here = computed(() => mixAt(stageNo.value))
const ahead = computed(() => mixAt(stageNo.value + 1))
const exact = computed(() => mixAt(passes.value))

type Phase = 'idle' | 'feed' | 'spin' | 'draw' | 'next' | 'fast' | 'done'
const ease = (t: number) => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t))
const fast = computed(() => speed.value >= 5 || reduceMotion)
const phase = computed<Phase>(() => {
  if (reached.value && passes.value > 0) return 'done'
  if (passes.value === 0) return 'idle'
  if (fast.value) return 'fast'
  const f = passes.value % 1
  return f < 0.15 ? 'feed' : f < 0.55 ? 'spin' : f < 0.85 ? 'draw' : 'next'
})
const isOrange = computed(() => (phase.value === 'next' ? ahead.value : phase.value === 'fast' || phase.value === 'done' ? exact.value : here.value).orange)
const innerSet = computed(() => (phase.value === 'fast' || phase.value === 'done' ? exact.value : here.value).inner)
const outletOf = (i: number, top: boolean) => ({ x: CX + (noise(i + 3) - 0.5) * 70, y: (top ? OUT_TOP.y : OUT_BOTTOM.y) + (noise(i + 5) - 0.5) * 8 })
const positions = computed(() => {
  const f = passes.value % 1
  const p = phase.value
  const mix = p === 'fast' || p === 'done' ? exact.value : here.value
  const sep = p === 'idle' || p === 'feed' ? 0 : p === 'spin' ? ease((f - 0.15) / 0.4) : 1
  const draw = p === 'draw' ? ease((f - 0.55) / 0.3) : 0
  const refill = p === 'next' ? ease((f - 0.85) / 0.15) : -1
  const theta = reduceMotion ? 0 : passes.value * Math.PI * 3
  const cos = Math.cos(theta)
  const sin = Math.sin(theta)
  const turn = (x: number, y: number) => ({ x: CX + x * cos - y * sin, y: CY + x * sin + y * cos })
  return mixedAt.map((m, i) => {
    const toNext = mix.inner.has(i)
    if (refill >= 0) {
      // the next drum fills from the top pipe; gas that went to tails is replaced by fresh gas fading in
      const from = outletOf(i, true)
      const into = turn(m.x, m.y)
      return { x: from.x + (into.x - from.x) * refill, y: from.y + (into.y - from.y) * refill, o: toNext ? 1 : refill }
    }
    const s = mix.spunAt[i]!
    const base = turn(m.x + (s.x - m.x) * sep, m.y + (s.y - m.y) * sep)
    const out = outletOf(i, toNext)
    // tails gas fades out as it leaves through the bottom pipe
    const o = p === 'draw' && !toNext ? 1 - ease((f - 0.75) / 0.1) : 1
    return { x: base.x + (out.x - base.x) * draw, y: base.y + (out.y - base.y) * draw, o }
  })
})
const zoneShare = (inner: boolean) => {
  const pick = Array.from({ length: N }, (_, i) => i).filter((i) => innerSet.value.has(i) === inner)
  return Math.round((pick.filter((i) => isOrange.value[i]).length / pick.length) * 100)
}
const showZones = computed(() => ['spin', 'draw', 'fast', 'done'].includes(phase.value))
const steps: { id: Phase; name: string }[] = [
  { id: 'feed', name: 'ป้อนก๊าซ' },
  { id: 'spin', name: 'หมุนเหวี่ยง' },
  { id: 'draw', name: 'ดึงแยกสองทาง' },
  { id: 'next', name: 'ส่งต่อขั้นถัดไป' },
]
const captions: Record<Phase, { title: string; body: string }> = {
  idle: { title: 'ยูเรเนียมธรรมชาติ: U-235 มีแค่ 0.7%', body: 'ยูเรเนียมจากเหมือง 1,000 อะตอม มี U-235 แค่ราว 7 อะตอม ทั้งสองเป็นธาตุเดียวกัน แยกด้วยเคมีไม่ได้ ต้องอาศัยมวลที่ต่างกันเล็กน้อย จึงเปลี่ยนเป็นก๊าซ UF₆ แล้วใส่กระบอกที่หมุนเร็วมาก กด “เดินเวลา” เพื่อดูทีละขั้น' },
  feed: { title: '1 ป้อนก๊าซเข้ากระบอก', body: 'ก๊าซ UF₆ เข้ามาในกระบอก ตอนนี้โมเลกุลสองชนิดยังปนกันเท่า ๆ กันทั้งกระบอก' },
  spin: { title: '2 หมุนเหวี่ยง: ของหนักเบียดออกขอบ', body: 'กระบอกหมุนเร็วมาก แรงเหวี่ยงดันโมเลกุลที่หนักกว่า (U-238) ไปทางผนังมากกว่าเล็กน้อย ก๊าซใกล้แกนกลางจึงมี U-235 มากขึ้นนิดหนึ่ง สังเกตว่ายังปนกันอยู่มาก ไม่ได้แยกขาด' },
  draw: { title: '3 ดึงก๊าซออกสองทาง', body: 'ก๊าซช่วงกลาง (เข้มขึ้นนิดหนึ่ง) ถูกดึงขึ้นไปขั้นถัดไป ก๊าซช่วงขอบ (จางลงนิดหนึ่ง) ถูกส่งไปทางหางแร่ ทั้งสองทางยังเป็น U-238 เกือบทั้งหมด' },
  next: { title: '4 ส่งต่อเข้าขั้นถัดไป', body: 'ก๊าซที่เข้มขึ้นเข้ากระบอกถัดไปแล้วทำซ้ำ แต่ละขั้นเพิ่ม U-235 ได้น้อย จึงต้องต่อกันหลายขั้นกว่าจะถึงเป้า' },
  fast: { title: 'เร่งเวลา: ผ่านไปหลายขั้น', body: 'ตอนเร่งเวลาไม่แสดงการดึงก๊าซทีละขั้น ดูจำนวนจุดส้มในกระบอกกับกราฟที่ค่อย ๆ ขึ้นแทน ลดเป็น 1× เพื่อดูรายละเอียดแต่ละขั้น' },
  done: { title: 'ถึงเป้าแล้ว', body: 'ได้ก๊าซที่มี U-235 ตามเป้า ต่อไปจะเปลี่ยนกลับเป็นผง UO₂ แล้วอัดเป็นเม็ดเชื้อเพลิง (บทถัดไป) ส่วนก๊าซที่จางลงทั้งหมดรวมเป็นหางแร่' },
}

// ---- chart of U-235 against stages ----
const CHART = { x0: 56, x1: 620, y0: 20, y1: 170 }
const maxPasses = Math.ceil(passesTo(NATURAL, MAX_TARGET))
const px = (n: number) => CHART.x0 + (n / maxPasses) * (CHART.x1 - CHART.x0)
const py = (pct: number) => CHART.y1 - (pct / (MAX_TARGET * 100)) * (CHART.y1 - CHART.y0)
const curve = computed(() => {
  const pts: string[] = []
  for (let n = 0; n < passes.value; n += 0.25) pts.push(`${px(n)},${py(shareAfter(NATURAL, n) * 100)}`)
  pts.push(`${px(passes.value)},${py(currentPct.value)}`)
  return pts.join(' ')
})

// ---- mass balance ----
const productPct = ref(4)
const tailsPct = ref(0.25)
const balance = computed(() => massBalance(productPct.value / 100, tailsPct.value / 100))
const blocks = (kg: number) => Array.from({ length: Math.ceil(kg - 1e-9) }, (_, i) => Math.min(1, kg - i))
const grams235 = (kg: number, pct: number) => fmt(kg * pct * 10, 0)
const coreNaturalTonnes = computed(() => (inventory('core').uraniumKg * balance.value.feedKg) / 1000)
</script>

<template>
  <div>
    <section class="scene-card" aria-label="การเสริมสมรรถนะด้วยกระบอกหมุน ทีละขั้นจนถึงเป้า">
      <div class="controls" role="group" aria-label="ควบคุมเวลา">
        <button class="primary" @click="playing ? pause() : play()">{{ playing ? '❚❚ หยุด' : reached && passes > 0 ? '↻ เริ่มอีกครั้ง' : '▶ เดินเวลา' }}</button>
        <button :disabled="reached" @click="skip">⏭ ข้ามไปถึงเป้า</button>
        <button @click="resetRun">↺ เริ่มใหม่</button>
        <label>เร่งเวลา
          <select v-model.number="speed">
            <option :value="1">1× ดูทีละขั้น</option>
            <option :value="5">5×</option>
            <option :value="20">20×</option>
          </select>
        </label>
      </div>
      <div class="enrich-settings">
        <span>เริ่มจาก ยูเรเนียมธรรมชาติ <b>{{ fmt(NATURAL * 100, 2) }}%</b></span>
        <label for="enrich-target">เป้า U-235</label>
        <input id="enrich-target" v-model.number="targetPct" type="range" min="1" :max="MAX_TARGET * 100" step="0.1" aria-describedby="enrich-target-help" />
        <output for="enrich-target">{{ fmt(targetPct) }}%</output>
        <small id="enrich-target-help">สูงสุด {{ MAX_TARGET * 100 }}% (เชื้อเพลิงโรงไฟฟ้า)</small>
      </div>

      <ol class="enrich-steps" aria-label="ขั้นตอนในหนึ่งขั้น">
        <li v-for="(s, i) in steps" :key="s.id" :class="{ active: phase === s.id }"><span>{{ i + 1 }}</span>{{ s.name }}</li>
      </ol>

      <svg class="stage enrich-stage" viewBox="0 0 640 330" role="img" :aria-label="`${captions[phase].title} U-235 ตอนนี้ ${fmt(currentPct, 2)}%`">
        <line :x1="CX" y1="20" :x2="CX" :y2="CY - R" class="pipe-line" />
        <line :x1="CX" :y1="CY + R" :x2="CX" y2="312" class="pipe-line" />
        <circle :cx="CX" :cy="CY" :r="R" class="drum" :class="{ spinning: playing && phase !== 'feed' }" />
        <circle :cx="CX" :cy="CY" :r="R * 0.55" class="drum-inner" />
        <circle v-for="(p, i) in positions" :key="i" :cx="p.x" :cy="p.y" r="6" :opacity="p.o" :class="isOrange[i] ? 'u235' : 'u238'" />
        <text class="label" :x="CX + 50" y="22">กลาง (เข้มขึ้น) → ขั้นถัดไป</text>
        <text class="label" :x="CX + 50" y="322">ขอบ (จางลง) → หางแร่</text>

        <g class="side-info">
        <circle cx="360" cy="60" r="6" class="u235" /><text class="label" x="374" y="65">²³⁵UF₆ มวล {{ UF6_MASS.u235 }} (เบากว่า)</text>
        <circle cx="360" cy="88" r="6" class="u238" /><text class="label" x="374" y="93">²³⁸UF₆ มวล {{ UF6_MASS.u238 }}</text>
        <text class="label muted-lbl" x="352" y="120">มวลต่างกันไม่ถึง 1%</text>
        <text class="label" x="352" y="160">ขั้นที่ {{ Math.min(Math.floor(passes) + 1, Math.ceil(needed)) }} จาก ~{{ Math.ceil(needed) }}</text>
        <text class="label" x="352" y="184">U-235 ตอนนี้ {{ fmt(currentPct, 2) }}%</text>
        <template v-if="showZones">
          <text class="label muted-lbl" x="352" y="216">ในภาพ: ช่วงกลาง ส้ม {{ zoneShare(true) }}%</text>
          <text class="label muted-lbl" x="352" y="238">ช่วงขอบ ส้ม {{ zoneShare(false) }}%</text>
        </template>
        <text class="label muted-lbl" x="352" y="290">ภาพขยายสัดส่วน U-235 ×{{ VIS }} และขยายการแยก</text>
        <text class="label muted-lbl" x="352" y="308">ให้มองเห็น ของจริงต่างกันน้อยกว่านี้มาก</text>
        </g>
      </svg>

      <div class="caption" aria-live="polite">
        <h2>{{ captions[phase].title }}</h2>
        <p>{{ captions[phase].body }}</p>
      </div>

      <svg class="chart enrich-chart" viewBox="0 0 640 200" role="img" :aria-label="`กราฟ U-235 ตามจำนวนขั้น ตอนนี้ ${fmt(currentPct, 2)}% เป้า ${fmt(targetPct)}%`">
        <line v-for="k in 6" :key="k" class="grid" :x1="CHART.x0" :x2="CHART.x1" :y1="py(k - 1)" :y2="py(k - 1)" />
        <text v-for="k in 6" :key="`t${k}`" class="tick" :x="CHART.x0 - 8" :y="py(k - 1) + 3" text-anchor="end">{{ k - 1 }}%</text>
        <text v-for="n in [0, 5, 10, 15, 20]" :key="`n${n}`" class="tick" :x="px(n)" y="188" text-anchor="middle">{{ n }}</text>
        <text class="tick" :x="CHART.x1" y="188" text-anchor="end">ขั้น →</text>
        <line class="target-line" :x1="CHART.x0" :x2="CHART.x1" :y1="py(targetPct)" :y2="py(targetPct)" />
        <text class="tick target-text" :x="CHART.x1" :y="py(targetPct) - 5" text-anchor="end">เป้า {{ fmt(targetPct) }}%</text>
        <polyline class="line-th" :points="curve" />
        <circle :cx="px(passes)" :cy="py(currentPct)" r="5" class="mark-dot" />
      </svg>
      <dl class="stats">
        <div><dt>ขั้นที่ผ่าน (เวลาจำลอง)</dt><dd>{{ fmt(passes) }} / {{ fmt(needed) }}</dd></div>
        <div><dt>U-235 ตอนนี้</dt><dd>{{ fmt(currentPct, 2) }}%</dd></div>
        <div><dt>ยูเรเนียมธรรมชาติต่อเชื้อเพลิง 1 กก. (หางแร่ 0.25%)</dt><dd>{{ fmt(targetFeedKg) }} กก.</dd></div>
      </dl>
      <p class="muted enrich-note">ภาพขยายสัดส่วน U-235 ×{{ VIS }} และขยายการแยกให้มองเห็น (มวล ²³⁵UF₆ {{ UF6_MASS.u235 }} กับ ²³⁸UF₆ {{ UF6_MASS.u238 }} ต่างกันไม่ถึง 1%) · แต่ละขั้นในแบบจำลองเพิ่มอัตราส่วน U-235 : U-238 {{ STAGE_GAIN }} เท่า เป็นค่าสมมุติเพื่อให้เห็นภาพ ไม่ใช่สมรรถนะหรือเวลาของเครื่องจริง</p>
    </section>

    <section class="scene-card enrich-balance" aria-labelledby="balance-title">
      <h2 id="balance-title">ได้เชื้อเพลิง 1 กก. ต้องใช้ยูเรเนียมธรรมชาติเท่าไร</h2>
      <div class="plant-controls enrich-controls">
        <label class="slider">U-235 ในเชื้อเพลิง <output>{{ fmt(productPct) }}%</output>
          <input v-model.number="productPct" type="range" min="3" max="5" step="0.1" />
        </label>
        <label class="slider">U-235 ที่เหลือในหางแร่ <output>{{ fmt(tailsPct, 2) }}%</output>
          <input v-model.number="tailsPct" type="range" min="0.15" max="0.35" step="0.05" />
        </label>
      </div>
      <div class="balance-rows">
        <div class="balance-row">
          <span class="balance-name">ยูเรเนียมธรรมชาติ<small>U-235 {{ fmt(NATURAL * 100, 2) }}%</small></span>
          <span class="kg-blocks"><i v-for="(f, i) in blocks(balance.feedKg)" :key="i" class="kg natural" :style="{ width: `${f * 22}px` }"></i></span>
          <span class="balance-num">{{ fmt(balance.feedKg) }} กก.<small>U-235 {{ grams235(balance.feedKg, NATURAL * 100) }} ก.</small></span>
        </div>
        <div class="balance-row">
          <span class="balance-name">เชื้อเพลิง (ไปทำเม็ด)<small>U-235 {{ fmt(productPct) }}%</small></span>
          <span class="kg-blocks"><i class="kg product"></i></span>
          <span class="balance-num">1.0 กก.<small>U-235 {{ grams235(1, productPct) }} ก.</small></span>
        </div>
        <div class="balance-row">
          <span class="balance-name">หางแร่ (ยูเรเนียมด้อยสมรรถนะ)<small>U-235 {{ fmt(tailsPct, 2) }}%</small></span>
          <span class="kg-blocks"><i v-for="(f, i) in blocks(balance.tailsKg)" :key="i" class="kg tails" :style="{ width: `${f * 22}px` }"></i></span>
          <span class="balance-num">{{ fmt(balance.tailsKg) }} กก.<small>U-235 {{ grams235(balance.tailsKg, tailsPct) }} ก.</small></span>
        </div>
      </div>
      <p class="muted">หนึ่งช่อง = 1 กก. U-235 ที่เข้าไปเท่ากับที่ออกมาสองทาง (เชื้อเพลิง + หางแร่) อยากได้เชื้อเพลิงเข้มขึ้นต้องใช้ยูเรเนียมธรรมชาติมากขึ้น ส่วนการรีด U-235 จากหางแร่ให้เหลือน้อยลงประหยัดยูเรเนียมธรรมชาติ แต่ต้องผ่านเครื่องมากขึ้น ทั้งแกนปฏิกรณ์ในบทถัดไป (ยูเรเนียม ~90 ตัน) จึงมาจากยูเรเนียมธรรมชาติราว {{ fmt(coreNaturalTonnes, 0) }} ตัน</p>
    </section>

    <section class="notes">
      <p><b>ทางเดินของยูเรเนียม:</b> ขุดแร่และสกัดเป็นผงสีเหลือง (yellowcake) → เปลี่ยนเป็นก๊าซ UF₆ → เสริมสมรรถนะจาก 0.7% เป็น ~3–5% → เปลี่ยนกลับเป็นผง UO₂ → อัดเป็นเม็ดเชื้อเพลิง (บทถัดไป)</p>
      <p><b>ทำไมต้องเสริม:</b> เครื่องปฏิกรณ์ที่ใช้น้ำธรรมดาเป็นตัวหน่วงเสียนิวตรอนให้ไฮโดรเจนในน้ำจับไปส่วนหนึ่ง ถ้าใช้ยูเรเนียมธรรมชาติ ลูกโซ่จะต่อกันไม่ได้ (k &lt; 1) การเพิ่ม U-235 เป็นไม่กี่เปอร์เซ็นต์ทำให้นิวตรอนช้ามีโอกาสเจอ U-235 มากพอ</p>
      <p class="muted">เชื้อเพลิงโรงไฟฟ้าเป็นยูเรเนียมเสริมสมรรถนะต่ำ ระเบิดแบบอาวุธนิวเคลียร์ไม่ได้ โรงงานเสริมสมรรถนะอยู่ภายใต้การตรวจสอบของ IAEA ภาพนี้แสดงหลักการเท่านั้น ไม่ใช่การออกแบบหรือการเดินเครื่องจริง</p>
    </section>
  </div>
</template>
