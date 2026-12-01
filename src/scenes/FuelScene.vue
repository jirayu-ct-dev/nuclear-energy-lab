<script setup lang="ts">
import { computed, ref } from 'vue'
import { ASSEMBLIES, ASSEMBLY_WIDTH_CM, CORE_ROWS, ENRICHMENT, GUIDE_TUBES, INSTRUMENT_TUBE, inventory, LATTICE, PELLET, PELLET_GRAMS, PELLETS_PER_ROD, ROD, RODS_PER_ASSEMBLY } from '../models/fuel.js'

type Level = 'pellet' | 'rod' | 'assembly' | 'core'
const levels: { id: Level; name: string }[] = [
  { id: 'pellet', name: 'เม็ดเชื้อเพลิง' },
  { id: 'rod', name: 'แท่งเชื้อเพลิง' },
  { id: 'assembly', name: 'มัดเชื้อเพลิง' },
  { id: 'core', name: 'แกนปฏิกรณ์' },
]
const index = ref(0)
const level = computed(() => levels[index.value]!.id)
const rodsIn = ref(false)

const fmt = (n: number, digits = 0) => n.toLocaleString('th-TH', { maximumFractionDigits: digits })
const mass = (kg: number) => {
  if (kg < 1) return `${fmt(kg * 1000, 1)} กรัม`
  if (kg < 1000) return `${fmt(kg, kg < 10 ? 2 : 0)} กก.`
  const t = kg / 1000
  return t >= 1e6 ? `${fmt(t / 1e6, 1)} ล้านตัน` : `${fmt(t, t < 10 ? 2 : 0)} ตัน`
}

// pellet magnifier: 100 uranium atoms, 4 of them U-235, spread evenly (sunflower layout)
const atoms = Array.from({ length: 100 }, (_, i) => {
  const r = 112 * Math.sqrt((i + 0.5) / 100)
  const a = i * 2.399963229728653
  return { x: 470 + r * Math.cos(a), y: 190 + r * Math.sin(a), u235: i % 25 === 7 }
})

const CELL = 320 / LATTICE
const special = new Map([...GUIDE_TUBES.map(([r, c]) => [`${r},${c}`, 'guide'] as const), [`${INSTRUMENT_TUBE[0]},${INSTRUMENT_TUBE[1]}`, 'instrument'] as const])
const lattice = Array.from({ length: LATTICE * LATTICE }, (_, i) => {
  const r = Math.floor(i / LATTICE)
  const c = i % LATTICE
  return { x: 40 + c * CELL + CELL / 2, y: 40 + r * CELL + CELL / 2, kind: special.get(`${r},${c}`) ?? 'fuel', first: r === 0 && c === 0 }
})

// core map; the age pattern is illustrative, real loading patterns come from core design calculations
const coreCells = CORE_ROWS.flatMap((width, r) =>
  Array.from({ length: width }, (_, k) => {
    const c = k + (15 - width) / 2
    const edge = k === 0 || k === width - 1 || r === 0 || r === CORE_ROWS.length - 1
    return { x: 220 - 150 + c * 20, y: 200 - 150 + r * 20, age: edge ? 2 : (r * 2 + c) % 3, picked: r === 7 && c === 10 }
  }),
)

const sizes: Record<Level, string> = {
  pellet: `⌀ ${PELLET.diameterMm.toFixed(1)} × ${PELLET.heightMm.toFixed(1)} มม.`,
  rod: `⌀ ${ROD.outerMm} มม. × ~4 ม.`,
  assembly: `${ASSEMBLY_WIDTH_CM} × ${ASSEMBLY_WIDTH_CM} ซม. × ~4 ม.`,
  core: `⌀ ~${((15 * ASSEMBLY_WIDTH_CM) / 100).toFixed(1)} ม. × ~${ROD.activeLengthM.toFixed(1)} ม.`,
}
const parts: Record<Level, string> = {
  pellet: 'เซรามิก UO₂ 1 เม็ด',
  rod: `${fmt(PELLETS_PER_ROD)} เม็ด`,
  assembly: `${RODS_PER_ASSEMBLY} แท่ง`,
  core: `${ASSEMBLIES} มัด`,
}
const stock = computed(() => inventory(level.value))

