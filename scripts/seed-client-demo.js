#!/usr/bin/env node
/* seed-client-demo.js — يزرع عميل بوابة كامل (طرف + عرض + نقلة + عربية + مستخدم + جلسة)
   عشان تلتقط شاشات بوابة العميل على بيئة تدريب.

   الاستخدام (المجلد لازم يبدأ بـdz-test- جوه /tmp وإلا ENV GUARD بيرفض):
     DATA_DIR=/tmp/dz-test-shot NODE_ENV=test node scripts/seed-client-demo.js

   السلسلة اللي البوابة بتقراها: parties ← offers.client ← operations.offer ← operations.truck ← trucks.head_plate
   الكتابة كلها بـD.insert (بيعمل commit) — مش db.prepare().run() عشان مفيش معاملة مفتوحة تترجع.
*/
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

const DD = process.env.DATA_DIR;
if (DD && process.env.NODE_ENV === 'test') {
  try { fs.mkdirSync(DD, { recursive: true }); const f = path.join(DD, '.drill'); if (!fs.existsSync(f)) fs.writeFileSync(f, ''); } catch (e) {}
}
const D = require('../db');
const say = (...a) => console.log(...a);
const one = (sql, ...p) => { try { return D.db.prepare(sql).get(...p) || null; } catch (e) { return null; } };
// كتابة خام بـSQL — لازم جوه tx وإلا مش بتتحفظ
const rawRun = (sql, ...p) => { const f = () => D.db.prepare(sql).run(...p); return (typeof D.tx === 'function') ? D.tx(f) : f(); };

let clientType = 'عميل مباشر';
try { const T = require('./terms') && require('../terms'); const bag = T.T || T; const c = Object.keys(bag).filter((k) => /CLIENT/.test(k)).map((k) => bag[k]).filter((v) => typeof v === 'string' && v); if (c.length) clientType = c[0] + ' مباشر'; } catch (e) {}
const CT = one("SELECT name FROM sqlite_master WHERE 0") ? null : null;
say('نوع الطرف المستخدم: ' + clientType);

const CODE = 'DEMO-CLI-1';
const USER = 'demo.client';
const OFFER = 'DEMO-OFF-1';
const PLATE = 'DEMO1234';
const now = new Date().toISOString();

// ١) الطرف (عميل)
const partyCode = D.insert('parties', {
  name: 'شركة الديمو للنقل', name_ar: 'شركة الديمو للنقل', name_en: 'Demo Transport Co',
  type: clientType, status: 'نشط', client_class: 'شركة', phone: '01000000000',
  email: 'demo@example.test', contact: 'مسؤول الديمو', address: 'القاهرة', is_test: 0,
}, 'بذر ديمو — بوابة العميل');
say('١) الطرف: ' + JSON.stringify(partyCode) + ' → ' + JSON.stringify(one('SELECT code,name,type,status,client_class FROM parties WHERE code=?', partyCode)));

// ٢) العربية (من غير مستندات → سطر التقييم يبان ناقص)
const truckCode = D.insert('trucks', {
  head_plate: PLATE, type: 'نقل ثقيل', body_type: 'قلاب', status: 'نشط',
  model: 'ديمو ٢٠٢٠', owner_name: 'مالك الديمو', owner_phone: '01000000000',
  license_owner_name: 'مالك الديمو', is_test: 0,
}, 'بذر ديمو — بوابة العميل');
say('٢) العربية: ' + JSON.stringify(truckCode) + ' → ' + JSON.stringify(one('SELECT code,head_plate,type,status FROM trucks WHERE code=?', truckCode)));

// ٣) العرض — بيربط العميل بالنقلة
const offerCode = D.insert('offers', {
  date: now.slice(0, 10), client: partyCode, channel: 'ديمو',
  from_place: 'القاهرة', to_place: 'الإسكندرية', cargo: 'قمح', cargo_codes: 'SH06', tons: 20,
  trucks_needed: 1, unit_price: 20000, status: 'منفذ', approval: 'معتمد', is_test: 0,
}, 'بذر ديمو — بوابة العميل');
say('٣) العرض: ' + JSON.stringify(one('SELECT code,client,status FROM offers WHERE code=?', offerCode)));

