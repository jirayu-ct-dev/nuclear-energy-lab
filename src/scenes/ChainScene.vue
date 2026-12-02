<script setup lang="ts">
import { computed, onDeactivated, onMounted, onUnmounted, ref } from 'vue'
import { addNeutron, advance, COOLING_RATE, createSim, FIELD, FISSION_ENERGY_J, fissionsIn, heatFraction, isSettled, MAX_ABSORB_RATE } from '../models/fission.js'

const canvas = ref<HTMLCanvasElement | null>(null)
const playing = ref(false)
const speed = ref(1)
const absorbPercent = ref(20)
const stats = ref({ fissions: 0, rate: 0, trend: 'none' as Trend, moving: 1, absorbed: 0, escaped: 0, heat: 0, storedJ: 0, coolW: 0, settled: false })
const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches

type Trend = 'none' | 'up' | 'steady' | 'down'
const absorbRate = () => (absorbPercent.value / 100) * MAX_ABSORB_RATE
let sim = createSim(absorbRate())
let frameId = 0
let lastFrame = 0

// a nucleus is drawn as a small cluster of representative dots (not 235 real nucleons)
const cluster = (count: number, protonShare: number, radius: number) =>
  Array.from({ length: count }, (_, i) => {
    const r = radius * Math.sqrt((i + 0.5) / count)
    const a = i * 2.399963229728653
    const proton = Math.floor((i + 1) * protonShare) > Math.floor(i * protonShare)
    return { x: r * Math.cos(a), y: r * Math.sin(a), proton }
  })
const uraniumDots = cluster(21, 92 / 235, 11)
const lightDots = cluster(9, 36 / 92, 6.5)
const heavyDots = cluster(13, 56 / 141, 7.5)

const PROTON = '#df9460'
const NEUTRON = '#76aeb6'
const FREE_NEUTRON = '#2f7f8c'

// grey -> amber -> red as heat rises
const atomColor = (f: number) => {
  const mix = (a: number[], b: number[], t: number) => a.map((v, i) => Math.round(v + (b[i]! - v) * t))
  const c = f < 0.5 ? mix([210, 216, 212], [233, 163, 93], f * 2) : mix([233, 163, 93], [205, 72, 52], Math.min(1, (f - 0.5) * 2))
  return `rgb(${c.join(',')})`
}

const drawDots = (ctx: CanvasRenderingContext2D, dots: { x: number; y: number; proton: boolean }[], x: number, y: number, r: number) => {
  for (const d of dots) {
    ctx.fillStyle = d.proton ? PROTON : NEUTRON
    ctx.beginPath()
    ctx.arc(x + d.x, y + d.y, r, 0, Math.PI * 2)
    ctx.fill()
  }
}

const draw = () => {
  const el = canvas.value
  const ctx = el?.getContext('2d')
  if (!el || !ctx) return
  const dpr = window.devicePixelRatio || 1
  if (el.width !== FIELD.width * dpr) {
    el.width = FIELD.width * dpr
    el.height = FIELD.height * dpr
  }
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
  ctx.fillStyle = '#fbfcf9'
  ctx.fillRect(0, 0, FIELD.width, FIELD.height)

  const heat = heatFraction(sim)
  // surrounding atoms vibrate harder as heat rises (frozen when paused, off for reduced motion)
  const amp = reduceMotion ? 0 : heat * 4
  ctx.fillStyle = atomColor(heat)
  sim.atoms.forEach((a, i) => {
    ctx.beginPath()
    ctx.arc(a.x + amp * Math.sin(sim.time * 37 + i * 1.7), a.y + amp * Math.cos(sim.time * 41 + i * 2.3), 3.2, 0, Math.PI * 2)
    ctx.fill()
  })

  for (const m of sim.marks) {
    const fade = 1 - m.age / 0.8
    ctx.lineWidth = m.kind === 'flash' ? 2 : 2.5
    ctx.beginPath()
    if (m.kind === 'flash') {
      ctx.strokeStyle = `rgba(154,111,184,${fade})`
      ctx.arc(m.x, m.y, 10 + m.age * 40, 0, Math.PI * 2)
    } else {
      ctx.strokeStyle = `rgba(192,86,63,${fade})`
      ctx.moveTo(m.x - 5, m.y - 5)
      ctx.lineTo(m.x + 5, m.y + 5)
      ctx.moveTo(m.x + 5, m.y - 5)
      ctx.lineTo(m.x - 5, m.y + 5)
    }
    ctx.stroke()
  }

  for (const n of sim.nuclei) if (n.splitAt === null) drawDots(ctx, uraniumDots, n.x, n.y, 2.5)
  for (const f of sim.fragments) {
    ctx.globalAlpha = Math.min(1, f.energy / 0.08) // fade out once the fragment has handed over its energy
    drawDots(ctx, f.light ? lightDots : heavyDots, f.x, f.y, 2.2)
  }
  ctx.globalAlpha = 1

  for (const n of sim.neutrons) {
    ctx.strokeStyle = 'rgba(47,127,140,.35)'
    ctx.lineWidth = 2
    ctx.beginPath()
    ctx.moveTo(n.x, n.y)
    ctx.lineTo(n.x - n.vx * 0.12, n.y - n.vy * 0.12)
    ctx.stroke()
    ctx.fillStyle = FREE_NEUTRON
    ctx.strokeStyle = '#fff'
    ctx.lineWidth = 1.5
    ctx.beginPath()
    ctx.arc(n.x, n.y, 4.5, 0, Math.PI * 2)
    ctx.fill()
    ctx.stroke()
  }
}

