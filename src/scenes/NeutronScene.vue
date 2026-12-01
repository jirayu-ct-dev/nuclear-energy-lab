<script setup lang="ts">
import { computed, onDeactivated, onUnmounted, ref, watch } from 'vue'
import { BIRTH_ROD, buildJourney, FATE_TOTAL, FATES, FIELD, pickFate, RESONANCE_EV, ROD_RADIUS, RODS, speedKmS, THERMAL_EV } from '../models/neutron.js'

type FateId = (typeof FATES)[number]['id']

const fate = ref<FateId>('fission')
const seed = ref(1)
const journey = computed(() => buildJourney(fate.value, seed.value))
const playing = ref(false)
const speed = ref(1)
const dist = ref(0)
const showLabels = ref(true)
const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches
let stopAt: number | null = null
let frameId = 0
let lastFrame = 0

// fuel rods hold U-238 with a few U-235 atoms mixed evenly through the pellet (~4%)
const rodAtoms = Array.from({ length: 48 }, (_, i) => {
  const r = (ROD_RADIUS - 5) * Math.sqrt((i + 0.5) / 48)
  const a = i * 2.399963229728653
  return { x: r * Math.cos(a), y: r * Math.sin(a), u235: i % 24 === 7 }
})

const logEv = (ev: number) => Math.log10(ev)
const MIN_LOG = logEv(THERMAL_EV)
const MAX_LOG = logEv(2e6)
const energyColor = (ev: number) => {
  const t = (logEv(ev) - MIN_LOG) / (MAX_LOG - MIN_LOG) // 1 fast, 0 thermal
  return `hsl(${Math.round(210 - t * 200)} 70% ${Math.round(42 + (1 - t) * 6)}%)`
}

const segments = computed(() => {
  const pts = journey.value.points
  let start = 0
  return pts.slice(1).map((p, i) => {
    const a = pts[i]!
    const length = Math.hypot(p.x - a.x, p.y - a.y)
    const seg = { a, b: p, start, length, ev: a.ev }
    start += length
    return seg
  })
})
const total = computed(() => segments.value.at(-1)!.start + segments.value.at(-1)!.length)
// index of the last corner the neutron has passed
const passed = computed(() => segments.value.filter((s) => dist.value >= s.start + s.length - 1e-6).length)
const done = computed(() => dist.value >= total.value - 1e-6)
const position = computed(() => {
  const seg = segments.value.find((s) => dist.value < s.start + s.length) ?? segments.value.at(-1)!
  const t = Math.min(1, Math.max(0, (dist.value - seg.start) / seg.length))
  return { x: seg.a.x + (seg.b.x - seg.a.x) * t, y: seg.a.y + (seg.b.y - seg.a.y) * t }
})
const point = computed(() => journey.value.points[passed.value]!)
const ev = computed(() => point.value.ev)
const corners = computed(() => journey.value.points.filter((p) => p.collision).length)
const collisionsSoFar = computed(() => {
  const seen = journey.value.points.slice(0, passed.value + 1).filter((p) => p.collision).length
  return corners.value ? Math.round((seen / corners.value) * journey.value.collisions) : 0
})

// visual speed follows the log of real speed: fast neutrons dash, thermal ones crawl
const visualSpeed = (e: number) => 45 + 26 * (logEv(e) - MIN_LOG)

const tick = (now: number) => {
  if (!lastFrame) lastFrame = now
  const dt = Math.min(0.05, (now - lastFrame) / 1000)
  lastFrame = now
  const seg = segments.value.find((s) => dist.value < s.start + s.length) ?? segments.value.at(-1)!
  dist.value = Math.min(total.value, dist.value + visualSpeed(seg.ev) * dt * speed.value)
  if (stopAt !== null && dist.value >= stopAt) {
    dist.value = stopAt
    stopAt = null
    return pause()
  }
  if (done.value) return pause()
  frameId = requestAnimationFrame(tick)
}

