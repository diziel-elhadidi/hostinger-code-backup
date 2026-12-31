'use strict';
// ============================================================================
// test/def-229-theft-path.test.js — DEF-229 · UJ-DISP-13-4 (٣١ ديسمبر ٢٠٢٦)
//
// نص البند: «سرقة بضاعة أو عربية أو وقود — أول ٣٠ دقيقة: يسجّل نزاع بصور ومطالبة، يبلّغ الإدارة
//   والتأمين، يوقف النقلة لو الحمولة اتسرقت، ويجمّد مستحقات الطرف لحد القرار.»
// اللي كان ناقص: مفيش مسار بيربط النوع بالصور والمطالبة والإيقاف والتجميد — كل حاجة لوحدها.
//
// اللي بيتأكد هنا: المطالبة بتتفتح من الحادث · الإيقاف بيتسجل وبيقفل الحركة · التجميد بيشتغل
//   تلقائي من المطالبة المفتوحة · الصور الناقصة بتتسمّى · حادث مش سرقة بيرفض · القرار (قفل الحادث)
//   بيفتح الحركة تاني · وstages.js بيسأل البوابة فعلاً.
//
//   node test/def-229-theft-path.test.js
// ============================================================================
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const ROOT = path.join(__dirname, '..');
const DIR = path.join(os.homedir(), '.dz-test-def229-' + process.pid);
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
try { const ep = require.resolve(path.join(ROOT, 'envguard')); require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: { ROOTS: {}, assertBoot: () => { }, assertWrite: () => { }, isDrillDir: () => true, DRILL_ROOT: DIR } }; } catch (e) {}
try { const pp = require.resolve(path.join(ROOT, 'procsafe')); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => { }, note: () => { }, warn: () => { } } }; } catch (e) {}
const D = require(path.join(ROOT, 'db'));
const T = require(path.join(ROOT, 'theftpath'));
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 220) : '')); } else { pass++; console.log('✓ ' + l); } };

T.ensure();
const now = D.now();
const today = new Date().toISOString().slice(0, 10);
const U = { username: 'ops-test', name: 'مسؤول تشغيل' };

// تجهيز: نقلة + حادث سرقة بضاعة عليها
D.db.prepare('INSERT INTO trucks(code,head_plate,type,empty_kg,status) VALUES(?,?,?,?,?)').run('TR-T1', 'P T1', 'تريلا ستارة', 16000, 'AVAIL');
D.db.prepare('INSERT INTO offers(code,client,date,status,created_at) VALUES(?,?,?,?,?)').run('OF-T1', null, today, 'DEAL', now);
D.db.prepare('INSERT INTO operations(code,offer,truck,status,start_date,created_at) VALUES(?,?,?,?,?,?)').run('OP-T1', 'OF-T1', 'TR-T1', 'في الطريق', today, now);
// أعمدة incidents الأساسية بس؛ مبلغ المطالبة في عمود claim (اللي claimstore بيقراه) ولو مش موجود بيتسجّل على المطالبة نفسها
const mkInc = (code, type, op, amount) => {
  D.db.prepare('INSERT INTO incidents(code,date,type,status,operation,details,created_at) VALUES(?,?,?,?,?,?,?)')
    .run(code, today, type, 'مفتوح', op, 'بلاغ اختبار', now);
  if (amount != null) { try { D.db.prepare('UPDATE incidents SET claim=? WHERE code=?').run(amount, code); } catch (e) { } }
};
mkInc('IC-T1', 'سرقة بضاعة', 'OP-T1', 25000);
mkInc('IC-T2', 'حادث مروري', 'OP-T1', 5000);
mkInc('IC-T3', 'سرقة العربية أو الوقود', 'OP-T1', 80000);

// ١) نطاق السرقة من النوع
ok(T.scopeOf('سرقة بضاعة') === 'cargo', '١) «سرقة بضاعة» ⇒ بضاعة', T.scopeOf('سرقة بضاعة'));
ok(T.scopeOf('سرقة العربية أو الوقود') === 'vehicle', '١) «سرقة العربية أو الوقود» ⇒ عربية/وقود', T.scopeOf('سرقة العربية أو الوقود'));
ok(T.scopeOf('حادث مروري') === null, '١) «حادث مروري» مش سرقة (null)', T.scopeOf('حادث مروري'));

