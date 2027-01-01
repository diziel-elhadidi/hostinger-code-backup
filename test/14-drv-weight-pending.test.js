'use strict';
// ============================================================================
// test/14-drv-weight-pending.test.js — DRV-WEIGHT-PENDING
// (قرار محمد ٢٨ ديسمبر ٢٠٢٦ عبر main — قرار «ب»: الوزن اللي يكتبه السواق يتسجل على
//  weigh_tickets بعلامة المصدر والحالة pending، ومايتحسبش غير بعد تأكيد التشغيل.)
//
// القاعدة اللي بنقيسها: الوزن المعتمد = مجموع weigh_parts. فوزن السواق:
//   • قبل التأكيد: state=pending، وtotals() و weight_diff **مايتغيّروش** خالص.
//   • بعد تأكيد التشغيل: بيتحول لصف جزء (mode='driver_confirmed') وtotals() يتغيّر.
//   • بعد الرفض: الوزن المعتمد يفضل زي ما هو.
// الفرض على السيرفر مش على الشاشة: كل حساب الفرق بيقرا الأجزاء، ومفيش جزء قبل التأكيد.
// التشغيل: node test/14-drv-weight-pending.test.js
// ============================================================================
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');

let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('x ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } else { pass++; console.log('ok ' + l); } };
const throws = (fn, re, label) => { try { fn(); ok(false, label, 'ما رفضش'); } catch (e) { ok(re ? re.test(String(e.message)) : true, label, e.message); } };

const DIR = path.join(os.homedir(), '.dz-test-14');
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test'; process.env.BOOTFP_STORE = path.join(DIR, 'bootfp.json');
try { const ep = require.resolve('../envguard'); require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: { ROOTS: {}, TEST_ALLOW_ENV: 'DZ_ENVGUARD_TEST_ALLOW', assertBoot: () => { }, assert: () => { } } }; } catch (e) { }
try { const pp = require.resolve('../procsafe'); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => { }, note: () => { }, warn: () => { } } }; } catch (e) { }

const D = require('../db');
const W = require('../weigh');

// على 21fcb1c5 الدالتين مش موجودين خالص — بنلفّهما عشان الفشل يتحسب فشل، مش يوقّع التست.
const NOAPI = { ok: false, drv_weight_state: null, counted: null, error: 'DRV-WEIGHT-PENDING مش منفذة على النسخة دي' };
const dw = (a) => (typeof W.driverWeight === 'function' ? W.driverWeight(a) : NOAPI);
const dd = (a) => (typeof W.decideDriverWeight === 'function' ? W.decideDriverWeight(a) : NOAPI);

const OPS = { username: 'ops1', role: 'operations' };
const SALES = { username: 'sal1', role: 'sales' };
const DRV = { username: 'drv1', role: 'driver' };

// ---- تهيئة: نقلة فيها تذكرة ميزان + وزن تشغيل مسجّل ----
D.db.prepare("INSERT INTO parties(code,name,type) VALUES('CD-014','شركة النور','عميل مباشر')").run();
D.db.prepare("INSERT INTO trucks(code,head_plate,status) VALUES('TR-014','ط ب س 1234','متاحة')").run();
D.db.prepare("INSERT INTO drivers(code,name,status) VALUES('DR-014','سيد علي','نشط')").run();
D.db.prepare("INSERT INTO offers(code,client,from_place,to_place,cargo,status,date) VALUES('OF-014','CD-014','القاهرة','الإسكندرية','حديد','تم الاتفاق','2026-12-28')").run();
D.db.prepare("INSERT INTO operations(code,offer,start_date,status,truck,driver,cargo,tons,delivery_date) VALUES('OP-14-1','OF-014','2026-12-28','في الطريق','TR-014','DR-014','حديد',18,'2026-12-29')").run();
D.db.prepare("INSERT INTO operations(code,offer,start_date,status,truck,driver,cargo,tons,delivery_date) VALUES('OP-14-2','OF-014','2026-12-28','في الطريق','TR-014','DR-014','حديد',18,'2026-12-29')").run();

const at = () => new Date().toISOString().replace(/\.\d+Z$/, 'Z');
function opsPart(op, side, net) {
  const seq = D.db.prepare('SELECT COUNT(*) c FROM weigh_parts WHERE operation=? AND side=?').get(op, side).c + 1;
  D.db.prepare('INSERT INTO weigh_parts(operation,side,seq,gross,tare,net,at,by,created_at) VALUES(?,?,?,?,?,?,?,?,?)')
    .run(op, side, seq, net + 8000, 8000, net, at(), 'ops1', at());
  return W.syncTicket(op);
}

// ===== ١) خط الأساس: وزن تشغيل ١٨٫٠٠٠ تحميل و١٧٫٨٠٠ تفريغ =====
const OP = 'OP-14-1';
opsPart(OP, 'load', 18000); opsPart(OP, 'unload', 17800);
const base = W.totals(OP);
const baseTicket = W.ticketOf(OP);
ok(base.load_kg === 18000, 'خط الأساس: وزن التحميل المعتمد ١٨٬٠٠٠ كجم', base.load_kg);
ok(baseTicket.weight_diff === -200, 'خط الأساس: الفرق ‎−٢٠٠ كجم (تفريغ − تحميل)', baseTicket.weight_diff);
ok(!baseTicket.drv_weight, 'خط الأساس: مفيش وزن سواق على التذكرة', baseTicket.drv_weight);