const run = () => {
  playing.value = true
  lastFrame = 0
  frameId = requestAnimationFrame(tick)
}
const pause = () => {
  cancelAnimationFrame(frameId)
  playing.value = false
}
const nextCorner = () => {
  const seg = segments.value.find((s) => dist.value < s.start + s.length - 1e-6)
  return seg ? seg.start + seg.length : total.value
}
const next = () => {
  pause()
  if (done.value) return
  if (reduceMotion) {
    dist.value = nextCorner()
    return
  }
  stopAt = nextCorner()
  run()
}
const togglePlay = () => {
  if (playing.value) return pause()
  if (done.value) dist.value = 0
  if (reduceMotion) return next()
  stopAt = null
  run()
}
const restart = () => {
  pause()
  stopAt = null
  dist.value = 0
}
const choose = (id: FateId) => {
  fate.value = id
  seed.value += 1
}
const randomFate = () => choose(pickFate(Math.random()) as FateId)

watch(journey, restart)
onDeactivated(pause)
onUnmounted(pause)

const fateInfo = computed(() => FATES.find((f) => f.id === fate.value)!)
const percent = (count: number) => ((count / FATE_TOTAL) * 100).toFixed(1)
const zone = computed(() => (ev.value > 1e5 ? 'เร็ว' : ev.value > 1 ? 'กำลังช้าลง' : 'ช้า (นิวตรอนความร้อน)'))
const speedText = computed(() => {
  const v = speedKmS(ev.value)
  return v >= 100 ? `${Math.round(v).toLocaleString('th-TH')} กม./วินาที` : `${v.toFixed(1)} กม./วินาที`
})
const meterLeft = computed(() => `${((logEv(ev.value) - MIN_LOG) / (MAX_LOG - MIN_LOG)) * 100}%`)
const resonanceLeft = `${((logEv(1) - MIN_LOG) / (MAX_LOG - MIN_LOG)) * 100}%`
const resonanceWidth = `${((logEv(1000) - logEv(1)) / (MAX_LOG - MIN_LOG)) * 100}%`

