'use strict';
// test/uj-bid-accept-offer-400.test.js — 2026-12-22 · UJ-BID-01 (بند يمنع الإطلاق)
// العميل يقبل عرض: كان بياخد ٤٠٠ «حقول غير معروفة في الطلب: ok» لأن فاليديتور حقول الطلب
// كان بيمسك المسار الفرعي requests/<code>/offers/<id> قبل ما يوصل لـquotes.clientDecide.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

let fails = 0;
const ok = (c, l, x) => { if (!c) { fails++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } else console.log('✓ ' + l); };

const DIR = require('./_drill').mk('claimtruck-');
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
fs.writeFileSync(path.join(DIR, '.drill'), '');
process.env.DATA_DIR = DIR;
process.env.NODE_ENV = 'test';
process.env.COOKIE_SECURE = '0';
process.env.ADMIN_PASSWORD = 'Gr!pass1234';

const Module = require('node:module');
const _origLoad = Module._load;
Module._load = function (request) {
  if (request === '@simplewebauthn/server') return { verifyRegistrationResponse: () => ({}), verifyAuthenticationResponse: () => ({}), generateRegistrationOptions: () => ({}), generateAuthenticationOptions: () => ({}) };
  return _origLoad.apply(this, arguments);
};

const D = require('../db');
const { server } = require('../server');
const { Readable } = require('node:stream');
try { require('../claimstore').ensure(); } catch (e) {}
const cols = (t) => new Set(D.db.prepare(`PRAGMA table_info("${t}")`).all().map((r) => r.name));
const ins = (t, o) => { const have = cols(t); const k = Object.keys(o).filter((x) => have.has(x)); return D.db.prepare(`INSERT INTO "${t}" (${k.map((x) => '"' + x + '"').join(',')}) VALUES (${k.map(() => '?').join(',')})`).run(...k.map((x) => o[x])); };
const ses = (uid, who) => { const tok = 'tok-' + who + '-' + Math.random().toString(36).slice(2); ins('sessions', { token: tok, user_id: uid, expires: new Date(Date.now() + 3600e3).toISOString(), expires_at: new Date(Date.now() + 3600e3).toISOString(), created_at: new Date().toISOString() }); return tok; };

const call = (method, url, tok, body) => new Promise((resolve) => {
  const payload = body == null ? Buffer.alloc(0) : Buffer.from(typeof body === 'string' ? body : JSON.stringify(body));
  const req = Readable.from([payload]);
  req.method = method; req.url = url;
  req.headers = { host: '127.0.0.1', 'x-requested-with': 'app', cookie: 'sid=' + tok, 'content-type': 'application/json', 'content-length': String(payload.length) };
  req.socket = { remoteAddress: '127.0.0.1' };
  const chunks = []; let status = 0;
  const res = {
    statusCode: 200, setHeader: () => {}, getHeader: () => undefined, removeHeader: () => {},
    writeHead: (s) => { status = s; }, write: (c) => { if (c) chunks.push(Buffer.from(c)); return true; },
    end: (c) => { if (c) chunks.push(Buffer.from(c)); resolve({ status: status || res.statusCode, body: Buffer.concat(chunks).toString('utf8') }); },
    on: () => {}, once: () => {}, emit: () => {},
  };
  try { server.emit('request', req, res); } catch (e) { resolve({ status: 0, body: 'THROW ' + e.message }); }
});
const J = (r) => { try { return JSON.parse(r.body); } catch (e) { return null; } };

