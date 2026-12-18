'use strict';
// test/drvgate-384.test.cjs — بند ٣٨٤: سجل سواق الناقل مكتمل قبل أول نقلة (رخصة + سجل + تأمين) — drvgate.js.
// الدليل القديم كان grep (وجود 'face_ref_approved' في الملف) — بيثبت نص، مش إن البوابة فعليًا بتمنع/تسمح صح.
// هنا فحص تشغيلي حقيقي لدالة gate() الفعلية بسيناريوهات واقعية، وتمرير 'c' مباشرة (بدون computeAll) يخليه فحص
// وحدة نضيف (unit) على المنطق الحقيقي نفسه، مش محاكاة بديلة.
// شرط الفشل: لو gate() قالت ok:true وفيها نقص فعلي (رخصة منتهية/مفيش صورة وش معتمدة/مفيش سجل تجاري أو تأمين)،
// أو لو قالت ok:false مع إن كل الشروط فعليًا متوفرة ومعتمدة — الاختبار يفشل.
const path = require('node:path'); const fs = require('node:fs');
const DIR = process.env.DATA_DIR || path.join(__dirname, '..', '.testdata-drvgate384');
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
require('../driver'); // بيضيف أعمدة review/review_by... على جدول attachments (migration وقت require)
const G = require('../drvgate');

let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('x ' + l + (x ? ' — ' + x : '')); } else { pass++; console.log('ok ' + l); } };

const approve = (code, kind) => D.db.prepare(
  "INSERT INTO attachments(entity,ref_code,kind,name,mime,size,stored,note,created_at,created_by,review) VALUES('drivers',?,?,?,?,?,?,?,?,?,'معتمد')"
).run(code, kind, kind, 'image/jpeg', 10, 'x', 'test', new Date().toISOString(), 'admin');

// ---- 1) سواق مش موجود أصلاً ----
let g = G.gate({ driver: 'NOPE' }, { maps: { drv: new Map() } });
ok(g.ok === false && g.missing.includes('driver'), 'سواق غير موجود: ok=false وmissing فيها driver', JSON.stringify(g));

// ---- 2) سواق موجود لكن ناقص كل حاجة (حساب نشط، رخصة سارية، رقم قومي صحيح، بلا مستندات معتمدة) ----
const future = '2030-01-01';
const baseDrv = { code: 'D1', status: 'نشط', license_exp: future, national_id: '29912345678901', id_is_placeholder: 0 };
let c = { maps: { drv: new Map([['D1', baseDrv]]) } };
g = G.gate({ driver: 'D1' }, c);
ok(g.ok === false, 'سواق جديد من غير أي مستند معتمد: ok=false', JSON.stringify(g));
ok(g.missing.includes('face') && g.missing.includes('registry') && g.missing.includes('insurance'), 'الناقص يشمل face/registry/insurance بالظبط زي المتوقع', JSON.stringify(g.missing));
ok(!g.missing.includes('license') && !g.missing.includes('account') && !g.missing.includes('nid'), 'الرخصة/الحساب/الرقم القومي سليمين فمش من الناقص', JSON.stringify(g.missing));

// ---- 3) اعتماد المستندات الثلاثة واحدًا واحدًا ----
approve('D1', 'صورة وش');
g = G.gate({ driver: 'D1' }, c);
ok(g.missing.includes('registry') && g.missing.includes('insurance') && !g.missing.includes('face'), 'بعد اعتماد صورة الوش: face مش ناقصة والباقي لسه ناقص', JSON.stringify(g.missing));

approve('D1', 'بطاقة / سجل تجاري');
g = G.gate({ driver: 'D1' }, c);
ok(g.missing.includes('insurance') && !g.missing.includes('registry'), 'بعد اعتماد السجل التجاري: registry اتشالت والتأمين لسه ناقص', JSON.stringify(g.missing));

approve('D1', 'تأمين');
g = G.gate({ driver: 'D1' }, c);
ok(g.ok === true && g.missing.length === 0, 'بعد اعتماد الثلاثة كلهم: ok=true ومفيش أي نقص', JSON.stringify(g));

// ---- 4) assert() ما بيرميش لما كل حاجة متوفرة ----
let threw = false;
try { G.assert({ driver: 'D1' }, c); } catch (e) { threw = true; }
ok(!threw, 'assert() ما بيرميش استثناء لما السجل مكتمل');

// ---- 5) رخصة منتهية لازم تمنع حتى لو باقي المستندات تمام ----
const expiredDrv = Object.assign({}, baseDrv, { code: 'D2', license_exp: '2020-01-01' });
const c2 = { maps: { drv: new Map([['D2', expiredDrv]]) } };
approve('D2', 'صورة وش'); approve('D2', 'بطاقة / سجل تجاري'); approve('D2', 'تأمين');
g = G.gate({ driver: 'D2' }, c2);
ok(g.ok === false && g.missing.includes('license') && g.missing.length === 1, 'رخصة منتهية بس هي الناقصة: ok=false وmissing=[license]', JSON.stringify(g));

let threw2 = false, msg2 = '', status2 = 0;
try { G.assert({ driver: 'D2' }, c2); } catch (e) { threw2 = true; msg2 = e.message; status2 = e.status; }
ok(threw2 && status2 === 400 && /لن تبدأ النقلة/.test(msg2), 'assert() بيرمي خطأ (status 400) لما فيه نقص فعلي', msg2);

// ---- 6) حساب سواق موقوف يمنع البدء حتى لو باقي كل حاجة تمام ----
const stoppedDrv = Object.assign({}, baseDrv, { code: 'D3', status: 'غير نشط' });
const c3 = { maps: { drv: new Map([['D3', stoppedDrv]]) } };
approve('D3', 'صورة وش'); approve('D3', 'بطاقة / سجل تجاري'); approve('D3', 'تأمين');
g = G.gate({ driver: 'D3' }, c3);
ok(g.ok === false && g.missing.includes('account'), 'حساب سواق موقوف (غير نشط): ok=false وmissing فيها account', JSON.stringify(g));

console.log('\n' + pass + ' pass · ' + fail + ' fail');
if (OWN) fs.rmSync(DIR, { recursive: true, force: true });
process.exit(fail ? 1 : 0);
