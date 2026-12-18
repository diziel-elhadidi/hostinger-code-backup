'use strict';
/* اختبار وكلاء التشغيل (opsagents.js) — بند 584 و585، أمر محمد 2026-12-18.
   بيشتغل من غير سيرفر: بنحقن بديل لـ./db بقاعدة SQLite حقيقية في الذاكرة (node:sqlite).
   التغطية: تسجيل الاقتراح وسببه، منع التكرار في نفس اليوم، احترام الرفض، مفتاح إيقاف لكل وكيل،
   الاعتماد بيكتب السعر على الطلب ومابيبعتش حاجة، والرفض مابيكتبش.
   node test/opsagents.test.cjs */
process.env.DZ_TEST_PINNED_DATA_DIR = '1';
const { DatabaseSync } = require('node:sqlite');
let mem = new DatabaseSync(':memory:');
const rowsWritten = [];
const audits = [];
const fake = {
  db: mem,
  getSettings: () => (Object.assign({}, fake._settings)),
  setSetting: (k, v) => { fake._settings[k] = v; },
  audit: (u, a, e, c, d) => audits.push({ u, a, e, c, d }),
  tx: (fn) => fn(),
  getRow: (t, code) => { try { return mem.prepare('SELECT * FROM "' + t + '" WHERE code=?').get(code) || null; } catch (e) { return null; } },
  update: (t, code, patch, user) => { rowsWritten.push({ t, code, patch, user }); return true; },
  now: () => '2026-12-18T00:00:00.000Z',
  _settings: {}
};
const dbPath = require.resolve('../db');
require.cache[dbPath] = { id: dbPath, filename: dbPath, loaded: true, exports: fake, children: [], paths: [] };
const OA = require('../opsagents');
let pass = 0, fail = 0;
function ok(cond, msg) { if (cond) { pass++; console.log('ok   - ' + msg); } else { fail++; console.log('FAIL - ' + msg); } }

const base = { agent: 'pricing', kind: 'price', ref_entity: 'offers', ref_code: 'ORD-1', title: 'سعر مقترح 5,000 ج',
  reason: 'من معادلة التسعير المعتمدة: 200 كم · 500 ج/طن', payload: { price: 5000 }, dedupe: 'pricing|offers|ORD-1|2026-12-18' };
const id1 = OA.putSuggestion(base);
ok(id1 > 0, 'الاقتراح اتسجل وله رقم');
let n = mem.prepare('SELECT COUNT(*) c FROM agent_suggestions').get().c;
ok(n === 1, 'صف واحد بعد أول تسجيل');
const id2 = OA.putSuggestion(Object.assign({}, base, { payload: { price: 5200 }, reason: 'تحديث' }));
ok(id2 === id1, 'نفس اليوم: تحديث الاقتراح مش صف جديد');
n = mem.prepare('SELECT COUNT(*) c FROM agent_suggestions').get().c;
ok(n === 1, 'لسه صف واحد');
const p1 = OA.listSuggestions('pricing', 'pending', 10)[0];
ok(p1 && p1.payload.price === 5200, 'الحمولة اتحدثت لآخر حساب');

OA.decide(id1, 'reject', { username: 'qa', name: 'QA' }, 'مش مناسب');
const id3 = OA.putSuggestion(base);
ok(id3 === 0, 'بعد الرفض: مفيش اقتراح جديد في نفس اليوم');
ok(OA.listSuggestions('pricing', 'pending', 10).length === 0, 'مفيش مفتوح بعد الرفض');

ok(OA.isOn('pricing') === true, 'الوكيل شغال افتراضيًا');
OA.setOn('pricing', false, 'qa');
ok(OA.isOn('pricing') === false, 'مفتاح الإيقاف بيوقف الوكيل');
const offRun = OA.runAgent('pricing');
ok(offRun && offRun.off === true, 'وكيل موقوف مايشتغلش حتى لو اتطلب');
OA.setOn('pricing', true, 'qa');
ok(OA.isOn('pricing') === true, 'المفتاح بيرجع يشغّله');
ok(audits.some((a) => a.a === 'agent_off'), 'الإيقاف اتسجل في audit');

