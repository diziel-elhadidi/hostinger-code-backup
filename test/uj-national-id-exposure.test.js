'use strict';
// ============================================================================
// NATIONAL-ID-EXPOSURE · خصوصية — الرقم القومي ما يظهرش كامل في أي شاشة أو تصدير
//   القاعدة: الحقول الشخصية بتظهر مقنّعة، والكشف الكامل بصلاحية + سبب مكتوب + تسجيل.
//   node test/uj-national-id-exposure.test.js
// ============================================================================
const path = require('node:path');
const fs = require('node:fs');

const DIR = path.join(__dirname, '..', '.testdata-ujnidexp');
fs.rmSync(DIR, { recursive: true, force: true });
fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR;
process.env.NODE_ENV = 'test';

try {
  const ep = require.resolve('../envguard');
  require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: {
    ROOTS: {}, TEST_ALLOW_ENV: 'DZ_ENVGUARD_TEST_ALLOW', assertBoot: () => {}, assertNotProdWrite: () => {},
    drillActive: () => false, testAllowOn: () => false, isDrillDir: () => false, envOfPath: () => 'test',
    envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }),
  } };
} catch (e) {}
try { const pp = require.resolve('../procsafe'); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => {}, note: () => {} } }; } catch (e) {}

const D = require('../db');
const PV = require('../privacy');

let pass = 0, fail = 0;
const t = (label, fn) => { try { fn(); console.log('✓ ' + label); pass++; } catch (e) { console.log('✗ ' + label + ' — ' + e.message); fail++; } };
const ok = (c, m) => { if (!c) throw new Error(m || 'شرط مش متحقق'); };

const NID = '29812150101234';

t('١) الرقم القومي بيتقنّع وبيبان منه ٤ أرقام بس', () => {
  const m = PV.maskPII(NID, 'id');
  ok(!m.includes(NID), 'الرقم كامل ظاهر: ' + m);
  ok(m.endsWith(NID.slice(-4)), 'آخر ٤ أرقام مش ظاهرة: ' + m);
  ok(!m.includes(NID.slice(0, 10)), 'أول ١٠ أرقام ظاهرة: ' + m);
  ok(/^•+/.test(m), 'المقنّع مش نقط: ' + m);
});

t('٢) maskRow بيقنّع الرقم القومي والتليفون والاسم في صف كامل', () => {
  const row = { code: 'PT-1', name: 'محمد', phone: '01000001234', national_id: NID, address: 'شارع ١' };
  const m = PV.maskRow(row);
  ok(m.national_id !== NID && !String(m.national_id).includes(NID), 'الرقم القومي ظاهر في الصف');
  ok(m.phone !== '01000001234', 'التليفون ظاهر');
  ok(m.name !== 'محمد', 'الاسم ظاهر');
  ok(row.national_id === NID, 'الصف الأصلي اتغيّر (لازم نسخة)');
  ok(m.code === 'PT-1', 'الكود مش من الحقول الشخصية — لازم يفضل زي ما هو');
});

t('٣) maskList بيقنّع كل الصفوف', () => {
  const l = PV.maskList([{ national_id: NID }, { national_id: '30001010101234' }]);
  ok(l.length === 2 && l.every((r) => !String(r.national_id).includes('29812150101234')), JSON.stringify(l));
});

t('٤) مستخدم عادي مايقدرش يكشف الرقم الكامل', () => {
  ok(PV.can({ username: 'ops1', role: 'operations' }) === false, 'operations قدر يكشف');
  ok(PV.can(null) === false, 'من غير مستخدم قدر يكشف');
});

t('٥) الكشف الكامل محتاج سبب مكتوب وبيتسجل باسم المستخدم', () => {
  D.db.prepare("INSERT INTO parties(code,name,phone,national_id,type,status) VALUES(?,?,?,?,?,?)")
    .run('PT-NID', 'محمد', '01000001234', NID, 'فرد', 'نشط');
  let err = null;
  try { PV.reveal({ user: { username: 'privacy1', role: PV.ROLE }, kind: 'parties', ref: 'PT-NID', field: 'national_id', reason: '' }); } catch (e) { err = e; }
  ok(!!err && err.status === 400, 'كشف من غير سبب مااترفضش');
  const r = PV.reveal({ user: { username: 'privacy1', role: PV.ROLE }, kind: 'parties', ref: 'PT-NID', field: 'national_id', reason: 'مراجعة ملف العميل' });
  ok(r && String(r.value || r.national_id || '').includes(NID), 'الكشف مش راجع القيمة: ' + JSON.stringify(r).slice(0, 120));
  const log = D.db.prepare('SELECT * FROM privacy_reveal WHERE ref=? ORDER BY id DESC LIMIT 1').get('PT-NID');
  ok(log && log.username === 'privacy1' && /مراجعة/.test(String(log.reason)), 'الكشف ماتسجلش: ' + JSON.stringify(log));
});

console.log('\nالنتيجة: ' + pass + ' ✓ / ' + fail + ' ✗');
process.exit(fail ? 1 : 0);
