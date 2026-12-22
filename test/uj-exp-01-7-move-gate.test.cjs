'use strict';
// ============================================================================
// UJ-EXP-01-7 — بوابة التحرك من التحميل (النقلة اللي عليها عهدة تتحرك لـ«في الطريق»)
//   الفحص: نقلة عليها عهدة، السواق أقر والعميل أقر → السواق يتحرك لـ«في الطريق».
//   ومن غير إقرار العميل → ممنوع (الحماية).
// ============================================================================
const { Readable, Writable } = require('node:stream');
const H = require('./_ujops');
const { D } = H.boot('ujexp017');

let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('  ✗ ' + l + (x ? '  — ' + x : '')); } else { pass++; console.log('  ✓ ' + l); } };

const insUser = (role, username, party) => D.db.prepare('INSERT INTO users(username,name,role,active,created_at,party) VALUES(?,?,?,1,?,?)').run(username, username, role, D.now(), party || null).lastInsertRowid;
const mkSession = (uid, tok) => D.db.prepare('INSERT INTO sessions(token,user_id,expires) VALUES(?,?,?)').run(D.th(tok), uid, Date.now() + 86400000);

const s = H.seed(D);
const uidClient = insUser('portal', 'cli-exp015', s.client);
mkSession(uidClient, 'tok-cli-015');

const _SRV = require(process.env.SERVER_JS || '../server');
const srv = _SRV.server || _SRV;

function call(method, pathName, cookie, body) {
  return new Promise((resolve) => {
    const chunks = []; const headers = {};
    const req = new Readable({ read() { } });
    req.method = method; req.url = pathName;
    req.headers = Object.assign({ 'content-type': 'application/json', 'x-requested-with': 'app', 'user-agent': 'uj-exp-015' }, cookie ? { cookie } : {});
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
const err = (r) => { try { return JSON.parse(r.body).error || ''; } catch (e) { return r.body.slice(0, 140); } };
const j = (r) => { try { return JSON.parse(r.body); } catch (e) { return {}; } };

(async () => {
  H.seedCustody(D, s);
  D.db.prepare("UPDATE operations SET load_arrived_at=?, approval='معتمد', status='تم التحميل' WHERE code=?").run(new Date().toISOString(), s.op);
  try { D.setSetting('load_pay_gate_mode', 'warn'); } catch (e) { }
  const uidDrv = insUser('driver', 'drv-exp017', s.driver);
  mkSession(uidDrv, 'tok-drv-017');
  D.db.prepare('UPDATE users SET phone_verified=1 WHERE id=?').run(uidDrv);
  D.db.prepare('UPDATE drivers SET user_id=?, approval=? WHERE code=?').run(uidDrv, 'معتمد', s.driver);
  try { const st = D.getSettings() || {}; const ds = Object.assign({}, st.docscore || {}); ds.gates = Object.assign({}, ds.gates || {}, { trucks: { min: 0 }, drivers: { min: 0 } }); D.setSetting('docscore', ds); } catch (e) { }
  try { D.bump(); } catch (e) { }

  const CF = require('../custodyflow');
  const cond = (no) => (CF.gate(s.op).conditions || []).find((c) => c.no === no) || {};

  const me = await call('GET', '/api/driver/me', 'csid=tok-drv-017', null);
  console.log('  [جلسة السواق] ' + me.status + ' ' + err(me).slice(0, 80));
  const dAck = await call('POST', '/api/driver/ops/' + encodeURIComponent(s.op) + '/custody-ack', 'csid=tok-drv-017', {});
  console.log('  [السواق يقر باستلام العهدة] ' + dAck.status + ' ' + (j(dAck).ack ? 'ack ok' : err(dAck)));
  ok(dAck.status === 200, 'UJ-EXP-01-7: السواق يقدر يقر باستلام العهدة', dAck.status + ' ' + err(dAck));
  ok(cond(3).ok === true, 'UJ-EXP-01-7: الشرط التالت (إقرار السواق) بقى ✓', JSON.stringify(cond(3).reason || null));

  const blocked = await call('POST', '/api/driver/status', 'csid=tok-drv-017', { code: s.op, to: 'في الطريق' });
  console.log('  [تحرك من غير إقرار العميل] ' + blocked.status + ' ' + err(blocked));
  ok(blocked.status === 400, 'UJ-EXP-01-7: من غير إقرار العميل التحرك ممنوع', blocked.status + ' ' + err(blocked));

  const cAck = await call('POST', '/api/portal/ops/' + encodeURIComponent(s.op) + '/custody-ack', 'csid=tok-cli-015', { note: 'دفعت' });
  console.log('  [العميل يقر] ' + cAck.status + ' ' + (j(cAck).ack ? 'ack ok' : err(cAck)));
  ok(cond(5).ok === true, 'UJ-EXP-01-7: الشرط الخامس بقى ✓', JSON.stringify(cond(5).reason || null));

  try { D.bump(); } catch (e) { }
  const moved = await call('POST', '/api/driver/status', 'csid=tok-drv-017', { code: s.op, to: 'في الطريق' });
  console.log('  [تحرك بعد الإقرارين] ' + moved.status + ' ' + err(moved));
  ok(moved.status === 200, 'UJ-EXP-01-7: السواق بيتحرك من التحميل لـ«في الطريق» بعد اكتمال الإقرارين', moved.status + ' ' + err(moved));

  const st = D.db.prepare('SELECT status FROM operations WHERE code=?').get(s.op).status;
  ok(st === 'في الطريق', 'UJ-EXP-01-7: الحالة اتسجلت «في الطريق»', st);

  console.log('\n' + pass + ' ✓ / ' + fail + ' ✗');
  process.exit(fail ? 1 : 0);
})();