const endings: Record<FateId, { title: string; body: string; reaction: string }> = {
  fission: {
    title: 'U-235 จับนิวตรอนช้า แล้วเกิดฟิชชัน',
    body: 'นิวตรอนช้าเข้าแท่งเชื้อเพลิงแล้วถูก U-235 จับ กลายเป็น U-236* แตกเป็นสองส่วน ปล่อยนิวตรอนเร็วใหม่ 2–3 ตัวและความร้อน นิวตรอนใหม่เริ่มชีวิตแบบเดียวกันอีกรอบ ดูการต่อกันหลายรอบได้ในบท “ลูกโซ่และความร้อน”',
    reaction: '²³⁵U + n → ²³⁶U* → เศษฟิชชัน + 2–3 n + พลังงาน',
  },
  'fuel-capture': {
    title: 'ถูกจับในเชื้อเพลิง แต่ไม่แตก',
    body: 'นิวตรอนช้าเข้าแท่งแล้วไปโดน U-238 (มีถึง ~96%) หรือ U-235 จับไว้เฉย ๆ โดยไม่แตก (ราว 1 ใน 6 ครั้งที่ U-235 จับ) U-238 ที่จับนิวตรอนจะสลายต่อเป็น Pu-239 ภายในไม่กี่วัน ซึ่งแตกตัวได้ในภายหลัง',
    reaction: '²³⁸U + n → ²³⁹U → (β) ²³⁹Np → (β) ²³⁹Pu',
  },
  resonance: {
    title: 'U-238 จับไว้ระหว่างกำลังช้าลง',
    body: `ระหว่างชะลอ นิวตรอนต้องผ่านพลังงานช่วงกลาง (เช่น ~${RESONANCE_EV} eV) ซึ่ง U-238 จับได้เก่งมาก ถ้าตอนนั้นเข้าไปในแท่งพอดีก็ถูกจับ แท่งที่บางและมีน้ำล้อมช่วยให้นิวตรอนส่วนใหญ่ผ่านช่วงนี้ขณะอยู่ในน้ำ เชื้อเพลิงยิ่งร้อน ช่วงนี้ยิ่งกว้าง (Doppler) จับได้มากขึ้น`,
    reaction: '²³⁸U + n → ²³⁹U → (β) ²³⁹Np → (β) ²³⁹Pu',
  },
  'non-fuel': {
    title: 'แท่งควบคุมจับไว้',
    body: 'แท่งควบคุมมีโบรอน-10 ซึ่งจับนิวตรอนช้าได้เก่งมาก การเลื่อนแท่งเข้าออกจึงคุม k ได้ ใน PWR ยังละลายกรดบอริกในน้ำด้วย นิวตรอนบางส่วนยังถูกไฮโดรเจนในน้ำหรือโลหะโครงสร้างจับไป',
    reaction: '¹⁰B + n → ⁴He + ⁷Li',
  },
  'fast-leak': {
    title: 'หลุดออกนอกแกนขณะยังเร็ว',
    body: 'นิวตรอนเร็ววิ่งได้ไกลก่อนชนแต่ละครั้ง ถ้าเกิดใกล้ขอบแกนก็หลุดออกไปก่อนจะช้าลง แล้วไปถูกจับในผนังถังปฏิกรณ์ น้ำ หรือคอนกรีตกำบัง แกนยิ่งใหญ่ สัดส่วนที่หลุดยิ่งน้อย',
    reaction: 'ออกนอกแกน → ถูกจับในวัสดุกำบัง',
  },
  'thermal-leak': {
    title: 'หลุดออกนอกแกนหลังช้าแล้ว',
    body: 'นิวตรอนช้าแล้วแต่ยังเคลื่อนที่สุ่มไปมา และบังเอิญออกนอกขอบแกนก่อนเจอแท่งเชื้อเพลิง จึงไปถูกจับในวัสดุรอบนอก',
    reaction: 'ออกนอกแกน → ถูกจับในวัสดุกำบัง',
  },
}

const caption = computed(() => {
  if (done.value) return endings[fate.value]
  if (dist.value === 0) return { title: 'นิวตรอนเกิดจากฟิชชันในแท่งเชื้อเพลิง', body: 'นิวตรอนใหม่วิ่งเร็วราว 20,000 กม./วินาที ที่ความเร็วนี้แทบไม่มีนิวเคลียสไหนจับได้ทัน มันจึงวิ่งทะลุเนื้อเชื้อเพลิงออกไปได้ง่าย', reaction: '' }
  const stage = journey.value.points[passed.value + 1]?.stage
  if (stage === 'exit') return { title: 'นิวตรอนเร็วออกจากแท่ง', body: 'แท่งเชื้อเพลิงหนาแค่ราว 1 ซม. นิวตรอนเร็วจึงทะลุออกไปในน้ำที่ล้อมรอบได้ง่าย', reaction: '' }
  if (stage === 'slowing')
    return {
      title: `ชนไฮโดรเจนในน้ำ ช้าลงทีละครั้ง (${collisionsSoFar.value} ครั้ง)`,
      body: ev.value < 1000 && ev.value > 1
        ? 'ตอนนี้อยู่ในช่วงพลังงานที่ U-238 จับเก่ง ถ้าเข้าไปในแท่งตอนนี้อาจถูกจับได้ แต่ส่วนใหญ่ยังอยู่ในน้ำ'
        : 'นิวเคลียสไฮโดรเจนหนักพอ ๆ กับนิวตรอน ชนแต่ละครั้งเหมือนลูกบิลเลียดชนลูกที่หนักเท่ากัน เสียความเร็วไปมาก ส่วนยูเรเนียมหนักกว่า 235 เท่า ชนแล้วแค่เด้ง ช้าลงไม่ได้ น้ำจึงเป็น “ตัวหน่วง”',
      reaction: '',
    }
  return { title: 'ช้าแล้ว: นิวตรอนความร้อน', body: 'ความเร็วเหลือราว 2 กม./วินาที เท่ากับการสั่นของโมเลกุลน้ำ จึงไม่ช้าลงอีก เคลื่อนที่สุ่มไปมาจนเข้าแท่งใดแท่งหนึ่ง ที่ความเร็วนี้ U-235 จับได้ดีกว่า U-238 ราว 200 เท่าต่ออะตอม', reaction: '' }
})
</script>

