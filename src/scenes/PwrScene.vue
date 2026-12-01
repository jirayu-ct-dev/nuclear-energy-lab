<script setup lang="ts">
import { computed, onDeactivated, onUnmounted, ref } from 'vue'
import {
  advance, createPlant, electricMW, kEff, legTemps, NOMINAL_MW, reactivity, steamMW, T_SAT_PRIMARY, thermalMW, trip, TRIP_HOT_LEG, TRIP_POWER,
} from '../models/pwr.js'

type Sample = { t: number; th: number; e: number }
type Mark = { t: number; label: string }

let plant = createPlant()
const view = ref(snapshot())
const playing = ref(false)
const speed = ref(5)
const rodsTarget = ref(50)
const flow = ref(100)
const samples = ref<Sample[]>([{ t: 0, th: NOMINAL_MW, e: electricMW(plant) }])
const marks = ref<Mark[]>([])
const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches
let frameId = 0
let lastFrame = 0
let trendRate = 0 // fission power change per simulated second

function snapshot() {
  const legs = legTemps(plant)
  return {
    time: plant.time, power: plant.power, rods: plant.rods, flow: plant.flow, scram: plant.scram,
    thermal: thermalMW(plant), steam: steamMW(plant), electric: electricMW(plant),
    fuel: plant.fuelC, hot: legs.hot, cold: legs.cold, rho: reactivity(plant), k: kEff(plant),
    generated: plant.energy.generated, electricE: plant.energy.electric, rejectedE: plant.energy.rejected,
    trend: 0,
  }
}

const sync = () => {
  view.value = { ...snapshot(), trend: trendRate }
}

const addMark = (label: string) => {
  marks.value = [...marks.value.slice(-11), { t: plant.time, label }]
}

const tick = (now: number) => {
  if (!lastFrame) lastFrame = now
  const wall = Math.min(0.1, (now - lastFrame) / 1000)
  lastFrame = now
  const wasScram = plant.scram
  const p0 = plant.power
  const t0 = plant.time
  advance(plant, wall * speed.value)
  if (plant.time > t0) trendRate = (plant.power - p0) / (plant.time - t0)
  if (!wasScram && plant.scram) {
    addMark(plant.scram === 'power' ? 'หยุดอัตโนมัติ: กำลังสูงเกิน' : 'หยุดอัตโนมัติ: น้ำออกแกนร้อนเกิน')
    rodsTarget.value = 100
  }
  if (plant.time - (samples.value.at(-1)?.t ?? 0) >= 1) {
    samples.value = [...samples.value.slice(-599), { t: plant.time, th: thermalMW(plant), e: electricMW(plant) }]
  }
  sync()
  frameId = requestAnimationFrame(tick)
}

const pause = () => {
  cancelAnimationFrame(frameId)
  playing.value = false
}
const play = () => {
  playing.value = true
  lastFrame = 0
  frameId = requestAnimationFrame(tick)
}
const setRods = () => {
  plant.rodsTarget = rodsTarget.value
  addMark(`แท่งควบคุม → ${rodsTarget.value}%`)
}
const setFlow = () => {
  plant.flow = flow.value
  addMark(`ปั๊ม → ${flow.value}%`)
  sync()
}
const scram = () => {
  trip(plant)
  rodsTarget.value = 100
  addMark('SCRAM: ผู้ควบคุมสั่งหยุด')
  sync()
}
const reset = () => {
  pause()
  plant = createPlant()
  trendRate = 0
  rodsTarget.value = 50
  flow.value = 100
  samples.value = [{ t: 0, th: NOMINAL_MW, e: electricMW(plant) }]
  marks.value = []
  sync()
}
onDeactivated(pause)
onUnmounted(pause)

