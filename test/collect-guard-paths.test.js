'use strict';
// test/collect-guard-paths.test.js — ٢٨ ديسمبر ٢٠٢٦ · COLLECT-GUARD-PATHS
// المطلوب: حارس إيقاف خدمة المتأخرين (`collect.guardOrThrow`) شغال على **كل** مسارات طلب العميل:
//   (١) حفظ عرض/طلب من الستاف   → server.js:1184
//   (٢) فتح نقلة (عملية) على عرض → server.js:890
//   (٣) طلب نقل جديد من بوابة العميل → portal.js:2189
// القرار: UJ-PAY-01-3 (٢٢ ديسمبر) + أمر محمد ٢٥ ديسمبر (فشل القراءة = 409 مش كائن بيتبلع).
// الفحص سلوكي: بنحط حارسًا معروفًا (بيرمي رسالة مميزة) وبنمرر الطلبات على معالج السيرفر الحقيقي —
// كل مسار لازم يوقف ويطلّع رسالة الحارس نفسها. لو مسار مش متوصل، الطلب هيعدّي أو يرفض لسبب تاني.
const { boot, harness, seed } = require('./_ujops');
const { D } = boot('collect-guard-paths');
const H = harness();
const s = seed(D);
const { server } = require('../server');
const handle = server._events.request;
const { Readable } = require('node:stream');
const COLLECT = require('../collect');

// بوابة توثيق المستندات (docscore) مش موضوع التيست — التيست بيقيس حارس التحصيل. بنخليها تعدّي
// (هي متغطية في تيستاتها)، عشان الرسالة اللي نستقبلها تكون من الحارس مش من فحص تاني.
const DOCS = require('../docscore');
DOCS.assertGate = () => true; DOCS.gate = () => ({ ok: true, score: 100, missing: [] }); DOCS.gateStrict = () => ({ ok: true, score: 100 });
// بوابة الإسناد (assigngate) كمان مش موضوع التيست — متغطية في تيستاتها.
const AG = require('../assigngate');
AG.gate = () => ({ ok: true }); AG.check = () => ({ ok: true }); AG.assertAssign = () => true;

const SENTINEL = 'GUARD-WIRED-SENTINEL';
let calls = [];
const realGuard = COLLECT.guardOrThrow;
COLLECT.guardOrThrow = function (code, u, body) { calls.push({ code: String(code || ''), path: String((body && body.__p) || '') }); const e = new Error(SENTINEL); e.code = 'SERVICE_STOP'; e.status = 400; throw e; };

const jar = {};
function call(who, method, p, body) {
  const payload = body == null ? Buffer.alloc(0) : Buffer.from(JSON.stringify(body));
  const req = new Readable({ read() {} });
  req.method = method; req.url = '/api/' + p;
  req.headers = { host: '127.0.0.1', 'content-type': 'application/json', 'x-requested-with': 'app', 'content-length': String(payload.length) };
  if (jar[who]) req.headers.cookie = jar[who];
  req.socket = { remoteAddress: '127.0.0.1' }; req.connection = req.socket;
  req.push(payload.length ? payload : null); req.push(null);
  const chunks = []; let status = 0; const hdr = {};
  const res = { statusCode: 0, headersSent: false, finished: false };
  res.setHeader = (k, v) => { hdr[String(k).toLowerCase()] = v; }; res.getHeader = (k) => hdr[String(k).toLowerCase()];
  res.removeHeader = () => {}; res.getHeaders = () => hdr;
  res.writeHead = (c, h) => { status = c; res.statusCode = c; res.headersSent = true; if (h) for (const k of Object.keys(h)) hdr[k.toLowerCase()] = h[k]; return res; };
  res.write = (b) => { if (b) chunks.push(Buffer.from(b)); return true; };
  res.end = (b) => { if (b) chunks.push(Buffer.from(b)); res.finished = true; return res; };
  res.on = () => res; res.once = () => res; res.emit = () => false; res.removeListener = () => res;
  return Promise.resolve()
    .then(() => handle(req, res))
    .then(() => {
      const sc = hdr['set-cookie']; if (sc) jar[who] = (Array.isArray(sc) ? sc : [sc]).map((c) => String(c).split(';')[0]).join('; ');
      return { status: status || res.statusCode, text: Buffer.concat(chunks).toString('utf8') };
    })
    .catch((e) => ({ status: (e && e.status) || 500, text: String((e && e.message) || e) }));
}