// ===== ٢) السواق بيكتب وزنه ⇒ pending، ومفيش أي أثر على الوزن المعتمد =====
const sub = dw({ op: OP, tons: 18.5, user: DRV });
ok(sub.ok === true && sub.drv_weight_state === 'pending', 'السواق كتب ١٨٫٥ طن ⇒ الحالة pending', sub);
ok(sub.counted === false, 'الرد نفسه بيقول إن الوزن **مش محسوب**', sub.counted);
const pendTicket = W.ticketOf(OP);
ok(pendTicket.drv_weight === 18500, 'الوزن اتخزن ١٨٬٥٠٠ كجم في drv_weight', pendTicket.drv_weight);
ok(pendTicket.drv_weight_state === 'pending', 'الحالة في الصف pending', pendTicket.drv_weight_state);
ok(pendTicket.drv_weight_by === 'drv1', 'مين كتبه مسجّل (drv1)', pendTicket.drv_weight_by);

// **ده قلب البند**: قبل التأكيد مفيش تغيير في الأرقام المعتمدة
const afterPending = W.totals(OP);
const afterPendingTicket = W.ticketOf(OP);
ok(afterPending.load_kg === 18000, 'قبل التأكيد: totals().load_kg لسه ١٨٬٠٠٠ (وزن السواق مايتحسبش)', afterPending.load_kg);
ok(afterPendingTicket.load_weight === 18000, 'قبل التأكيد: load_weight على التذكرة لسه ١٨٬٠٠٠', afterPendingTicket.load_weight);
ok(afterPendingTicket.weight_diff === -200, 'قبل التأكيد: weight_diff لسه ‎−٢٠٠ — الفرق مااتحسبش من وزن السواق', afterPendingTicket.weight_diff);
ok(afterPending.diff_kg === -200, 'قبل التأكيد: totals().diff_kg لسه ‎−٢٠٠', afterPending.diff_kg);
ok(D.db.prepare("SELECT COUNT(*) c FROM weigh_parts WHERE operation=? AND mode='driver_confirmed'").get(OP).c === 0, 'قبل التأكيد: مفيش صف جزء من وزن السواق');

// ===== ٣) التأكيد من غير دور التشغيل مرفوض =====
throws(() => dd({ op: OP, ok: true, user: SALES }), /التشغيل/, 'دور مش من التشغيل مايقدرش يأكد وزن السواق');
throws(() => dd({ op: OP, ok: true, user: DRV }), /التشغيل/, 'السواق نفسه مايأكدش وزنه');

// ===== ٤) التشغيل يأكد ⇒ الوزن يدخل الأجزاء والأرقام تتغير =====
const conf = dd({ op: OP, ok: true, user: OPS });
ok(conf.drv_weight_state === 'confirmed' && conf.counted === true, 'التشغيل أكد ⇒ الحالة confirmed ومحسوب', conf);
const afterConf = W.totals(OP);
const afterConfTicket = W.ticketOf(OP);
ok(afterConf.load_kg === 18500, 'بعد التأكيد: totals().load_kg بقى ١٨٬٥٠٠', afterConf.load_kg);
ok(afterConfTicket.load_weight === 18500, 'بعد التأكيد: load_weight على التذكرة ١٨٬٥٠٠', afterConfTicket.load_weight);
ok(afterConfTicket.weight_diff === -700, 'بعد التأكيد: weight_diff بقى ‎−٧٠٠ (١٧٬٨٠٠ − ١٨٬٥٠٠)', afterConfTicket.weight_diff);
ok(D.db.prepare("SELECT COUNT(*) c FROM weigh_parts WHERE operation=? AND mode='driver_confirmed'").get(OP).c === 1, 'بعد التأكيد: صف جزء واحد بعلامة driver_confirmed');

// ===== ٥) بعد التأكيد مفيش كتابة تانية من التطبيق =====
throws(() => dw({ op: OP, tons: 19, user: DRV }), /اتأكد/, 'بعد التأكيد: السواق مايعدلش الوزن من التطبيق');
throws(() => dd({ op: OP, ok: true, user: OPS }), /مستني قرار/, 'بعد التأكيد: مفيش قرار تاني على نفس الوزن');
ok(W.totals(OP).load_kg === 18500, 'بعد المحاولات المرفوضة: الوزن المعتمد لسه ١٨٬٥٠٠', W.totals(OP).load_kg);

// ===== ٦) الرفض: الوزن المعتمد مايتغيّرش =====
const OP2 = 'OP-14-2';
opsPart(OP2, 'load', 18000); opsPart(OP2, 'unload', 17800);
dw({ op: OP2, kg: 19000, user: DRV });
const rej = dd({ op: OP2, ok: false, note: 'تذكرة الميزان الرسمية ١٨ طن', user: OPS });
ok(rej.drv_weight_state === 'rejected' && rej.counted === false, 'الرفض ⇒ rejected ومش محسوب', rej);
ok(W.totals(OP2).load_kg === 18000, 'بعد الرفض: الوزن المعتمد لسه ١٨٬٠٠٠', W.totals(OP2).load_kg);
ok(W.ticketOf(OP2).weight_diff === -200, 'بعد الرفض: الفرق لسه ‎−٢٠٠', W.ticketOf(OP2).weight_diff);
ok(D.db.prepare("SELECT COUNT(*) c FROM weigh_parts WHERE operation=? AND mode='driver_confirmed'").get(OP2).c === 0, 'بعد الرفض: مفيش صف جزء من وزن السواق');

// ===== ٧) وزن غير صالح مرفوض =====
throws(() => dw({ op: OP2, tons: 0, user: DRV }), /أكبر من صفر/, 'وزن صفر مرفوض');
throws(() => dw({ op: 'OP-NO', tons: 18, user: DRV }), /النقلة غير موجودة/, 'نقلة مش موجودة ⇒ ٤٠٤');

console.log('\n' + (fail ? 'FAIL' : 'PASS') + ' — ' + pass + ' passed / ' + fail + ' failed');
process.exit(fail ? 1 : 0);
