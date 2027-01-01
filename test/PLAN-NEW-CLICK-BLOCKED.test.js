'use strict';
// ============================================================================
// PLAN-NEW-CLICK-BLOCKED — «خطة جديدة» في شاشة الخطط
//
//   العَرَض: مفيش زرار «خطة جديدة» خالص في الشاشة. الدالة `newPlan` كانت مكتوبة
//   في `public/app.js` وجاهزة، بس محدش بينادي عليها — فمافيش طريقة من الشاشة
//   تعمل خطة جديدة، مع إن السيرفر عنده إنشاء (POST /api/devplan/plans).
//
//   الدليل هنا: (١) الزرار موجود في الواجهة ومتوصل بالدالة · (٢) الإنشاء بيمشي
//   فعليًا من الـAPI وبيظهر في قايمة الخطط · (٣) من غير قرار مرجعي بيترفض ·
//   (٤) اللي مش مدير بيترفض.
//
// التشغيل: node test/PLAN-NEW-CLICK-BLOCKED.test.js
// ============================================================================
const fs = require('node:fs'), path = require('node:path');
const H = require('./_evharness').boot('plannew');
let fails = 0;
const ok = (c, l, x) => { if (!c) { fails++; console.log('✗ ' + l + (x !== undefined ? ' — ' + String(x).slice(0, 220) : '')); } else console.log('✓ ' + l); };
const J = (s) => { try { return JSON.parse(String(s)); } catch (e) { return null; } };

// ---------- الواجهة: الزرار موجود ومتوصل ----------
const app = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
ok(/const newPlan = \(\) =>/.test(app), 'الدالة newPlan موجودة في الواجهة');
ok(/onclick:\s*\(\)\s*=>\s*newPlan\(\)/.test(app), 'في زرار بينادي newPlan (كانت دالة ميتة)');
ok(/'\+ خطة جديدة'/.test(app), 'الزرار مكتوب عليه «+ خطة جديدة»');
ok(app.includes("base.mgr ? h('button', { class: 'btn ghost sm', onclick: () => newPlan() }"), 'الزرار بيظهر للمدير بس (نفس شرط السيرفر)');

// ---------- السيرفر: الإنشاء بيمشي ----------
(async () => {
  H.ins('sys_decisions', { decided_on: '2026-12-31', msg_no: '1', source: 'تيست', title: 'قرار تجريبي لإنشاء خطة', status: 'ساري', by_user: 'admin' });
  const dec = H.D.db.prepare("SELECT id FROM sys_decisions WHERE title='قرار تجريبي لإنشاء خطة'").get();
  ok(!!(dec && dec.id), 'القرار المرجعي اتسجل', JSON.stringify(dec));

  const admin = H.user('plan.mgr', 'admin', {});
  const ck = H.sess(admin);

  const before = J((await H.call('GET', '/api/devplan/plans', { cookie: ck })).body);
  ok(!!(before && Array.isArray(before.plans)), 'قايمة الخطط بتقرا', JSON.stringify(before && Object.keys(before)));
  const n0 = before.plans.length;

  const r = await H.call('POST', '/api/devplan/plans', { cookie: ck, body: { name: 'خطة اختبار الزرار', note: 'من التيست', decision_id: dec.id } });
  ok(r.status === 200, 'إنشاء خطة جديدة ⇒ ٢٠٠', r.status + ' ' + r.body);
  const made = J(r.body) || {};
  ok(!!made.id, 'الخطة رجّعت رقم', r.body);

  const after = J((await H.call('GET', '/api/devplan/plans', { cookie: ck })).body);
  ok(after.plans.length === n0 + 1, 'الخطة الجديدة ظهرت في القايمة', n0 + ' ⇒ ' + after.plans.length);
  ok(after.plans.some((p) => p.id === made.id && p.name === 'خطة اختبار الزرار'), 'الاسم اللي اتكتب هو اللي اتحفظ', JSON.stringify(after.plans.map((p) => p.name).slice(-3)));

  const noDec = await H.call('POST', '/api/devplan/plans', { cookie: ck, body: { name: 'من غير قرار' } });
  ok(noDec.status >= 400, 'من غير قرار مرجعي ⇒ مرفوض (مش خطة صامتة)', noDec.status + ' ' + noDec.body);
  const stillN = (J((await H.call('GET', '/api/devplan/plans', { cookie: ck })).body)).plans.length;
  ok(stillN === n0 + 1, 'الرفض ماعملش خطة', String(stillN));

  const usr = H.user('plan.plain', 'portal', {});
  const ck2 = H.sess(usr);
  const forb = await H.call('POST', '/api/devplan/plans', { cookie: ck2, body: { name: 'خطة من غير صلاحية', decision_id: dec.id } });
  ok(forb.status === 403 || forb.status === 401, 'اللي مش مدير ⇒ ممنوع', forb.status + ' ' + forb.body);

  console.log(fails ? 'PLAN-NEW-CLICK-BLOCKED: ' + fails + ' فاشل' : 'PLAN-NEW-CLICK-BLOCKED: كله ناجح · 0 فاشل');
  process.exit(fails ? 1 : 0);
})().catch((e) => { console.log('✗ استثناء — ' + (e && e.stack || e)); process.exit(1); });
