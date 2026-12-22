'use strict';
// test/uj-price-09-candidates-truck-type.test.js — 2026-12-22 · UJ-PRICE-09
// «تجهيز قائمة النشر — الوكلاء المؤهلون حسب نوع الشاحنة».
// الطلب بيتكتب بكلام طبيعي («تريلا») والأسطول متسجّل بتفصيل («تريلا ستارة» / «تريلا قلاب») —
// فالمطابقة لازم تكون متسامحة، والعربيات بلا نوع تتعدّ وتتعرض بدل ما تختفي، والرقم لازم يظهر للمكتب.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

let fails = 0;
const ok = (c, l, x) => { if (!c) { fails++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } else console.log('✓ ' + l); };

const H = require('./_ujops');
const { D } = H.boot('price09');
const { server } = require('../server');
const { Readable } = require('node:stream');

const plus = (d) => new Date(Date.now() + d * 864e5).toISOString().slice(0, 10);
const ins = (t, o) => {
  const have = new Set(D.db.prepare('PRAGMA table_info("' + t + '")').all().map((r) => r.name));
  const k = Object.keys(o).filter((x) => have.has(x));
  return D.db.prepare('INSERT INTO "' + t + '" (' + k.map((x) => '"' + x + '"').join(',') + ') VALUES (' + k.map(() => '?').join(',') + ')').run(...k.map((x) => o[x]));
};

ins('parties', { code: 'CD-9', name: 'عميل تسعير', type: 'عميل مباشر', status: 'نشط', approval: 'معتمد' });
const sup = (code, name) => ins('parties', { code, name, type: 'مورد', supplier_class: 'عام', transport_license: 'TL-' + code, transport_license_exp: plus(200), status: 'نشط', approval: 'معتمد' });
sup('SP-TR', 'ناقل تريلا'); sup('SP-JB', 'ناقل جامبو'); sup('SP-UN', 'ناقل بلا نوع');
const truck = (code, supplier, type) => ins('trucks', { code, head_plate: 'ط ' + code.slice(-2), type, body_type: 'ستائر', tons: 30, supplier, status: 'متاحة', approval: 'معتمد', head_exp: plus(300), insurance_exp: plus(300) });
truck('TR-S1', 'SP-TR', 'تريلا ستارة'); truck('TR-S2', 'SP-TR', 'تريلا قلاب');
truck('TR-J1', 'SP-JB', 'جامبو');
truck('TR-U1', 'SP-UN', null);
ins('offers', { code: 'OF-9T', client: 'CD-9', date: plus(1), from_place: 'القاهرة', to_place: 'أسيوط', cargo: 'حديد', tons: 20, trucks_needed: 1, truck_type: 'تريلا', status: 'تم الاتفاق', approval: 'معتمد' });
ins('offers', { code: 'OF-9N', client: 'CD-9', date: plus(1), from_place: 'القاهرة', to_place: 'أسيوط', cargo: 'حديد', tons: 20, trucks_needed: 1, status: 'تم الاتفاق', approval: 'معتمد' });
const uid = Number(ins('users', { username: 'p09ops', name: 'تشغيل تسعير', role: 'operations', salt: 's', hash: 'h', active: 1, must_change: 0 }).lastInsertRowid);
const tok = 'tok-p09';
ins('sessions', { token: tok, user_id: uid, expires: new Date(Date.now() + 3600e3).toISOString() });
D.bump();

const call = (url) => new Promise((resolve) => {
  const req = Readable.from([Buffer.alloc(0)]);
  req.method = 'GET'; req.url = url;
  req.headers = { host: '127.0.0.1', 'x-requested-with': 'app', cookie: 'sid=' + tok };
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
const J = (r) => { try { return JSON.parse(r.body); } catch (e) { return {}; } };

(async () => {
  let j = J(await call('/api/quotes/candidates?offer=OF-9T'));
  const one = (code) => (j.suppliers || []).find((x) => x.code === code) || {};
  const a = one('SP-TR'), b = one('SP-JB'), c = one('SP-UN');

  ok(a.type_trucks === 2, 'طلب «تريلا» بيلاقي «تريلا ستارة» و«تريلا قلاب» (مطابقة متسامحة)', a.type_trucks);
  ok((a.truck_types || []).length === 2, 'أنواع عربيات المورد بتظهر للمكتب في القايمة', a.truck_types);
  ok(b.type_trucks === 0, 'مورد «جامبو» بس مش مؤهل لطلب «تريلا»', b.type_trucks);
  ok(c.type_trucks === 1, 'مورد عربيته بلا نوع مسجّل بيفضل مؤهل (بيانات ناقصة مش رفض)', c.type_trucks);
  ok(c.trucks_type_unknown === 1, 'وعربيته البلا نوع بتتعدّ لوحدها', c.trucks_type_unknown);
  ok(j.publishable === 3, 'العدّاد القديم publishable زي ما كان: ٣ موردين عندهم عربيات', j.publishable);
  ok(j.publishable_typed === 2, 'publishable_typed = ٢ (المتأهلون بالنوع: تريلا + بلا نوع)', j.publishable_typed);
  ok(j.type_unknown === 1, 'type_unknown = ١ عربية بنوع غير مسجّل بين المرشحين', j.type_unknown);
  const iA = (j.suppliers || []).findIndex((x) => x.code === 'SP-TR'), iB = (j.suppliers || []).findIndex((x) => x.code === 'SP-JB');
  ok(iA >= 0 && iB >= 0 && iA < iB, 'المتأهل بالنوع بيتقدّم في الترتيب', { iA, iB });

  const k = J(await call('/api/quotes/candidates?offer=OF-9N'));
  ok(k.publishable === 3 && k.publishable_typed === 3, 'طلب من غير نوع شاحنة: مفيش فلترة (٣ و٣)', { p: k.publishable, pt: k.publishable_typed });

  const m = J(await call('/api/meta'));
  let fld = null;
  try { const e = (m.entities && m.entities.offers) || {}; const all = [].concat(...Object.values(e.fields || {})); fld = all.find((f) => f && f.k === 'truck_type'); } catch (e) { fld = null; }
  ok(!!fld && fld.t === 'select', 'نوع الشاحنة على الطلب بقى قائمة منسدلة مش كتابة حرة', fld && fld.t);
  const want = (m.lists && m.lists.truck_types) || [];
  ok(!!fld && Array.isArray(fld.opts) && fld.opts.length === want.length && want.every((x) => fld.opts.includes(x)), 'والقايمة هي نفس قايمة أنواع الأسطول (' + want.length + ' نوع)', fld && fld.opts && fld.opts.length);

  console.log(fails ? ('\nFAILED=' + fails) : '\nALL PASS');
  process.exit(fails ? 1 : 0);
})().catch((e) => { console.log('CRASH ' + (e && e.stack || e)); process.exit(1); });
