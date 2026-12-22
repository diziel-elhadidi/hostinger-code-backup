'use strict';
// test/uj-price-12-followup-cards.test.js — 2026-12-22 · UJ-PRICE-12
// «متابعة الردود بلا اتصالات» — الكروت الظاهرة على شاشة العروض والانسحاب.
// تثبيت — الكود كان مبني قبل البند. السطح: ويب (شاشة عروض أسعار الموردين).
const H = require('./_ujops');
const { D } = H.boot('price12');
const { server } = require('../server');
const Q = require('../quotes');
const { Readable } = require('node:stream');

let fails = 0;
const ok = (c, l, x) => { if (!c) { fails++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } else console.log('✓ ' + l); };

const ins = (t, o) => { const have = new Set(D.db.prepare('PRAGMA table_info("' + t + '")').all().map((r) => r.name)); const k = Object.keys(o).filter((x) => have.has(x));
  return D.db.prepare('INSERT INTO "' + t + '" (' + k.map((x) => '"' + x + '"').join(',') + ') VALUES (' + k.map(() => '?').join(',') + ')').run(...k.map((x) => o[x])); };
const s0 = H.seed(D);
const iso = (mins) => new Date(Date.now() + mins * 60000).toISOString();
const uid = Number(ins('users', { username: 'p12ops', name: 'تشغيل عروض', role: 'operations', salt: 's', hash: 'h', active: 1, must_change: 0 }).lastInsertRowid);
const tok = 'tok-p12'; ins('sessions', { token: tok, user_id: uid, expires: new Date(Date.now() + 3600e3).toISOString() });
const q = (code, st, extra) => ins('supplier_quotes', Object.assign({ code, offer: s0.offer, supplier: s0.supplier, status: st, requested_at: iso(-120), updated_at: iso(-60) }, extra || {}));
q('SQ-W', 'بانتظار الرد', { deadline: iso(120) });
q('SQ-L', 'بانتظار الرد', { deadline: iso(-120) });
q('SQ-R', 'تم الرد', { price: 5000, deadline: iso(60) });
q('SQ-X1', 'انسحب المورد', { withdrawn_at: iso(-30), withdraw_note: 'مش هقدر' });
q('SQ-X2', 'انسحب المورد', { withdrawn_at: iso(-30), client_notified_at: iso(-20), client_notified_by: 'ops' });
D.bump();

const call = (url) => new Promise((resolve) => {
  const req = Readable.from([Buffer.alloc(0)]);
  req.method = 'GET'; req.url = url;
  req.headers = { host: '127.0.0.1', 'x-requested-with': 'app', cookie: 'sid=' + tok };
  req.socket = { remoteAddress: '127.0.0.1' };
  const chunks = []; let status = 0;
  const res = { statusCode: 200, setHeader: () => {}, getHeader: () => undefined, removeHeader: () => {},
    writeHead: (s) => { status = s; }, write: (c) => { if (c) chunks.push(Buffer.from(c)); return true; },
    end: (c) => { if (c) chunks.push(Buffer.from(c)); resolve({ status: status || res.statusCode, body: Buffer.concat(chunks).toString('utf8') }); },
    on: () => {}, once: () => {}, emit: () => {} };
  try { server.emit('request', req, res); } catch (e) { resolve({ status: 0, body: 'THROW ' + e.message }); }
});
const J = (r) => { try { return JSON.parse(r.body); } catch (e) { return {}; } };
const rowOf = (board, code) => (board.offers || []).find((x) => x.code === code) || {};

(async () => {
  let b = J(await call('/api/quotes'));
  const row = rowOf(b, s0.offer);
  ok(!!row.s, 'لوحة العروض فيها الطلب مع عدّاداته', Object.keys(row));
  const st = row.s || {};
  ok(st.waiting === 2, 'كارت «موردون لم يردّوا بعد» = ٢', st.waiting);
  ok(st.late === 1, 'كارت «فات ميعاد ردهم» = ١', st.late);
  ok(st.replied === 1, 'الردود = ١', st.replied);
  ok(st.withdrawn === 2, 'المنسحبين = ٢', st.withdrawn);
  ok(st.to_notify === 1, 'كارت «مورد انسحب ومحتاج إبلاغ العميل» = ١ (اللي اتبلّغ ما بيتعدّش)', st.to_notify);

  const of2 = H.code(D.insert('offers', { client: s0.client, from_place: 'القاهرة', to_place: 'أسيوط', cargo: 'حديد', tons: 20, trucks_needed: 1, status: 'تم الاتفاق', approval: 'معتمد', date: iso(-1440).slice(0, 10) }, 'test'));
  ins('supplier_quotes', { code: 'SQ-A', offer: of2, supplier: s0.supplier, status: 'مقبول', price: 9000, requested_at: iso(-300), updated_at: iso(-100), accepted_at: iso(-10), cancel_until: iso(30), take: 1 });
  ins('supplier_quotes', { code: 'SQ-B', offer: of2, supplier: 'SP-OTHER', status: 'غير مختار', price: 9500, requested_at: iso(-300), updated_at: iso(-90), decision_note: 'اكتمل العدد المطلوب' });   // اتقفل لأن العدد اكتمل — ده اللي المفروض يرجع لو المورد انسحب
  D.bump();
  let out = null, err = null;
  try {
    const c = require('../compute').computeAll();
    const x = { perms: { quote: true }, p: { code: s0.supplier }, c };
    out = Q.portalReply({ u: { username: 'sup12' }, bad: (m) => Object.assign(new Error(m), { status: 400 }), forbid: (m) => Object.assign(new Error(m), { status: 403 }), nf: (m) => Object.assign(new Error(m), { status: 404 }), x }, x, 'SQ-A', { cancel: true, note: 'مش هقدر أنفذ' });
  } catch (e) { err = e; }
  ok(!err, 'انسحاب المورد عدّى من غير خطأ', err && err.message);
  const a1 = D.db.prepare('SELECT status, withdraw_note FROM supplier_quotes WHERE code=?').get('SQ-A') || {};
  ok(String(a1.status) === 'انسحب المورد', 'العرض المقبول بقى «انسحب المورد»', a1.status);
  ok(String(a1.withdraw_note || '').length > 0, 'وسبب الانسحاب متسجل', a1.withdraw_note);
  const b1 = D.db.prepare('SELECT status FROM supplier_quotes WHERE code=?').get('SQ-B') || {};
  ok(String(b1.status) !== 'غير مختار', 'والعرض التاني رجع مفتوح تاني للعميل', b1.status);
  D.bump();
  b = J(await call('/api/quotes'));
  const row2 = rowOf(b, of2).s || {};
  ok(row2.to_notify === 1, 'والطلب الجديد ظهر في كارت «مورد انسحب ومحتاج إبلاغ العميل»', row2.to_notify);

  console.log(fails ? ('\nFAILED=' + fails) : '\nALL PASS');
  process.exit(fails ? 1 : 0);
})().catch((e) => { console.log('CRASH ' + (e && e.stack || e)); process.exit(1); });
