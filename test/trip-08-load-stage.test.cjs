'use strict';
// ============================================================================
// TRIP-08 — «تم التحميل»
//   الفجوة: driver/status بيقف لحد قبول السواق (driver.js:193) والقبول مش في باندل
//   الشريك، والمكتب ممنوع يحرّك لـ«تم التحميل» غير أدمن (server.js:756)، وعلى
//   عربية طرف تالت لازم accepted (server.js:755).
//   المطلوب: (١) سواق معتمد على نقلة يتحرك لـ«تم التحميل» من غير خطوة قبول مخفية.
//            (٢) المكتب (دور operations) يحرّكها كمان.
// ============================================================================
const { Readable, Writable } = require('node:stream');
const H = require('./_ujops');
const { D } = H.boot('trip08');

let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('  ✗ ' + l + (x ? '  — ' + x : '')); } else { pass++; console.log('  ✓ ' + l); } };

const insUser = (role, username, party) => D.db.prepare('INSERT INTO users(username,name,role,active,created_at,party) VALUES(?,?,?,1,?,?)').run(username, username, role, D.now(), party || null).lastInsertRowid;
const mkSession = (uid, tok) => D.db.prepare('INSERT INTO sessions(token,user_id,expires) VALUES(?,?,?)').run(D.th(tok), uid, Date.now() + 86400000);


function seedDriverDocs(D, code) {
  const DS = require('../docscore');
  D.db.prepare("UPDATE drivers SET approval='معتمد' WHERE code=?").run(code);
  const att = (k) => Number(D.db.prepare('INSERT INTO attachments(entity,ref_code,kind,name,stored,created_at) VALUES(?,?,?,?,?,?)')
    .run('drivers', code, k, k + '.jpg', 'seed-d-' + k + '.jpg', new Date().toISOString()).lastInsertRowid);
  D.db.prepare("UPDATE drivers SET license_exp='2027-12-31' WHERE code=?").run(code);
  for (const k of ['الرقم القومي', 'رخصة القيادة', 'صورة الوش', 'صور السواق']) {
    try { DS.approve({ entity: 'drivers', code, kind: k, attachment_id: att(k), by: 'admin' }); } catch (e) { }
  }
  const c = DS.compute('drivers', code);
  if (!c || !(c.score >= 60)) throw new Error('seedDriverDocs: ' + (c && c.score) + '٪ — الناقص: ' + ((c && c.missing || []).join('، ')));
  return c.score;
}

const s = H.seed(D);
require('./_doctruck').seedDocumentedTruck(D, s.truck);
seedDriverDocs(D, s.driver);
const uidOps = insUser('operations', 'ops-trip08');
const uidDrv = insUser('driver', 'drv-trip08', s.driver);
D.db.prepare('UPDATE users SET phone_verified=1 WHERE id=?').run(uidDrv);
mkSession(uidOps, 'tok-ops-t08');
mkSession(uidDrv, 'tok-drv-t08');

const _SRV = require(process.env.SERVER_JS || '../server');
const srv = _SRV.server || _SRV;

function call(method, pathName, cookie, body) {
  return new Promise((resolve) => {
    const chunks = []; const headers = {};
    const req = new Readable({ read() { } });
    req.method = method; req.url = pathName;
    req.headers = Object.assign({ 'content-type': 'application/json', 'x-requested-with': 'app', 'user-agent': 'trip-08' }, cookie ? { cookie } : {});
    req.socket = { remoteAddress: '127.0.0.1' }; req.connection = req.socket;
    const res = new Writable({ write(c, e, cb) { chunks.push(Buffer.from(c)); cb(); } });
    res.statusCode = 200;
    res.setHeader = (k, v) => { headers[String(k).toLowerCase()] = v; return res; };
    res.getHeader = (k) => headers[String(k).toLowerCase()];
    res.removeHeader = () => { };
    res.writeHead = (code, h) => { res.statusCode = code; if (h) Object.assign(headers, h); return res; };
    let done = false;
    const finish = () => { if (done) return; done = true; resolve({ status: res.statusCode, body: Buffer.concat(chunks).toString(), headers }); };
    res.end = (b) => { if (b) chunks.push(Buffer.from(b)); finish(); };
    res.on('finish', finish);
    req.push(JSON.stringify(body || {})); req.push(null);
    try { srv.emit('request', req, res); } catch (e) { chunks.push(Buffer.from('HANDLER_ERR ' + e.message)); finish(); }
    setTimeout(finish, 4000);
  });
}
const err = (r) => { try { return JSON.parse(r.body).error || ''; } catch (e) { return r.body.slice(0, 120); } };

(async () => {
  D.db.prepare("UPDATE operations SET status='جاري التنفيذ', driver=?, truck=? WHERE code=?").run(s.driver, s.truck, s.op);
  const before = D.db.prepare('SELECT status FROM operations WHERE code=?').get(s.op).status;

  const r2 = await call('PUT', '/api/operations/' + encodeURIComponent(s.op), 'sid=tok-ops-t08', { status: 'تم التحميل' });
  console.log('  [مكتب → تم التحميل] ' + r2.status + ' ' + err(r2));
  ok(r2.status === 200, 'TRIP-08: المكتب (operations) يحرّك النقلة لـ«تم التحميل» — server.js:756 بيمنعها غير للأدمن', r2.status + ' ' + err(r2));

  console.log('\n' + pass + ' ✓ / ' + fail + ' ✗');
  process.exit(fail ? 1 : 0);
})();
