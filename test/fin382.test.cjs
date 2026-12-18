'use strict';
// test/fin382.test.cjs — بند ٣٨٢: مفيش تمويل. مفيش مدة سداد افتراضية: الفاضي = صفر = الاستحقاق يوم الفاتورة.
const path = require('node:path'); const fs = require('node:fs');
const EXT = process.env.DATA_DIR || null;
const DIR = EXT || process.env.F382_DIR || path.join(__dirname, '..', '.testdata-382');
const OWN = !EXT;
if (OWN) { fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true }); }
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
try { const ep = require.resolve('../envguard'); require.cache[ep] = { id: ep, filename: ep, loaded: true,
  exports: { ROOTS: {}, TEST_ALLOW_ENV: 'DZ_ENVGUARD_TEST_ALLOW', assertBoot: () => {}, assertNotProdWrite: () => {}, drillActive: () => false,
    testAllowOn: () => false, isDrillDir: () => false, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test',
    check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) {}
try { const pp = require.resolve('../procsafe'); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => {}, note: () => {}, warn: () => {} } }; } catch (e) {}
const D = require('../db'); const K = require('../compute'); const M = require('../meta');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('x ' + l + (x ? ' — ' + x : '')); } else { pass++; console.log('ok ' + l); } };
const db = D.db;
const f = M.entities.parties.fields.find((x) => x.k === 'credit_days');
ok(!!f, 'حقل credit_days موجود في الأطراف');
ok(f && f.def === undefined, 'الحقل مفيهوش قيمة افتراضية — الفاضي يفضل فاضي (مش ٣٠ ولا ٢٣)', f && String(f.def));
function ins(t, row) { const cols = db.prepare('PRAGMA table_info(' + t + ')').all().map((c) => c.name);
  const use = Object.keys(row).filter((k) => cols.includes(k));
  db.prepare('INSERT INTO ' + t + '(' + use.join(',') + ') VALUES(' + use.map(() => '?').join(',') + ')').run(...use.map((k) => row[k])); }
ins('parties', { code: 'CL-Z', name: 'عميل صفر', type: 'عميل مباشر', status: 'نشط' });
ins('parties', { code: 'CL-D', name: 'عميل آجل', type: 'عميل مباشر', status: 'نشط', credit_days: 15 });
const c = K.computeAll();
const p = c.maps.par.get('CL-Z'), p2 = c.maps.par.get('CL-D');
ok(p && (p.credit_days == null || +p.credit_days === 0), 'العميل من غير مدة سداد = صفر مش رقم مفترض', p && String(p.credit_days));
ok(p2 && +p2.credit_days === 15, 'المدة المسجلة بالإيد بتتحترم — الحقل هو المصدر الوحيد', p2 && String(p2.credit_days));
ok(!p || (+p.credit_days || 0) === 0, 'مفيش أي مدة تمويل محسوبة من الكود نفسه');
console.log('\n' + pass + ' pass · ' + fail + ' fail');
if (OWN) fs.rmSync(DIR, { recursive: true, force: true });
process.exit(fail ? 1 : 0);
