<script setup lang="ts">
import { computed, onUnmounted, ref } from 'vue'
import {
  advanceFrame,
  createInitialState,
  fissionAnimationStage,
  fissionsPerSecond,
  FIXED_STEP_SECONDS,
  reproductionFactor,
  reactionTrend,
  stepSimulation,
  tripReactor,
} from './simulation.js'

type ViewKey = 'nucleus' | 'chain' | 'reactor' | 'plant' | 'lesson'
type ModeKey = 'guided' | 'free' | 'mission'
type TrendKey = 'decreasing' | 'steady' | 'increasing'
type EventRecord = { id: number; timeSeconds: number; label: string }
type Sample = { timeSeconds: number; fissionMW: number; electricMW: number; event?: string }

const views: { id: ViewKey; number: string; label: string; eyebrow: string }[] = [
  { id: 'nucleus', number: '01', label: 'นิวเคลียส', eyebrow: 'เริ่มจากฟิชชันหนึ่งครั้ง' },
  { id: 'chain', number: '02', label: 'ปฏิกิริยาลูกโซ่', eyebrow: 'นิวตรอนหนึ่งตัวต่อเป็นหลายเหตุการณ์' },
  { id: 'reactor', number: '03', label: 'เครื่องปฏิกรณ์', eyebrow: 'ควบคุมความร้อนด้วยระบบ PWR' },
  { id: 'plant', number: '04', label: 'การผลิตไฟฟ้า', eyebrow: 'ตามทางเดินของความร้อนและไอน้ำ' },
  { id: 'lesson', number: '05', label: 'บทเรียนเสริม', eyebrow: 'เปรียบเทียบการปล่อยพลังงานอย่างรวดเร็ว' },
]

const guidedOrder: ViewKey[] = ['nucleus', 'chain', 'reactor', 'plant']
const missions = [
  { title: 'เพิ่มกำลัง', description: 'ปรับแท่งควบคุมให้กำลังความร้อนผ่าน 500 MW_th', hint: 'ดึงแท่งควบคุมออก แล้วกดเล่นเพื่อให้แบบจำลองตอบสนองตามเวลา' },
  { title: 'รักษาเป้าหมาย', description: 'ให้กำลังอยู่ในช่วง 450–650 MW_th และแนวโน้มคงที่ต่อเนื่อง 8 วินาทีจำลอง', hint: 'ปรับแท่งควบคุมจน k ใกล้ 1 แล้วรอให้ระบบเข้าสู่ช่วงเป้าหมาย' },
  { title: 'ลดกำลัง', description: 'ลดกำลังฟิชชันให้ต่ำกว่า 180 MW_th', hint: 'ใส่แท่งควบคุมเพิ่ม แล้วปล่อยให้กำลังค่อย ๆ ลด' },
  { title: 'หยุดและระบายความร้อน', description: 'หยุดปฏิกิริยา คงการไหลของสารหล่อเย็น และสังเกตความร้อนตกค้าง', hint: 'กดหยุดปฏิกิริยาโดยเฉพาะ แล้วปล่อยการจำลองเดินต่อ' },
]

const activeView = ref<ViewKey>('nucleus')
const mode = ref<ModeKey>('guided')
const simulation = ref(createInitialState())
const running = ref(false)
const speed = ref(4)
const zoom = ref(100)
const showLabels = ref(true)
const showPaths = ref(true)
const fissionStage = ref(0)
const realElapsedSeconds = ref(0)
const samples = ref<Sample[]>([{ timeSeconds: 0, fissionMW: 300, electricMW: 0 }])
const events = ref<EventRecord[]>([{ id: 0, timeSeconds: 0, label: 'เริ่มต้นแบบจำลอง' }])
const missionIndex = ref(0)
const missionHoldSeconds = ref(0)
const completedMissions = ref<string[]>([])
let frameId = 0
let lastFrame = 0
let accumulator = 0
let lastSampleTime = 0

const activeViewInfo = computed(() => views.find((view) => view.id === activeView.value) ?? views[0]!)
const currentTrend = computed(() => reactionTrend(simulation.value) as TrendKey)
const trendText = computed(() => ({ decreasing: 'ลดลง', steady: 'คงที่', increasing: 'เพิ่มขึ้น' })[currentTrend.value])
const trendClass = computed(() => `trend-${currentTrend.value}`)
const guidedIndex = computed(() => guidedOrder.indexOf(activeView.value))
const mission = computed(() => missions[missionIndex.value])
const missionFinished = computed(() => missionIndex.value >= missions.length)
const energyBalanceError = computed(
  () => simulation.value.generatedMJ - simulation.value.electricMJ - simulation.value.rejectedMJ - simulation.value.storedMJ,
)

const addEvent = (label: string) => {
  const timeSeconds = simulation.value.simTimeSeconds
  events.value = [...events.value.slice(-39), { id: (events.value.at(-1)?.id ?? 0) + 1, timeSeconds, label }]
  samples.value = [
    ...samples.value.slice(-89),
    {
      timeSeconds,
      fissionMW: simulation.value.fissionMW,
      electricMW: simulation.value.electricMW,
      event: label,
    },
  ]
}

const sampleState = () => {
  const state = simulation.value
  samples.value = [
    ...samples.value.slice(-89),
    { timeSeconds: state.simTimeSeconds, fissionMW: state.fissionMW, electricMW: state.electricMW },
  ]
  lastSampleTime = state.simTimeSeconds
}

const missionGoalMet = () => {
  const state = simulation.value
  if (missionIndex.value === 0) return state.fissionMW >= 500
  if (missionIndex.value === 1) return state.fissionMW >= 450 && state.fissionMW <= 650 && currentTrend.value === 'steady'
  if (missionIndex.value === 2) return state.fissionMW <= 180
  return state.scrammed && state.residualMW > 1 && state.flowPercent >= 50 && state.rejectedMW > 0
}

const updateMission = (elapsedSimulationSeconds: number) => {
  if (mode.value !== 'mission' || missionFinished.value || !elapsedSimulationSeconds) return
  if (missionIndex.value === 1) {
    missionHoldSeconds.value = missionGoalMet() ? missionHoldSeconds.value + elapsedSimulationSeconds : 0
    if (missionHoldSeconds.value < 8) return
  } else if (!missionGoalMet()) {
    return
  }
  const finished = missions[missionIndex.value]!
  completedMissions.value = [...completedMissions.value, finished.title]
  missionIndex.value += 1
  missionHoldSeconds.value = 0
  addEvent(`ผ่านภารกิจ: ${finished.title}`)
}

const tick = (now: number) => {
  if (!running.value) return
  if (!lastFrame) lastFrame = now
  const wallSeconds = Math.min((now - lastFrame) / 1000, 0.2)
  lastFrame = now
  realElapsedSeconds.value += wallSeconds
  const advanced = advanceFrame(simulation.value, accumulator, wallSeconds, speed.value)
  accumulator = advanced.accumulatorSeconds
  simulation.value = advanced.state
  if (advanced.steps) {
    const simulatedSeconds = advanced.steps * FIXED_STEP_SECONDS
    updateMission(simulatedSeconds)
    if (simulation.value.simTimeSeconds - lastSampleTime >= 0.75) sampleState()
  }
  frameId = requestAnimationFrame(tick)
}

const start = () => {
  if (running.value) return
  running.value = true
  lastFrame = 0
  addEvent('เริ่มเวลาแบบจำลอง')
  frameId = requestAnimationFrame(tick)
}

const pause = () => {
  if (!running.value) return
  if (!window.matchMedia('(prefers-reduced-motion: reduce)').matches) fissionStage.value = fissionAnimationStage(realElapsedSeconds.value)
  running.value = false
  cancelAnimationFrame(frameId)
  frameId = 0
  lastFrame = 0
  accumulator = 0
  addEvent('หยุดเวลาแบบจำลอง')
}

const stepOnce = () => {
  pause()
  for (let i = 0; i < 20; i += 1) simulation.value = stepSimulation(simulation.value)
  realElapsedSeconds.value += 1
  fissionStage.value = Math.min(4, fissionStage.value + 1)
  updateMission(1)
  sampleState()
  addEvent('เดินแบบจำลองทีละ 1 วินาที')
}