// compare the last 2 s with the 2 s before it; small counts are noisy, so allow some slack
const trendOf = (): Trend => {
  const recent = fissionsIn(sim, 2)
  const before = fissionsIn(sim, 2, 2)
  if (!recent) return before ? 'down' : 'none'
  if (recent > before * 1.3 + 1) return 'up'
  if (recent < before * 0.7 - 1) return 'down'
  return 'steady'
}

const syncStats = () => {
  stats.value = {
    fissions: sim.counts.fissions,
    rate: fissionsIn(sim, 1),
    trend: trendOf(),
    moving: sim.neutrons.length,
    absorbed: sim.counts.absorbed,
    escaped: sim.counts.escaped,
    heat: heatFraction(sim),
    storedJ: sim.heat * FISSION_ENERGY_J,
    coolW: COOLING_RATE * sim.heat * FISSION_ENERGY_J,
    settled: isSettled(sim),
  }
}

const pause = () => {
  cancelAnimationFrame(frameId)
  playing.value = false
}

const tick = (now: number) => {
  if (!lastFrame) lastFrame = now
  const wall = Math.min(0.05, (now - lastFrame) / 1000)
  lastFrame = now
  advance(sim, wall * speed.value)
  draw()
  syncStats()
  if (stats.value.settled) return pause()
  frameId = requestAnimationFrame(tick)
}

const restart = () => {
  pause()
  sim = createSim(absorbRate())
  draw()
  syncStats()
}

const play = () => {
  if (stats.value.settled) restart()
  playing.value = true
  lastFrame = 0
  frameId = requestAnimationFrame(tick)
}

const setAbsorb = () => {
  sim.absorbRate = absorbRate()
}

const fireNeutron = () => {
  addNeutron(sim)
  syncStats()
  if (!playing.value) {
    playing.value = true
    lastFrame = 0
    frameId = requestAnimationFrame(tick)
  }
}

const stepOnce = () => {
  pause()
  advance(sim, 0.25)
  draw()
  syncStats()
}

onMounted(draw)
onUnmounted(() => cancelAnimationFrame(frameId))
onDeactivated(pause)

const superscript = (n: number) => String(n).replace(/[-\d]/g, (c) => '⁻⁰¹²³⁴⁵⁶⁷⁸⁹'['-0123456789'.indexOf(c)]!)
const energyText = computed(() => {
  const joules = stats.value.fissions * FISSION_ENERGY_J
  if (!joules) return '0 J'
  const exp = Math.floor(Math.log10(joules))
  return `${(joules / 10 ** exp).toFixed(1)} × 10${superscript(exp)} J`
})
// SI prefix so tiny energies read as 641 pJ rather than 6.41 × 10⁻¹⁰ J
const si = (v: number, unit: string) => {
  if (!v) return `0 ${unit}`
  const [scale, prefix] = ([[1, ''], [1e-3, 'm'], [1e-6, 'µ'], [1e-9, 'n'], [1e-12, 'p']] as const).find(([k]) => v >= k) ?? [1e-12, 'p']
  return `${Number((v / scale).toPrecision(3)).toLocaleString('th-TH')} ${prefix}${unit}`
}
const genW = computed(() => stats.value.rate * FISSION_ENERGY_J)
const heatLevel = computed(() => (stats.value.heat < 0.15 ? 'เย็น' : stats.value.heat < 0.45 ? 'อุ่น' : stats.value.heat < 0.75 ? 'ร้อน' : 'ร้อนมาก'))

