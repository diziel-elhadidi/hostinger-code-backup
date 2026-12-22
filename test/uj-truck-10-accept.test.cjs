'use strict';
// ============================================================================
// UJ-TRUCK-10 — قبول السواق للنقلة من تطبيقه
//   الفحص: نقلة على عربية طرف تالت (القبول مطلوب فيها) → السواق يقبل من
//   POST /api/driver/ops/:code/accept → driver_ok='نعم' والحالة accepted.
// ============================================================================
const { Readable, Writable } = require('node:stream');
const H = require('./_ujops');
const { D } = H.boot('ujtruck10');

let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('  ✗ ' + l + (x ? '  — ' + x : '')); } else { pass++; console.log('  ✓ ' + l); } };
const insUser = (role, username, party) => D.db.prepare('INSERT INTO users(username,name,role,active,created_at,party) VALUES(?,?,?,1,?,?)').run(username, username, role, D.now(), party || null).lastInsertRowid;
const mkSession = (uid, tok) => D.db.prepare('INSERT INTO sessions(token,user_id,expires) VALUES(?,?,?)').run(D.th(tok), uid, Date.now() + 86400000);

const s = H.seed(D);
D.db.prepare('UPDATE trucks SET supplier=? WHERE code=?').run(s.supplier, s.truck);
D.db.prepare("UPDATE operations SET approval='معتمد', status='جاري التنفيذ', driver=?, truck=?, driver_ok=NULL WHERE code=?").run(s.driver, s.truck, s.op);
const uidDrv = insUser('driver', 'drv-t10', s.driver);
mkSession(uidDrv, 'tok-drv-t10');
D.db.prepare('UPDATE users SET phone_verified=1 WHERE id=?').run(uidDrv);
D.db.prepare("UPDATE drivers SET user_id=?, approval='معتمد' WHERE code=?").run(uidDrv, s.driver);
try { const st = D.getSettings() || {}; const ds = Object.assign({}, st.docscore || {}); ds.gates = Object.assign({}, ds.gates || {}, { trucks: { min: 0 }, drivers: { min: 0 } }); D.setSetting('docscore', ds); } catch (e) { }
try { D.bump(); } catch (e) { }

const _SRV = require(process.env.SERVER_JS || '../server');
const srv = _SRV.server || _SRV;
function call(method, pathName, cookie, body) {
  return new Promise((resolve) => {
    const chunks = [];
    const req = new Readable({ read() { } });
    req.method = method; req.url = pathName;
    req.headers = Object.assign({ 'content-type': 'application/json', 'x-requested-with': 'app', 'user-agent': 'uj-truck-10' }, cookie ? { cookie } : {});
    req.socket = { remoteAddress: '127.0.0.1' }; req.connection = req.socket;
    const res = new Writable({ write(c, e, cb) { chunks.push(Buffer.from(c)); cb(); } });
    res.statusCode = 200;
    res.setHeader = () => res; res.getHeader = () => undefined; res.removeHeader = () => { };
    res.writeHead = (code) => { res.statusCode = code; return res; };
    let done = false;
    const finish = () => { if (done) return; done = true; resolve({ status: res.statusCode, body: Buffer.concat(chunks).toString() }); };
    res.end = (b) => { if (b) chunks.push(Buffer.from(b)); finish(); };
    res.on('finish', finish);
    req.push(JSON.stringify(body || {})); req.push(null);
    try { srv.emit('request', req, res); } catch (e) { chunks.push(Buffer.from('HANDLER_ERR ' + e.message)); finish(); }
    setTimeout(finish, 4000);
  });
}
const err = (r) => { try { return JSON.parse(r.body).error || ''; } catch (e) { return r.body.slice(0, 140); } };

(async () => {
  const before = D.db.prepare('SELECT driver_ok FROM operations WHERE code=?').get(s.op).driver_ok;
  ok(before === null, 'UJ-TRUCK-10: قبل القبول driver_ok فاضي', String(before));

  const r = await call('POST', '/api/driver/ops/' + encodeURIComponent(s.op) + '/accept', 'csid=tok-drv-t10', { ok: true });
  console.log('  [قبول السواق] ' + r.status + ' ' + err(r));
  ok(r.status === 200, 'UJ-TRUCK-10: السواق يقبل النقلة من تطبيقه', r.status + ' ' + err(r));

  const okv = D.db.prepare('SELECT driver_ok FROM operations WHERE code=?').get(s.op).driver_ok;
  ok(String(okv) === 'نعم', 'UJ-TRUCK-10: القبول اتكتب driver_ok=نعم', String(okv));

  const OA = require('../opsaccept');
  const st = OA.stateOf(D.db.prepare('SELECT * FROM operations WHERE code=?').get(s.op));
  ok(st === 'accepted', 'UJ-TRUCK-10: الحالة accepted', st);

  console.log('\n' + pass + ' ✓ / ' + fail + ' ✗');
  process.exit(fail ? 1 : 0);
})();