function mkUser(name, role, party) {
  const h = D.hashPw('pw-' + name);
  const id = Number(D.db.prepare('INSERT INTO users(username,name,role,party,salt,hash,active,must_change) VALUES(?,?,?,?,?,?,1,0)').run(name, name, role, party || null, h.salt, h.hash).lastInsertRowid);
  const tok = 'tok-' + name + '-' + Math.random().toString(36).slice(2);
  // أعمدة الجلسة على السكيما الحالية: token · user_id · expires · created (مفيش expires_at/created_at)
  D.db.prepare('INSERT INTO sessions(token,user_id,expires,created) VALUES(?,?,?,?)').run(tok, id, new Date(Date.now() + 3600e3).toISOString(), new Date().toISOString());
  jar[name] = 'sid=' + tok;
  return id;
}

(async () => {
  mkUser('cg_admin', 'admin');
  mkUser('cg_client', 'portal', s.client);
  // الفيكستشر لازم يعدّي الفحوص اللي **قبل** الحارس، وإلا الرسالة تطلع من فحص تاني ومش بنقيس الحارس:
  D.db.prepare("UPDATE parties SET client_class='فرد' WHERE code=?").run(s.client);
  D.db.prepare("UPDATE trucks SET approval='معتمد' WHERE code=?").run(s.truck);   // بوابة الإسناد: العربية معتمدة
  // بوابة إسناد السواق (drvgate) مش موضوع التيست — التيست بيقيس حارس التحصيل. مقفولة زي ما تيستات تانية بتقفل بوابات مش بتقيسها.
  try { D.setSetting('drvgate_enabled', false); } catch (e) { console.log('  (drvgate: ' + e.message + ')'); }          // PARTY-CLIENT-CLASS (٢٥ ديسمبر)
  try { require('./_doctruck').seedDocumentedTruck(D, s.truck); } catch (e) { console.log('  (doctruck: ' + e.message + ')'); }   // DOCSCORE-ENFORCE
  // وثائق السواق (assigngate/DOCSCORE): رقم قومي + رخصة + صورة وش معتمدة
  try {
    D.db.prepare("UPDATE drivers SET approval='معتمد', license_exp='2029-12-31', national_id='29001011234567', face_ref_doc=NULL, face_ref_approved=NULL WHERE code=?").run(s.driver);
    for (const k of ['الرقم القومي', 'رخصة القيادة', 'صورة الوش', 'صورة الوجه', 'بطاقة / سجل تجاري', 'تأمين']) {
      try { D.db.prepare("INSERT INTO attachments (entity,ref_code,kind,name,mime,size,stored,review,created_at,created_by) VALUES('drivers',?,?,?,'application/pdf',1,?,'معتمد',?,'test')").run(s.driver, k, 'dr-' + k, 'store-' + k, D.now()); } catch (e) {}
    }
  } catch (e) { console.log('  (driver docs: ' + e.message + ')'); }
  // وثائق الطرف (reqquote): بطاقة الرقم القومي
  try { D.db.prepare("INSERT INTO attachments (entity,ref_code,kind,name,mime,size,stored,review,created_at,created_by) VALUES('parties',?,?,'id.pdf','application/pdf',1,'test/id.pdf','معتمد',?,'test')").run(s.client, 'بطاقة الرقم القومي', D.now()); } catch (e) {}
  // أماكن مرجعية — فتح النقلة بيطلب مكان تحميل ومكان تنزيل (h49)
  try { D.db.prepare("INSERT OR IGNORE INTO places(code,name,kind,active,lat,lng) VALUES('PL-1','القاهرة','تحميل',1,30.04,31.23)").run(); } catch (e) {}
  try { D.db.prepare("INSERT OR IGNORE INTO places(code,name,kind,active,lat,lng) VALUES('PL-2','أسيوط','تنزيل',1,27.18,31.18)").run(); } catch (e) {}
  D.bump();
  // عرض في حالة «تم الاتفاق» — عشان مسار فتح النقلة يوصل للحارس
  const ofCode = D.insert('offers', { client: s.client, status: 'تم الاتفاق', approval: 'معتمد', from_place: 'القاهرة', to_place: 'أسيوط', tons: 10, trucks_needed: 1, deliver_by: '2027-06-30', created_at: D.now() }, 'test');
  // السواق في الفيكستشر ماسك رحلة نشطة — بنستخدم سواق تاني معتمد عشان الإسناد يوصل للحارس
  try { D.db.prepare("INSERT OR IGNORE INTO drivers(code,name,status,approval,license_exp) VALUES('DR-2','سواق تاني','نشط','معتمد','2029-12-31')").run(); } catch (e) {}
  require('../compute').computeAll();

  // (١) حفظ عرض من الستاف
  const a = await call('cg_admin', 'POST', 'offers', { client: s.client, from_place: 'القاهرة', to_place: 'أسيوط', tons: 5, truck_type: 'جامبو', deliver_by: '2027-06-30', cargo: 'بضاعة', weigh_tol: 0.003, pay_terms: 'كاش', unit: 'طن', calc: 'بالنقلة (مبلغ مقطوع)', __p: 'offers' });
  H.ok('مسار حفظ العرض بيتنادى عليه الحارس', a.text.includes(SENTINEL), JSON.stringify({ s: a.status, t: a.text.slice(0, 160) }));

  // (٢) فتح نقلة على عرض — بعربية **فاضية**: عربية الزرع مشغولة بنقلة نشطة، والباب بيرفض قبل الحارس (٤٠٩ «مشغولة»)
  // عربية الزرع مشغولة بنقلة نشطة ⇒ الباب بيرفض ٤٠٩ قبل الحارس. بنقفل نقلة الزرع (الحارس نفسه متبدّل بـstub
  // فوق، فحالة النقلة مش بتأثر على الفحص) وبنحرّر العربية.
  try { D.db.prepare("UPDATE operations SET status='تم التسليم' WHERE code=?").run(s.op); } catch (e) { /* لا */ }
  try { D.db.prepare("UPDATE trucks SET status='متاحة' WHERE code=?").run(s.truck); } catch (e) { /* لا */ }
  try { D.bump(); } catch (e) { /* لا */ }

  const b = await call('cg_admin', 'POST', 'operations', { offer: ofCode, truck: s.truck, driver: 'DR-2', status: 'جاري التنفيذ', start_date: '2026-12-20', from_place: 'القاهرة', to_place: 'أسيوط', from_place_id: 'PL-1', to_place_id: 'PL-2', cargo: 'بضاعة', tons: 10, c_rate: 100, s_rate: 90, __p: 'operations' });
  H.ok('مسار فتح النقلة بيتنادى عليه الحارس', b.text.includes(SENTINEL), JSON.stringify({ s: b.status, t: b.text.slice(0, 160) }));

  // (٣) طلب نقل جديد من بوابة العميل
  const c = await call('cg_client', 'POST', 'portal/requests', { from_place: 'القاهرة', to_place: 'أسيوط', tons: 5, truck_type: 'جامبو', deliver_by: '2027-06-30', cargo: 'بضاعة' });
  H.ok('مسار طلب العميل من البوابة بيتنادى عليه الحارس', c.text.includes(SENTINEL), JSON.stringify({ s: c.status, t: c.text.slice(0, 160) }));

  H.ok('الحارس اتنادى على التلات مسارات', calls.length >= 3, JSON.stringify(calls));
  H.ok('كل نداء بيروح بكود العميل الصح', calls.every((x) => x.code === String(s.client)), JSON.stringify(calls));

  COLLECT.guardOrThrow = realGuard;
  H.done();
})();