const captions = computed(() => {
  const pellet = inventory('pellet')
  const core = inventory('core')
  return {
    pellet: {
      title: 'เม็ดเชื้อเพลิง: เซรามิกขนาดปลายนิ้ว',
      body: `ผงยูเรเนียมไดออกไซด์ (UO₂) ที่เสริมสมรรถนะแล้ว ถูกอัดเป็นเม็ดแล้วเผาจนแข็งแบบเซรามิก U-235 (~${ENRICHMENT * 100}%) ปนอยู่ทั่วเนื้อเม็ด ไม่ได้รวมอยู่ตรงกลางหรือขอบ ฟิชชันจึงเกิดได้ทั่วทั้งเม็ด เม็ดหนึ่งหนักราว ${fmt(PELLET_GRAMS, 1)} กรัม แต่ตลอดอายุในเครื่องให้ความร้อนพอ ๆ กับเผาถ่านหิน ${mass(pellet.coalKg)}`,
    },
    rod: {
      title: `แท่งเชื้อเพลิง: ${fmt(PELLETS_PER_ROD)} เม็ดในปลอกโลหะ`,
      body: 'เม็ดเรียงต่อกันในท่อเซอร์คาลอย (โลหะผสมเซอร์โคเนียม ดูดนิวตรอนน้อยและทนน้ำร้อน) เว้นช่องบาง ๆ เติมฮีเลียมไว้ให้เม็ดขยายตัวได้ ด้านบนมีสปริงกดเม็ดและช่องว่างเก็บก๊าซจากฟิชชัน ปลายทั้งสองเชื่อมปิดสนิท ปลอกจึงเป็นชั้นแรกที่กักสารกัมมันตรังสีไว้ แท่งบางแค่ ~1 ซม. นิวตรอนเร็วที่เกิดข้างในจึงทะลุออกไปชะลอในน้ำได้ (ดูบท “ชีวิตนิวตรอนหนึ่งตัว”)',
    },
    assembly: {
      title: 'มัดเชื้อเพลิง: ตาราง 17 × 17',
      body: rodsIn.value
        ? 'สอดแท่งควบคุมแล้ว: นิ้วทั้ง 24 นิ้วเลื่อนลงในท่อนำ วัสดุในนิ้วจับนิวตรอนช้าไว้ ฟิชชันในมัดนี้และรอบ ๆ จึงลดลง นี่คือสิ่งที่เกิดเมื่อเลื่อนแท่งควบคุมลงในบท “โรงไฟฟ้า PWR”'
        : `แท่ง ${RODS_PER_ASSEMBLY} แท่งถูกตะแกรงยึดเป็นตาราง เว้นระยะให้น้ำไหลผ่านระหว่างแท่ง น้ำทำสองหน้าที่ คือชะลอนิวตรอนและพาความร้อนออก อีก 25 ช่องเป็นท่อกลวง: 24 ท่อเป็นทางให้นิ้วของแท่งควบคุมเลื่อนลงมา ท่อกลางไว้สอดเครื่องวัด ลองกด “สอดแท่งควบคุม”`,
    },
    core: {
      title: `แกนปฏิกรณ์: ${ASSEMBLIES} มัดในถังเหล็ก`,
      body: `มัดเชื้อเพลิงวางชิดกันเป็นรูปเกือบกลม มียูเรเนียมรวมราว ${mass(core.uraniumKg)} พอให้ความร้อน 3,000 MW ได้ราว ${fmt(core.fullPowerDays / 365, 1)} ปี แต่ไม่ได้ใช้จนหมดในรอบเดียว ทุก 12–18 เดือนจะดับเครื่อง ยกมัดที่ใช้นานที่สุดราว 1/3 ออกไปเก็บในบ่อน้ำ ใส่มัดใหม่ และสลับตำแหน่งให้ความร้อนกระจายสม่ำเสมอ มัดหนึ่งจึงอยู่ในแกนราว 3 รอบ เชื้อเพลิงใช้แล้วยังเหลือ U-235 ราว 1% และมีพลูโทเนียมกับผลผลิตฟิชชันปนอยู่`,
    },
  }[level.value]
})
</script>

