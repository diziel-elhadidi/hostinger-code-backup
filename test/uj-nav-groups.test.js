'use strict';
// ============================================================================
// UJ-NAV-GROUPS — monitorstatus في مجموعة «النظام»
//   node test/uj-nav-groups.test.js
//
// البند: شاشة حالة الخدمة (monitorstatus) مكانها في قايمة الموظفين جوه مجموعة
// «النظام». التيست بيقرا تعريف NAV_GROUPS الحقيقي من public/app.js وينفّذه
// (new Function على نفس الجملة) ويتأكد من المجموعة ومن سلامة القايمة.
// ============================================================================
const fs = require('node:fs');
const path = require('node:path');

let pass = 0, fail = 0;
const t = (label, fn) => { try { fn(); console.log('✓ ' + label); pass++; } catch (e) { console.log('✗ ' + label + ' — ' + e.message); fail++; } };
const ok = (c, m) => { if (!c) throw new Error(m || 'شرط مش متحقق'); };

const SRC = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
const m = SRC.match(/const NAV_GROUPS = (\[[\s\S]*?\]\];)/);
const GROUPS = m ? new Function('return ' + m[1].replace(/;$/, ''))() : null;

t('تعريف NAV_GROUPS موجود في app.js وبينفّذ', () => {
  ok(m, 'تعريف NAV_GROUPS مش موجود');
  ok(Array.isArray(GROUPS) && GROUPS.length > 5, 'المجموعات مش مصفوفة صالحة: ' + (GROUPS && GROUPS.length));
});

t('كل مجموعة بشكل [اسم, مفاتيح]', () => {
  for (const g of GROUPS) {
    ok(Array.isArray(g) && g.length === 2, 'مجموعة بشكل غلط: ' + JSON.stringify(g).slice(0, 60));
    ok(typeof g[0] === 'string' && Array.isArray(g[1]), 'مجموعة باسم أو مفاتيح غلط');
  }
});

t('monitorstatus جوه مجموعة «النظام»', () => {
  const sys = GROUPS.find((g) => g[0] === 'النظام');
  ok(sys, 'مفيش مجموعة اسمها «النظام»');
  ok(sys[1].includes('monitorstatus'), 'monitorstatus مش في «النظام» — مكانه: ' + GROUPS.filter((g) => g[1].includes('monitorstatus')).map((g) => g[0]).join(' · '));
});

t('مفيش مفتاح متكرر بين المجموعات', () => {
  const seen = new Map(); const dup = [];
  for (const [name, keys] of GROUPS) for (const k of keys) { if (seen.has(k)) dup.push(k + ' (' + seen.get(k) + ' · ' + name + ')'); else seen.set(k, name); }
  ok(dup.length === 0, 'مفاتيح مكررة: ' + dup.slice(0, 5).join(' · '));
});

t('القايمة فيها المجموعات الأساسية ومعاها شاشاتها', () => {
  const names = GROUPS.map((g) => g[0]);
  for (const n of ['', 'المستندات', 'التشغيل', 'الحسابات', 'النظام']) ok(names.includes(n), 'مجموعة ناقصة: ' + n);
  const total = GROUPS.reduce((s, g) => s + g[1].length, 0);
  ok(total > 100, 'عدد الشاشات قليل: ' + total);
});

t('monitorstatus ليه معالج في route() بتاع app.js', () => {
  ok(/k === 'monitorstatus'/.test(SRC), 'مفيش معالج للشاشة في route()');
});

console.log('\n' + (fail ? fail + ' فشل · ' + pass + ' نجح' : 'كله تمام — ' + pass + ' نجح'));
process.exit(fail ? 1 : 0);