const reset = () => {
  pause()
  simulation.value = createInitialState()
  realElapsedSeconds.value = 0
  fissionStage.value = 0
  missionIndex.value = 0
  missionHoldSeconds.value = 0
  completedMissions.value = []
  lastSampleTime = 0
  samples.value = [{ timeSeconds: 0, fissionMW: simulation.value.fissionMW, electricMW: 0 }]
  events.value = [{ id: 0, timeSeconds: 0, label: 'เริ่มต้นแบบจำลอง' }]
  accumulator = 0
}

const chooseView = (view: ViewKey) => {
  activeView.value = view
}

const chooseMode = (nextMode: ModeKey) => {
  mode.value = nextMode
  if (nextMode === 'mission') {
    missionIndex.value = 0
    missionHoldSeconds.value = 0
    completedMissions.value = []
    addEvent('เริ่มชุดภารกิจ')
  }
}

const setRodPosition = (rodsPercent: number) => {
  const updated = { ...simulation.value, rodsPercent }
  updated.kEff = reproductionFactor(updated)
  updated.rho = updated.kEff - 1
  simulation.value = updated
}

const setRods = (value: Event) => {
  const target = value.target as HTMLInputElement
  setRodPosition(Number(target.value))
  addEvent(`ปรับแท่งควบคุมเป็น ${target.value}%`)
}

const setFlow = (value: Event) => {
  const target = value.target as HTMLInputElement
  simulation.value = { ...simulation.value, flowPercent: Number(target.value) }
  addEvent(`ปรับการไหลของสารหล่อเย็นเป็น ${target.value}%`)
}

const scram = () => {
  if (simulation.value.scrammed) return
  simulation.value = tripReactor(simulation.value)
  addEvent('หยุดปฏิกิริยา — ความร้อนตกค้างยังคงเกิดขึ้น')
}

const startFission = () => {
  fissionStage.value = 1
  addEvent('เริ่มดูเหตุการณ์จับนิวตรอน')
}

const advanceFission = () => {
  fissionStage.value = Math.min(4, fissionStage.value + 1)
}

const setTrendExample = (trend: TrendKey) => {
  const temperatureFeedback = Math.max(0, simulation.value.fuelC - 285) * 0.0007
  const rods = trend === 'steady' ? Math.max(0, Math.min(100, 50 - temperatureFeedback / 0.12 * 100)) : { decreasing: 75, increasing: 10 }[trend]
  setRodPosition(rods)
  addEvent(`เลือกตัวอย่างแนวโน้ม ${({ decreasing: 'ลดลง', steady: 'คงที่', increasing: 'เพิ่มขึ้น' })[trend]}`)
}

const formatLarge = (number: number) => (number < 1e5 ? Math.round(number).toLocaleString('th-TH') : number.toExponential(2).replace('e+', '×10^'))
const formatTime = (seconds: number) => `${Math.floor(seconds / 60).toString().padStart(2, '0')}:${Math.floor(seconds % 60).toString().padStart(2, '0')}`
const formatGigajoules = (megajoules: number) => `${(megajoules / 1000).toFixed(2)} GJ`