// ٤) النقلة
const opCode = D.insert('operations', {
  offer: offerCode, truck: truckCode, status: 'جاري التنفيذ', driver: null, is_test: 0,
}, 'بذر ديمو — بوابة العميل');
// مراحل النقلة: «قبول» (٣) و«إسناد العربية» (٤) — من غيرها الشاشة بتحسبها بلا مراحل
try {
  for (const st of [3, 4]) rawRun('INSERT INTO op_stage_events (op,stage,event_at,recorded_at,void) VALUES (?,?,?,?,0)', opCode, st, now, now);
} catch (e) { say('⚠ مراحل النقلة: ' + e.message); }
// الاعتماد: «الافتراضي بانتظار الموافقة» (approval.js) — من غيره النقلة مش بتظهر للعميل خالص
try {
  const oc = D.db.prepare('PRAGMA table_info(operations)').all().map((x) => x.name);
  if (oc.includes('approval')) rawRun("UPDATE operations SET approval='معتمد' WHERE code=?", opCode);
} catch (e) { say('⚠ اعتماد النقلة: ' + e.message); }
say('٤) النقلة: ' + JSON.stringify(one('SELECT code,offer,truck,status FROM operations WHERE code=?', opCode)));

// ٥) مستخدم بوابة مربوط بالطرف
// users مش في meta.js ⇒ مفيش D.insert، بنكتب بـSQL جوه tx (من غير tx الكتابة مش بتتحفظ)
let userId = null;
try {
  const r = rawRun('INSERT INTO users (username,name,role,active,party,phone,email,created_at,is_test) VALUES (?,?,?,?,?,?,?,?,0)',
    USER, 'عميل الديمو', 'portal', 1, partyCode, '01000000000', 'demo@example.test', now);
  userId = r && r.lastInsertRowid;
} catch (e) { say('⚠ users: ' + e.message); }
say('٥) المستخدم: ' + JSON.stringify(one('SELECT id,username,role,active,party FROM users WHERE username=?', USER)));

