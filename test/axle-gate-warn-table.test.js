'use strict';
// AXLE-GATE-WARN-TABLE — كل بوابة تحميل بتسجّل في جدولها: dz_axleload_warn (الحمولة المخططة) ·
// dz_axleweigh_warn (وزن الميزان الفعلي).
//   قبل: `gateWeigh()` في axleload.js:224 كانت بتنادي warngate.gate('axleload', …) — يعني تحذيرات وزن الميزان
//   بتتكتب في جدول الحمولة المخططة، والفرق بين البوابتين يضيع في العدّ (و`list()` بيقول axleweigh = 0 للأبد).
//   قرار محمد ٢٥ ديسمبر ٢٠٢٦: كل بوابة ليها جدولها dz_<name>_warn، ومفيش كتابة في جدول بوابة تانية.
//   node test/axle-gate-warn-table.test.js
process.env.DATA_DIR = process.env.DATA_DIR || require('./_drill').mk('axlewarn-');
const D = require('../db');
let pass = 0, fail = 0;
const ok = (n, c, e) => { if (c) { pass++; console.log('PASS ' + n); } else { fail++; console.log('FAIL ' + n + (e ? ' :: ' + e : '')); } };

const WG = require('../warngate');
const AX = require('../axleload');
const bad = (m) => { const e = new Error(m); e.http = 400; return e; };
const user = { username: 'ops1', role: 'operations' };

// إعدادات: البوابتين على warn، وحد افتراضي صغير عشان الوزن يعدّي الحد
const S = D.getSettings();
D.setSetting('axleload_gate_mode', 'warn');
D.setSetting('axleweigh_gate_mode', 'warn');
D.setSetting('axle_default_limit_ton', 10);
// شاحنة بوزن فارغ وحد إجمالي صغير — من غير وزن فارغ `check()` بيرجع band=no_tare ومش بيوصل للبوابة أصلًا
D.db.prepare('INSERT OR REPLACE INTO trucks(code,head_plate,gross_kg,empty_kg,status) VALUES(?,?,?,?,?)').run('T-1', 'PL-1', 10000, 3000, 'متاحة');

// ١) بوابة وزن الميزان: وزن فوق الحد
let weighRes = null, weighErr = null;
try { weighRes = AX.gateWeigh({ code: 'OP-WEIGH', truck: 'T-1' }, 30, user, bad, { warn: true }); } catch (e) { weighErr = e; }
ok('وزن الميزان عدّى في وضع warn (مش رفض)', weighErr === null, weighErr && weighErr.message);
ok('وزن الميزان كتب صف في dz_axleweigh_warn', WG.count('axleweigh') === 1, 'count=' + WG.count('axleweigh'));
ok('وزن الميزان مكتبش في جدول الحمولة المخططة', WG.count('axleload') === 0, 'axleload=' + WG.count('axleload'));
const wr = (() => { try { return D.db.prepare('SELECT ref,detail FROM "dz_axleweigh_warn"').get(); } catch (e) { return null; } })();
ok('الصف شايل كود النقلة', !!wr && wr.ref === 'OP-WEIGH', JSON.stringify(wr && wr.ref));
ok('الصف شايل side=weigh', !!wr && /"side":"weigh"/.test(String(wr.detail)), String(wr && wr.detail).slice(0, 120));

// ٢) بوابة الحمولة المخططة: نفس الحد
let opErr = null;
try { AX.gateOp({ code: 'OP-PLAN', truck: 'T-1', tons: 30 }, user, bad, { warn: true }); } catch (e) { opErr = e; }
ok('الحمولة المخططة عدّت في وضع warn', opErr === null, opErr && opErr.message);
ok('الحمولة المخططة كتبت في dz_axleload_warn', WG.count('axleload') === 1, 'count=' + WG.count('axleload'));
ok('الحمولة المخططة مكتبتش في جدول الميزان', WG.count('axleweigh') === 1, 'axleweigh=' + WG.count('axleweigh'));
ok('قايمة البوابات بتعدّ الاتنين منفصلين', (() => { const l = WG.list(); const a = l.find((x) => x.name === 'axleload'), b = l.find((x) => x.name === 'axleweigh'); return a && b && a.warns === 1 && b.warns === 1; })(), JSON.stringify(WG.list().filter((x) => /axle/.test(x.name))));

// ٣) وضع block: صف في جدول البوابة الصح، ومفيش صف في التانية
D.setSetting('axleweigh_gate_mode', 'block');
const beforeLoad = WG.count('axleload'), beforeWeigh = WG.count('axleweigh');
let blocked = null;
try { AX.gateWeigh({ code: 'OP-BLOCK', truck: 'T-1' }, 30, user, bad, {}); } catch (e) { blocked = e; }
// الحد هنا افتراضي (من الإعدادات) — والقاعدة القايمة: حد افتراضي = تحذير مش رفض، فمفيش رمي.
// اللي بيهمنا في البند إن وضع block مابيكتبش تحذير في الجدول الغلط.
ok('وضع block على حد افتراضي: مفيش رمي (الحد الافتراضي تحذير) — والقرار مش هنا', blocked === null, blocked && blocked.message);
ok('وضع block مكتبش تحذير في جدول axleweigh', WG.count('axleweigh') === beforeWeigh, 'weigh=' + WG.count('axleweigh'));
ok('وضع block مكتبش حاجة في جدول axleload', WG.count('axleload') === beforeLoad, 'load=' + WG.count('axleload'));

// ٤) وضع off: مفيش كتابة خالص في أي جدول
D.setSetting('axleweigh_gate_mode', 'off');
const w2 = WG.count('axleweigh'), l2 = WG.count('axleload');
try { AX.gateWeigh({ code: 'OP-OFF', truck: 'T-1' }, 30, user, bad, { warn: true }); } catch (e) { }
ok('وضع off: مفيش صف في axleweigh', WG.count('axleweigh') === w2, 'weigh=' + WG.count('axleweigh'));
ok('وضع off: مفيش صف في axleload', WG.count('axleload') === l2, 'load=' + WG.count('axleload'));

console.log('\n' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
