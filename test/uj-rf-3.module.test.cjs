'use strict';
// UJ-RF-3 — مكافأة الإحالة للناحيتين (المُحيل والمُحال) على نفس النقلة.
//   العيب (قبل c9524341): الـsweep كان بيسجّل مكافأة المُحيل بس، ومفيش ناحية للمُحال ولا سقف/مدة.
//   الإصلاح: c9524341 (referral.js — sides: referrer + referee، والسقف والمدة من الإعدادات).
//   مفيش راوت HTTP لـreferral (rg "p[0] ===" referral.js فاضي) — الـsweep بيتنادى داخليًا
//   (referral.js:489)، فالقياس نداء موديول على الكود الحقيقي + كتابة حقيقية في القاعدة.
//   node test/uj-rf-3.module.test.cjs
const N = require('./_named')('UJ-RF-3');
const D = N.boot();
const RF = N.req('referral');

const insUser = (un, extra) => Number(D.db.prepare('INSERT INTO users (username,name,role,salt,hash,active,must_change,email,email_verified,party,ref_code,referrer_user) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)')
  .run(un, un, (extra && extra.role) || 'portal', 's', 'h', 1, 0, un + '@example.test', 1, (extra && extra.party) || null, (extra && extra.ref_code) || null, (extra && extra.referrer_user) || null).lastInsertRowid);

const party = 'C-RF-1';
try { D.insert('parties', { name: 'عميل إحالة', type: 'عميل مباشر', status: 'نشط', approval: 'معتمد' }, 'test'); } catch (e) { }
D.db.prepare("UPDATE parties SET code=?, is_test=0 WHERE name='عميل إحالة'").run(party);
const refId = insUser('ref1');
const uid = insUser('usr1', { party: party, referrer_user: refId });
try { D.setSetting('rewards_enabled', true); } catch (e) { }
try { D.setSetting('reward_referral_value', 100); } catch (e) { }
try { D.setSetting('reward_referee_value', 50); } catch (e) { }
try { D.setSetting('reward_cap_egp', 0); } catch (e) { }
try { D.setSetting('reward_expiry_days', 30); } catch (e) { }

const op = { code: 'OP-RF-1', status: 'مقفلة مالياً', client: party, delivery_date: '2026-12-20', start_date: '2026-12-18', c_cur: 'جنيه', client_price: 5000 };
const comp = { maps: { ops: new Map() }, R: { operations: [op] } };   // مفيش بوابة دفع شايفة ناقص ⇒ eligible

let out = null, err = null;
try { out = RF.sweep([op], comp); } catch (e) { err = e; }
N.ok(!err, 'الـsweep اشتغل على نقلة مقفولة مالياً', err && err.message);

let rows = [];
try { rows = D.db.prepare("SELECT amount FROM rewards WHERE trip='OP-RF-1'").all(); } catch (e) { rows = []; }
const total = rows.reduce((a, r) => a + (+r.amount || 0), 0);
N.ok(rows.length === 2, 'المكافأة اتسجلت للناحيتين (صفّين: المُحيل والمُحال) على نفس النقلة', 'صفوف=' + rows.length + ' · ' + JSON.stringify(rows));
N.ok(Math.abs(total - 150) <= 0.011, 'مجموع المكافأة = ١٠٠ (المُحيل) + ٥٠ (المُحال) = ١٥٠', 'total=' + total + ' · ' + JSON.stringify(rows));

let sides = [];
try { sides = D.db.prepare("SELECT side, beneficiary_user, amount FROM rewards WHERE trip='OP-RF-1' ORDER BY side").all(); } catch (e) { sides = []; }
N.ok(sides.length === 2 && sides.some((s) => s.side === 'referrer' && Math.abs(+s.amount - 100) <= 0.011) && sides.some((s) => s.side === 'referee' && Math.abs(+s.amount - 50) <= 0.011),
  'الناحيتان مسجلتان بالاسم (side=referrer بقيمة ١٠٠ · side=referee بقيمة ٥٠)', JSON.stringify(sides));
N.done();