(async () => {
  const PA = 'C-BIDA', PS = 'S-BID1';
  ins('parties', { client_class: 'فرد', code: PA, name: 'عميل عروض', type: 'عميل مباشر', status: 'نشط', approval: 'معتمد', phone: '01000000041', email: 'ba@x.co', is_test: 0 });
  D.db.prepare("UPDATE parties SET client_class='فرد' WHERE code=?").run(PA);
  ins('attachments', { entity: 'parties', ref_code: PA, kind: 'بطاقة الرقم القومي', name: 'id.pdf', mime: 'application/pdf', size: 1, stored: 'test/id.pdf', review: 'معتمد', created_at: '2026-12-20', created_by: 'ops' });
  ins('parties', { code: PS, name: 'مورد عروض', type: 'مورد', status: 'نشط', approval: 'معتمد', phone: '01000000042', email: 'bs@x.co', is_test: 0 });
  const UA = Number(ins('users', { username: 'bid_a', name: 'عميل عروض', role: 'portal', salt: 's', hash: 'h', active: 1, must_change: 0, party: PA, email: 'ba@x.co', perms: JSON.stringify({ offers: true, accounts: true }) }).lastInsertRowid);
  const TA = ses(UA, 'bida');
  const UOPS = Number(ins('users', { username: 'ops_bid', name: 'تشغيل', role: 'operations', active: 1, email_verified: 1, email: 'opsb@x.co', password: D.hashPw('pw') }).lastInsertRowid);
  ins('offers', { code: 'OF-BID1', client: PA, status: 'تفاوض', approval: 'معتمد', market: 'نعم', trucks_needed: 1, date: '2026-12-22', from_place: 'القاهرة', to_place: 'أسيوط', cargo: 'حديد', currency: 'EGP', is_test: 0 });
  ins('supplier_quotes', { code: 'SQ-BID1', offer: 'OF-BID1', supplier: PS, price: 1000, client_price: 1000, commission_pct: 0, trucks: 1, status: 'تم الرد', cur: 'EGP', is_test: 0 });
  // 2026-12-25 (قرار محمد ٦:٤٥ م): العميل يختار عرض مورد ⇒ «تم الاتفاق» محتاج اعتماد سعر
  // على عرض المورد (الاختيار أ) — بنسجّله هنا عشان الفحص يقيس اللي بيمسكه (فاليديتور الحقول).
  require('../priceapprove').approveQuote('SQ-BID1', { username: 'qa-bid-acc', role: 'acc_mgr' }, 'اعتماد اختبار');
  // 2026-12-28 (قرار محمد ٤:٠٦م عبر main — UJ-DEP-17): القبول يترفض لو سعر العميل مش معتمد.
  // يعني قبول ناجح = الطلب نفسه ليه سعر عميل **معتمد**. الفيكستشر القديم كان بيسيب الطلب بلا سعر،
  // فالقبول كان مستحيل يعدّي (البوابة بتقرا سعر الطلب، ومابتقراش سعر عرض المورد قبل القبول نفسه).
  D.db.prepare('UPDATE offers SET price=1000 WHERE code=?').run('OF-BID1');
  require('../priceapprove').approve('OF-BID1', { username: 'qa-bid-acc', role: 'acc_mgr' }, 'اعتماد سعر العميل');

  // قبول العرض من العميل: المسار الفرعي لازم يوصل لـclientDecide مش للفاليديتور
  // السعر اللي الواجهة بتشوفه: من رد السيرفر نفسه (نفس اللي بيوصل للتطبيق)
  let rq = await call('GET', '/api/portal/requests/OF-BID1', TA); const jq = J(rq);
  const offs = (jq && jq.market && jq.market.offers) || [];
  const seen = offs.find((o) => String(o.id) === 'SQ-BID1' || String(o.code) === 'SQ-BID1') || offs[0] || {};
  const price = seen.price;
  ok(price != null, 'العميل بيشوف سعر العرض من السيرفر', { got: price, keys: Object.keys(seen).slice(0, 8) });
  let r = await call('POST', '/api/portal/requests/OF-BID1/offers/SQ-BID1', TA, { ok: true, price: price });
  let j = J(r);
  ok(!/حقول غير معروفة في الطلب/.test(String(r.body)), 'الفاليديتور مبقاش بيمسك مسار قبول العرض', r.status + ' ' + String(r.body).slice(0, 140));
  ok(r.status === 200 && j && j.ok === true, 'قبول العرض = 200', r.status + ' ' + String(r.body).slice(0, 160));
  ok(j && j.price === price, 'السعر راجع في الرد', j && j.price);

  // إشعار «العميل اختار عرض» لـoperations
  let notif = [];
  try { notif = D.db.prepare("SELECT * FROM notifications WHERE title LIKE '%اختار عرض%'").all(); } catch (e) { notif = []; }
  ok(notif.length >= 1, 'إشعار «العميل اختار عرض» اتسجل', notif.length);
  ok(notif.some((n) => Number(n.user_id) === UOPS), 'الإشعار رايح لمستخدم operations', notif.map((n) => n.user_id));

  // 2026-12-28: نفس المسار بسعر غير معتمد ⇒ ٤٠٠ + إشعار للتشغيل عشان يعتمد السعر (مفيش إشعار بيضيع)
  ins('offers', { code: 'OF-BID2', client: PA, status: 'تفاوض', approval: 'معتمد', market: 'نعم', trucks_needed: 1, date: '2026-12-22', from_place: 'القاهرة', to_place: 'أسيوط', cargo: 'حديد', currency: 'EGP', is_test: 0 });
  ins('supplier_quotes', { code: 'SQ-BID2', offer: 'OF-BID2', supplier: PS, price: 900, client_price: 900, commission_pct: 0, trucks: 1, status: 'تم الرد', cur: 'EGP', is_test: 0 });
  r = await call('POST', '/api/portal/requests/OF-BID2/offers/SQ-BID2', TA, { ok: true, price: 900 });
  ok(r.status === 400, 'سعر غير معتمد ⇒ القبول ٤٠٠', r.status + ' ' + String(r.body).slice(0, 120));
  ok(/ماوافقش عليه مدير الحساب|محتاج اعتماد/.test(String(r.body)), 'الرسالة بتقول إن السعر محتاج اعتماد', String(r.body).slice(0, 120));
  let nappr = [];
  try { nappr = D.db.prepare("SELECT * FROM notifications WHERE title LIKE '%محتاج اعتماد السعر%'").all(); } catch (e) { nappr = []; }
  ok(nappr.some((n) => Number(n.user_id) === UOPS), 'إشعار «محتاج اعتماد السعر» رايح للتشغيل', nappr.map((n) => n.user_id));
  const of2 = D.db.prepare('SELECT status FROM offers WHERE code=?').get('OF-BID2');
  ok(!of2 || of2.status !== 'تم الاتفاق', 'العرض المرفوض ماتغيرش حالته', of2 && of2.status);

  // الفاليديتور لسه شغال على إنشاء الطلب نفسه (مش اتشال)
  r = await call('POST', '/api/portal/requests', TA, { bogus_field_xyz: 1 });
  ok(/حقول غير معروفة في الطلب/.test(String(r.body)), 'الفاليديتور لسه بيمسك الحقول الغريبة على إنشاء الطلب', r.status);

  console.log(fails ? ('\nFAILED=' + fails) : '\nALL PASS');
  process.exit(fails ? 1 : 0);
})().catch((e) => { console.log('CRASH ' + (e && e.stack || e)); process.exit(1); });
