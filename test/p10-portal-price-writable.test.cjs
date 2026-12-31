'use strict';
// P10 · PORTAL-PRICE-FIELDS-WRITABLE — «حقول السعر في البوابة قابلة للكتابة»
// القياس: مستخدم بوابة عميل حقيقي (جلسة حقيقية) بيحاول يعدّل سعر عرض من الـAPI.
// المتوقع: مرفوض. لو اتقبل ⇒ العميل بيقدر يحدد سعره بنفسه = عيب.
const H = require('./_browserharness.js');
const crypto = require('node:crypto');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('  FAIL ' + l + (x ? '  [' + x + ']' : '')); } else { pass++; console.log('  ok   ' + l + (x ? '  [' + x + ']' : '')); } };

(async () => {
  const s = await H.start('p10portal');
  const now = new Date().toISOString();
  const h = s.D.hashPw('pw-portal-p10');
  const uid = s.D.db.prepare("INSERT INTO users(username,name,role,salt,hash,active,must_change,created_at) VALUES('client-p10','عميل بوابة','portal',?,?,1,0,?)").run(h.salt, h.hash, now).lastInsertRowid;
  const tok = crypto.randomBytes(24).toString('hex');
  s.D.db.prepare('INSERT INTO sessions(token,user_id,expires) VALUES(?,?,?)').run(tok, uid, Date.now() + 86400000);
  const cookie = 'sid=' + tok;

  s.D.db.prepare("INSERT INTO parties(code,name,type,phone,created_at,updated_at) VALUES('CL-PO','عميل البوابة','عميل','01000000555',?,?)").run(now, now);
  s.D.db.prepare("INSERT INTO offers(code,date,client,from_place,to_place,cargo,tons,unit,calc,qty_plan,price,status,created_at,updated_at) VALUES('OF-PO','2026-12-31','CL-PO','القاهرة','الإسكندرية','جاف',20,'طن','بالوزن',20,5000,'جديد',?,?)").run(now, now);

  const me = await fetch(s.base + '/api/meta', { headers: { cookie, 'x-requested-with': 'app' } });
  const mj = await me.json().catch(() => ({}));
  ok(me.status === 200 && (mj.user || {}).role === 'portal', 'جلسة بوابة العميل شغالة', 'status=' + me.status + ' role=' + ((mj.user || {}).role));

  const put = await fetch(s.base + '/api/offers/OF-PO', { method: 'PUT', headers: { cookie, 'content-type': 'application/json', 'x-requested-with': 'app' }, body: JSON.stringify({ price: 1 }) });
  const pt = await put.text();
  const row = s.D.db.prepare("SELECT price FROM offers WHERE code='OF-PO'").get();
  console.log('  (رد البوابة على تعديل السعر: ' + put.status + ' ' + pt.slice(0, 120) + ' · السعر المخزون=' + row.price + ')');
  ok(put.status !== 200, 'البوابة مش بتقدر تكتب سعر العرض', 'status=' + put.status);
  ok(+row.price === 5000, 'السعر ما اتغيّرش فعلًا', 'price=' + row.price);

  await s.close();
  console.log('\n' + (fail ? 'FAIL' : 'OK') + ' p10-portal-price — ' + pass + ' ناجح، ' + fail + ' فاشل');
  process.exit(fail ? 1 : (pass ? 0 : 2));
})().catch(e => { console.log('CRASH ' + (e && e.stack || e)); process.exit(3); });