const fmt = (n: number, digits = 0) => n.toLocaleString('th-TH', { maximumFractionDigits: digits, minimumFractionDigits: digits })
const clock = computed(() => {
  const t = Math.floor(view.value.time)
  return `${String(Math.floor(t / 60)).padStart(2, '0')}:${String(t % 60).padStart(2, '0')}`
})
const margin = computed(() => T_SAT_PRIMARY - view.value.hot)
const trendText = computed(() => {
  if (view.value.scram) return 'หยุดเครื่องแล้ว'
  const perSec = view.value.trend * 100 // % of full power per simulated second
  if (perSec > 0.02) return 'กำลังเพิ่มขึ้น'
  if (perSec < -0.02) return 'กำลังลดลง'
  return 'คงที่'
})
// 0 = cool (285 °C) … 1 = hot (fuel 700 °C)
const fuelHeat = computed(() => Math.min(1, Math.max(0, (view.value.fuel - 285) / 415)))
const fuelColor = computed(() => `hsl(${Math.round(40 - fuelHeat.value * 35)} 85% ${Math.round(80 - fuelHeat.value * 30)}%)`)
const flowDuration = computed(() => `${(1.6 * 100) / Math.max(1, view.value.flow)}s`)
const steamDuration = computed(() => (view.value.steam > 5 ? `${Math.max(0.6, (1.6 * NOMINAL_MW) / view.value.steam)}s` : '0s'))
const animState = computed(() => (playing.value && !reduceMotion ? 'running' : 'paused'))
const rodDepth = computed(() => (view.value.rods / 100) * 110)

const chart = computed(() => {
  const pts = samples.value
  const end = Math.max(60, pts.at(-1)!.t)
  const start = Math.max(0, end - 600)
  const x = (t: number) => 40 + ((t - start) / (end - start)) * 560
  const y = (mw: number) => 150 - (Math.min(3600, mw) / 3600) * 130
  const line = (key: 'th' | 'e') => pts.filter((p) => p.t >= start).map((p, i) => `${i ? 'L' : 'M'}${x(p.t).toFixed(1)} ${y(p[key]).toFixed(1)}`).join(' ')
  return {
    th: line('th'), e: line('e'), start, end, y,
    marks: marks.value.filter((m) => m.t >= start).map((m) => ({ ...m, x: x(m.t) })),
  }
})

const status = computed(() => {
  const v = view.value
  if (v.scram === 'power') return { title: 'ระบบป้องกันสั่งหยุดเครื่อง: กำลังสูงเกินเกณฑ์', body: `กำลังเกิน ${Math.round(TRIP_POWER * 100)}% ระบบป้องกันจึงปล่อยแท่งควบคุมลงทั้งหมด ฟิชชันลดลงทันที แต่ยังมีความร้อนจากการสลายตัวของเศษฟิชชัน (ราว 6% ตอนแรก) ต้องเดินปั๊มและระบายความร้อนต่อ` }
  if (v.scram === 'hot-leg') return { title: 'ระบบป้องกันสั่งหยุดเครื่อง: น้ำออกจากแกนร้อนเกิน', body: `ปั๊มน้อยเกินไป น้ำวนช้าจึงร้อนขึ้นจนเกิน ${TRIP_HOT_LEG}°C ใกล้จุดเดือดที่ความดัน 155 บาร์ (~345°C) ระบบป้องกันจึงหยุดเครื่อง ความร้อนตกค้างยังต้องระบายต่อ` }
  if (v.scram) return { title: 'หยุดเครื่องแล้ว แต่ยังต้องระบายความร้อน', body: 'แท่งควบคุมตกลงทั้งหมด ฟิชชันหยุดในไม่กี่วินาที แต่เศษฟิชชันยังสลายตัวปล่อยความร้อน เริ่มที่ราว 6% ของกำลังเดิม แล้วค่อย ๆ ลดลงเป็นชั่วโมงถึงวัน กังหันหยุด ไอน้ำถูกส่งไปเครื่องควบแน่นแทน' }
  if (trendText.value === 'กำลังเพิ่มขึ้น') return { title: 'กำลังเพิ่มขึ้น', body: 'k มากกว่า 1 เล็กน้อย ฟิชชันแต่ละรุ่นมากขึ้น เมื่อเชื้อเพลิงและน้ำร้อนขึ้น k ลดลงเอง (ป้อนกลับเป็นลบ) จนคงที่ที่ระดับใหม่ ถ้าดึงแท่งออกมากเกิน ระบบป้องกันจะหยุดเครื่อง' }
  if (trendText.value === 'กำลังลดลง') return { title: 'กำลังลดลง', body: 'k น้อยกว่า 1 เล็กน้อย ฟิชชันแต่ละรุ่นน้อยลง เมื่อเชื้อเพลิงและน้ำเย็นลง k กลับขึ้นจนคงที่ที่ระดับใหม่ ไฟฟ้าตามมาช้ากว่าเพราะน้ำในวงจรต้องใช้เวลาเปลี่ยนอุณหภูมิ' }
  return { title: 'เดินเครื่องคงที่ (k = 1)', body: 'ฟิชชันแต่ละรุ่นเท่ากัน k = 1 บอกแค่ว่ากำลังไม่ขึ้นไม่ลง ไม่ได้บอกว่ากำลังสูงหรือต่ำ: คงที่ที่ 100% หรือ 50% ก็ได้ k = 1 เหมือนกัน และไม่ต้องดึงแท่งเพิ่มเรื่อย ๆ เพื่อรักษากำลัง ความร้อนจากแกน = ความร้อนที่ส่งไปทำไอน้ำ กังหันแปลงได้ราว 33% เป็นไฟฟ้า ที่เหลือระบายทิ้งที่เครื่องควบแน่น ลองปรับแท่งควบคุมหรือปั๊มแล้วกดเล่น' }
})
</script>

