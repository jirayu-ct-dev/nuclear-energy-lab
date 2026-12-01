---
name: web-ui-coding-standards
description: Build, edit, or review the Vue 3 + TypeScript + Vite client-side interface (components, SVG scenes, controls, dashboards, charts, navigation) with consistent Composition API, state, interaction, accessibility, and responsive conventions. Use for any change to `src/*.vue` or `src/style.css`; adapt to the existing code and CSS tokens before introducing new patterns.
---

# Web UI Coding Standards

สร้างและแก้ Vue UI ให้สม่ำเสมอ responsive และ accessible โดยยึด architecture,
CSS tokens และ component ที่มีอยู่ก่อนสร้างของใหม่

โปรเจกต์นี้ใช้ Vue 3 + TypeScript + Vite แบบ client-side ล้วน ไม่มี backend, router,
store, SSR หรือ UI library: ใช้ Composition API, DOM controls, SVG และ state ใน component
ตามโครงสร้างปัจจุบัน อย่าเพิ่ม router, store, CSS framework, icon/UI library หรือ dependency
อื่นเพื่อรองรับระบบที่ยังไม่มีในงาน

## ลำดับการตัดสินใจ

เมื่อแนวทางขัดกัน ให้ใช้ลำดับนี้:

1. Requirement และ scope ของผู้ใช้
2. Architecture, conventions และ design system ของโปรเจกต์
3. Component, composable, token และ interaction pattern ที่มีอยู่
4. Non-negotiable conventions และค่าเริ่มต้นใน skill นี้
5. แนวทางทั่วไปเพื่อเติมเฉพาะสิ่งที่โปรเจกต์ยังไม่ได้กำหนด

อย่าเพิ่ม library, เปลี่ยน API contract, refactor นอก scope หรือสร้าง abstraction ใหม่
โดยไม่มีเหตุผลที่ตรงกับงาน

## Non-negotiable Conventions

ใช้กฎต่อไปนี้ทุกครั้ง เว้นแต่ framework API หรือ project-level configuration
บังคับเป็นอย่างอื่น

### Syntax และ TypeScript

- ใช้ `<script setup lang="ts">` และ Composition API ในโปรเจกต์ที่รองรับ
- ใช้ arrow function สำหรับ event handlers, callbacks, composables และ utilities
- ใช้ function declaration เฉพาะเมื่อ framework API, TypeScript overload หรือ hoisting
  จำเป็นจริง ห้ามยกเว้นเพียงเพราะไฟล์เดิมเขียนไม่สม่ำเสมอ
- ระบุ type ที่ public boundary เช่น props, emits, API payload, form model และ
  composable return value; หลีกเลี่ยง `any` เมื่อกำหนดชนิดที่ถูกต้องได้

### Async และ Error Handling

- Async action ที่ผู้ใช้เรียกหรือที่เปลี่ยนข้อมูลต้องมี `try/catch`
- ห้าม empty catch, กลืน error หรือแสดงข้อความสำเร็จก่อน operation สำเร็จจริง
- จัดการ expected error ใกล้ action และส่ง unexpected error ไปยัง logging/error boundary
  ตาม pattern ของโปรเจกต์
- ปัจจุบันไม่มี network request; ถ้าจำเป็นต้องเพิ่ม (เช่นโหลด static asset) ให้ป้องกัน
  stale response และแสดง loading/error state

### Buttons และ Actions

- อย่า disable submit เพียงเพราะ form ยัง invalid; ให้ผู้ใช้กดแล้วแสดง validation
  ที่ field หรือ section ที่ต้องแก้
- Disable action ได้เมื่อใช้งานไม่ได้จริง, ไม่มี permission หรือ operation กำลังทำงาน
- เมื่อ disabled เพราะเงื่อนไขที่ผู้ใช้แก้ได้ ให้แสดงเหตุผลหรือ validation ใกล้ action
- Action ที่กำลังทำงานต้องมี loading state, ป้องกันการกดซ้ำ และไม่ทำให้ layout กระโดด
- Destructive action ต้องขอยืนยันเมื่อผลกระทบรุนแรง, scope กว้าง หรือย้อนกลับไม่ได้

### Feedback และ Icons

- โปรเจกต์ไม่มี toast/confirm system: แสดงผลของ action เป็นข้อความใกล้ action หรือใน
  บันทึกเหตุการณ์/กราฟเดิม และใช้ `aria-live` เมื่อผลลัพธ์สำคัญเปลี่ยนโดยไม่ย้าย focus
- อย่าสร้าง toast หรือ notification system ใหม่โดยไม่มี requirement
- ห้ามใช้ browser `alert()` หรือ `confirm()`
- ไอคอนใช้ inline SVG หรือสัญลักษณ์ข้อความแบบที่ App.vue ใช้อยู่ พร้อม `aria-hidden="true"`;
  อย่าเพิ่ม icon library
- Icon-only control ต้องมี accessible name และ tooltip เมื่อช่วยการค้นพบ
- อย่าใช้ emoji แทน functional icon

## Workflow

ก่อนแก้โค้ด:

- อ่านไฟล์ที่เกี่ยวข้องและไล่ data flow จาก UI ถึง API/mutation
- อ่าน `src/App.vue`, `src/style.css`, `src/models/*.js` และ `tests/` ส่วนที่เกี่ยวข้อง
  แล้วค้นหา component, function และ CSS token ที่ reuse ได้
- ระบุ states ที่ได้รับผลกระทบ: เล่น/หยุด, ทีละนิด, เริ่มใหม่, ความเร็ว, ลูกโซ่หยุดแล้ว,
  reduced motion และจอแคบ
