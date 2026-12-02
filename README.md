# Nuclear Energy Lab

**เว็บไซต์:** https://nuclear-energy-nu.vercel.app

> โปรเจกต์นี้ทำขึ้น**เพื่อการศึกษา** เป็นสื่อการเรียนฟิสิกส์นิวเคลียร์ ไม่ใช่ตัวจำลองทางวิศวกรรม ไม่ใช่ขั้นตอนเดินเครื่องจริง และไม่ใช้ประกอบการตัดสินใจด้านความปลอดภัยหรือการออกแบบ

เว็บที่ใช้ภาพเคลื่อนไหวแบบกดเล่นและปรับค่าได้ อธิบายพลังงานนิวเคลียร์ตั้งแต่ยูเรเนียมจากเหมืองจนถึงไฟฟ้าจากโรงไฟฟ้า PWR ทำงานในเบราว์เซอร์ทั้งหมด ไม่มี backend รองรับทั้งคอมพิวเตอร์และมือถือ

## เทคโนโลยี

- Vue 3 + TypeScript + Vite, static site
- ภาพอนุภาคใช้ Canvas, แผนภาพใช้ SVG, ไม่มีไลบรารีภาพเคลื่อนไหวหรือ UI เพิ่มเติม
- แบบจำลองฟิสิกส์แยกเป็น JavaScript ล้วนใน `src/models/` และทดสอบด้วย `node --test`

```text
src/
  App.vue          โครงหน้าเว็บ ตัวเปลี่ยนฉาก และแหล่งอ้างอิง
  scenes/          คอมโพเนนต์ของแต่ละฉาก
  models/          การคำนวณที่ฉากใช้
  style.css        สีและสไตล์ทั้งหมด
tests/             เทสต์ของแบบจำลอง
doc/               ข้อกำหนดโครงการ
```

## เริ่มใช้งาน

ต้องมี Node.js 20.19+ หรือ 22.12+ และ npm

```sh
npm ci
npm run dev        # เปิดเครื่องมือพัฒนา
npm test           # เทสต์แบบจำลอง
npm run typecheck
npm run build      # ไฟล์ static อยู่ใน dist/
```

## ทำงานร่วมกับ AI coding agent

โปรเจกต์นี้มีคำสั่งสำหรับ coding agent อยู่ในรีโป เพื่อให้ agent ทำงานตามแนวทางเดียวกัน

- [AGENTS.md](AGENTS.md): หลักการทำงานทั่วไป (อ่านโค้ดก่อนแก้ แก้เฉพาะที่จำเป็น ตรวจผลก่อนส่งงาน) และบริบทของโปรเจกต์ เช่น ให้อ่านข้อกำหนดก่อนเริ่ม และไม่ deploy เอง
- [CLAUDE.md](CLAUDE.md): สำหรับ Claude Code โหลด `AGENTS.md` ทั้งไฟล์ แล้วเพิ่มวิธีใช้ skill ของโปรเจกต์
- `.agents/skills/`: skill ที่ใช้ร่วมกันระหว่าง Codex และ Claude Code (`.claude/skills` เป็น symlink มาที่นี่) เช่น `web-ui-coding-standards` สำหรับงาน Vue, `testing-standards`, `diagnosing-bugs`

## หลักการและข้อจำกัด

- **เพื่อการศึกษาเท่านั้น:** ขนาด ระยะ และเวลาในภาพเป็นสัญลักษณ์ จุดในภาพเป็นตัวแทน ส่วนที่ขยายเกินจริงมีป้ายบอกในหน้าเว็บ
- **ตัวเลขอิงค่าทั่วไปที่เปิดเผย:** เช่น PWR ~3,000 MW ความร้อน / ~1,000 MW ไฟฟ้า และตัวอย่างจากคู่มือ DOE โรงไฟฟ้าจริงต่างกันตามการออกแบบ
- **ผลไม่ขึ้นกับเครื่อง:** แบบจำลองเดินด้วยขั้นเวลาคงที่ อัตราเฟรมหรือการเร่งเวลาจึงไม่เปลี่ยนผล
- **เนื้อหาเรื่องเสริมสมรรถนะเป็นหลักการเท่านั้น:** จำกัดที่ช่วงเชื้อเพลิงโรงไฟฟ้า ไม่มีรายละเอียดเครื่องจักรหรือข้อมูลที่เกี่ยวกับอาวุธ ตามข้อกำหนดใน `doc/`
- **เข้าถึงได้:** ใช้คีย์บอร์ดได้ และรองรับโหมดลดการเคลื่อนไหว (reduced motion)

สมมติฐานของแต่ละแบบจำลองอยู่ในคอมเมนต์ต้นไฟล์ของ `src/models/*.js` และขอบเขตทั้งหมดอยู่ใน [doc/nuclear-energy-lab-requirements.md](doc/nuclear-energy-lab-requirements.md)

## แหล่งอ้างอิง

- [U.S. NRC — Uranium Enrichment](https://www.nrc.gov/facilities-safety/fuel-cycle-facilities/uranium-enrichment)
- [U.S. NRC — Stages of the Nuclear Fuel Cycle](https://www.nrc.gov/facilities-safety/fuel-cycle-facilities/stages-of-the-nuclear-fuel-cycle)
- [DOE Fundamentals Handbook: Nuclear Physics and Reactor Theory, Vol. 2 (DOE-HDBK-1019/2-93)](https://www.osti.gov/biblio/10144945)
- [IAEA — Reactor Physics Training Course](https://gnssn.iaea.org/main/ansn/Activity%20Documents%20%20Public/IAEA%E2%80%93KINS%20Basic%20Professional%20Training%20Course%20on%20Nuclear%20Safety/D1_3_2024%20BPTC%20-%20Reactor%20Physics.pdf)
- [U.S. NRC — Pressurized Water Reactors](https://www.nrc.gov/reactors/power/pwrs)
- [U.S. DOE — Nuclear Fission](https://www.energy.gov/science/doe-explainsnuclear-fission)
