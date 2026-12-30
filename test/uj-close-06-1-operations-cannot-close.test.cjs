'use strict';
// ============================================================================
// test/uj-close-06-1-operations-cannot-close.test.cjs — UJ-CLOSE-06-1
//   الإصلاح جوه prepare() (server.js) مش مُصدَّرة، فالدليل لازم يعدّي على مسار HTTP الحقيقي:
//   PUT /api/operations/<code> { status: 'مقفلة مالياً' } بجلسة دور operations.
//   النتيجة المطلوبة: 403 (القفل المالي للحسابات أو الإدارة فقط)، وحالة النقلة ماتغيّرتش.
//   وبدور accountant المسار بيعدّي بوابة الدور (بيقف على الشروط مش على الصلاحية).
//   ملاحظة: السوكيت على loopback مقفول في بيئة التشغيل، فبنبعت الطلب على نفس الـhttp.Server
//   المُصدَّر من server.js عن طريق حدث 'request' — نفس المعالج ونفس الراوتر ونفس الكوكي والجسم.
//   node test/uj-close-06-1-operations-cannot-close.test.cjs
// ============================================================================
const { Readable, Writable } = require('node:stream');
const H = require('./_ujops');
const { D, DIR } = H.boot('close061');

let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('  ✗ ' + l + (x ? '  — ' + x : '')); } else { pass++; console.log('  ✓ ' + l); } };

const insUser = (role, username) => D.db.prepare('INSERT INTO users(username,name,role,active,created_at) VALUES(?,?,?,1,?)').run(username, username, role, D.now()).lastInsertRowid;
const mkSession = (uid, tok) => D.db.prepare('INSERT INTO sessions(token,user_id,expires) VALUES(?,?,?)').run(tok, uid, Date.now() + 86400000);

const s = H.seed(D);
const uidOps = insUser('operations', 'ops-close-test');
const uidAcc = insUser('accountant', 'acc-close-test');
mkSession(uidOps, 'tok-ops-close');
mkSession(uidAcc, 'tok-acc-close');

// SERVER_JS: عشان نفس التيست يثبت الفرق — على نسخة قديمة من server.js (قبل الإصلاح) لازم يفشل
const _SRV = require(process.env.SERVER_JS || '../server');
const srv = _SRV.server || _SRV;

// طلب HTTP على المعالج الحقيقي من غير سوكيت
function call(method, pathName, cookie, body) {
  return new Promise((resolve) => {
    const chunks = [];
    const headers = {};
    const req = new Readable({ read() {} });
    req.method = method; req.url = pathName;
    req.headers = Object.assign({ 'content-type': 'application/json', 'x-requested-with': 'app', 'user-agent': 'uj-close-061' }, cookie ? { cookie } : {});
    req.socket = { remoteAddress: '127.0.0.1' }; req.connection = req.socket;
    const res = new Writable({ write(c, e, cb) { chunks.push(Buffer.from(c)); cb(); } });
    res.statusCode = 200;
    res.setHeader = (k, v) => { headers[String(k).toLowerCase()] = v; return res; };
    res.getHeader = (k) => headers[String(k).toLowerCase()];
    res.removeHeader = () => {};
    res.writeHead = (code, h) => { res.statusCode = code; if (h) Object.assign(headers, h); return res; };
    let done = false;
    const finish = () => { if (done) return; done = true; resolve({ status: res.statusCode, body: Buffer.concat(chunks).toString(), headers }); };
    res.end = (b) => { if (b) chunks.push(Buffer.from(b)); finish(); };
    res.on('finish', finish);
    req.push(JSON.stringify(body || {}));
    req.push(null);
    try { srv.emit('request', req, res); } catch (e) { chunks.push(Buffer.from('HANDLER_ERR ' + e.message)); finish(); }
    setTimeout(finish, 4000);
  });
}

const CLOSE = { status: 'مقفلة مالياً' };
const statusOf = () => (D.db.prepare('SELECT status FROM operations WHERE code=?').get(s.op) || {}).status;

(async () => {
  console.log('== دور operations على مسار تغيير حالة النقلة ==');
  const before = statusOf();
  const a = await call('PUT', '/api/operations/' + encodeURIComponent(s.op), 'sid=tok-ops-close', CLOSE);
  ok(a.status === 403, 'الدور بيرجع 403 على القفل المالي من الـAPI', 'status=' + a.status + ' body=' + String(a.body).slice(0, 140));
  ok(/القفل المالي للحسابات أو الإدارة فقط/.test(String(a.body)), 'الرسالة بتقول القفل للحسابات أو الإدارة', String(a.body).slice(0, 160));
  ok(statusOf() === before, 'حالة النقلة ماتغيّرتش (مفيش قفل مالي حصل)', before + ' → ' + statusOf());

  console.log('== دور accountant على نفس المسار ==');
  const b = await call('PUT', '/api/operations/' + encodeURIComponent(s.op), 'sid=tok-acc-close', CLOSE);
  ok(!(b.status === 403 && /القفل المالي للحسابات أو الإدارة فقط/.test(String(b.body))), 'الحسابات مابيتوقفوش على بوابة الدور', 'status=' + b.status + ' body=' + String(b.body).slice(0, 160));
  ok(b.status !== 403 || !/القفل المالي للحسابات أو الإدارة فقط/.test(String(b.body)), 'الرفض (لو حصل) سببه الشروط مش الصلاحية', String(b.body).slice(0, 160));

  console.log('== من غير جلسة ==');
  const c = await call('PUT', '/api/operations/' + encodeURIComponent(s.op), null, CLOSE);
  ok(c.status === 401 || c.status === 403, 'من غير جلسة بيترفض', 'status=' + c.status);

  console.log('== الحارس موجود في الكود ومربوط بالدور الصح ==');
  const _srcPath = process.env.SERVER_JS ? require('node:path').resolve(process.env.SERVER_JS) : require('node:path').join(__dirname, '..', 'server.js');
  const src = require('node:fs').readFileSync(_srcPath, 'utf8');
  ok(/if \(to === 'مقفلة مالياً' && !FIN_CLOSE_ROLES\.includes\(r\)\) throw forbid\('القفل المالي للحسابات أو الإدارة فقط'\)/.test(src), 'الحارس جوه prepare() على السيرفر');
  ok(!/!FIN_CLOSE_ROLES\.includes\(r\) && r !== 'operations'/.test(src), 'مفيش استثناء لدور operations في الحارس');
  ok(/const FIN_CLOSE_ROLES = \['accountant', 'admin', 'executive'\]/.test(src), 'أدوار القفل: محاسب · أدمن · تنفيذي بس');

  try { require('node:fs').rmSync(DIR, { recursive: true, force: true }); } catch (e) {}
  console.log('\nالنتيجة: ' + pass + ' ✓ / ' + fail + ' ✗');
  process.exit(fail ? 1 : 0);
})();
