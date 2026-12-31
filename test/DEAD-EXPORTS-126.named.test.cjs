'use strict';
// DEAD-EXPORTS-126 — «حراس مكتوبين وصفر نداءات».
// الفحص ده بيثبت حاجة واحدة: كل حارس مذكور في البند **متوصّل فعلًا وبيمنع**،
// مش مجرد مصدّر في موديول. لو حد شال الوصلة، الفحص بيفشل.
const fs = require('node:fs'); const path = require('node:path');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('x ' + l + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 200) : '')); } else { pass++; console.log('ok ' + l); } };
const R = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
const NG = require('../nidguard'); const PG = require('../paygate');
const SERVER = R('server.js'); const NG_SRC = R('nidguard.js'); const PG_SRC = R('paygate.js');

// ١) nidguard.stripMasked — متوصّل في مسار الكتابة، ومابيشيلش رقم حقيقي
ok(/require\('\.\/nidguard'\)\.stripMasked\(out\)/.test(SERVER), 'stripMasked متوصّل في مسار الكتابة (server.js)');
const masked = { national_id: '2900••••••1234' };
ok(NG.stripMasked(masked) === true && !('national_id' in masked), 'الرقم المقنّع بيتشال من الحفظ', masked);
const real = { national_id: '29001011234567' };
ok(NG.stripMasked(real) === false && real.national_id === '29001011234567', 'الرقم الحقيقي مابيتشالش', real);
ok(NG.stripMasked({}) === false && NG.stripMasked(null) === false, 'صف من غير رقم مابيكسرش');

// ٢) nidguard.isMasked — الحارس اللي جوه stripMasked (مش مصدّر وبس)
ok(/isMasked\(obj\.national_id\)/.test(NG_SRC), 'stripMasked بيستخدم isMasked (مش نسخة تانية من الشرط)');
ok(NG.isMasked('••••') === true && NG.isMasked('29001011234567') === false && NG.isMasked('') === false, 'isMasked بيفرّق المقنّع من الحقيقي');

// ٣) paygate.moneyBreakdown — مستخدم في مسار الفحص، مش مصدّر وبس
const uses = (PG_SRC.match(/moneyBreakdown\(/g) || []).length;
ok(uses >= 2, 'moneyBreakdown مستخدمة جوه الموديول (تعريف + نداء على الأقل)', uses);
ok(/const bd = moneyBreakdown\(o\)/.test(PG_SRC), 'check() بيحسب التفكيك من moneyBreakdown');
const bd = PG.moneyBreakdown({ code: 'OP-DX', client_price: 1000 });
ok(bd && typeof bd === 'object' && 'price' in bd && 'total' in bd && 'admin_fee' in bd, 'moneyBreakdown بترجّع تفكيك كامل', bd);

// ٤) مفيش حارس جديد بيتكتب من غير ما يتوصّل (البند ده كان عن ٣ حراس ماتوا)
for (const fn of ['requiredDeposit', 'requiredAtArrival']) {
  ok(!new RegExp('function\\s+' + fn + '\\s*\\(').test(PG_SRC), 'الدالة الميتة ' + fn + ' مش راجعة للكود');
}

console.log('\n' + pass + ' pass · ' + fail + ' fail');
process.exit(fail ? 1 : 0);