- เลือกการเปลี่ยนแปลงที่เล็กที่สุดซึ่งแก้ requirement ได้ครบ

ระหว่างพัฒนา ให้รักษาพฤติกรรมนอก scope, แก้ root cause และใช้ข้อความ/ข้อมูลที่ตรงกับ
domain จริง อย่าสร้าง action หรือเมนูที่ยังทำงานไม่ได้ ข้อความใน UI เป็นภาษาไทย

## Animation และ Rendering

- แบบจำลองอยู่ใน `src/models/*.js` เป็นฟังก์ชันที่ทดสอบด้วย `node --test` ได้ เดินด้วย fixed step
  ผ่าน `advance()` ความเร็วและอัตราเฟรมต้องไม่เปลี่ยนผล component แค่เรียก `advance` แล้ววาด
- วาดภาพอนุภาคจำนวนมากด้วย Canvas 2D ใน `requestAnimationFrame`; ตัวเลข, หลอดความร้อน,
  คำอธิบาย และปุ่มอยู่ใน DOM
- ตัวเลขที่แสดงต้องมาจาก state ของแบบจำลอง; ค่าที่ไม่มีแบบจำลองรองรับ (เช่นองศาจริง) ให้แสดงเชิงเปรียบเทียบ
- `requestAnimationFrame` ต้อง cancel เมื่อหยุดและใน `onUnmounted`
- Canvas/SVG ต้องมี `role="img"` และคำอธิบาย (`aria-label` หรือ `<title>`/`<desc>`);
  ข้อความสำคัญและตัวควบคุมต้องอยู่ใน DOM ไม่อยู่ในภาพอย่างเดียว
- เมื่อ `prefers-reduced-motion: reduce` ให้ปิดการเคลื่อนไหวประกอบ (เช่นการสั่นของอะตอม) และไม่เล่นเอง
- Browser API (`window`, `matchMedia`) ใช้ได้ตรง ๆ เพราะไม่มี SSR

## Components และ State Ownership

- ใช้ typed props/emits และ stable unique key สำหรับ list
- ใช้ computed สำหรับ derived state ก่อน watcher
- อย่า copy prop เข้า local state หากไม่มี ownership, sync และ reset rule ที่ชัดเจน
- ใช้ composable สำหรับ stateful logic ที่ reuse จริง และ utility สำหรับ pure logic
- Cleanup timer, listener, observer และ subscription เมื่อ component ถูกถอด
- Clamp/validate ค่าจาก slider และ input ก่อนส่งเข้าแบบจำลอง

## Visual System และ CSS

- ใช้ plain CSS ใน `src/style.css` และ CSS custom properties ใน `:root` (`--ink`, `--muted`,
  `--line`, `--amber`, `--teal` ฯลฯ) ก่อน inline style; inline style ใช้เฉพาะค่าที่มาจาก state
  เช่น `--zoom-factor`
- เมื่อสร้าง token ใหม่ ให้ใช้ semantic name และประกาศใน `:root` ที่เดียว ไม่ hard-code
  palette ซ้ำใน template
- ใช้ flex/grid constraints แก้ overflow ที่ต้นเหตุ และหลีกเลี่ยง fixed height กับ content
  ที่เปลี่ยนได้โดยไม่มี overflow behavior
- รักษา hierarchy: page context → primary action → controls → content → metadata
- ใช้สีเพื่อเสริมความหมาย ไม่ใช้สีเพียงอย่างเดียวสื่อ status หรือ error
- รวม CSS เป็น class/component ใหม่เมื่อเป็น pattern ที่ reuse จริงเท่านั้น

## Forms, States และ Accessibility

- ใช้ label ที่มองเห็นได้; placeholder ไม่แทน label
- เชื่อม label, help text และ validation error กับ form control
- ทุก interactive element ต้องใช้ keyboard ได้และมี focus-visible ชัดเจน
- ใช้ semantic HTML ก่อน ARIA, รักษา heading/landmark order และประกาศ async result
  ให้ assistive technology เมื่อจำเป็น
- รองรับ reduced motion, contrast และ target size ที่เหมาะสม
- ทดสอบข้อความไทยยาว, ตัวเลขสุดขอบ (0, ค่าสูงสุด), zoom และ narrow viewport

## Conditional Guides

- งาน header, navbar, sidebar, user menu หรือ mobile navigation:
  อ่าน [references/app-shells.md](references/app-shells.md)
- งาน data table, search, filter, sort, pagination, selection หรือ bulk action:
  อ่าน [references/data-tables.md](references/data-tables.md)

อ่านเฉพาะ reference ที่เกี่ยวข้องกับงานปัจจุบัน และข้ามส่วน auth, route หรือ server-side
ที่โปรเจกต์นี้ไม่มี

## Verification

- รัน `npm test`, `npm run typecheck` และ `npm run build`
- เปิด `npm run dev` แล้วตรวจในเบราว์เซอร์จริงทั้ง desktop และ mobile viewport: ปุ่มทุกตัว
  ทำงาน, เล่น/หยุด/เดินทีละขั้น/รีเซ็ต, ไม่มี error ใน console
- ตรวจ keyboard, focus, screen-reader name และ reduced motion
- สรุปสิ่งที่เปลี่ยน, หลักฐานการตรวจ และข้อจำกัดที่ยังเหลือ

อย่าเปลี่ยนงานเฉพาะจุดให้กลายเป็น redesign ทั้งระบบ แต่ให้รายงานความเสี่ยงสูงนอก scope
อย่างกระชับ