const trendText: Record<Trend, string> = { none: '—', up: 'เพิ่มขึ้น', steady: 'คงที่', down: 'ลดลง' }

const caption = computed(() => {
  const s = stats.value
  if (s.fissions === 0 && s.moving) return { title: 'นิวตรอนอิสระเคลื่อนเข้าหา U-235', body: 'นิวเคลียส U-235 มีโปรตอน 92 ตัว (ส้ม) และนิวตรอน 143 ตัว (ฟ้า) ภาพวาดเป็นกลุ่มจุดตัวแทน กดเล่นเพื่อปล่อยนิวตรอนตัวแรกจากขอบซ้าย' }
  if (s.fissions === 1 && s.moving) return { title: 'ฟิชชันครั้งแรก', body: 'U-235 จับนิวตรอนกลายเป็น U-236* (สถานะกระตุ้น) แล้วแตกเป็นนิวเคลียสเล็กสองส่วน พร้อมนิวตรอนใหม่ 2–3 ตัวและรังสีแกมมา (วงสีม่วง)' }
  if (s.moving && s.trend === 'up') return { title: 'ลูกโซ่ขยายออก', body: 'โดยเฉลี่ย ฟิชชันหนึ่งครั้งทำให้เกิดฟิชชันใหม่มากกว่า 1 ครั้ง อัตราจึงเพิ่มขึ้น จนชนเพดานเมื่อนิวเคลียสในภาพแตกเร็วกว่าที่ถูกแทนที่ เพิ่มการดูดกลืนเพื่อคุม' }
  if (s.moving && s.trend === 'down') return { title: 'ลูกโซ่ลดลง', body: 'นิวตรอนถูกดูดกลืนหรือหลุดออกมากเกินไป ฟิชชันหนึ่งครั้งทำให้เกิดฟิชชันใหม่น้อยกว่า 1 ครั้ง ลูกโซ่จะค่อย ๆ ดับ ลดการดูดกลืนถ้าต้องการรักษาไว้' }
  if (s.moving) return { title: 'ลูกโซ่คงที่', body: 'ฟิชชันหนึ่งครั้งทำให้เกิดฟิชชันใหม่ประมาณ 1 ครั้ง อัตราจึงคงที่ และความร้อนเข้าเท่ากับที่สารหล่อเย็นพาออก นี่คือสภาวะที่โรงไฟฟ้าต้องการ คงที่ไม่ได้แปลว่ากำลังต่ำ: โรงไฟฟ้าเดินเครื่องเต็มกำลัง 3,000 MW ก็อยู่ในสภาวะคงที่แบบนี้ และไม่ต้องเร่งเพิ่มเพื่อรักษากำลัง' }
  if (!s.settled) return { title: 'ลูกโซ่หยุดแล้ว แต่ยังมีความร้อน', body: 'ไม่มีนิวตรอนเหลือ ฟิชชันจึงหยุด แต่วัสดุยังร้อนและสารหล่อเย็นกำลังพาความร้อนออก เศษฟิชชันยังเป็นสารกัมมันตรังสีที่สลายตัวต่อไป' }
  return { title: 'ลูกโซ่หยุดและเย็นลงแล้ว', body: 'ลองลดการดูดกลืนแล้วกด “ยิงนิวตรอนเพิ่ม” เพื่อเริ่มลูกโซ่ใหม่ หรือเพิ่มการดูดกลืนเพื่อดูว่าลูกโซ่ดับเร็วแค่ไหน' }
})
</script>

