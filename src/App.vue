<script setup lang="ts">
import { ref } from 'vue'
import ChainScene from './scenes/ChainScene.vue'
import EnrichmentScene from './scenes/EnrichmentScene.vue'
import FuelScene from './scenes/FuelScene.vue'
import NeutronScene from './scenes/NeutronScene.vue'
import PwrScene from './scenes/PwrScene.vue'

const chapters = [
  { id: 'enrich', title: 'เสริมสมรรถนะยูเรเนียม', component: EnrichmentScene },
  { id: 'fuel', title: 'เชื้อเพลิง: จากเม็ดถึงแกน', component: FuelScene },
  { id: 'neutron', title: 'ชีวิตนิวตรอนหนึ่งตัว', component: NeutronScene },
  { id: 'chain', title: 'ลูกโซ่และความร้อน', component: ChainScene },
  { id: 'pwr', title: 'โรงไฟฟ้า PWR', component: PwrScene },
] as const
const current = ref(0)
const go = (index: number) => {
  current.value = index
  document.getElementById('chapter-top')?.scrollIntoView({ block: 'start' })
  // the chapter bar scrolls sideways on narrow screens; keep the current chapter in view
  document.querySelectorAll('.chapters button')[index]?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
}
</script>

<template>
  <div class="app-shell">
    <header class="topbar">
      <div class="brand">
        <span class="brand-mark" aria-hidden="true"><i></i></span>
        <span><strong>Nuclear Energy Lab</strong><small>ห้องทดลองฟิชชันนิวเคลียร์</small></span>
      </div>
      <a class="topbar-link" href="#references">แหล่งอ้างอิง</a>
    </header>

    <main>
      <nav id="chapter-top" class="chapters" aria-label="บทเรียน">
        <button v-for="(chapter, index) in chapters" :key="chapter.id" :class="{ active: current === index }" :aria-current="current === index ? 'step' : undefined" @click="go(index)">
          <span>{{ index + 1 }}</span>{{ chapter.title }}
        </button>
      </nav>

      <h1>{{ chapters[current]!.title }}</h1>
      <KeepAlive><component :is="chapters[current]!.component" /></KeepAlive>

      <div class="chapter-pager">
        <button v-if="current > 0" @click="go(current - 1)">← {{ chapters[current - 1]!.title }}</button>
        <button v-if="current < chapters.length - 1" class="next" @click="go(current + 1)">{{ chapters[current + 1]!.title }} →</button>
      </div>

      <footer id="references" class="references">
        <h3>แหล่งอ้างอิง</h3>
        <ul>
          <li><a href="https://gnssn.iaea.org/main/ansn/Activity%20Documents%20%20Public/IAEA%E2%80%93KINS%20Basic%20Professional%20Training%20Course%20on%20Nuclear%20Safety/D1_3_2024%20BPTC%20-%20Reactor%20Physics.pdf">IAEA — Reactor Physics Training Course</a>: สมการฟิชชัน U-235 ปฏิกิริยาลูกโซ่ และตัวหน่วง</li>
          <li><a href="https://www.nrc.gov/reactors/power/pwrs">U.S. NRC — Pressurized Water Reactors</a>: วงจรปฐมภูมิ เครื่องกำเนิดไอน้ำ วงจรทุติยภูมิ กังหัน และเครื่องควบแน่น</li>
          <li><a href="https://www.osti.gov/biblio/10144945">DOE Fundamentals Handbook: Nuclear Physics and Reactor Theory, Vol. 2 (DOE-HDBK-1019/2-93)</a>: วงจรชีวิตนิวตรอน สูตรหกตัวประกอบ และตัวอย่างตัวเลขที่ใช้ในบท “ชีวิตนิวตรอนหนึ่งตัว” (Module 3 หน้า NP-03 13)</li>
          <li><a href="https://www.nrc.gov/facilities-safety/fuel-cycle-facilities/uranium-enrichment">U.S. NRC — Uranium Enrichment</a>: สัดส่วนไอโซโทปในยูเรเนียมธรรมชาติ และเหตุที่เครื่องปฏิกรณ์น้ำเบาต้องใช้ยูเรเนียมเสริมสมรรถนะ</li>
          <li><a href="https://www.nrc.gov/facilities-safety/fuel-cycle-facilities/stages-of-the-nuclear-fuel-cycle">U.S. NRC — Stages of the Nuclear Fuel Cycle</a>: ขั้นตอนวัฏจักรเชื้อเพลิง ตั้งแต่เสริมสมรรถนะ ผลิตเชื้อเพลิง UO₂ จนถึงเก็บเชื้อเพลิงใช้แล้ว</li>
          <li><a href="https://www.energy.gov/science/doe-explainsnuclear-fission">U.S. DOE — Nuclear Fission</a>: พื้นฐานฟิชชัน ผลผลิต และนิวตรอน</li>
        </ul>
      </footer>
    </main>
  </div>
</template>