// ٦) جلسة بوابة
let token = null;
const haveSession = (() => { try { return D.db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='sessions'").get(); } catch (e) { return null; } })();
if (userId && haveSession) {
  token = crypto.randomBytes(24).toString('hex');
  const exp = new Date(Date.now() + 7 * 864e5).toISOString();
  // التوكن بيتخزن **مشفر** (D.th) وexpires رقم (ms) زي newSession في server.js
  const hashed = (typeof D.th === 'function') ? D.th(token) : token;
  const expMs = Date.now() + 7 * 864e5;
  try { rawRun('INSERT INTO sessions (token,user_id,expires,created,last_seen,demo) VALUES (?,?,?,?,?,0)', hashed, userId, expMs, now, now); }
  catch (e) { say('⚠ sessions: ' + e.message); token = null; }
  say('٦) الجلسة: ' + (token ? 'اتزرعت' : 'فشلت'));
} else {
  say('٦) مفيش جلسة: ' + (!userId ? 'المستخدم مش موجود' : 'مفيش جدول sessions'));
}

// ٧) داتا للشاشات المليانة (عقود · أماكن · موظفين · مناقصات) — مسح MIXED-LANGUAGE على شاشات فيها صفوف
try {
  rawRun('DELETE FROM client_employees WHERE client=?', partyCode);
  for (const [nm, ph] of [['أحمد سيد', '01000000001'], ['منى فتحي', '01000000002']]) {
    rawRun('INSERT INTO client_employees (client,name,phone,status,created_at) VALUES (?,?,?,?,?)', partyCode, nm, ph, 'نشط', now);
  }
  say('٧أ) موظفين: ' + JSON.stringify(one('SELECT COUNT(*) AS n FROM client_employees WHERE client=?', partyCode)));
} catch (e) { say('⚠ موظفين: ' + e.message); }
try {
  rawRun('DELETE FROM client_contracts WHERE party_code=?', partyCode);
  rawRun('INSERT INTO client_contracts (party_code,kind,trucks_count,truck_type,from_place,to_place,cargo,status,price,start_date,end_date,created_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)',
    partyCode, 'عقد مفتوح', 3, 'نقل ثقيل', 'القاهرة', 'الإسكندرية', 'قمح', 'ساري', 25000, now.slice(0, 10), null, now);
  say('٧ب) عقود: ' + JSON.stringify(one('SELECT COUNT(*) AS n FROM client_contracts WHERE party_code=?', partyCode)));
} catch (e) { say('⚠ عقود: ' + e.message); }
try {
  rawRun('DELETE FROM client_places WHERE party_code=?', partyCode);
  for (const [lb, nm, ad, ct] of [['المخزن', 'مخزن الديمو', '١٢ شارع النيل', 'القاهرة'], ['الفرع', 'فرع الإسكندرية', '٥ شارع الجيش', 'الإسكندرية']]) {
    rawRun('INSERT INTO client_places (party_code,label,name,addr,city,created_at,last_used) VALUES (?,?,?,?,?,?,?)', partyCode, lb, nm, ad, ct, now, now);
  }
  say('٧ج) أماكن: ' + JSON.stringify(one('SELECT COUNT(*) AS n FROM client_places WHERE party_code=?', partyCode)));
} catch (e) { say('⚠ أماكن: ' + e.message); }
try {
  rawRun("DELETE FROM tenders WHERE code LIKE 'TND-DEMO%'");
  rawRun("INSERT INTO tenders (code,ref_no,title,issuer,status,announced_at,deadline,created_at) VALUES (?,?,?,?,?,?,?,?)",
    'TND-DEMO-1', 'REF-1', 'مناقصة نقل قمح', 'شركة الديمو للنقل', 'مفتوحة', now, now, now);
  rawRun("INSERT INTO tender_items (tender,seq,from_place,to_place,truck_type,cargo,tons,trips,created_at) VALUES (?,?,?,?,?,?,?,?,?)",
    'TND-DEMO-1', 1, 'القاهرة', 'الإسكندرية', 'نقل ثقيل', 'قمح', 20, 3, now);
  say('٧د) مناقصات: ' + JSON.stringify(one('SELECT COUNT(*) AS n FROM tenders WHERE code LIKE ?', 'TND-DEMO%')));
} catch (e) { say('⚠ مناقصات: ' + e.message); }

// ٧) فحص سوشيال (شاشة «حسابي» عند العميل) — بند NOTE-NOT-LOCALIZED
try {
  rawRun('DELETE FROM client_social_checks WHERE party_code=?', partyCode);
  const rows = [
    ['facebook', 'https://facebook.com/demo', 'غير متحقق', 'الصفحة رجّعت 404'],
    ['linkedin', 'https://example.test/demo', 'مرفوض', 'الرابط ليس على دومين linkedin'],
    ['instagram', 'https://instagram.com/demo', 'موثّق', 'لاقينا اسم الشركة في الصفحة'],
  ];
  for (const [net, url, st, note] of rows) rawRun('INSERT INTO client_social_checks (party_code,network,url,status,note,checked_at) VALUES (?,?,?,?,?,?)', partyCode, net, url, st, note, now);
  say('٧) فحص السوشيال: ' + JSON.stringify(one('SELECT COUNT(*) AS n FROM client_social_checks WHERE party_code=?', partyCode)));
} catch (e) { say('⚠ فحص السوشيال: ' + e.message); }

// ٧) إثبات إن البيانات بتوصل لسطر تقييم المستندات (من غير متصفح)
try {
  const ds = require('../docscore');
  if (typeof ds.compute === 'function') say('٧) compute(trucks): ' + JSON.stringify(ds.compute('trucks', truckCode)));
  if (typeof ds.partyScoreOf === 'function') say('٨) partyScoreOf: ' + JSON.stringify(ds.partyScoreOf(partyCode)));
  if (typeof ds.clientView === 'function') say('٩) clientView: ' + JSON.stringify(ds.clientView(partyCode)).slice(0, 500));
} catch (e) { say('⚠ docscore: ' + e.message); }

say('');
say('== جاهز');
say('DATA_DIR=' + (process.env.DATA_DIR || '(default)'));
say('USER=' + USER + '  PARTY=' + partyCode + '  TRUCK=' + truckCode);
say(token ? 'COOKIE=csid=' + token : 'COOKIE=(مفيش توكن)');
