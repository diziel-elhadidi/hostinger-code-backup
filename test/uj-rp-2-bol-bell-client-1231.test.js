'use strict';
// ============================================================================
// test/uj-rp-2-bol-bell-client-1231.test.js — UJ-RP-2 (صف ١٩٤٤ · ٣١ ديسمبر ٢٠٢٦)
//   العيب: bol.js كان بيقرا `SELECT client FROM operations` — والعمود مش موجود على الجدول
//   (العميل محسوب من العرض: C في meta.js). الاستعلام بيرمي، والـcatch بيبلع، فإشعار
//   «بوليصة جديدة» على جرس العميل مابيوصلش أبدًا — من غير أي أثر.
//   الإصلاح: العميل بيتقري من العرض (LEFT JOIN offers)، وأي فشل بيتسجل مش بيتبلع.
//   الفحص: بنصدر بوليصة حقيقية لعميلة ليها عرض، وبنشوف الإشعار وصل بالعميل الصح.
//   node test/uj-rp-2-bol-bell-client-1231.test.js
// ============================================================================
const H = require('./_ujops');
const { D } = H.boot('bolbell');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('✓ ' + l); } else { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + String(x).slice(0, 240) : '')); } };

// مِخلب على الجرس: بنسجّل النداء بدل ما نكتب إشعار حقيقي
const calls = [];
try {
  const nb = require.resolve('../notifbell');
  const real = require('../notifbell');
  require.cache[nb] = { id: nb, filename: nb, loaded: true, exports: Object.assign({}, real, { bolIssued: (o) => { calls.push(o); return true; } }) };
} catch (e) { console.log('setup notifbell: ' + e.message); }

const B = require('../bol');
const CL = D.insert('parties', { name: 'عميلة البوليصة', type: 'عميل مباشر', status: 'نشط', approval: 'معتمد' }, 'test');
const OF = D.insert('offers', { date: '2026-12-30', client: CL, from_place: 'القاهرة', to_place: 'أسيوط', tons: 20, status: 'جديد' }, 'test');
const OP = D.insert('operations', { offer: OF, status: 'جاري التنفيذ', start_date: '2026-12-30' }, 'test');

// ١) الجدول فعلًا مفيهوش العمود — ده سبب العيب الأصلي، وبنثبّته عشان مايرجعش
(() => {
  const cols = D.db.prepare('PRAGMA table_info(operations)').all().map((c) => c.name);
  ok(!cols.includes('client'), 'operations مفيهوش عمود client (محسوب من العرض — زي التصميم)', cols.length);
})();

// ٢) إصدار بوليصة حقيقية ⇒ الإشعار لازم يوصل بالعميل الصح
const snap = {
  route: { from_place: 'القاهرة', to_place: 'أسيوط' },
  cargo: { desc: 'حديد', tons: 20 },
  truck: { plate: 'ABC-9' },
  parties: { receiver: { name: 'مخزن', phone: '0100' } },
  money: { client_total: 1000 },
};
let bol = null, err = null;
try { bol = B.issue({ opCode: OP, snapshot: snap, isTest: true }, 'tester'); } catch (e) { err = e; }
ok(!err, 'إصدار البوليصة نجح', err && err.message);
ok(!!bol && !!bol.bol_no, 'البوليصة ليها رقم', bol && bol.bol_no);
ok(calls.length === 1, 'الإشعار اتبعت مرة واحدة', calls.length);
ok(calls.length === 1 && calls[0].client === CL, 'الإشعار راح للعميل الصح (من العرض)', calls[0] && JSON.stringify(calls[0]).slice(0, 160));
ok(calls.length === 1 && calls[0].code === OP, 'الإشعار فيه كود النقلة', calls[0] && calls[0].code);
ok(calls.length === 1 && String(calls[0].bol_no) === String(bol.bol_no), 'الإشعار فيه رقم البوليصة', calls[0] && calls[0].bol_no);

// ٣) نقلة من غير عرض: مفيش عميل ⇒ مفيش إشعار، ومفيش رمي
calls.length = 0;
const OP2 = D.insert('operations', { status: 'جاري التنفيذ', start_date: '2026-12-30' }, 'test');
let err2 = null;
try { B.issue({ opCode: OP2, snapshot: snap, isTest: true }, 'tester'); } catch (e) { err2 = e; }
ok(!err2, 'نقلة من غير عرض: الإصدار مبيرميش', err2 && err2.message);
ok(calls.length === 0, 'نقلة من غير عميل ⇒ مفيش إشعار كاذب', calls.length);

// ٤) فشل الإشعار نفسه مبيوقفش إصدار البوليصة (ملحق مش شرط) — بس بيتسجل
calls.length = 0;
const notes = [];
try {
  const pp = require.resolve('../procsafe');
  const realP = require('../procsafe');
  require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: Object.assign({}, realP, { note: (k, e, x) => { notes.push({ k, x }); } }) };
} catch (e) { }
try { require('../notifbell').bolIssued = () => { throw new Error('bell down'); }; } catch (e) { }
const OF3 = D.insert('offers', { date: '2026-12-30', client: CL, from_place: 'القاهرة', to_place: 'أسيوط', tons: 10, status: 'جديد' }, 'test');
const OP3 = D.insert('operations', { offer: OF3, status: 'جاري التنفيذ', start_date: '2026-12-30' }, 'test');
let err3 = null;
try { B.issue({ opCode: OP3, snapshot: snap, isTest: true }, 'tester'); } catch (e) { err3 = e; }
ok(!err3, 'لو الجرس وقع، البوليصة بتصدر برضه', err3 && err3.message);
ok(notes.some((n) => n.k === 'bol_bell_failed'), 'فشل الإشعار بيتسجل (مش بيتبلع في السكوت)', JSON.stringify(notes.map((n) => n.k)));

console.log('\nUJ-RP-2-BOL-BELL: ' + pass + ' ✓ / ' + fail + ' ✗');
process.exit(fail ? 1 : 0);