<template>
  <div>
  <section class="scene-card" aria-label="ภาพเคลื่อนไหวฟิชชันลูกโซ่">
    <div class="controls" role="group" aria-label="ควบคุมภาพเคลื่อนไหว">
      <button class="primary" @click="playing ? pause() : play()">{{ playing ? '❚❚ หยุด' : stats.settled ? '↻ เล่นอีกครั้ง' : '▶ เล่น' }}</button>
      <button @click="stepOnce">ทีละนิด +0.25s</button>
      <button @click="fireNeutron">ยิงนิวตรอนเพิ่ม</button>
      <button @click="restart">↺ เริ่มใหม่</button>
      <label>ความเร็ว
        <select v-model.number="speed">
          <option :value="0.5">0.5×</option>
          <option :value="1">1×</option>
          <option :value="2">2×</option>
        </select>
      </label>
    </div>

    <div class="absorb-control">
      <label for="absorb">การดูดกลืนนิวตรอน <small>(เช่น แท่งควบคุม)</small></label>
      <input id="absorb" v-model.number="absorbPercent" type="range" min="0" max="100" step="5" aria-describedby="absorb-help" @input="setAbsorb" />
      <output for="absorb">{{ absorbPercent }}%</output>
      <p id="absorb-help">มาก → นิวตรอนถูกดูดกลืนก่อนถึง U-235 ลูกโซ่ลดลงหรือดับ · น้อย → ลูกโซ่ขยาย ปรับได้ระหว่างเล่น</p>
    </div>

    <div class="stage-row">
      <canvas ref="canvas" class="stage" role="img" aria-label="นิวตรอนชนนิวเคลียสยูเรเนียม-235 แตกตัว ปล่อยนิวตรอนไปชนนิวเคลียสอื่นต่อเป็นลูกโซ่ อะตอมรอบข้างสั่นและเปลี่ยนสีตามความร้อน"></canvas>
      <div class="thermo" role="meter" aria-label="หลอดความร้อน" :aria-valuenow="Math.round(stats.heat * 100)" aria-valuemin="0" aria-valuemax="100" :aria-valuetext="`ความร้อน${heatLevel}`">
        <span class="thermo-label">ความร้อน</span>
        <div class="thermo-tube"><div class="thermo-fill" :style="{ height: `${Math.min(100, stats.heat * 100)}%` }"></div></div>
        <div class="thermo-bulb"></div>
        <strong>{{ heatLevel }}</strong>
        <small class="thermo-j">{{ si(stats.storedJ, 'J') }}</small>
      </div>
    </div>

    <dl class="stats">
      <div><dt>อัตราฟิชชัน (/วินาทีภาพ)</dt><dd>{{ stats.rate }}</dd></div>
      <div><dt>แนวโน้ม</dt><dd :class="`trend-${stats.trend}`">{{ trendText[stats.trend] }}</dd></div>
      <div><dt>ฟิชชันทั้งหมด</dt><dd>{{ stats.fissions }}</dd></div>
      <div><dt>นิวตรอนเคลื่อนที่</dt><dd>{{ stats.moving }}</dd></div>
      <div><dt>ถูกดูดกลืน ✕</dt><dd>{{ stats.absorbed }}</dd></div>
      <div><dt>หลุดออก</dt><dd>{{ stats.escaped }}</dd></div>
      <div><dt>พลังงานที่ปล่อย (200 MeV/ครั้ง)</dt><dd>{{ energyText }}</dd></div>
      <div><dt>กำลังความร้อนที่เกิด *</dt><dd>{{ si(genW, 'W') }}</dd></div>
      <div><dt>สารหล่อเย็นพาออก *</dt><dd>{{ si(stats.coolW, 'W') }}</dd></div>
    </dl>

    <div class="legend">
      <span><i class="dot proton"></i>p⁺ โปรตอน</span>
      <span><i class="dot neutron"></i>n⁰ นิวตรอนในนิวเคลียส</span>
      <span><i class="dot free"></i>นิวตรอนอิสระ</span>
      <span><i class="dot heat"></i>อะตอมรอบข้าง (เข้มขึ้นเมื่อร้อน)</span>
      <span class="note">จุดเป็นตัวแทน ขนาด ระยะ และเวลาไม่ใช่สเกลจริง</span>
    </div>

    <div class="caption" aria-live="polite">
      <h2>{{ caption.title }}</h2>
      <p>{{ caption.body }}</p>
    </div>
  </section>

  <section class="notes">
    <p class="equation-line"><b>สมการตัวอย่าง:</b> ²³⁵₉₂U + ¹₀n → ²³⁶₉₂U* → ⁹²₃₆Kr + ¹⁴¹₅₆Ba + 3 ¹₀n + พลังงาน</p>
    <p>เลขมวล 235 + 1 = 92 + 141 + 3 = 236 และเลขอะตอม 92 = 36 + 56 ผลผลิตจริงมีได้หลายคู่ และนิวตรอนที่ปล่อยมี 2–3 ตัว (เฉลี่ยราว 2.4)</p>
    <p><b>นิวตรอนไปชนอะไร:</b> นิวตรอนใหม่ไปชน U-235 ตัวอื่นที่ยังไม่แตก ส่วนเศษนิวเคลียสที่แตกแล้ว (เช่น Kr, Ba) ไม่แตกต่อ แต่จะสลายตัวปล่อยรังสีต่อไป</p>
    <p><b>ความร้อนมาจากไหน:</b> พลังงานส่วนใหญ่อยู่ในความเร็วของเศษนิวเคลียส เมื่อมันชนอะตอมรอบข้างจนช้าลง อะตอมเหล่านั้นสั่นแรงขึ้น นั่นคืออุณหภูมิที่สูงขึ้น สารหล่อเย็นพาความร้อนออกตลอด หลอดความร้อนจึงสูงขึ้นเมื่อฟิชชันเร็วกว่าการระบาย และคงที่เมื่อเท่ากัน หลอดแสดงระดับเชิงเปรียบเทียบ ไม่ใช่องศาจริง</p>
    <p><b>นิวตรอนตัวแรกมาจากไหน:</b> ปุ่ม “ยิงนิวตรอนเพิ่ม” เป็นทางลัดของภาพนี้ ของจริงไม่มีปืนยิงนิวตรอน ในเชื้อเพลิงมีนิวตรอนเกิดเองอยู่เสมอ เช่น U-238 แตกตัวเองนาน ๆ ครั้ง และตอนเริ่มเดินเครื่องมีแท่งต้นกำเนิดนิวตรอนเล็ก ๆ ใส่ไว้ในแกนให้เครื่องวัดเห็นจำนวนนิวตรอน ตอนแท่งควบคุมสอดอยู่ นิวตรอนเหล่านี้ทำให้เกิดฟิชชันได้บ้าง แต่ลูกโซ่ดับเองทุกครั้ง (ลองเลื่อนการดูดกลืนสูงแล้วกดยิง) เมื่อดึงแท่งขึ้นจนแต่ละรุ่นมีนิวตรอนมากกว่ารุ่นก่อนเล็กน้อย นิวตรอนที่มีอยู่แล้วก็ทวีจำนวนจนเครื่องเดิน หลังเดินแล้ว นิวตรอนรุ่นต่อไปมาจากฟิชชันเอง</p>
    <p><b>หน่วยของความร้อน:</b> ฟิชชันหนึ่งครั้งให้พลังงานราว 200 MeV = 3.2 × 10⁻¹¹ จูล ตัวเลขใต้หลอดคือความร้อนที่ยังสะสมอยู่ในวัสดุ (จูล) ส่วน “กำลังความร้อน” คือจูลต่อวินาที = วัตต์ (*นับ 1 วินาทีในภาพเป็น 1 วินาทีจริง ทั้งที่ในภาพลูกโซ่ถูกทำให้ช้าลงมาก) ฟิชชันไม่กี่สิบครั้งจึงได้แค่ระดับพิโควัตต์ (10⁻¹² W) ต้องเกิดฟิชชันราว 3 × 10¹⁰ ครั้งต่อวินาทีถึงจะได้ 1 วัตต์ และแกนปฏิกรณ์ 3,000 MW เกิดราว 10²⁰ ครั้งต่อวินาที หลอดไม่บอกเป็นองศา เพราะอุณหภูมิขึ้นกับมวลของวัสดุที่รับความร้อน ซึ่งภาพนี้ไม่ได้กำหนด</p>
    <p><b>เชื้อเพลิงในภาพ:</b> นิวเคลียสที่แตกแล้วจะถูกแทนด้วย U-235 ใหม่ในอีกไม่กี่วินาที เพราะเชื้อเพลิงจริงมีนิวเคลียสมากมหาศาล จุดในภาพเป็นแค่ตัวแทน ส่วนนิวตรอนที่หลุดออกขอบภาพคือที่หลุดออกจากเชื้อเพลิง</p>
    <p class="muted">ภาพนี้ไม่ใช่ตัวจำลองเครื่องปฏิกรณ์ ในเครื่องปฏิกรณ์จริงน้ำช่วยชะลอนิวตรอน และแท่งควบคุมคุมให้ลูกโซ่คงที่ ไม่ลุกลามแบบในภาพ</p>
  </section>
  </div>
</template>