<template>
  <div>
    <section class="scene-card" aria-label="ภาพตัดขวางโรงไฟฟ้า PWR และตัวควบคุม">
      <div class="controls" role="group" aria-label="ควบคุมเวลา">
        <button class="primary" @click="playing ? pause() : play()">{{ playing ? '❚❚ หยุดเวลา' : '▶ เดินเวลา' }}</button>
        <button @click="reset">↺ เริ่มใหม่ที่กำลังเต็ม</button>
        <label>เร่งเวลา
          <select v-model.number="speed">
            <option :value="1">1×</option>
            <option :value="5">5×</option>
            <option :value="20">20×</option>
          </select>
        </label>
        <span class="sim-clock">เวลาจำลอง {{ clock }}</span>
      </div>

      <div class="plant-controls">
        <div class="slider">
          <label for="rods">แท่งควบคุม (สอดเข้าแกน)</label>
          <input id="rods" v-model.number="rodsTarget" type="range" min="0" max="100" step="5" :disabled="!!view.scram" aria-describedby="rods-help" @change="setRods" />
          <output for="rods">{{ rodsTarget }}% <small>(จริง {{ fmt(view.rods) }}%)</small></output>
          <p id="rods-help">สอดมาก → ดูดกลืนนิวตรอนมาก กำลังลด · ดึงออก → กำลังเพิ่ม แท่งเลื่อนได้ 2%/วินาที</p>
        </div>
        <div class="slider">
          <label for="flow">ปั๊มน้ำวงจรปฐมภูมิ</label>
          <input id="flow" v-model.number="flow" type="range" min="30" max="100" step="5" aria-describedby="flow-help" @change="setFlow" />
          <output for="flow">{{ flow }}%</output>
          <p id="flow-help">น้ำไหลช้า → พาความร้อนออกน้อย น้ำออกแกนร้อนขึ้น</p>
        </div>
        <button class="scram" :disabled="!!view.scram" @click="scram">■ หยุดเครื่องฉุกเฉิน (SCRAM)</button>
      </div>

      <svg class="stage plant" viewBox="0 0 760 440" role="img" aria-labelledby="pwr-title pwr-desc" :style="{ '--flow-dur': flowDuration, '--steam-dur': steamDuration, '--anim': animState }">
        <title id="pwr-title">ภาพตัดขวางโรงไฟฟ้านิวเคลียร์แบบ PWR</title>
        <desc id="pwr-desc">แกนปฏิกรณ์ร้อน {{ fmt(view.thermal) }} เมกะวัตต์ความร้อน น้ำวงจรปฐมภูมิออกจากแกน {{ fmt(view.hot, 1) }} องศา กลับเข้า {{ fmt(view.cold, 1) }} องศา ส่งความร้อนให้เครื่องกำเนิดไอน้ำ ไอน้ำหมุนกังหันได้ไฟฟ้า {{ fmt(view.electric) }} เมกะวัตต์ ความร้อนที่เหลือระบายทิ้งที่เครื่องควบแน่น น้ำสามวงจรไม่ปนกัน</desc>

        <!-- containment -->
        <path d="M10 432 V150 A168 120 0 0 1 346 150 V432 Z" class="containment" />
        <text class="lbl muted-lbl" x="20" y="426">อาคารคลุม (containment)</text>

        <!-- reactor vessel, core, control rods -->
        <rect x="50" y="140" width="110" height="250" rx="40" class="vessel" />
        <rect x="65" y="245" width="80" height="110" class="core-box" />
        <rect v-for="i in 5" :key="`fa${i}`" :x="67 + (i - 1) * 16" y="247" width="12" height="106" :fill="fuelColor" class="assembly" />
        <g v-for="i in 4" :key="`cr${i}`">
          <line :x1="81 + (i - 1) * 16" y1="100" :x2="81 + (i - 1) * 16" :y2="247 + rodDepth - 4" class="rod-shaft" />
          <rect :x="79 + (i - 1) * 16" :y="247 + rodDepth - 40" width="4" height="40" class="rod" />
        </g>
        <text class="lbl" x="105" y="92" text-anchor="middle">แท่งควบคุม</text>
        <text class="val" x="105" y="410" text-anchor="middle">{{ fmt(view.thermal) }} MW_th</text>
        <text class="lbl" x="105" y="374" text-anchor="middle">แกนเชื้อเพลิง</text>

        <!-- primary loop -->
        <path d="M160 180 H250" class="pipe hot" />
        <path d="M160 180 H250" class="flow hot-flow" />
        <path d="M280 360 V376 H215 V330 H160" class="pipe cold" />
        <path d="M280 360 V376 H215 V330 H160" class="flow cold-flow" />
        <circle cx="215" cy="352" r="11" class="pump" />
        <text class="lbl small" x="240" y="400" text-anchor="middle">ปั๊มปฐมภูมิ {{ view.flow }}%</text>
        <rect x="185" y="112" width="22" height="48" rx="10" class="pressurizer" />
        <line x1="196" y1="160" x2="196" y2="180" class="pipe-thin" />
        <text class="lbl small" x="196" y="104" text-anchor="middle">ตัวรักษาความดัน 155 บาร์</text>
        <text class="val hot-text" x="205" y="206" text-anchor="middle">{{ fmt(view.hot, 1) }}°C</text>
        <text class="val cold-text" x="188" y="320" text-anchor="middle">{{ fmt(view.cold, 1) }}°C</text>

        <!-- steam generator -->
        <rect x="250" y="100" width="60" height="260" rx="28" class="sg" />
        <path v-for="i in 4" :key="`ut${i}`" :d="`M${258 + i * 4} 350 V${205 + i * 6} a${18 - i * 4} ${18 - i * 4} 0 0 1 ${36 - i * 8} 0 V350`" class="u-tube" />
        <rect x="254" y="130" width="52" height="40" class="steam-space" />
        <text class="lbl" x="318" y="214">เครื่องกำเนิด</text>
        <text class="lbl" x="318" y="230">ไอน้ำ</text>

        <!-- secondary loop: steam -> turbine -> condenser -> feedwater -->
        <path d="M280 100 V62 H420" class="pipe steam" />
        <path d="M280 100 V62 H420" class="flow steam-flow" />
        <path d="M420 50 L515 35 V115 L420 100 Z" class="turbine" />
        <text class="lbl" x="490" y="136">กังหัน</text>
        <line x1="515" y1="75" x2="545" y2="75" class="shaft" />
        <rect x="545" y="52" width="80" height="46" rx="8" class="generator" />
        <text class="val elec-text" x="585" y="80" text-anchor="middle">{{ fmt(view.electric) }} MW_e</text>
        <text class="lbl" x="585" y="118" text-anchor="middle">เครื่องกำเนิดไฟฟ้า</text>
        <path d="M445 105 V200" class="pipe steam" />
        <path d="M445 105 V200" class="flow steam-flow" />
        <rect x="420" y="200" width="110" height="60" rx="6" class="condenser" />
        <text class="lbl" x="475" y="235" text-anchor="middle">เครื่องควบแน่น</text>
        <path d="M440 260 V300 H310" class="pipe feed" />
        <path d="M440 260 V300 H310" class="flow feed-flow" />
        <circle cx="375" cy="300" r="9" class="pump" />
        <text class="lbl small" x="375" y="324" text-anchor="middle">ปั๊มน้ำป้อน</text>

        <!-- condenser cooling loop -->
        <path d="M530 215 H640 V262" class="pipe cooling" />
        <path d="M640 345 V378 H505 V260" class="pipe cooling" />
        <path d="M530 215 H640 V262" class="flow cooling-flow" />
        <path d="M640 345 V378 H505 V260" class="flow cooling-flow" />
        <path d="M600 360 Q615 305 605 255 H705 Q695 305 710 360 Z" class="tower" />
        <text class="lbl" x="655" y="246" text-anchor="middle">หอระบายความร้อน</text>
        <text class="val waste-text" x="655" y="312" text-anchor="middle">{{ fmt(view.steam - view.electric) }} MW</text>
        <text class="lbl small" x="655" y="328" text-anchor="middle">ความร้อนทิ้ง</text>

        <text class="lbl small loop-note" x="750" y="428" text-anchor="end">น้ำสามวงจรไม่ปนกัน: ปฐมภูมิ · ทุติยภูมิ · ระบายความร้อน</text>
      </svg>

      <dl class="stats plant-stats">
        <div><dt>กำลังฟิชชัน</dt><dd>{{ fmt(view.power * 100, 1) }}%</dd></div>
        <div><dt>แนวโน้ม</dt><dd>{{ trendText }}</dd></div>
        <div><dt>k · ρ</dt><dd>{{ view.k.toFixed(5) }} · {{ fmt(view.rho * 1e5) }} pcm</dd></div>
        <div><dt>ความร้อนจากแกน</dt><dd>{{ fmt(view.thermal) }} MW_th</dd></div>
        <div><dt>ไฟฟ้า</dt><dd>{{ fmt(view.electric) }} MW_e</dd></div>
        <div><dt>ความร้อนทิ้ง</dt><dd>{{ fmt(view.steam - view.electric) }} MW</dd></div>
        <div><dt>เชื้อเพลิง (เฉลี่ย)</dt><dd>{{ fmt(view.fuel) }}°C</dd></div>
        <div><dt>น้ำเข้า → ออกแกน</dt><dd>{{ fmt(view.cold, 1) }} → {{ fmt(view.hot, 1) }}°C</dd></div>
        <div><dt>ห่างจุดเดือด (155 บาร์)</dt><dd :class="{ warn: margin < 10 }">{{ fmt(margin, 1) }}°C</dd></div>
      </dl>

      <div class="caption" aria-live="polite">
        <h2>{{ status.title }}</h2>
        <p>{{ status.body }}</p>
      </div>
    </section>

    <section class="chart-card" aria-labelledby="chart-title">
      <h2 id="chart-title">กราฟย้อนหลัง (10 นาทีจำลองล่าสุด)</h2>
      <svg class="chart" viewBox="0 0 620 175" role="img" aria-label="กราฟกำลังความร้อนและไฟฟ้าตามเวลาจำลอง พร้อมเหตุการณ์ที่ปรับค่า">
        <g v-for="mw in [0, 1200, 2400, 3600]" :key="mw">
          <line x1="40" :y1="chart.y(mw)" x2="600" :y2="chart.y(mw)" class="grid" />
          <text x="34" :y="chart.y(mw) + 4" text-anchor="end" class="tick">{{ mw }}</text>
        </g>
        <path :d="chart.th" class="line-th" />
        <path :d="chart.e" class="line-e" />
        <g v-for="(m, i) in chart.marks" :key="i">
          <line :x1="m.x" y1="18" :x2="m.x" y2="150" class="mark" />
          <circle :cx="m.x" cy="18" r="4" class="mark-dot"><title>{{ Math.round(m.t) }} s · {{ m.label }}</title></circle>
        </g>
        <text x="40" y="170" class="tick">{{ Math.round(chart.start) }} s</text>
        <text x="600" y="170" text-anchor="end" class="tick">{{ Math.round(chart.end) }} s (เวลาจำลอง)</text>
      </svg>
      <div class="legend chart-legend"><span><i class="dot th"></i>ความร้อนจากแกน (MW_th)</span><span><i class="dot el"></i>ไฟฟ้า (MW_e)</span><span><i class="dot mk"></i>เหตุการณ์ (ชี้เพื่อดู)</span></div>
      <ol class="event-log">
        <li v-for="(m, i) in [...marks].reverse()" :key="i"><span>{{ Math.round(m.t) }} s</span>{{ m.label }}</li>
        <li v-if="!marks.length" class="muted">ยังไม่มีเหตุการณ์ ลองปรับแท่งควบคุมหรือปั๊ม แล้วกดเดินเวลา</li>
      </ol>
      <p class="muted">พลังงานสะสม: ความร้อน {{ fmt(view.generated / 1000, 1) }} GJ → ไฟฟ้า {{ fmt(view.electricE / 1000, 1) }} GJ + ทิ้ง {{ fmt(view.rejectedE / 1000, 1) }} GJ (ส่วนต่างคือความร้อนที่สะสม/ปล่อยจากน้ำและเชื้อเพลิง)</p>
    </section>

    <section class="notes">
      <p><b>สามวงจรแยกกัน:</b> น้ำปฐมภูมิผ่านแกน ร้อนแต่ไม่เดือดเพราะความดันสูง ~155 บาร์ ส่งความร้อนผ่านผนังท่อรูปตัว U ในเครื่องกำเนิดไอน้ำให้น้ำทุติยภูมิซึ่งเดือดเป็นไอน้ำ ไอน้ำหมุนกังหันแล้วถูกควบแน่นกลับเป็นน้ำด้วยวงจรระบายความร้อนที่สาม น้ำไม่ปนกันเลย</p>
      <p><b>ทำไมไฟฟ้าได้แค่ราว 1/3:</b> เป็นข้อจำกัดของการเปลี่ยนความร้อนเป็นงานที่อุณหภูมิไอน้ำนี้ ความร้อนส่วนใหญ่ต้องระบายทิ้งที่เครื่องควบแน่น เพิ่มกำลังจึงไม่ได้ไฟฟ้าไม่จำกัด</p>
      <p><b>แบบจำลองนี้:</b> จลนศาสตร์นิวตรอนกลุ่มเดียวพร้อมนิวตรอนล่าช้า (β = 0.65%), ป้อนกลับอุณหภูมิเชื้อเพลิง −2.5 pcm/°C และน้ำ −20 pcm/°C, แกนร้อน 3,000 MW_th ประสิทธิภาพ 33%, ความร้อนตกค้างเริ่ม 6.5% เกณฑ์หยุดอัตโนมัติ (กำลัง {{ Math.round(TRIP_POWER * 100) }}%, น้ำออกแกน {{ TRIP_HOT_LEG }}°C) เป็นเกณฑ์ของแบบจำลองการศึกษา ไม่ใช่ค่าของโรงไฟฟ้าจริง</p>
      <p class="muted">โรงไฟฟ้าจริงเปลี่ยนกำลังมากด้วยกรดบอริกในน้ำและการสั่งงานของกังหันด้วย ที่นี่ใช้แท่งควบคุมอย่างเดียวเพื่อให้เห็นหลักการ ไม่ใช่ขั้นตอนเดินเครื่องจริง</p>
    </section>
  </div>
</template>
