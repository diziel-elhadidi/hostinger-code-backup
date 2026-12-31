// ITEM: UJ-SIGNUP-NID
'use strict';
// test/signups-national-id-column.test.js — 2026-12-22 · UJ-SIGNUP-NID
// onboard.js:81 بيكتب national_id في INSERT على signups، والعمود مكانش موجود في أي CREATE ولا ALTER
// → أي تسجيل جديد على قاعدة متولّدة من الكود كان بيرمي ٥٠٠ «table signups has no column named national_id».
let fails = 0;
const ok = (c, l, x) => { if (!c) { fails++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } else console.log('✓ ' + l); };

const H = require('./_ujops');
const { D } = H.boot('signupnid');
const { server } = require('../server');
const { Readable } = require('node:stream');

const call = (method, url, body) => new Promise((resolve) => {
  const payload = body == null ? Buffer.alloc(0) : Buffer.from(JSON.stringify(body));
  const req = Readable.from([payload]);
  req.method = method; req.url = url;
  req.headers = { host: '127.0.0.1', 'x-requested-with': 'app', 'content-type': 'application/json', 'content-length': String(payload.length) };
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
  const cols = D.db.prepare('PRAGMA table_info(signups)').all().map((r) => r.name);
  ok(cols.includes('national_id'), 'العمود national_id موجود في signups على قاعدة متولّدة من الكود', cols.length);

  const stamp = Date.now();
  const r = await call('POST', '/api/signup', { kind: 'driver', name: 'سواق تسجيل', phone: '011' + String(stamp).slice(-8), email: 'nid' + stamp + '@x.co', password: 'Gr!pass1234567890', accept_terms: true });
  // في الدريل مفيش مزوّد إيميل/واتساب، فإرسال كود التحقق بيرجّع ٥٠٣ — المهم إن مفيش ٥٠٠ على القاعدة
  ok(r.status !== 500 && !/no column named|cannot be bound/i.test(String(r.body)), 'تسجيل حساب جديد مابيرميش ٥٠٠ (كان «no column named national_id»)', r.status + ' ' + String(r.body).slice(0, 160));
  const row = D.db.prepare('SELECT id, national_id FROM signups ORDER BY id DESC LIMIT 1').get() || {};
  ok(!!row.id && row.national_id == null, 'والطلب اتسجل والعمود فاضي (nullable من غير default)', row);
  const docs = row.id ? D.db.prepare('SELECT title, optional FROM signup_docs WHERE signup_id=?').all(row.id) : [];
  ok(docs.length >= 3 && docs.every((d) => typeof d.title === 'string' && d.title.trim()), 'ومستندات الطلب اتسجلت بعناوين نصية (مفيش «cannot be bound» على [نص، اختياري])', docs.length);

  // ---------- نفس العيب لكل أنواع التسجيل، مش للسواق بس ----------
  // القايمة [نص، اختياري] كانت بتتبعت كباراميتر SQL في كل نوع، وnational_id كان ناقص لكل الأنواع.
  const PW = 'Passw0rd!2026xyz';
  const SPEC = require('../meta').FIXED.provider_specialties[0];
  const KINDS = [
    ['driver', { kind: 'driver', name: 'سواق فحص', email: 'd1@x.co', national_id: '29001011234567' }],
    ['client-فرد', { kind: 'client', client_class: 'فرد', national_id: '29001011234535', name: 'عميل فرد', email: 'c1@x.co' }],
    ['client-شركة', { kind: 'client', client_class: 'شركة', name: 'شركة عميل', email: 'c2@x.co' }],
    ['supplier-عام', { kind: 'supplier', supplier_class: 'عام', name: 'مورد عام', email: 's1@x.co' }],
    ['supplier-فرد', { kind: 'supplier', supplier_class: 'فرد', name: 'مورد فرد', email: 's2@x.co' }],
    ['supplier-خدمة', { kind: 'supplier', supplier_class: 'خدمة', provider_specialty: SPEC, name: 'ورشة', email: 's3@x.co' }],
    ['agent', { kind: 'agent', name: 'وكيل فحص', email: 'a1@x.co', address: 'القاهرة - مدينة نصر', contact: 'استقطاب سائقين وملاك فقط' }],
  ];
  let phoneSeq = 0;
  for (const [label, body] of KINDS) {
    phoneSeq++;
    const r2 = await call('POST', '/api/signup', Object.assign({ phone: '0110000000' + phoneSeq, password: PW }, body));
    const broken = r2.status === 500 || /no column named|cannot be bound/i.test(String(r2.body));
    ok(!broken, 'تسجيل «' + label + '» مابيرميش ٥٠٠', r2.status + ' ' + String(r2.body).slice(0, 120));
  }
  const allSignups = D.db.prepare('SELECT kind, COUNT(*) n FROM signups GROUP BY kind').all();
  const totalSignups = allSignups.reduce((a, x) => a + x.n, 0);
  ok(allSignups.length >= 4 && totalSignups >= 7, 'كل الأنواع اتسجلت كطلبات في signups', JSON.stringify(allSignups));

  let threw = null;
  try { delete require.cache[require.resolve('../db')]; require('../db'); } catch (e) { threw = e; }
  ok(!threw, 'إقلاع تاني على قاعدة فيها العمود مايفشلش', threw && threw.message);
  const cols2 = D.db.prepare('PRAGMA table_info(signups)').all().map((x) => x.name);
  ok(cols2.filter((c) => c === 'national_id').length === 1, 'والعمود لسه واحد (مفيش تكرار)', cols2.filter((c) => c === 'national_id').length);

  console.log(fails ? ('\nFAILED=' + fails) : '\nALL PASS');
  process.exit(fails ? 1 : 0);
})().catch((e) => { console.log('CRASH ' + (e && e.stack || e)); process.exit(1); });