mem.exec('CREATE TABLE IF NOT EXISTS offers(code TEXT PRIMARY KEY, price REAL, price_reason TEXT)');
mem.prepare('INSERT INTO offers(code, price, price_reason) VALUES(?,?,?)').run('ORD-2', null, null);
const sid = OA.putSuggestion(Object.assign({}, base, { ref_code: 'ORD-2', dedupe: 'pricing|offers|ORD-2|2026-12-18', payload: { price: 7300 } }));
rowsWritten.length = 0;
const acc = OA.decide(sid, 'accept', { username: 'qa', name: 'QA' });
ok(acc.status === 'accepted', 'الاعتماد رجع accepted');
ok(rowsWritten.length === 1 && rowsWritten[0].t === 'offers' && rowsWritten[0].patch.price === 7300, 'السعر اتكتب على الطلب');
ok(String(rowsWritten[0].patch.price_reason || '').indexOf('وكيل التسعير') === 0, 'سبب السعر مكتوب ومصدّره الوكيل');
ok(rowsWritten[0].patch.status === undefined, 'الاعتماد ما غيّرش حالة الطلب');
ok(audits.some((a) => a.a === 'agent_price_accept'), 'الاعتماد اتسجل في audit');
let threw = false;
try { OA.decide(sid, 'accept', { username: 'qa' }); } catch (e) { threw = e.status === 400; }
ok(threw, 'اعتماد تاني لنفس الاقتراح مرفوض');

mem.prepare('UPDATE offers SET price=? WHERE code=?').run(9000, 'ORD-2');
const sid2 = OA.putSuggestion(Object.assign({}, base, { ref_code: 'ORD-2', dedupe: 'pricing|offers|ORD-2|2026-12-19', payload: { price: 7300 } }));
threw = false;
try { OA.decide(sid2, 'accept', { username: 'qa' }); } catch (e) { threw = e.status === 400; }
ok(threw, 'طلب بقى له سعر: مفيش كتابة فوق سعر موجود');

const cfg = { tiers: [] };
const fakeQuote = (c, inp, bad) => {
  if (inp.from && inp.to) throw bad('مش لاقيين المكان');
  return { price: 12345.6, per_ton: 1028.8, km: 240.5, tons: 12, trucks: 1, truck_capacity: 30,
    lines: [{ label: 'سعر الطن من شرائح المسافة', detail: '240.5 كم', value: 1028.8 }, { label: 'زيادة الوقود 9.76%', detail: '', value: 12345.6 }] };
};
const bad = (m) => { const e = new Error(m); e.status = 400; return e; };
const r = OA.priceOne({ from_place: 'القاهرة - العبور', to_place: 'الإسكندرية - الدخيلة', tons: 12, distance_km: 240.5 }, cfg, fakeQuote, bad);
ok(r && r.price === 12345.6, 'السعر جاي من المعادلة');
ok(r.km_source === 'request', 'لما الأماكن مش في الكتالوج: المسافة من الطلب');
ok(String(r.reason).indexOf('معادلة التسعير') >= 0 && String(r.reason).indexOf('وقود') >= 0, 'سطر السبب فيه المعادلة والسولار');

const ov = OA.overview();
ok(ov.agents.length === 5, 'خمس وكلاء في الشاشة');
ok(ov.agents.map((a) => a.key).join(',') === 'pricing,collect,movement,assign,followup', 'الترتيب: تسعير → تحصيل → حركة → إسناد → متابعة');
ok(ov.policy.auto_send === false && ov.policy.auto_money === false, 'السياسة معلنة: صفر إرسال وصفر قرار مالي');

console.log(pass + ' ok, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
