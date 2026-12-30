'use strict';
// ============================================================================
// test/BOL-PRINT-403-CLIENT.test.js — البند: BOL-PRINT-403-CLIENT
//   طباعة البوليصة من بوابة العميل كانت بترجع 403. المطلوب: العميل يطبع بوليصته
//   من حسابه (200)، ومايشوفش ولا يطبع بوليصة عميل تاني (404)، والطباعة تتسجل في التدقيق.
//   node test/BOL-PRINT-403-CLIENT.test.js
// ============================================================================
const N = require('./_named')('BOL-PRINT-403-CLIENT');
const D = N.boot();
const db = D.db;
const P = N.req('portal');
const B = N.req('bol');

const mkRes = () => ({ code: null, body: '', writeHead(c, h) { this.code = c; this.headers = h; }, end(b) { if (b) this.body += b; } });
const send = (res, c, o) => { res.writeHead(c); res.end(typeof o === 'string' ? o : JSON.stringify(o)); };
const bad = (m) => { const e = new Error(m); e.status = 400; return e; };
const forbid = (m) => { const e = new Error(m); e.status = 403; return e; };
const nf = (m) => { const e = new Error(m); e.status = 404; return e; };
const callPrint = async (u, bolNo) => {
  const res = mkRes();
  const p = ['portal', 'bols', bolNo, 'print'];
  let err = null; let out = null;
  try {
    out = await P.route({ req: { headers: {}, url: '/api/portal/bols/' + bolNo + '/print' }, res, url: new URL('http://x/api/portal/bols/' + bolNo + '/print'), p, method: 'GET', u, send, readBody: async () => ({}), bad, forbid, nf });
  } catch (e) { err = e; }
  return { status: res.code, body: res.body, err, handled: out };
};

(async () => {
try {
  // إعدادات تفتح بوابة الطباعة (مراجعة المحامي + بيانات الوسيط)
  for (const [k, v] of [['bol_terms_review', '{"approved":true}'], ['company_tax_id', '"123-456"'], ['company_cr', '"CR-1"'], ['bol_vat_base_ready', 'true']]) {
    try { db.prepare("INSERT INTO settings(k,v) VALUES(?,?)").run(k, v); } catch (e) { try { db.prepare("UPDATE settings SET v=? WHERE k=?").run(v, k); } catch (e2) {} }
  }
  // عميلين مختلفين + بوليصة على الأول
  db.prepare("INSERT INTO parties(code,name,type,phone,is_test) VALUES(?,?,?,?,?)").run('PT-PA', 'عميل أ', 'عميل', '0100111', 0);
  db.prepare("INSERT INTO parties(code,name,type,phone,is_test) VALUES(?,?,?,?,?)").run('PT-PB', 'عميل ب', 'عميل', '0100222', 0);
  // العميل على العرض (operations مفيهاش عمود client — بيتقرا من العرض المرتبط)
  try { db.prepare("INSERT INTO offers(code,client,from_place,to_place,cargo,tons,status,is_test) VALUES(?,?,?,?,?,?,?,?)").run('OF-403', 'PT-PA', 'القاهرة', 'أسيوط', 'حديد', 20, 'منفذة', 0); } catch (e) { console.log('offer insert:', e.message); }
  db.prepare("INSERT INTO operations(code,offer,truck,cargo,tons,status,receiver_name,receiver_phone,is_test) VALUES(?,?,?,?,?,?,?,?,?)").run('OP-403', 'OF-403', 'TRK-403', 'حديد', 20, 'في الطريق', 'مخزن', '0100', 0);
  const bol = B.issue({ opCode: 'OP-403', snapshot: {
    route: { from_place: 'القاهرة', to_place: 'أسيوط', distance_km: 100 },
    cargo: { desc: 'حديد', tons: 20, declared_value: 1000 },
    truck: { plate: 'A-1', head_exp: '2027-01-01', driver: { name: 'سيد', license_no: 'L-1', phone: '0100' } },
    parties: { receiver: { name: 'مخزن', phone: '0100' }, shipper: { name: 'عميل أ' }, operator: { name: 'مشغل' } },
    money: { client_total: 10000, supplier_total: 9000, C: 9000 },
  }, isTest: false }, 'm');

  db.prepare("INSERT INTO users(username,name,role,active,is_test,party) VALUES(?,?,?,?,?,?)").run('ucliA', 'عميل أ', 'portal', 1, 0, 'PT-PA');
  db.prepare("INSERT INTO users(username,name,role,active,is_test,party) VALUES(?,?,?,?,?,?)").run('ucliB', 'عميل ب', 'portal', 1, 0, 'PT-PB');
  const uA = db.prepare("SELECT * FROM users WHERE username='ucliA'").get();
  const uB = db.prepare("SELECT * FROM users WHERE username='ucliB'").get();

  // ١) صاحب البوليصة: ٢٠٠ وHTML فيه رقم البوليصة
  const own = await callPrint(uA, bol.bol_no);
  N.ok(own.status === 200, '١) العميل بيطبع بوليصته: 200 مش 403', { status: own.status, err: own.err && own.err.message });
  N.ok(/<!doctype html|<html/i.test(own.body) && own.body.includes(bol.bol_no), '٢) الرد صفحة بوليصة فيها رقمها', (own.body || '').slice(0, 80));
  N.ok(own.body.includes('BOL-C-v1'), '٣) نسخة العميل بكودها على الورقة');

  // ٢) عميل تاني: ٤٠٤ (مش ٤٠٣ ولا ٢٠٠)
  const other = await callPrint(uB, bol.bol_no);
  N.ok(other.status === 404 || (other.err && (other.err.status === 404 || /ليست على حسابك/.test(other.err.message || ''))), '٤) عميل تاني مايشوفش البوليصة (رفض واضح)', { status: other.status, err: other.err && other.err.message });

  // ٣) الطباعة متسجلة في التدقيق
  const aud = db.prepare("SELECT action, detail FROM audit WHERE action='bol_printed' AND code=? ORDER BY id DESC LIMIT 1").get(bol.bol_no);
  N.ok(!!aud, '٥) الطباعة من البوابة متسجلة في التدقيق', aud);
  N.ok(!!aud && /portal-print/.test(aud.detail), '٦) ومكتوب إنها من البوابة', aud && aud.detail);

  // ٤) بوليصة غير موجودة: ٤٠٤ مش ٥٠٠
  const missing = await callPrint(uA, 'DZL-9999-999999');
  N.ok(missing.status === 404 || (missing.err && missing.err.status === 404), '٧) رقم مش موجود ⇒ ٤٠٤', { status: missing.status });

  // ٥) العميل مايشوفش أرقام داخلية على نسخته
  const _fare = (own.body.match(/<table class="t money">[\s\S]*?<\/table>/g) || []).find((b) => /المطلوب من العميل/.test(b)) || '';
  N.ok(_fare.length > 100, '٨) جدول الأجرة موجود على نسخة العميل');
  N.ok(!/إداري|نولون|هامش/.test(_fare.replace(/<[^>]+>/g, ' ')), '٩) مفيش أرقام داخلية في جدول الأجرة على نسخة العميل', _fare.slice(0, 200));
} catch (e) { N.ok(false, 'الفحص وقع', String((e && e.message) || e)); }
N.done();
})();
