'use strict';
// test/gl-500.test.cjs — بند ٥٠٠: سقف اعتماد التعديل (gl_approve_limit) — gl.js.
// الدليل القديم كان grep مزدوج (وجود المفتاح في gl.js وغيابه من public/app.js) — بيثبت مكان التخزين، مش السلوك.
// هنا فحص تشغيلي حقيقي على post() نفسها: من غير سقف مضبوط الترحيل مقفول تمامًا، وبسقف مضبوط القيد اللي
// تحت السقف يترحّل فورًا واللي فوقه يستنى اعتماد (أربع عيون: مش نفس اللي عمل القيد).
// شرط الفشل: لو post() رحّلت قيد من غير ما السقف يتظبط، أو لو قيد فوق السقف اترحّل فورًا من غير ما يستنى
// اعتماد، أو لو نفس الشخص قدر يعتمد قيده هو نفسه — الاختبار يفشل.
const path = require('node:path'); const fs = require('node:fs');
const DIR = process.env.DATA_DIR || path.join(__dirname, '..', '.testdata-gl500');
const OWN = !process.env.DATA_DIR;
if (OWN) { fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true }); }
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
try {
  const ep = require.resolve('../envguard');
  require.cache[ep] = {
    id: ep, filename: ep, loaded: true,
    exports: {
      ROOTS: {}, TEST_ALLOW_ENV: 'DZ_ENVGUARD_TEST_ALLOW', assertBoot: () => {}, assertNotProdWrite: () => {}, drillActive: () => false,
      testAllowOn: () => false, isDrillDir: () => false, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test',
      check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }),
    },
  };
} catch (e) {}
try { const pp = require.resolve('../procsafe'); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => {}, note: () => {}, warn: () => {} } }; } catch (e) {}

const D = require('../db');
const GL = require('../gl');

let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('x ' + l + (x ? ' — ' + x : '')); } else { pass++; console.log('ok ' + l); } };

const lines = (amount) => [{ account_code: '1000', debit: amount, credit: 0 }, { account_code: '3000', debit: 0, credit: amount }];
const maker = { username: 'acc1' };
const approver = { username: 'acc2' };

// ---- 1) من غير سقف مضبوط أصلًا: الترحيل مقفول تمامًا ----
const e1 = GL.create({ entry_date: '2026-12-18', memo: 'بند ٥٠٠ — بلا سقف', lines: lines(1000) }, maker);
ok(e1 && e1.status === 'draft', 'القيد اتعمل كمسودة (draft)');
let blocked = false, blockedMsg = '';
try { GL.post(e1.id, maker); } catch (e) { blocked = true; blockedMsg = e.message; }
ok(blocked && e1 && /gl_approve_limit/.test(blockedMsg), 'post() بترفض الترحيل من غير ما gl_approve_limit يتظبط', blockedMsg);
const afterBlocked = GL.detail(e1.id);
ok(afterBlocked.status === 'draft', 'القيد فضل draft (ما اترحّلش) بعد الرفض', afterBlocked.status);

// ---- 2) نظبط السقف بـ٥٠٠٠ ----
D.setSetting('gl_approve_limit', 5000, 'owner-test');

// ---- 3) قيد تحت السقف (١٠٠٠ < ٥٠٠٠): يترحّل فورًا من غير اعتماد تاني ----
const p1 = GL.post(e1.id, maker);
ok(p1 && p1.status === 'posted', 'قيد ١٠٠٠ جنيه (تحت سقف ٥٠٠٠) يترحّل فورًا — status=posted', JSON.stringify(p1 && p1.status));

// ---- 4) قيد فوق السقف (١٠٠٠٠ > ٥٠٠٠): لازم يستنى اعتماد، مش يترحّل فورًا ----
const e2 = GL.create({ entry_date: '2026-12-18', memo: 'بند ٥٠٠ — فوق السقف', lines: lines(10000) }, maker);
const p2 = GL.post(e2.id, maker);
ok(p2 && p2.status === 'pending', 'قيد ١٠٠٠٠ جنيه (فوق سقف ٥٠٠٠) يروح "pending" مش "posted" فورًا', JSON.stringify(p2 && p2.status));

// ---- 5) نفس الشخص اللي عمل القيد مينفعش يعتمده (الأربع عيون) ----
let selfApprove = false, selfMsg = '';
try { GL.post(e2.id, maker); } catch (e) { selfApprove = true; selfMsg = e.message; }
ok(selfApprove && /الأربع عيون/.test(selfMsg), 'منشئ القيد نفسه مش قادر يعتمده — اتمنع بقاعدة الأربع عيون', selfMsg);
const stillPending = GL.detail(e2.id);
ok(stillPending.status === 'pending', 'القيد فضل pending بعد محاولة الاعتماد الذاتي المرفوضة');

// ---- 6) مستخدم تاني يقدر يعتمد القيد المعلّق ----
const p3 = GL.post(e2.id, approver);
ok(p3 && p3.status === 'posted' && p3.approved_by === 'acc2', 'مستخدم تاني (acc2) اعتمد القيد بنجاح — status=posted', JSON.stringify(p3 && { status: p3.status, approved_by: p3.approved_by }));

console.log('\n' + pass + ' pass · ' + fail + ' fail');
if (OWN) fs.rmSync(DIR, { recursive: true, force: true });
process.exit(fail ? 1 : 0);