// ٢) المسار: مطالبة + إيقاف + تجميد
const r1 = T.open({ incident: 'IC-T1', amount: 25000, policy: 'POL-9', insurer: 'شركة تأمين', photos: ['a.jpg', 'b.jpg'], user: U });
ok(r1.ok === true && r1.scope === 'cargo', '٢) المسار اشتغل على بلاغ سرقة البضاعة', { ok: r1.ok, scope: r1.scope });
ok(r1.claim && r1.claim.code, '٢) مطالبة اتفتحت من الحادث', r1.claim);
ok(r1.claim && r1.claim.notify_by, '٢) للمطالبة مهلة إخطار تأمين', r1.claim && r1.claim.notify_by);
ok(r1.stopped === true, '٢) النقلة اتوقفت لأن الحمولة اتسرقت', r1.stopped);
ok(r1.need.length === 0, '٢) البلاغ كامل (صور + مبلغ) — مفيش ناقص', r1.need);
ok(r1.held_claim && r1.held_claim === r1.claim.code, '٢) مستحق الناقل اتجمّد تلقائي على المطالبة', { held: r1.held_claim, claim: r1.claim && r1.claim.code });

const st = T.stateOf('IC-T1');
ok(st.stop === true && st.blocks_move === true, '٢) الحالة: النقلة موقوفة والحركة مقفولة', { stop: st.stop, blocks: st.blocks_move });
const bm = T.blocksMove('OP-T1');
ok(bm.ok === false && /IC-T1/.test(String(bm.why)), '٢) بوابة الحركة بترفض وبتسمّي البلاغ', bm.why);

// ٣) نداء تاني مابيفتحش مطالبة تانية (مصدر واحد)
const r1b = T.open({ incident: 'IC-T1', user: U, photos: ['a.jpg'] });
ok(r1b.claim && r1b.claim.code === r1.claim.code, '٣) إعادة النداء بتستخدم نفس المطالبة', { a: r1.claim.code, b: r1b.claim && r1b.claim.code });

// ٤) حادث مش سرقة بيرفض المسار
let rejected = null; try { T.open({ incident: 'IC-T2', user: U }); } catch (e) { rejected = e.message; }
ok(rejected && /مش بلاغ سرقة/.test(rejected), '٤) حادث مروري مابيمشيش على مسار السرقة', rejected);

// ٥) عربية/وقود: مطالبة بلا إيقاف للنقلة
const r3 = T.open({ incident: 'IC-T3', amount: 80000, photos: ['x.jpg'], user: U });
ok(r3.scope === 'vehicle' && r3.stopped === false, '٥) سرقة العربية/الوقود مابتوقفش الشحنة', { scope: r3.scope, stopped: r3.stopped });
const st3 = T.stateOf('IC-T3');
ok(st3.stop === false, '٥) بلاغ عربية/وقود مابيسجّلش إيقاف للنقلة', { stop: st3.stop, scope: st3.scope });
// الحركة على نفس النقلة مقفولة من بلاغ البضاعة (IC-T1) اللي لسه مفتوح — ده الصح، مش من بلاغ العربية
ok(T.blocksMove('OP-T1').incident === 'IC-T1', '٥) قفل الحركة جاي من بلاغ البضاعة مش من بلاغ العربية', T.blocksMove('OP-T1'));

// ٦) صور ناقصة بتتسمّى (مش بتخمين ومش بمنع التسجيل)
mkInc('IC-T4', 'سرقة بضاعة', 'OP-T1', null);
const r4 = T.open({ incident: 'IC-T4', user: U });
ok(r4.need.indexOf('photos') >= 0, '٦) بلاغ بلا صور بيتسجل وبينبّه إن الصور ناقصة', r4.need);
ok(r4.need.indexOf('amount') >= 0, '٦) بلاغ بلا مبلغ بيتسجل وبينبّه إن المبلغ ناقص', r4.need);
ok(r4.claim && r4.claim.code, '٦) المطالبة بتتفتح حتى بلا مبلغ (رقم مخترعش)', r4.claim);

// ٧) القرار (قفل الحادث) بيفتح الحركة تاني
D.db.prepare("UPDATE incidents SET status='تم الحل' WHERE code='IC-T1'").run();
ok(T.blocksMove('OP-T1').ok === true || T.blocksMove('OP-T1').incident !== 'IC-T1', '٧) بعد قفل البلاغ مابيوقفش الحركة لوحده', T.blocksMove('OP-T1'));

// ٨) stages.js بيسأل البوابة فعلاً في مسارات الحركة
const S = fs.readFileSync(path.join(ROOT, 'stages.js'), 'utf8');
ok(/function theftBlock\(op\)/.test(S), '٨) stages.js فيه بوابة theftBlock');
ok((S.match(/theftBlock\(o\.code\)/g) || []).length === 2, '٨) البوابة متوصلة على مساري الحركة (١٠ و١٣)', (S.match(/theftBlock\(o\.code\)/g) || []).length);
ok(/require\('\.\/theftpath'\)/.test(S), '٨) stages.js بيقرا من theftpath');

console.log('\n' + (fail === 0 ? 'ALL PASS' : 'FAILED') + ' — ' + pass + ' ✓ / ' + fail + ' ✗');
process.exit(fail === 0 ? 0 : 1);
