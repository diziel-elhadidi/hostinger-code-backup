'use strict';
// test/uj-vr-11-sharp.test.js — UJ-VR-11 (دليل أحدّ)
// البند: عدّاد persons_created في تقرير الإصلاح لازم يقيس الصفوف اللي اتكتبت فعلًا (فرق الجدول)
// مش محاولات الإنشاء، والقايمة من غير تكرار.
// الأب: d97104c3^ (مفيش persons_created_count) · البناء: d97104c3.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'dz-test-vr11-'));
fs.writeFileSync(path.join(DIR, '.drill'), '');
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
const D = require('../db');
const P = require('../persons');

let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('✓ ' + l); } else { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } };
const cols = (t) => new Set(D.db.prepare(`PRAGMA table_info("${t}")`).all().map((r) => r.name));
const ins = (t, o) => { const have = cols(t); const k = Object.keys(o).filter((x) => have.has(x)); return D.db.prepare(`INSERT INTO "${t}" (${k.map((x) => '"' + x + '"').join(',')}) VALUES (${k.map(() => '?').join(',')})`).run(...k.map((x) => o[x])); };
const cnt = () => Number(D.db.prepare('SELECT COUNT(*) n FROM persons').get().n);

// ثلاث كيانات بلا شخص: رقم قومي صحيح ١٤ رقم
ins('parties', { code: 'PT-V11A', name: 'طرف اختبار أ', type: 'عميل مباشر', national_id: '29001011234561' });
ins('parties', { code: 'PT-V11B', name: 'طرف اختبار ب', type: 'عميل مباشر', national_id: '29001011234562' });
ins('drivers', { code: 'DR-V11C', name: 'سواق اختبار ج', national_id: '29001011234563' });

const before = cnt();
const out = P.repair({ apply: true });
const after = cnt();

ok(typeof out.persons_created_count === 'number', 'التقرير فيه persons_created_count رقم (مش محاولات)', out.persons_created_count);
ok(out.persons_created_count === after - before, 'persons_created_count = فرق جدول persons فعلًا', { count: out.persons_created_count, diff: after - before });
ok(after - before > 0, 'الإصلاح أنشأ أشخاص للكيانات اللي بلا شخص', after - before);
ok(Array.isArray(out.persons_created) && out.persons_created.length === new Set(out.persons_created).size, 'قايمة الأشخاص المنشأين من غير تكرار', out.persons_created);

console.log('\nUJ-VR-11: ' + pass + ' passed, ' + fail + ' failed');
try { fs.rmSync(DIR, { recursive: true, force: true }); } catch (e) {}
process.exit(fail ? 1 : 0);