<template>
  <div>
  <section class="scene-card" aria-label="ซูมเชื้อเพลิงจากเม็ดไปถึงแกนปฏิกรณ์">
    <div class="controls" role="group" aria-label="เลือกระดับการซูม">
      <button :disabled="index === 0" @click="index -= 1">← ซูมเข้า</button>
      <div class="zoom-levels" role="radiogroup" aria-label="ระดับ">
        <button v-for="(l, i) in levels" :key="l.id" role="radio" :aria-checked="index === i" :class="{ active: index === i }" @click="index = i">
          <span>{{ i + 1 }}</span>{{ l.name }}
        </button>
      </div>
      <button :disabled="index === levels.length - 1" @click="index += 1">ซูมออก →</button>
      <label v-if="level === 'assembly'" class="toggle"><input v-model="rodsIn" type="checkbox" /> สอดแท่งควบคุม</label>
    </div>

    <Transition name="zoom" mode="out-in">
      <svg :key="level" class="stage fuel-stage" viewBox="0 0 640 400" role="img" :aria-label="`${captions.title} ภาพประกอบ ไม่ใช่สเกลจริง`">
        <template v-if="level === 'pellet'">
          <line x1="180" y1="120" x2="420" y2="88" class="leader" />
          <line x1="180" y1="260" x2="420" y2="292" class="leader" />
          <ellipse cx="180" cy="290" rx="70" ry="22" class="pellet-side" />
          <rect x="110" y="110" width="140" height="180" class="pellet-side" />
          <ellipse cx="180" cy="110" rx="70" ry="22" class="pellet-top" />
          <text class="label" x="180" y="340" text-anchor="middle">⌀ {{ PELLET.diameterMm.toFixed(1) }} มม.</text>
          <text class="label" x="100" y="205" text-anchor="end">สูง {{ PELLET.heightMm.toFixed(1) }} มม.</text>
          <text class="label muted-lbl" x="180" y="362" text-anchor="middle">UO₂ อัดแล้วเผา (สีดำ)</text>
          <circle cx="470" cy="190" r="125" class="magnifier" />
          <circle v-for="(a, i) in atoms" :key="i" :cx="a.x" :cy="a.y" :r="a.u235 ? 7 : 5.5" :class="a.u235 ? 'u235' : 'u238'" />
          <text class="label" x="470" y="340" text-anchor="middle">ขยายเนื้อเม็ด: ยูเรเนียม 100 อะตอม</text>
          <text class="label muted-lbl" x="470" y="360" text-anchor="middle">U-235 {{ ENRICHMENT * 100 }} อะตอม (ส้ม) ปนทั่วเนื้อ · ไม่แสดงออกซิเจน</text>
        </template>

        <template v-else-if="level === 'rod'">
          <rect x="30" y="118" width="580" height="44" rx="10" class="cladding" />
          <rect x="50" y="124" width="540" height="32" class="helium" />
          <rect v-for="k in 34" :key="k" :x="40 + k * 12" y="126" width="11" height="28" class="pellet-side" :class="{ picked: k === 1 }" />
          <polyline class="spring" :points="Array.from({ length: 23 }, (_, k) => `${470 + k * 5},${k % 2 ? 128 : 152}`).join(' ')" />
          <text class="label" x="52" y="106">ปลอกเซอร์คาลอย</text>
          <text class="label" x="586" y="106" text-anchor="end">สปริง + ช่องเก็บก๊าซ</text>
          <text class="label" x="52" y="186">เม็ดเรียงต่อกัน {{ fmt(PELLETS_PER_ROD) }} เม็ด (ภาพย่อ)</text>
          <text class="label muted-lbl" x="610" y="186" text-anchor="end">ยาว ~4 ม. ส่วนเชื้อเพลิง {{ ROD.activeLengthM }} ม.</text>
          <text class="label" x="30" y="236">ภาพตัดขวาง</text>
          <circle cx="120" cy="310" r="50" class="cladding" />
          <circle cx="120" cy="310" r="44" class="helium" />
          <circle cx="120" cy="310" r="41" class="pellet-side" />
          <line x1="150" y1="290" x2="210" y2="270" class="leader" /><text class="label" x="214" y="274">เม็ด UO₂ ⌀ {{ PELLET.diameterMm.toFixed(1) }} มม.</text>
          <line x1="162" y1="310" x2="210" y2="310" class="leader" /><text class="label" x="214" y="314">ช่องบาง ๆ เติมฮีเลียม</text>
          <line x1="162" y1="335" x2="210" y2="350" class="leader" /><text class="label" x="214" y="354">ปลอกหนา ~0.6 มม. ⌀ นอก {{ ROD.outerMm }} มม.</text>
        </template>

        <template v-else-if="level === 'assembly'">
          <rect x="34" y="34" width="332" height="332" class="assembly-box" />
          <g v-for="(p, i) in lattice" :key="i">
            <circle :cx="p.x" :cy="p.y" r="7.4" :class="[`cell-${p.kind}`, { picked: p.first, inserted: rodsIn && p.kind === 'guide' }]" />
          </g>
          <rect x="430" :y="rodsIn ? 26 : 2" width="40" height="10" class="spider" />
          <line v-for="k in 4" :key="`f${k}`" :x1="432 + k * 7" :x2="432 + k * 7" :y1="rodsIn ? 36 : 12" :y2="rodsIn ? 340 : 40" class="finger" />
          <rect x="426" y="40" width="48" height="16" class="nozzle" />
          <line v-for="k in 9" :key="`r${k}`" :x1="428 + k * 4.4" :x2="428 + k * 4.4" y1="56" y2="344" class="rod-line" />
          <rect v-for="k in 7" :key="`g${k}`" x="426" :y="40 + k * 40" width="48" height="6" class="spacer" />
          <rect x="426" y="344" width="48" height="16" class="nozzle" />
          <text class="label" x="486" y="52">หัวบน</text>
          <text class="label" x="486" y="124">ตะแกรงยึดแท่ง</text>
          <text class="label" x="486" y="204">สูงราว 4 ม.</text>
          <text class="label" x="486" y="356">หัวล่าง: น้ำเข้า</text>
          <text v-if="rodsIn" class="label" x="486" y="30">แท่งควบคุม 24 นิ้ว</text>
        </template>

        <template v-else>
          <circle cx="220" cy="200" r="190" class="vessel-ring" />
          <rect v-for="(c, i) in coreCells" :key="i" :x="c.x" :y="c.y" width="19" height="19" :class="[`age-${c.age}`, { picked: c.picked }]" />
          <text class="label" x="440" y="70">ภาพมองจากด้านบน</text>
          <rect x="440" y="96" width="16" height="16" class="age-0" /><text class="label" x="464" y="109">มัดใหม่</text>
          <rect x="440" y="124" width="16" height="16" class="age-1" /><text class="label" x="464" y="137">ใช้มาแล้ว 1 รอบ</text>
          <rect x="440" y="152" width="16" height="16" class="age-2" /><text class="label" x="464" y="165">ใช้มาแล้ว 2 รอบ</text>
          <text class="label muted-lbl" x="440" y="200">ตำแหน่งในภาพสมมุติ</text>
          <text class="label muted-lbl" x="440" y="218">ของจริงจัดตามการคำนวณแกน</text>
          <text class="label" x="440" y="262">กรอบแดง = มัดจากขั้นที่แล้ว</text>
        </template>
      </svg>
    </Transition>

    <div v-if="level === 'assembly'" class="legend">
      <span><i class="dot fuel-dot"></i>แท่งเชื้อเพลิง {{ RODS_PER_ASSEMBLY }}</span>
      <span><i class="dot guide-dot"></i>ท่อนำแท่งควบคุม 24</span>
      <span><i class="dot instr-dot"></i>ท่อเครื่องวัด 1</span>
      <span class="note">กรอบแดง = แท่งจากขั้นที่แล้ว</span>
    </div>
    <div v-else-if="level === 'rod'" class="legend"><span class="note">กรอบแดง = เม็ดจากขั้นที่แล้ว</span></div>

    <dl class="stats fuel-stats">
      <div><dt>ขนาด</dt><dd>{{ sizes[level] }}</dd></div>
      <div><dt>ประกอบด้วย</dt><dd>{{ parts[level] }}</dd></div>
      <div><dt>เม็ดเชื้อเพลิงรวม</dt><dd>{{ fmt(stock.pellets) }}</dd></div>
      <div><dt>ยูเรเนียม (ไม่รวมออกซิเจน)</dt><dd>{{ mass(stock.uraniumKg) }}</dd></div>
      <div><dt>U-235 ({{ ENRICHMENT * 100 }}%)</dt><dd>{{ mass(stock.u235Kg) }}</dd></div>
      <div><dt>ความร้อนตลอดอายุ ≈ เผาถ่านหิน</dt><dd>{{ mass(stock.coalKg) }}</dd></div>
    </dl>

    <div class="caption" aria-live="polite">
      <h2>{{ captions.title }}</h2>
      <p>{{ captions.body }}</p>
    </div>
  </section>
  <p class="muted notes">ตัวเลขเป็นค่าทั่วไปของ PWR แบบมัด 17×17 ขนาด ~3,000 MW ความร้อน คิดที่เบิร์นอัพเฉลี่ย 45 MWd ต่อยูเรเนียม 1 กก. และถ่านหิน 24 MJ/กก. โรงไฟฟ้าจริงต่างกันไปตามการออกแบบ</p>
  </div>
</template>
