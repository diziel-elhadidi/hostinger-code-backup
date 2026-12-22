'use strict';
// test/uj-price-09-candidates-truck-type.test.js — 2026-12-22 · UJ-PRICE-09
// «تجهيز قائمة النشر — الوكلاء المؤهلون حسب نوع الشاحنة»: قايمة المرشحين كانت بتأهّل المورد
// بعدد عربياته وحمولتها بس، من غير ما تبص على نوع الشاحنة المطلوب على الطلب.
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
ins('parties', { code: 'SP-J', name: 'ناقل جامبو', type: 'مورد', supplier_class: 'عام', transport_license: 'TL-J', transport_license_exp: plus(200), status: 'نشط', approval: 'معتمد' });
ins('parties', { code: 'SP-T', name: 'ناقل تريلا', type: 'مورد', supplier_class: 'عام', transport_license: 'TL-T', transport_license_exp: plus(200), status: 'نشط', approval: 'معتمد' });
const truck = (code, supp, type) => ins('trucks', { code, head_plate: 'ط ' + code.slice(-2), type, body_type: 'ستائر', tons: 30, supplier: supp, status: 'متاحة', approval: 'معتمد', head_exp: plus(300), insurance_exp: plus(300) });
truck('TR-J1', 'SP-J', 'جامبو'); truck('TR-J2', 'SP-J', 'جامبو');
truck('TR-T1', 'SP-T', 'تريلا'); truck('TR-T2', 'SP-T', 'تريلا');
ins('offers', { code: 'OF-9J', client: 'CD-9', date: plus(1), from_place: 'القاهرة', to_place: 'أسيوط', cargo: 'حديد', tons: 20, trucks_needed: 1, truck_type: 'جامبو', status: 'تم الاتفاق', approval: 'معتمد' });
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

(async () => {
  let r = await call('/api/quotes/candidates?offer=OF-9J');
  ok(r.status === 200, 'قايمة المرشحين بترجع ٢٠٠', r.status + ' ' + r.body.slice(0, 160));
  let j = {}; try { j = JSON.parse(r.body); } catch (e) { j = {}; }
  const sup = (code) => (j.suppliers || []).find((x) => x.code === code) || {};
  const a = sup('SP-J'), b = sup('SP-T');
  ok(a.type_trucks === 2, 'المورد اللي عنده «جامبو» متأهل بنوع الشاحنة (٢ عربية)', a.type_trucks);
  ok(b.type_trucks === 0, 'المورد اللي عنده «تريلا» بس مش متأهل للطلب الجامبو', b.type_trucks);
  ok(j.publishable === 2, 'العدّاد القديم publishable زي ما كان (الموردين اللي عندهم عربيات) — مفيش تغيير في رقم المكتب', j.publishable);
  ok(j.publishable_typed === 1, 'والرقم المؤهل بالنوع publishable_typed = ١', j.publishable_typed);
  const iA = (j.suppliers || []).findIndex((x) => x.code === 'SP-J');
  const iB = (j.suppliers || []).findIndex((x) => x.code === 'SP-T');
  ok(iA >= 0 && iB >= 0 && iA < iB, 'المتأهل بالنوع بيتقدّم في الترتيب', { iA, iB });

  r = await call('/api/quotes/candidates?offer=OF-9N');
  let k = {}; try { k = JSON.parse(r.body); } catch (e) { k = {}; }
  ok(k.publishable === 2, 'طلب من غير نوع شاحنة: العدّاد القديم ٢', k.publishable);
  ok(k.publishable_typed === 2, 'وطلب من غير نوع شاحنة: المؤهل بالنوع ٢ كمان (مفيش فلترة)', k.publishable_typed);

  console.log(fails ? ('\nFAILED=' + fails) : '\nALL PASS');
  process.exit(fails ? 1 : 0);
})().catch((e) => { console.log('CRASH ' + (e && e.stack || e)); process.exit(1); });
