'use strict';
// ============================================================================
// DRIVER-ROUTER-SWALLOWS-NAMESPACE — driver.js مايبلعش /driver/* كله
//   driver.js كان بينتهي بـ throw nf() جوّه بلوك p[0]==='driver'، فأي راوتر
//   متسجل بعده في server.js وبيمسك مسار /driver/... كان بيبقى dead code.
//   الفحص: مسار /driver/ops/:code/custody-ack (بيتعامل في custodyack.route بعد driver.js)
//   لازم يوصل — مش 404 «غير موجود».
// ============================================================================
const { Readable, Writable } = require('node:stream');
const H = require('./_ujops');
const { D } = H.boot('drvrouter');

let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('  ✗ ' + l + (x ? '  — ' + x : '')); } else { pass++; console.log('  ✓ ' + l); } };

const insUser = (role, username, party) => D.db.prepare('INSERT INTO users(username,name,role,active,created_at,party) VALUES(?,?,?,1,?,?)').run(username, username, role, D.now(), party || null).lastInsertRowid;
const mkSession = (uid, tok) => D.db.prepare('INSERT INTO sessions(token,user_id,expires) VALUES(?,?,?)').run(D.th(tok), uid, Date.now() + 86400000);

const s = H.seed(D);
H.seedCustody(D, s);
D.db.prepare("UPDATE operations SET load_arrived_at=?, approval='معتمد', status='تم التحميل' WHERE code=?").run(new Date().toISOString(), s.op);
const uidDrv = insUser('driver', 'drv-router', s.driver);
mkSession(uidDrv, 'tok-drv-router');
D.db.prepare('UPDATE users SET phone_verified=1 WHERE id=?').run(uidDrv);
D.db.prepare("UPDATE drivers SET user_id=?, approval='معتمد' WHERE code=?").run(uidDrv, s.driver);
try { D.bump(); } catch (e) { }

const _SRV = require(process.env.SERVER_JS || '../server');
const srv = _SRV.server || _SRV;

function call(method, pathName, cookie, body) {
  return new Promise((resolve) => {
    const chunks = []; const headers = {};
    const req = new Readable({ read() { } });
    req.method = method; req.url = pathName;
    req.headers = Object.assign({ 'content-type': 'application/json', 'x-requested-with': 'app', 'user-agent': 'drv-router' }, cookie ? { cookie } : {});
    req.socket = { remoteAddress: '127.0.0.1' }; req.connection = req.socket;
    const res = new Writable({ write(c, e, cb) { chunks.push(Buffer.from(c)); cb(); } });
    res.statusCode = 200;
    res.setHeader = (k, v) => { headers[String(k).toLowerCase()] = v; return res; };
    res.getHeader = (k) => headers[String(k).toLowerCase()];
    res.removeHeader = () => { };
    res.writeHead = (code, h) => { res.statusCode = code; if (h) Object.assign(headers, h); return res; };
    let done = false;
    const finish = () => { if (done) return; done = true; resolve({ status: res.statusCode, body: Buffer.concat(chunks).toString() }); };
    res.end = (b) => { if (b) chunks.push(Buffer.from(b)); finish(); };
    res.on('finish', finish);
    req.push(JSON.stringify(body || {})); req.push(null);
    try { srv.emit('request', req, res); } catch (e) { chunks.push(Buffer.from('HANDLER_ERR ' + e.message)); finish(); }
    setTimeout(finish, 4000);
  });
}
const err = (r) => { try { return JSON.parse(r.body).error || ''; } catch (e) { return r.body.slice(0, 120); } };

(async () => {
  // ٢٨ ديسمبر ٢٠٢٦: البوابة بقت تطلب نسخة نص الإقرار وبصمتها (قرار محمد ٢٣ ديسمبر) — العميل الحقيقي
  // بياخدهم من payload النقلة (driver.js:58 -> ack_text) وبيبعتهم. التست كان بيبعت جسم فاضي.
  const _ti = require('../custodyack').ackTextInfo();
  const r = await call('POST', '/api/driver/ops/' + encodeURIComponent(s.op) + '/custody-ack', 'csid=tok-drv-router', { ack_text_version: _ti.version, ack_text_hash: _ti.hash });
  console.log('  [driver/ops/:code/custody-ack] ' + r.status + ' ' + err(r));
  ok(!(r.status === 404 && err(r) === 'غير موجود'), 'DRIVER-ROUTER: المسار بيوصل للراوتر اللي بعد driver.js (مش 404 من driver.js)', r.status + ' ' + err(r));
  ok(r.status === 200, 'DRIVER-ROUTER: إقرار السواق بيرد 200', r.status + ' ' + err(r));

  console.log('\n' + pass + ' ✓ / ' + fail + ' ✗');
  process.exit(fail ? 1 : 0);
})();