const fissionSteps = [
  { title: 'นิวตรอนอิสระเข้าใกล้', body: 'U-235 มีโปรตอน 92 ตัวและนิวตรอน 143 ตัว ภาพแสดงนิวตรอนอิสระกำลังเข้าใกล้แกนกลาง' },
  { title: 'นิวเคลียสจับนิวตรอน', body: 'เมื่อนิวเคลียส U-235 จับนิวตรอน จะได้ U-236* ที่มีพลังงานกระตุ้น เครื่องหมาย * หมายถึงสถานะกระตุ้น การจับนิวตรอนอาจนำไปสู่การเปลี่ยนสถานะอื่นได้ ไม่ได้ฟิชชันทุกครั้ง' },
  { title: 'นิวเคลียสกระตุ้นเปลี่ยนรูป', body: 'U-236* เปลี่ยนรูปก่อนแตกตัว เส้นทางและเวลาถูกขยายเพื่อให้มองเห็น ไม่ใช่สเกลจริง' },
  { title: 'เกิดเศษนิวเคลียสและอนุภาค', body: 'ตัวอย่างนี้ให้ Kr-92, Ba-141 และนิวตรอน 3 ตัว ผลผลิตและจำนวนนิวตรอนจริงมีได้หลายแบบ' },
  { title: 'พลังงานจลน์กลายเป็นความร้อน', body: 'เศษฟิชชันเคลื่อนที่เร็วและถ่ายเทพลังงานจลน์ให้วัสดุรอบข้างเมื่อชะลอ จึงเกิดความร้อน พลังงานไม่ได้ปรากฏเป็นแสงทั้งหมด' },
]
const fissionSceneStage = computed(() => {
  if (!running.value || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return fissionStage.value
  return fissionAnimationStage(realElapsedSeconds.value)
})
const fissionSceneStep = computed(() => fissionSteps[fissionSceneStage.value]!)
const nucleusDots = computed(() => makeNucleons(92, 143, 0, 0, 70))
const compoundDots = computed(() => makeNucleons(92, 144, 0, 0, 70))
const kryptonDots = computed(() => makeNucleons(36, 56, 0, 0, 31))
const bariumDots = computed(() => makeNucleons(56, 85, 0, 0, 40))

function makeNucleons(protons: number, neutrons: number, cx: number, cy: number, radius: number) {
  const total = protons + neutrons
  return Array.from({ length: total }, (_, index) => {
    const radialDistance = radius * Math.sqrt((index + 0.5) / total)
    const angle = index * 2.399963229728653
    return {
      id: `${protons}-${neutrons}-${index}`,
      x: cx + radialDistance * Math.cos(angle),
      y: cy + radialDistance * Math.sin(angle),
      type: index < protons ? 'proton' : 'neutron',
    }
  })
}

const generationColumns = computed(() =>
  Array.from({ length: 6 }, (_, generation) => {
    const count = Math.min(14, Math.max(2, Math.round(8 * simulation.value.kEff ** generation)))
    const x = 52 + generation * 104
    return Array.from({ length: count }, (_, index) => ({
      key: `${generation}-${index}`,
      x,
      y: 44 + ((index + 1) * 220) / (count + 1),
      generation,
      index,
    }))
  }),
)

const graph = computed(() => {
  const state = simulation.value
  const plotSamples = samples.value.slice(-90)
  const latest = plotSamples.at(-1)
  if (!latest || latest.timeSeconds < state.simTimeSeconds) {
    plotSamples.push({ timeSeconds: state.simTimeSeconds, fissionMW: state.fissionMW, electricMW: state.electricMW })
  }
  const startTime = plotSamples[0]?.timeSeconds ?? 0
  const endTime = Math.max(startTime + 1, state.simTimeSeconds)
  const scaleMax = Math.max(500, Math.ceil(Math.max(...plotSamples.map((sample) => sample.fissionMW), state.fissionMW) / 250) * 250)
  const point = (sample: Sample, value: number) => {
    const x = 42 + ((sample.timeSeconds - startTime) / (endTime - startTime)) * 560
    const y = 144 - (Math.min(scaleMax, value) / scaleMax) * 118
    return [x, y] as const
  }
  const line = (key: 'fissionMW' | 'electricMW') =>
    plotSamples.map((sample, index) => `${index ? 'L' : 'M'} ${point(sample, sample[key]).map((part) => part.toFixed(1)).join(' ')}`).join(' ')
  const eventMarks = events.value
    .filter((event) => event.timeSeconds >= startTime && event.timeSeconds <= endTime)
    .slice(-8)
    .map((event) => {
      const x = 42 + ((event.timeSeconds - startTime) / (endTime - startTime)) * 560
      return { ...event, x }
    })
  return { scaleMax, startTime, endTime, thermalPath: line('fissionMW'), electricPath: line('electricMW'), eventMarks }
})

const gameStatus = computed(() => {
  if (simulation.value.scrammed) return 'หยุดฟิชชันแล้ว · ยังมีความร้อนตกค้าง'
  if (currentTrend.value === 'increasing') return 'กำลังมีแนวโน้มเพิ่ม · ติดตามการตอบสนอง'
  if (currentTrend.value === 'decreasing') return 'กำลังมีแนวโน้มลด · ความร้อนตอบสนองช้ากว่า'
  return 'กำลังคงตัว · รักษาระดับได้โดยไม่ต้องเร่งต่อ'
})

onUnmounted(() => {
  cancelAnimationFrame(frameId)
})
</script>

<template>
  <div class="app-shell">
    <header class="topbar">
      <a class="brand" href="#top" aria-label="Nuclear Energy Lab หน้าหลัก" @click.prevent="chooseView('nucleus')">
        <span class="brand-mark" aria-hidden="true"><i></i><i></i><i></i></span>
        <span><strong>Nuclear Energy Lab</strong><small>ห้องทดลองพลังงานนิวเคลียร์</small></span>
      </a>
      <div class="topbar-status"><span class="live-dot" :class="{ live: running }"></span>{{ running ? 'กำลังจำลอง' : 'พร้อมทดลอง' }}<span class="status-divider"></span>แบบจำลองเชิงการศึกษา</div>
      <a class="topbar-link" href="#references">แหล่งอ้างอิง <span aria-hidden="true">↗</span></a>
    </header>

    <main id="top">
      <section class="intro-section">
        <div class="intro-copy">
          <p class="eyebrow"><span class="eyebrow-line"></span>NUCLEAR PHYSICS · INTERACTIVE LAB</p>
          <h1>จากนิวเคลียส<br /><em>สู่พลังงานไฟฟ้า</em></h1>
          <p class="intro-text">ติดตามพลังงานจากฟิชชันหนึ่งครั้ง ผ่านปฏิกิริยาลูกโซ่และเครื่องปฏิกรณ์ PWR ไปจนถึงกังหันไฟฟ้า ปรับตัวควบคุมแล้วสังเกตการเปลี่ยนแปลงตามเวลา</p>
          <div class="mode-switch" role="group" aria-label="เลือกโหมดการเรียนรู้">
            <button :class="{ selected: mode === 'guided' }" @click="chooseMode('guided')"><span>01</span>เรียนตามลำดับ</button>
            <button :class="{ selected: mode === 'free' }" @click="chooseMode('free')"><span>02</span>ทดลองอิสระ</button>
            <button :class="{ selected: mode === 'mission' }" @click="chooseMode('mission')"><span>03</span>ภารกิจสั้น</button>
          </div>
        </div>
        <div class="intro-art" aria-hidden="true">
          <div class="orbit orbit-one"></div><div class="orbit orbit-two"></div><div class="orbit orbit-three"></div>
          <span class="orbit-core">U</span><span class="orbit-label label-235">235<span>U</span></span><span class="orbit-label label-n">n<sup>0</sup></span>
          <span class="orbit-stamp">PHYSICS<br />IN MOTION</span>
        </div>
      </section>

      <section class="lab-workspace" aria-label="ห้องจำลอง">
        <nav class="stage-nav" aria-label="ระดับการจำลอง">
          <div class="stage-nav-title">เส้นทางพลังงาน <span>4 ระดับ · 1 บทเรียน</span></div>
          <div class="stage-tabs">
            <button v-for="(view, index) in views" :key="view.id" class="stage-tab" :class="{ active: activeView === view.id, completed: mode === 'guided' && guidedIndex >= 0 && index < guidedIndex }" :aria-current="activeView === view.id ? 'step' : undefined" @click="chooseView(view.id)">
              <span class="stage-tab-number">{{ view.number }}</span><span>{{ view.label }}</span><span v-if="activeView === view.id" class="tab-arrow">↗</span>
            </button>
          </div>
          <div v-if="mode === 'guided' && activeView !== 'lesson'" class="guided-card">
            <span class="mini-label">บทเรียน {{ String(Math.max(1, guidedIndex + 1)).padStart(2, '0') }} / 04</span>
            <p>เดินทางจากเหตุการณ์เล็กที่สุด ไปถึงไฟฟ้าที่ใช้ในชีวิตประจำวัน</p>
            <button class="text-action" :disabled="guidedIndex >= guidedOrder.length - 1" @click="chooseView(guidedOrder[Math.min(guidedIndex + 1, guidedOrder.length - 1)]!)">ไปขั้นถัดไป <span aria-hidden="true">→</span></button>
          </div>
          <div v-if="mode === 'mission'" class="guided-card mission-card">
            <span class="mini-label">ภารกิจ {{ Math.min(missionIndex + 1, 4) }} / 04</span>
            <template v-if="!missionFinished">
              <p class="mission-name">{{ mission?.title }}</p><p>{{ mission?.description }}</p><small>{{ mission?.hint }}</small>
              <div v-if="missionIndex === 1" class="hold-meter"><span :style="{ width: `${Math.min(100, missionHoldSeconds / 8 * 100)}%` }"></span></div>
            </template>
            <template v-else><p class="mission-name">ทำครบทั้ง 4 ภารกิจแล้ว</p><p>ดูสรุปพลังงานและเหตุการณ์ได้ด้านล่าง</p></template>
          </div>
          <div class="nav-note"><span class="note-symbol">i</span><span>ค่าทั้งหมดเป็นผลจากแบบจำลองการศึกษา ไม่ใช่ข้อมูลเดินเครื่องจริง</span></div>
        </nav>

        <div class="lab-main">
          <div class="simulation-toolbar">
            <div class="scene-heading"><span class="scene-kicker">{{ activeViewInfo.number }} / {{ activeViewInfo.eyebrow }}</span><h2>{{ activeViewInfo.label }}</h2></div>
            <div class="simulation-controls" role="group" aria-label="ควบคุมเวลาแบบจำลอง">
              <button class="run-button" :aria-label="running ? 'หยุดการจำลอง' : 'เล่นการจำลอง'" @click="running ? pause() : start()"><span class="play-icon" :class="{ paused: running }" aria-hidden="true"></span>{{ running ? 'หยุด' : 'เล่น' }}</button>
              <button class="control-square" aria-label="เดินแบบจำลองทีละหนึ่งวินาที" title="เดินทีละ 1 วินาทีจำลอง" @click="stepOnce">+1s</button>
              <button class="control-square" aria-label="เริ่มแบบจำลองใหม่" title="เริ่มใหม่" @click="reset">↺</button>
              <label class="speed-control" for="speed-slider"><span>ความเร็ว</span><input id="speed-slider" v-model.number="speed" type="range" min="1" max="8" step="1" /><strong>{{ speed }}×</strong></label>
            </div>
          </div>

          <div class="workspace-grid">
            <section class="scene-card" :aria-label="`${activeViewInfo.label}: ภาพจำลอง`">
              <div class="scene-card-top"><span><i class="scene-pin"></i> SIMULATION VIEW</span><span class="scene-index">{{ activeViewInfo.number }} <b>/</b> 05</span></div>

              <div v-if="activeView === 'nucleus'" class="visual-stage nucleus-stage">
                <div class="svg-viewport" :class="{ 'hide-paths': !showPaths, 'simulation-running': running }" :style="{ '--zoom-factor': zoom / 100 }">
                  <svg class="nucleus-svg" viewBox="0 0 620 340" role="img" aria-labelledby="nucleus-title nucleus-desc">
                    <title id="nucleus-title">ภาพจำลองฟิชชันของยูเรเนียม-235</title><desc id="nucleus-desc">นิวตรอนเคลื่อนเข้าจับนิวเคลียส ยูเรเนียม-235 เกิดยูเรเนียม-236 ในสถานะกระตุ้น และแตกตัวเป็นคริปทอน-92 แบเรียม-141 กับนิวตรอนสามตัว ตัวเลขภาพและระยะทางไม่ใช่สเกลจริง</desc>
                    <defs><radialGradient id="nucleusGlow"><stop stop-color="#f1a85c" stop-opacity=".2"/><stop offset="1" stop-color="#f1a85c" stop-opacity="0"/></radialGradient><marker id="arrowAmber" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="5" markerHeight="5" orient="auto-start-reverse"><path d="M 0 0 L 10 5 L 0 10 z" fill="#e6a65c" /></marker></defs>
                    <circle cx="310" cy="170" r="130" fill="url(#nucleusGlow)" />
                    <path v-if="showPaths && fissionSceneStage < 3" class="particle-path" d="M76 170 C138 170 176 170 225 170" marker-end="url(#arrowAmber)" />
                    <path v-if="showPaths && fissionSceneStage >= 3" class="particle-path fragment-path" d="M310 170 C255 145 218 116 168 90" marker-end="url(#arrowAmber)" />
                    <path v-if="showPaths && fissionSceneStage >= 3" class="particle-path fragment-path" d="M310 170 C364 192 408 218 462 242" marker-end="url(#arrowAmber)" />
                  </svg>
                  <div class="nucleon-overlay" aria-hidden="true">
                    <span v-if="fissionSceneStage < 3 && showPaths" class="path-html-in"></span>
                    <template v-if="fissionSceneStage >= 3 && showPaths"><span class="path-html-left"></span><span class="path-html-right"></span></template>
                    <template v-if="fissionSceneStage < 3">
                      <div class="nucleon-cloud main-cloud" :class="{ stretched: fissionSceneStage === 2 }">
                        <i v-for="dot in fissionSceneStage === 1 ? compoundDots : nucleusDots" :key="dot.id" :class="dot.type" :style="{ left: `${50 + dot.x / 140 * 100}%`, top: `${50 + dot.y / 140 * 100}%` }"></i>
                        <span v-if="showLabels">{{ fissionSceneStage > 0 ? 'U-236*' : 'U-235' }}</span>
                      </div>
                    </template>
                    <template v-else>
                      <div class="nucleon-cloud fragment-cloud krypton-cloud">
                        <i v-for="dot in kryptonDots" :key="dot.id" :class="dot.type" :style="{ left: `${50 + dot.x / 62 * 100}%`, top: `${50 + dot.y / 62 * 100}%` }"></i>
                        <span v-if="showLabels">Kr-92</span>
                      </div>
                      <div class="nucleon-cloud fragment-cloud barium-cloud">
                        <i v-for="dot in bariumDots" :key="dot.id" :class="dot.type" :style="{ left: `${50 + dot.x / 80 * 100}%`, top: `${50 + dot.y / 80 * 100}%` }"></i>
                        <span v-if="showLabels">Ba-141</span>
                      </div>
                    </template>
                    <span v-if="fissionSceneStage <= 1" class="neutron-marker incoming-marker" :class="{ captured: fissionSceneStage === 1 }">n⁰</span>
                    <template v-if="fissionSceneStage >= 3"><span class="neutron-marker emitted-one">n⁰</span><span class="neutron-marker emitted-two">n⁰</span><span class="neutron-marker emitted-three">n⁰</span><span v-if="showLabels" class="gamma-marker">รังสี γ</span></template>
                    <span v-if="fissionSceneStage >= 4 && showLabels" class="heat-marker">พลังงานจลน์ → ความร้อน</span>
                  </div>
                </div>
                <div class="particle-legend"><span><i class="legend-dot proton"></i><b>p⁺</b> โปรตอน</span><span><i class="legend-dot neutron"></i><b>n⁰</b> นิวตรอน</span><span class="legend-disclaimer">กดเล่นเพื่อดูแอนิเมชัน · ลำดับและเวลาใช้เพื่ออธิบาย · อัตราฟิชชันคำนวณจากกำลัง</span></div>
                <div class="reaction-equation" aria-label="ตัวอย่างสมการฟิชชัน ยูเรเนียม 235 บวกนิวตรอน กลายเป็นยูเรเนียม 236 สถานะกระตุ้น แล้วเป็นคริปทอน 92 แบเรียม 141 และนิวตรอน 3 ตัว">
                  <span :class="{ highlighted: fissionSceneStage === 0 }">²³⁵₉₂U + ¹₀n</span><i aria-hidden="true">→</i><span :class="{ highlighted: fissionSceneStage === 1 || fissionSceneStage === 2 }">²³⁶₉₂U*</span><i aria-hidden="true">→</i><span :class="{ highlighted: fissionSceneStage >= 3 }">⁹²₃₆Kr + ¹⁴¹₅₆Ba + 3 ¹₀n + Q</span>
                </div>
              </div>

              <div v-else-if="activeView === 'chain'" class="visual-stage chain-stage">
                <div class="chain-summary"><span class="chain-symbol">k</span><div><span class="mini-label">ตัวคูณปฏิกิริยาในแบบจำลอง</span><strong>{{ simulation.kEff.toFixed(3) }}</strong></div><span class="trend-pill" :class="trendClass">แนวโน้ม{{ trendText }}</span></div>
                <svg class="chain-svg chain-animatable" :class="{ 'hide-labels': !showLabels, 'hide-paths': !showPaths, 'simulation-running': running }" :style="{ '--zoom-factor': zoom / 100 }" viewBox="0 0 600 310" role="img" aria-labelledby="chain-title chain-desc">
                  <title id="chain-title">แผนภาพปฏิกิริยาลูกโซ่หกรุ่น</title><desc id="chain-desc">จำนวนสัญลักษณ์เปลี่ยนตาม k จากแท่งควบคุมและผลตอบสนองอุณหภูมิ เมื่อเล่น จุดนิวตรอนจะสว่างไล่จากรุ่นหนึ่งไปอีกรุ่น เส้นและจุดเป็นภาพแทน ไม่ใช่จำนวนจริง นิวตรอนบางส่วนถูกดูดกลืนหรือหลุดออก</desc>
                  <g v-for="columnIndex in 6" :key="`generation-${columnIndex}`" class="generation-group">
                    <line :x1="52 + (columnIndex - 1) * 104" y1="35" :x2="52 + (columnIndex - 1) * 104" y2="280" class="generation-guide" />
                    <text :x="52 + (columnIndex - 1) * 104" y="300" text-anchor="middle" class="generation-label">รุ่น {{ columnIndex }}</text>
                  </g>
                  <g v-for="(column, generation) in generationColumns" :key="`links-${generation}`">
                    <line v-if="generation > 0" v-for="node in column" :key="`link-${node.key}`" :x1="generationColumns[generation - 1]![Math.min(generationColumns[generation - 1]!.length - 1, Math.floor(node.index * generationColumns[generation - 1]!.length / column.length))]!.x" :y1="generationColumns[generation - 1]![Math.min(generationColumns[generation - 1]!.length - 1, Math.floor(node.index * generationColumns[generation - 1]!.length / column.length))]!.y" :x2="node.x" :y2="node.y" :class="['chain-link', { dim: generation < 3 }]" :style="{ '--wave-delay': `${generation * 0.22}s` }" />
                  </g>
                  <g v-for="column in generationColumns" :key="`dots-${column[0]?.generation}`"><circle v-for="node in column" :key="node.key" :cx="node.x" :cy="node.y" r="5.5" class="chain-neutron" :style="{ '--wave-delay': `${node.generation * 0.22 + node.index * 0.035}s` }" /><circle v-if="column[0]?.generation === 5" cx="579" cy="32" r="3" class="lost-neutron" /></g>
                  <g class="absorbed-note"><path d="M537 266 l9 9 m0 -9 l-9 9"/><text x="550" y="274">บางส่วนถูกดูดกลืน / หลุดออก</text></g>
                </svg>
                <div class="trend-examples" role="group" aria-label="เลือกแนวโน้มตัวอย่างผ่านแท่งควบคุม">
                  <button :class="{ picked: currentTrend === 'decreasing' }" @click="setTrendExample('decreasing')"><i class="trend-key decreasing"></i><span>ลดลง</span><small>ใส่แท่งควบคุมเพิ่ม</small></button>
                  <button :class="{ picked: currentTrend === 'steady' }" @click="setTrendExample('steady')"><i class="trend-key steady"></i><span>คงที่</span><small>กำลังคงตัวได้ทุกระดับ</small></button>
                  <button :class="{ picked: currentTrend === 'increasing' }" @click="setTrendExample('increasing')"><i class="trend-key increasing"></i><span>เพิ่มขึ้น</span><small>ดึงแท่งควบคุมออก</small></button>
                </div>
                <p class="scene-note">กดเล่นเพื่อดูนิวตรอนส่งต่อจากรุ่นสู่รุ่น ตัวคูณ <b>k = 1</b> หมายถึงจำนวนฟิชชันเฉลี่ยคงเดิม จุดที่สว่างและจำนวนจุดเป็นภาพแทน ไม่ใช่อนุภาคจริง</p>
              </div>

              <div v-else-if="activeView === 'reactor'" class="visual-stage reactor-stage">
                <div class="reactor-status"><span class="status-led" :class="{ danger: simulation.scrammed, warning: currentTrend === 'increasing' && !simulation.scrammed }"></span><span>{{ gameStatus }}</span><strong class="trend-pill" :class="trendClass">k {{ simulation.kEff.toFixed(3) }}</strong></div>
                <svg class="reactor-svg" :class="{ 'hide-labels': !showLabels, 'hide-paths': !showPaths }" :style="{ '--zoom-factor': zoom / 100 }" viewBox="0 0 620 340" role="img" aria-labelledby="reactor-title reactor-desc">
                  <title id="reactor-title">ภาพตัดขวางเครื่องปฏิกรณ์น้ำแรงดัน PWR</title><desc id="reactor-desc">แท่งควบคุมอยู่เหนือแกนเชื้อเพลิง ภาชนะปฏิกรณ์ปิดและมีน้ำปฐมภูมิถ่ายเทความร้อนไปยังเครื่องกำเนิดไอน้ำ น้ำในแกนไม่เดือดขณะเดินเครื่องปกติ</desc>
                  <defs><linearGradient id="vesselFill" x1="0" x2="1"><stop stop-color="#26363c"/><stop offset=".5" stop-color="#18262c"/><stop offset="1" stop-color="#26363c"/></linearGradient><marker id="arrowCool" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="5" markerHeight="5" orient="auto"><path d="M0 0L10 5L0 10Z" fill="#6bb6b0"/></marker></defs>
                  <path d="M148 77 V49 H370 V87" class="pipe primary-pipe" marker-end="url(#arrowCool)"/><path d="M370 244 V280 H148 V239" class="pipe primary-pipe" marker-end="url(#arrowCool)"/>
                  <path d="M371 90 C430 78 457 97 467 128" class="pipe secondary-pipe" marker-end="url(#arrowWarm)"/><path d="M510 188 C510 240 473 270 410 268 H371" class="pipe secondary-pipe" marker-end="url(#arrowWarm)"/>
                  <path d="M488 213 C552 213 570 230 570 253 V285 H504" class="pipe cooling-pipe" marker-end="url(#arrowCool)"/><path d="M493 300 H564 V263" class="pipe cooling-pipe" marker-end="url(#arrowCool)"/>
                  <rect x="98" y="78" width="102" height="172" rx="45" fill="url(#vesselFill)" stroke="#789097" stroke-width="2"/><rect x="112" y="98" width="74" height="130" rx="33" fill="#1b474b" stroke="#477c7c"/>
                  <g class="fuel-assembly"><rect v-for="n in 5" :key="n" :x="122 + n * 11" y="156" width="5" height="45" rx="2" class="fuel-rod"/></g><line x1="151" :y1="74 + simulation.rodsPercent * 0.5" x2="151" y2="157" class="control-rod"/><line x1="139" :y1="74 + simulation.rodsPercent * 0.5" x2="163" :y2="74 + simulation.rodsPercent * 0.5" class="rod-handle"/>
                  <rect x="318" y="85" width="106" height="173" rx="18" class="steam-generator"/><path d="M343 111 v36 q20 18 0 36 v40 M399 111 v36 q-20 18 0 36 v40" class="sg-tubes"/><line x1="318" y1="170" x2="424" y2="170" class="sg-separator"/>
                  <circle cx="484" cy="158" r="35" class="turbine-housing"/><path d="M484 132 v26 l21 11 M484 158 l-20 13 M484 158 l1 25" class="turbine-blades"/><rect x="535" y="126" width="41" height="64" rx="8" class="generator-box"/><path d="M545 152 h7 l5 -11 l7 26 l5 -15 h5" class="generator-mark"/>
                  <rect x="461" y="260" width="67" height="37" rx="18" class="condenser"/><path d="M470 270 q8 8 0 16 t0 0 M486 270 q8 8 0 16 t0 0 M502 270 q8 8 0 16 t0 0" class="condenser-mark"/>
                  <text x="148" y="276" class="plant-label">แกนเชื้อเพลิง</text><text x="370" y="281" class="plant-label">เครื่องกำเนิดไอน้ำ</text><text x="484" y="212" class="plant-label">กังหัน</text><text x="555" y="207" class="plant-label">ไฟฟ้า</text><text x="493" y="320" class="plant-label">เครื่องควบแน่น</text>
                  <text x="248" y="41" class="loop-label primary-label">วงจรปฐมภูมิ · น้ำไม่เดือดในแกน</text><text x="470" y="82" class="loop-label secondary-label">วงจรทุติยภูมิ</text><text x="546" y="324" class="loop-label cooling-label">วงจรหล่อเย็นแยก</text>
                  <text x="147" y="304" class="small-svg-label">แท่งควบคุม</text><text x="151" y="224" class="rod-percent">{{ simulation.rodsPercent }}%</text>
                </svg>
                <div class="reactor-readouts"><div><span>กำลังความร้อน</span><strong>{{ Math.round(simulation.thermalMW) }} <small>MW_th</small></strong></div><div><span>เชื้อเพลิง (แบบจำลอง)</span><strong>{{ Math.round(simulation.fuelC) }} <small>°C</small></strong></div><div><span>สารหล่อเย็น (แบบจำลอง)</span><strong>{{ Math.round(simulation.coolantC) }} <small>°C</small></strong></div></div>
              </div>

              <div v-else-if="activeView === 'plant'" class="visual-stage plant-stage">
                <div class="energy-flow-summary"><div><span class="mini-label">ความร้อนเข้าจากแกน</span><strong>{{ Math.round(simulation.coreToCoolantMW) }} <small>MW_th</small></strong></div><span aria-hidden="true">→</span><div><span class="mini-label">ไฟฟ้าออกจากเครื่องกำเนิด</span><strong class="electric-value">{{ Math.round(simulation.electricMW) }} <small>MW_e</small></strong></div></div>
                <svg class="plant-svg" :class="{ 'hide-labels': !showLabels, 'hide-paths': !showPaths }" :style="{ '--zoom-factor': zoom / 100 }" viewBox="0 0 760 390" role="img" aria-labelledby="plant-title plant-desc">
                  <title id="plant-title">เส้นทางพลังงานในโรงไฟฟ้านิวเคลียร์แบบ PWR</title><desc id="plant-desc">วงจรปฐมภูมิถ่ายเทความร้อนผ่านท่อไปยังวงจรทุติยภูมิในเครื่องกำเนิดไอน้ำโดยน้ำไม่ผสมกัน ไอน้ำหมุนกังหัน เครื่องควบแน่นใช้วงจรหล่อเย็นที่สามแยกต่างหาก</desc>
                  <defs><marker id="arrowWarm" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto"><path d="M0 0L10 5L0 10Z" fill="#e6a65c"/></marker><marker id="arrowBlue" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto"><path d="M0 0L10 5L0 10Z" fill="#75b9ca"/></marker><marker id="arrowGreen" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto"><path d="M0 0L10 5L0 10Z" fill="#86bda2"/></marker></defs>
                  <path d="M171 101 H344 M344 287 H171" class="energy-pipe primary-flow" marker-end="url(#arrowWarm)"/><path d="M405 112 H506 M558 143 V240 H405" class="energy-pipe steam-flow" marker-end="url(#arrowBlue)"/><path d="M548 290 C625 341 674 304 674 257 M674 222 V90 C674 54 635 45 604 68" class="energy-pipe cooling-flow" marker-end="url(#arrowGreen)"/>
                  <rect x="57" y="112" width="117" height="167" rx="52" class="plant-vessel"/><rect x="74" y="134" width="83" height="120" rx="37" class="plant-core"/><g><rect v-for="n in 5" :key="n" :x="82 + n * 13" y="175" width="6" height="52" rx="3" class="fuel-rod"/></g><text x="115" y="309" text-anchor="middle" class="plant-label">เชื้อเพลิง</text>
                  <rect x="343" y="76" width="64" height="238" rx="17" class="plant-sg"/><path d="M362 98 v47 q22 20 0 40 v91 M389 98 v47 q-22 20 0 40 v91" class="plant-sg-tubes"/><line x1="344" y1="196" x2="407" y2="196" class="sg-separator"/><text x="375" y="335" text-anchor="middle" class="plant-label">เครื่องกำเนิดไอน้ำ</text>
                  <circle cx="532" cy="126" r="31" class="turbine-housing"/><path d="M532 103 v23 l18 12 M532 126 l-18 14 M532 126 v23" class="turbine-blades"/><text x="532" y="177" text-anchor="middle" class="plant-label">กังหัน</text>
                  <rect x="586" y="98" width="51" height="56" rx="8" class="generator-box"/><path d="M595 125 h8 l5 -13 l8 26 l6 -13 h7" class="generator-mark"/><text x="611" y="176" text-anchor="middle" class="plant-label">เครื่องกำเนิดไฟฟ้า</text>
                  <rect x="494" y="252" width="96" height="48" rx="19" class="condenser"/><path d="M507 265 q10 10 0 21 t0 0 M526 265 q10 10 0 21 t0 0 M545 265 q10 10 0 21 t0 0 M564 265 q10 10 0 21 t0 0" class="condenser-mark"/><text x="542" y="326" text-anchor="middle" class="plant-label">เครื่องควบแน่น</text>
                  <rect x="636" y="82" width="75" height="38" rx="18" class="cooling-tower"/><path d="M650 82 Q655 100 650 120 M697 82 Q691 100 697 120" class="tower-lines"/><text x="674" y="143" text-anchor="middle" class="plant-label">ระบายความร้อน</text>
                  <path d="M407 184 H433 V110 H496" class="steam-arrow" marker-end="url(#arrowBlue)"/><path d="M558 146 V250" class="steam-arrow" marker-end="url(#arrowBlue)"/><path d="M494 276 H407 V267" class="feedwater-arrow" marker-end="url(#arrowBlue)"/>
                  <text x="244" y="89" class="loop-label primary-label">วงจรปฐมภูมิ · ถ่ายเทความร้อนผ่านท่อ</text><text x="449" y="59" class="loop-label secondary-label">ไอน้ำวงจรทุติยภูมิ</text><text x="622" y="354" class="loop-label cooling-label">วงจรหล่อเย็นของเครื่องควบแน่น</text>
                  <rect x="235" y="172" width="83" height="53" rx="10" class="heat-exchange"/><path d="M249 182 l10 14 -10 14 M269 182 l10 14 -10 14 M289 182 l10 14 -10 14" class="heat-exchange-mark"/><text x="276" y="243" text-anchor="middle" class="small-svg-label">แลกเปลี่ยนความร้อน</text>
                  <path d="M240 266 l6 10 6 -10 6 10" class="energy-loss"/><text x="259" y="285" class="small-svg-label">ความร้อนที่ระบายออก {{ Math.round(simulation.rejectedMW) }} MW</text>
                </svg>
                <div class="flow-legend"><span><i class="flow-dot primary"></i>ปฐมภูมิ</span><span><i class="flow-dot secondary"></i>ทุติยภูมิ</span><span><i class="flow-dot cooling"></i>หล่อเย็น</span><b>น้ำทั้งสามวงจรไม่ผสมกัน</b></div>
              </div>

              <div v-else class="visual-stage lesson-stage">
                <div class="lesson-banner"><span class="lesson-glyph" aria-hidden="true">Δ</span><div><span class="mini-label">บทเรียนแนวคิด · แยกจากตัวจำลอง PWR</span><h3>เมื่อพลังงานถูกปล่อยเร็วกว่า<br />ที่ระบบจะถ่ายเทออก</h3></div></div>
                <div class="rapid-sequence" aria-label="ลำดับแนวคิดการปล่อยพลังงานอย่างรวดเร็ว">
                  <div><span>01</span><b>ปฏิกิริยาเพิ่มขึ้น</b><small>พลังงานสะสมในช่วงเวลาสั้น</small></div><i aria-hidden="true">→</i><div><span>02</span><b>สสารร้อนและขยายตัว</b><small>ความดันเปลี่ยนแปลงอย่างรวดเร็ว</small></div><i aria-hidden="true">→</i><div><span>03</span><b>สภาวะเปลี่ยนไป</b><small>ปฏิกิริยาเพิ่มอย่างรวดเร็วยุติลงได้</small></div>
                </div>
                <div class="lesson-notes"><article><span class="mini-label">หลังปฏิกิริยา</span><p>แม้การเพิ่มของปฏิกิริยาจะยุติ ผลิตผลฟิชชันยังสลายตัวและปล่อยรังสีรวมทั้งความร้อนต่อไป</p></article><article><span class="mini-label">ผลกระทบที่อาจเกิด</span><p>แสง ความร้อน คลื่นกระแทก รังสี และฝุ่นกัมมันตรังสีเป็นผลคนละลักษณะ ต้องพิจารณาตามเหตุการณ์และสภาพแวดล้อม</p></article><article><span class="mini-label">ฟิชชัน ≠ ฟิวชัน</span><p>ฟิชชันแยกนิวเคลียสหนัก ส่วนฟิวชันรวมนิวเคลียสเบา บทเรียนนี้ไม่ใช่การควบคุมหรือขยายเครื่องปฏิกรณ์ PWR</p></article></div>
                <p class="safety-boundary">บทนี้อธิบายหลักการในภาพรวม ไม่มีการจำลองอาวุธ คำนวณผลการทำงาน หรือประเมินระยะอันตราย</p>
              </div>

              <div v-if="activeView !== 'lesson'" class="scene-caption"><div class="caption-step"><span class="step-number">{{ String((activeView === 'nucleus' ? fissionSceneStage : fissionStage) + 1).padStart(2, '0') }}</span><div><span class="mini-label">เหตุการณ์ตามเวลา</span><h3>{{ activeView === 'nucleus' ? fissionSceneStep.title : activeView === 'chain' ? `กำลังปัจจุบัน ${Math.round(simulation.fissionMW)} MW_th` : activeView === 'reactor' ? (simulation.scrammed ? 'หยุดฟิชชันแล้ว' : gameStatus) : 'ความร้อนหมุนเวียนผ่านสามระบบ' }}</h3></div></div><p>{{ activeView === 'nucleus' ? fissionSceneStep.body : activeView === 'chain' ? 'เมื่อ k ต่ำกว่า 1 จำนวนฟิชชันมีแนวโน้มลดลง เมื่อ k ใกล้ 1 จะคงระดับ และเมื่อสูงกว่า 1 จะเพิ่มขึ้น กำลังปัจจุบันขึ้นกับประวัติการจำลองด้วย' : activeView === 'reactor' ? 'แท่งควบคุมดูดกลืนนิวตรอน อุณหภูมิที่เพิ่มขึ้นลด k ในแบบจำลองนี้ ความเฉื่อยความร้อนทำให้อุณหภูมิไม่เปลี่ยนทันที' : 'เครื่องกำเนิดไอน้ำแลกเปลี่ยนความร้อนผ่านผนังท่อ วงจรปฐมภูมิและทุติยภูมิแยกจากกัน และมีวงจรระบายความร้อนที่เครื่องควบแน่นอีกวงจร' }}</p><button v-if="activeView === 'nucleus' && !running" class="inline-action" @click="fissionStage === 0 || fissionStage === 4 ? startFission() : advanceFission()">{{ fissionStage === 0 || fissionStage === 4 ? 'เริ่มเหตุการณ์ด้วยนิวตรอนหนึ่งตัว' : 'เดินเหตุการณ์ทีละขั้น' }} <span aria-hidden="true">→</span></button></div>
              <div v-else class="scene-caption lesson-caption"><span class="mini-label">แยกความเสี่ยงเป็นคนละหน่วย</span><p><b>กำลัง (MW)</b> คือพลังงานต่อเวลา · <b>พลังงาน (J)</b> คือพลังงานสะสม · <b>กัมมันตภาพ (Bq)</b> คือจำนวนการสลายต่อวินาที · <b>ปริมาณรังสี (Gy/Sv)</b> เกี่ยวกับพลังงานที่สสารดูดกลืนและผลทางชีวภาพตามนิยามของหน่วย</p></div>

              <div class="scene-footer"><span>ภาพและระยะทางเป็นสัญลักษณ์ ไม่ใช่สเกลจริง</span><span class="footer-controls"><button aria-label="ย่อภาพจำลอง" title="ย่อภาพ" @click="zoom = Math.max(80, zoom - 10)">−</button><label :for="`zoom-${activeView}`">ซูม</label><input :id="`zoom-${activeView}`" v-model.number="zoom" type="range" min="80" max="130" step="10" aria-label="ระดับซูมภาพจำลอง" /><button aria-label="ขยายภาพจำลอง" title="ขยายภาพ" @click="zoom = Math.min(130, zoom + 10)">+</button><label class="toggle-label"><input v-model="showLabels" type="checkbox" /> ป้าย</label><label class="toggle-label"><input v-model="showPaths" type="checkbox" /> เส้นทาง</label></span></div>
            </section>

            <aside v-if="activeView !== 'lesson'" class="control-column" aria-label="ตัวควบคุมและข้อมูลแบบจำลอง">
              <section class="control-card">
                <div class="card-heading"><div><span class="mini-label">REACTOR CONTROLS</span><h3>ตัวควบคุม</h3></div><span class="control-status" :class="{ off: simulation.scrammed }">{{ simulation.scrammed ? 'หยุดแล้ว' : 'พร้อม' }}</span></div>
                <label class="slider-heading" for="rod-slider"><span>ตำแหน่งแท่งควบคุม</span><strong>{{ simulation.rodsPercent }}<small>%</small></strong></label>
                <input id="rod-slider" class="wide-slider rod-slider" :value="simulation.rodsPercent" :disabled="simulation.scrammed" type="range" min="0" max="100" step="1" aria-describedby="rod-help" @input="setRods" />
                <div class="range-ends"><span>ดึงออก · ดูดกลืนน้อย</span><span>ใส่เข้า · ดูดกลืนมาก</span></div><p id="rod-help" class="control-help">การเปลี่ยน k ส่งผลต่ออัตราฟิชชันตามเวลา</p>
                <label class="slider-heading flow-heading" for="flow-slider"><span>การไหลของสารหล่อเย็น</span><strong>{{ simulation.flowPercent }}<small>%</small></strong></label>
                <input id="flow-slider" class="wide-slider flow-slider" :value="simulation.flowPercent" type="range" min="20" max="100" step="1" aria-describedby="flow-help" @input="setFlow" />
                <div class="range-ends"><span>ไหลช้า</span><span>ไหลเร็ว</span></div><p id="flow-help" class="control-help">เพิ่มการถ่ายเทความร้อนออกจากเชื้อเพลิง</p>
                <button class="scram-button" :disabled="simulation.scrammed" @click="scram"><span aria-hidden="true">■</span> หยุดปฏิกิริยา</button>
                <p class="scram-note">หลังหยุดยังมีความร้อนตกค้าง ตัวควบคุมนี้เป็นสื่อการเรียน ไม่ใช่ขั้นตอนเดินเครื่องจริง</p>
              </section>

              <section class="metrics-card">
                <div class="card-heading metrics-heading"><div><span class="mini-label">LIVE MODEL</span><h3>ค่าจากแบบจำลอง</h3></div><span class="simulation-time">{{ formatTime(simulation.simTimeSeconds) }} <small>เวลา sim</small></span></div>
                <div class="metric-highlight"><div><span>กำลังความร้อน</span><strong>{{ Math.round(simulation.thermalMW) }}<small> MW_th</small></strong></div><span class="trend-pill" :class="trendClass">{{ trendText }}</span></div>
                <div class="metric-grid"><div><span>กำลังไฟฟ้า</span><strong>{{ Math.round(simulation.electricMW) }} <small>MW_e</small></strong></div><div><span>ความร้อนตกค้าง</span><strong>{{ simulation.residualMW.toFixed(1) }} <small>MW_th</small></strong></div><div><span>ฟิชชันต่อวินาทีโดยประมาณ</span><strong class="metric-small">{{ formatLarge(fissionsPerSecond(simulation.fissionMW)) }} <small>ครั้ง/s</small></strong></div><div><span>พลังงานสะสมจากฟิชชัน</span><strong>{{ formatGigajoules(simulation.generatedMJ) }}</strong></div><div><span>อุณหภูมิเชื้อเพลิง</span><strong>{{ Math.round(simulation.fuelC) }} <small>°C</small></strong></div><div><span>สารหล่อเย็น · อัตราการไหล</span><strong>{{ Math.round(simulation.coolantC) }} <small>°C · {{ simulation.flowPercent }}%</small></strong></div></div>
                <div class="time-comparison"><span>เวลาจำลอง <b>{{ simulation.simTimeSeconds.toFixed(1) }} s</b></span><span>เวลาจริง <b>{{ realElapsedSeconds.toFixed(1) }} s</b></span><span>อัตราเร่ง <b>{{ speed }}×</b></span></div>
                <div class="assumption-strip">สมมติฐาน: 200 MeV/ฟิชชัน · ประสิทธิภาพแปลงไฟฟ้า 33% · กำลังฟิชชันสูงสุด 1,000 MW_th</div>
              </section>
            </aside>
            <aside v-else class="control-column lesson-side"><section class="control-card"><span class="mini-label">CONCEPTS, NOT DOSE ESTIMATES</span><h3>ความเสี่ยงคนละประเภท</h3><div class="risk-list"><article><b>ความร้อน</b><p>พลังงานที่ถ่ายเทสู่วัสดุ อาจทำให้อุณหภูมิสูงขึ้น</p></article><article><b>ความดัน</b><p>แรงต่อพื้นที่ในระบบ เกี่ยวกับการออกแบบและสภาพของอุปกรณ์</p></article><article><b>การรับรังสี</b><p>ต้องทราบชนิดรังสี ระยะ เวลา และฉากกำบัง จึงประเมินปริมาณรังสีได้</p></article><article><b>การปนเปื้อน</b><p>สารกัมมันตรังสีไปอยู่บนหรือในคน วัตถุ หรือสิ่งแวดล้อม</p></article></div><p class="no-dose">ระบบนี้ไม่มีแบบจำลองรังสี จึงไม่คำนวณความเสี่ยงต่อคนจาก MW หรือพลังงานรวม</p></section></aside>
          </div>

          <section class="analysis-row">
            <article class="chart-card">
              <div class="chart-heading"><div><span class="mini-label">TREND OVER TIME</span><h3>กำลังเปลี่ยนอย่างไร</h3></div><div class="chart-legend"><span><i class="legend-line thermal-line"></i>ความร้อน</span><span><i class="legend-line electric-line"></i>ไฟฟ้า</span></div></div>
              <svg class="power-chart" viewBox="0 0 620 180" role="img" aria-labelledby="chart-title chart-desc"><title id="chart-title">กราฟกำลังความร้อนและไฟฟ้าตามเวลาจำลอง</title><desc id="chart-desc">กราฟแสดงข้อมูลจากแบบจำลองและตำแหน่งเหตุการณ์ที่บันทึก กำลังไฟฟ้าเกิดหลังจากถ่ายเทความร้อนผ่านระบบ</desc><g v-for="n in 4" :key="`grid-${n}`"><line x1="42" :y1="26 + (n - 1) * 39" x2="602" :y2="26 + (n - 1) * 39" class="chart-grid"/><text x="3" :y="30 + (n - 1) * 39" class="chart-tick">{{ Math.round(graph.scaleMax * (1 - (n - 1) / 3)) }}</text></g><text x="3" y="12" class="chart-unit">MW</text><path :d="graph.thermalPath" class="chart-path thermal-path"/><path :d="graph.electricPath" class="chart-path electric-path"/><g v-for="event in graph.eventMarks" :key="event.id"><line :x1="event.x" y1="25" :x2="event.x" y2="145" class="event-marker"/><circle :cx="event.x" cy="25" r="3.5" class="event-marker-dot"><title>{{ formatTime(event.timeSeconds) }} · {{ event.label }}</title></circle></g><text x="42" y="171" class="chart-axis-label">{{ formatTime(graph.startTime) }}</text><text x="602" y="171" text-anchor="end" class="chart-axis-label">{{ formatTime(graph.endTime) }} · เวลา sim</text></svg>
              <p class="chart-note">ขีดแนวตั้งแสดงเวลาที่ปรับค่าหรือเกิดเหตุการณ์ · เก็บข้อมูลล่าสุดไม่เกิน 90 จุด</p>
            </article>
            <article class="event-card"><div class="chart-heading"><div><span class="mini-label">EXPERIMENT LOG</span><h3>บันทึกเหตุการณ์</h3></div><span class="log-count">{{ events.length }} รายการ</span></div><ol class="event-list"><li v-for="event in [...events].reverse().slice(0, 5)" :key="event.id"><span>{{ formatTime(event.timeSeconds) }}</span><b>{{ event.label }}</b></li></ol><p v-if="events.length <= 1" class="empty-log">ปรับตัวควบคุมหรือเดินเวลาเพื่อเริ่มบันทึก</p></article>
          </section>

          <section class="energy-summary-card">
            <div class="summary-heading"><div><span class="mini-label">ENERGY BALANCE</span><h3>พลังงานที่สะสมในรอบทดลองนี้</h3></div><span class="balance-badge">ตรวจสมดุลแล้ว <b>Δ {{ Math.abs(energyBalanceError).toFixed(3) }} MJ</b></span></div>
            <div class="energy-bars"><div><span>เกิดจากฟิชชันและการสลาย</span><strong>{{ formatGigajoules(simulation.generatedMJ) }}</strong><div class="energy-bar"><i class="bar-source" :style="{ width: simulation.generatedMJ > 0 ? '100%' : '0%' }"></i></div></div><div><span>พลังงานไฟฟ้าสะสม</span><strong>{{ formatGigajoules(simulation.electricMJ) }}</strong><div class="energy-bar"><i class="bar-electric" :style="{ width: `${simulation.generatedMJ ? Math.min(100, simulation.electricMJ / simulation.generatedMJ * 100) : 0}%` }"></i></div></div><div><span>ความร้อนระบายออก</span><strong>{{ formatGigajoules(simulation.rejectedMJ) }}</strong><div class="energy-bar"><i class="bar-rejected" :style="{ width: `${simulation.generatedMJ ? Math.min(100, simulation.rejectedMJ / simulation.generatedMJ * 100) : 0}%` }"></i></div></div><div><span>สะสมเป็นความร้อนในระบบ</span><strong>{{ formatGigajoules(simulation.storedMJ) }}</strong><div class="energy-bar"><i class="bar-stored" :style="{ width: `${simulation.generatedMJ ? Math.min(100, simulation.storedMJ / simulation.generatedMJ * 100) : 0}%` }"></i></div></div></div>
            <p class="balance-note">ในขอบเขตแบบจำลอง: พลังงานจากฟิชชันและการสลาย = ไฟฟ้า + ความร้อนที่ระบายออก + ความร้อนที่ยังสะสมในระบบ ไม่รวมรายละเอียดทางวิศวกรรมหรือการสูญเสียย่อยของโรงไฟฟ้าจริง</p>
          </section>

          <section class="model-notes">
            <details>
              <summary>สมมติฐาน ข้อจำกัด และหน่วยที่ใช้</summary>
              <div class="detail-grid"><article><h4>การตอบสนองของเครื่องปฏิกรณ์</h4><p>ใช้จลนศาสตร์นิวตรอนกลุ่มเดียวและผลป้อนกลับอุณหภูมิแบบลบอย่างง่าย แท่งควบคุมเปลี่ยน k ส่วนความเฉื่อยของเชื้อเพลิงและสารหล่อเย็นกำหนดความเร็วในการถ่ายเทความร้อน ไม่มีการจำลองความดันหรือพฤติกรรมของอุปกรณ์จริง</p></article><article><h4>พลังงานและความร้อนตกค้าง</h4><p>ใช้พลังงานที่นำกลับมาใช้ได้โดยประมาณ 200 MeV ต่อฟิชชัน และประสิทธิภาพไฟฟ้าสมมติ 33% หลังสั่งหยุด แบบจำลองเริ่มความร้อนตกค้างที่ 6% ของกำลังฟิชชันก่อนหยุดและลดลงด้วยเส้นโค้งเอ็กซ์โพเนนเชียลอย่างง่าย ไม่ใช่เส้นโค้งมาตรฐานของโรงไฟฟ้า</p></article><article><h4>การถ่ายเทและความหมายของตัวเลข</h4><p>ความจุความร้อนจำลองของเชื้อเพลิง/สารหล่อเย็นคือ 5,000/12,000 MJ/K และสัมประสิทธิ์ถ่ายเทคือ 90/70 MW/K × อัตราการไหล ค่า MW_th คือกำลังความร้อน, MW_e คือกำลังไฟฟ้า, J/GJ คือพลังงาน, Bq คือกัมมันตภาพ, Gy คือพลังงานรังสีที่ดูดกลืนต่อมวล และ Sv คำนึงถึงผลทางชีวภาพ อุณหภูมิและเกณฑ์เป็นค่าจำลอง ไม่ใช่มาตรฐานความปลอดภัยจริง</p></article></div>
            </details>
          </section>

          <section v-if="mode === 'mission'" class="mission-progress"><div><span class="mini-label">MISSION RECAP</span><h3>{{ missionFinished ? 'สรุปผลการทดลอง' : 'ความคืบหน้าภารกิจ' }}</h3><p>{{ missionFinished ? 'ดูพลังงาน ไฟฟ้า ความร้อนที่ระบาย และเหตุการณ์ย้อนหลังได้จากแผงด้านบน' : 'ภารกิจจะผ่านเมื่อสถานะของแบบจำลองเข้าเงื่อนไขเป้าหมาย' }}</p></div><ol><li v-for="(task, index) in missions" :key="task.title" :class="{ done: completedMissions.includes(task.title), current: missionIndex === index }"><span>{{ completedMissions.includes(task.title) ? '✓' : `0${index + 1}` }}</span>{{ task.title }}</li></ol></section>

          <footer id="references" class="references-section"><div><span class="mini-label">SOURCES &amp; READING</span><h3>แหล่งอ้างอิงฟิสิกส์</h3><p>ใช้ตรวจสอบคำอธิบายพื้นฐานของฟิชชัน PWR ความร้อนตกค้าง และหน่วยรังสี</p></div><ul><li><a href="https://gnssn.iaea.org/main/ansn/Activity%20Documents%20%20Public/IAEA%E2%80%93KINS%20Basic%20Professional%20Training%20Course%20on%20Nuclear%20Safety/D1_3_2024%20BPTC%20-%20Reactor%20Physics.pdf" target="_blank" rel="noreferrer">IAEA · Reactor Physics Training <span>สมการ U-235 + n และฟิชชัน</span><b aria-hidden="true">↗</b></a></li><li><a href="https://www.nrc.gov/reactors/power/pwrs" target="_blank" rel="noreferrer">U.S. NRC · Pressurized Water Reactors <span>วงจร PWR และเครื่องกำเนิดไอน้ำ</span><b aria-hidden="true">↗</b></a></li><li><a href="https://www.energy.gov/sites/default/files/2026-04/DOE-HDBK-1012-92_VOL2.pdf" target="_blank" rel="noreferrer">U.S. DOE · Fundamentals Handbook, Heat Transfer <span>ความร้อนตกค้างหลังหยุด</span><b aria-hidden="true">↗</b></a></li><li><a href="https://www.nrc.gov/facilities-safety/radiation-protection/radiation-and-its-health-effects/measuring-radiation" target="_blank" rel="noreferrer">U.S. NRC · Measuring Radiation <span>activity, exposure และ dose</span><b aria-hidden="true">↗</b></a></li><li><a href="https://www.energy.gov/science/doe-explainsnuclear-fission" target="_blank" rel="noreferrer">U.S. DOE · Nuclear Fission <span>พื้นฐานฟิชชันและนิวตรอน</span><b aria-hidden="true">↗</b></a></li></ul></footer>

          <div class="page-disclaimer"><span>NUCLEAR ENERGY LAB</span><span>สื่อการเรียนฟิสิกส์ · ไม่ใช่เครื่องมือฝึกเดินเครื่อง</span></div>
        </div>
      </section>
    </main>
  </div>
</template>
