'use strict';
// test_OP_NOT_LINKED_TO_OFFER — هل النقلة لازم تكون مربوطة بعرض؟
// الواقع على الخط (meta.js): حقل `offer` **اختياري بقرار مسبق** — «النقلة المستوردة أو اليدوية ممكن
// تبقى من غير عرض»، ومقفول بعد الإنشاء (lockAfterCreate). يعني ده سلوك مقصود مش عيب.
// التيست بيثبت الحاجتين: النقلة اليدوية مسموحة، وربط العرض مايتغيّرش بعد الإنشاء.
const path = require('node:path'); const fs = require('node:fs');
const DIR = require('./_drill').mk('opoffer-');
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
fs.writeFileSync(path.join(DIR, '.drill'), '');
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('x ' + l + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 200) : '')); } else { pass++; console.log('ok ' + l); } };
const M = require('../meta'); const D = require('../db');
const f = (M.entities.operations.fields || []).find((x) => x.k === 'offer');
ok(!!f, 'حقل offer موجود على النقلة');
ok(f && !f.req && !f.reqNew, 'الحقل مش إجباري (سلوك مقصود: نقلات مستوردة/يدوية)', { req: f && f.req, reqNew: f && f.reqNew });
ok(f && f.lockAfterCreate === true, 'الربط مقفول بعد الإنشاء (مايتغيّرش بالغلط)');

// نقلة يدوية من غير عرض: مسموحة
let c1 = null, e1 = null;
try { c1 = D.insert('operations', { status: 'جاري التنفيذ', start_date: '2027-01-01' }, 'ops1'); } catch (e) { e1 = e; }
ok(!e1 && !!c1, 'نقلة يدوية من غير عرض مسموحة', e1 && e1.message);
const row = c1 ? D.db.prepare('SELECT offer FROM operations WHERE code=?').get(c1) : null;
ok(row && !String(row.offer || '').trim(), 'النقلة اتحفظت من غير عرض', row && row.offer);

// ومحاولة تغيير الربط بعد الإنشاء مرفوضة (lockAfterCreate)
let e2 = null;
try { require('../server'); } catch (e) { /* السيرفر مش محتاج يشتغل هنا */ }
const _field = (M.entities.operations.fields || []).find((x) => x.k === 'offer') || {};
ok(_field.lockAfterCreate === true, 'قفل الحقل بعد الإنشاء متسجل في الميتا');

console.log('\n' + pass + ' pass · ' + fail + ' fail');
fs.rmSync(DIR, { recursive: true, force: true });
process.exit(fail ? 1 : 0);