<template>
  <div>
    <section class="scene-card" aria-label="ภาพตัดขวางแท่งเชื้อเพลิงกับน้ำ และเส้นทางของนิวตรอนหนึ่งตัว">
      <div class="controls" role="group" aria-label="ควบคุมภาพเคลื่อนไหว">
        <button class="primary" @click="togglePlay">{{ playing ? '❚❚ หยุด' : done ? '↻ ดูอีกครั้ง' : '▶ เล่น' }}</button>
        <button :disabled="done" @click="next">จุดถัดไป →</button>
        <button @click="restart">↺ เริ่มใหม่</button>
        <label>ความเร็ว
          <select v-model.number="speed">
            <option :value="0.5">0.5×</option>
            <option :value="1">1×</option>
            <option :value="2">2×</option>
          </select>
        </label>
        <label class="toggle"><input v-model="showLabels" type="checkbox" /> ป้ายกำกับ</label>
      </div>

      <svg class="stage" :class="{ 'hide-labels': !showLabels }" :viewBox="`0 0 ${FIELD.width} ${FIELD.height}`" role="img" aria-labelledby="nj-title nj-desc">
        <title id="nj-title">ภาพตัดขวางแท่งเชื้อเพลิงในน้ำ และเส้นทางนิวตรอนหนึ่งตัว: {{ fateInfo.title }}</title>
        <desc id="nj-desc">นิวตรอนเกิดในแท่งเชื้อเพลิงซ้ายล่าง ออกไปชนไฮโดรเจนในน้ำหลายครั้งจนช้าลง แล้วจบด้วย: {{ fateInfo.title }} ขนาดและระยะไม่ใช่สเกลจริง</desc>
        <rect x="0" y="0" :width="FIELD.width" :height="FIELD.height" class="water" />
        <rect :x="FIELD.width - 30" y="0" width="30" :height="FIELD.height" class="core-edge" />
        <text class="label edge-label" :x="FIELD.width - 15" y="200" text-anchor="middle" transform="rotate(90 625 200)">ขอบแกน → ภายนอก</text>
        <text class="label water-label" x="20" y="26">น้ำ (H₂O)</text>

        <g v-for="(rod, i) in RODS" :key="i">
          <template v-if="rod.kind === 'fuel'">
            <circle :cx="rod.x" :cy="rod.y" :r="ROD_RADIUS" class="fuel-rod" :class="{ target: journey.target === rod && done }" />
            <circle v-for="(a, k) in rodAtoms" :key="k" :cx="rod.x + a.x" :cy="rod.y + a.y" :r="a.u235 ? 3.4 : 2.6" :class="a.u235 ? 'u235' : 'u238'" />
          </template>
          <template v-else>
            <circle :cx="rod.x" :cy="rod.y" :r="ROD_RADIUS" class="control-rod" :class="{ target: journey.target === rod && done }" />
            <text class="control-text" :x="rod.x" :y="rod.y + 6" text-anchor="middle">B</text>
            <text class="label" :x="rod.x" :y="rod.y - ROD_RADIUS - 8" text-anchor="middle">แท่งควบคุม (โบรอน)</text>
          </template>
        </g>
        <text class="label" :x="BIRTH_ROD.x" :y="BIRTH_ROD.y + ROD_RADIUS + 20" text-anchor="middle">แท่งเชื้อเพลิง (UO₂)</text>

        <!-- path travelled so far, coloured by energy -->
        <line v-for="(s, i) in segments" v-show="dist > s.start" :key="`s${i}`" class="trail" :x1="s.a.x" :y1="s.a.y"
          :x2="dist >= s.start + s.length ? s.b.x : position.x" :y2="dist >= s.start + s.length ? s.b.y : position.y" :stroke="energyColor(s.ev)" />
        <g v-for="(p, i) in journey.points" :key="`c${i}`">
          <g v-if="p.collision && i <= passed" class="h-hit">
            <circle :cx="p.x" :cy="p.y" r="7" />
            <text :x="p.x" :y="p.y + 3.5" text-anchor="middle">H</text>
          </g>
        </g>

        <g v-if="done && journey.target && fate === 'fission'" class="burst">
          <circle :cx="journey.target.x - 12" :cy="journey.target.y - 6" r="9" class="fragment" />
          <circle :cx="journey.target.x + 12" :cy="journey.target.y + 8" r="11" class="fragment" />
          <line v-for="k in 3" :key="k" :x1="journey.target.x" :y1="journey.target.y" :x2="journey.target.x + Math.cos(k * 2.1) * 60" :y2="journey.target.y + Math.sin(k * 2.1) * 60" class="new-neutron" />
        </g>
        <circle :cx="position.x" :cy="position.y" r="7" class="neutron" :fill="energyColor(ev)" />
      </svg>

      <div class="meters">
        <div class="energy-meter">
          <div class="meter-head"><span>พลังงาน/ความเร็วของนิวตรอน</span><strong>{{ zone }} · {{ speedText }}</strong></div>
          <div class="meter-bar">
            <span class="resonance-band" :style="{ left: resonanceLeft, width: resonanceWidth }" title="ช่วงที่ U-238 จับเก่ง"></span>
            <span class="meter-mark" :style="{ left: meterLeft, background: energyColor(ev) }"></span>
          </div>
          <div class="meter-scale"><span>ช้า ~2 กม./วินาที</span><span class="res-text">ช่วงที่ U-238 จับเก่ง</span><span>เร็ว ~20,000 กม./วินาที</span></div>
        </div>
        <div class="collision-count"><span>ชนไฮโดรเจน</span><strong>{{ collisionsSoFar }}</strong><small>มุมหักในภาพ 1 จุด ≈ หลายครั้งจริง</small></div>
      </div>

      <div class="caption" aria-live="polite">
        <h2>{{ caption.title }}</h2>
        <p>{{ caption.body }}</p>
        <p v-if="caption.reaction" class="reaction">{{ caption.reaction }}</p>
      </div>
    </section>

    <section class="fates" aria-labelledby="fates-title">
      <h2 id="fates-title">นิวตรอน 10,310 ตัวในหนึ่งรุ่น ไปจบที่ไหนบ้าง</h2>
      <p class="muted">ตัวเลขจากตัวอย่างใน DOE Fundamentals Handbook (เครื่องปฏิกรณ์แบบ thermal ที่ k ≈ 1) เลือกชะตาเพื่อดูเส้นทางแบบนั้น หรือสุ่มตามสัดส่วนจริง</p>
      <div class="fate-list" role="radiogroup" aria-label="เลือกชะตาของนิวตรอน">
        <button v-for="f in FATES" :key="f.id" role="radio" :aria-checked="fate === f.id" :class="{ active: fate === f.id }" @click="choose(f.id)">
          <span class="fate-name">{{ f.short }}</span>
          <span class="fate-bar"><i :style="{ width: `${percent(f.count)}%` }"></i></span>
          <span class="fate-num">{{ f.count.toLocaleString('th-TH') }} · {{ percent(f.count) }}%</span>
        </button>
      </div>
      <button class="random-fate" @click="randomFate">สุ่มตามสัดส่วนจริง</button>
      <p class="muted">แบ่ง “ฟิชชัน” กับ “จับไม่แตก” ในเชื้อเพลิงด้วย η/ν โดยใช้ ν = 2.43 นิวตรอนต่อฟิชชันของ U-235 ตัวเลขจริงขึ้นกับการออกแบบและอายุเชื้อเพลิง</p>
    </section>
  </div>
</template>
