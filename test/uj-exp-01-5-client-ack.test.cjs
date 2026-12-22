'use strict';
// ============================================================================
// UJ-EXP-01-5 — إقرار العميل بدفع العهدة (الشرط الخامس في custodyflow gate)
//   ادعاء «خطة البناء»: الشرط مستحيل بالإعداد الافتراضي.
//   الفحص بالفعل: عميل البوابة بيقر من راوته الحقيقي، وبعدها الشرط الخامس لازم يبقى ✓.
//   المسار: portal.js:1068 (POST /api/portal/ops/:code/custody-ack) → custodyflow.recordClientAck
// ============================================================================
const { Readable, Writable } = require('node:stream');
const H = require('./_ujops');
const { D } = H.boot('ujexp015');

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
  D.db.prepare("UPDATE operations SET load_arrived_at=?, approval='معتمد' WHERE code=?").run(new Date().toISOString(), s.op);
  try { D.bump(); } catch (e) { }

  const CF = require('../custodyflow');
  const cond = (no) => (CF.gate(s.op).conditions || []).find((c) => c.no === no) || {};

  const before = cond(5);
  ok(before.ok === false, 'UJ-EXP-01-5: قبل الإقرار الشرط الخامس مقفول', String(before.reason || ''));

  const r1 = await call('POST', '/api/portal/ops/' + encodeURIComponent(s.op) + '/custody-ack', 'csid=tok-cli-015', { note: 'دفعت العهدة' });
  console.log('  [العميل يقر بالدفع] ' + r1.status + ' ' + (j(r1).ack ? JSON.stringify(j(r1).ack) : err(r1)));
  ok(r1.status === 200 && !!(j(r1).ack && j(r1).ack.at), 'UJ-EXP-01-5: عميل البوابة يقدر يقر بدفع العهدة', r1.status + ' ' + err(r1));

  const after = cond(5);
  ok(after.ok === true, 'UJ-EXP-01-5: بعد الإقرار الشرط الخامس بقى ✓ (البوابة بتفتح)', JSON.stringify(after.reason || null));

  const r2 = await call('POST', '/api/portal/ops/' + encodeURIComponent(s.op) + '/custody-ack', 'csid=tok-cli-015', { note: 'تاني' });
  console.log('  [إقرار مكرر] ' + r2.status + ' ' + err(r2));
  ok(r2.status === 409, 'UJ-EXP-01-5: الإقرار المكرر بيترفض 409 بدل ما يكتب فوق الموقّع', r2.status + ' ' + err(r2));

  console.log('\n' + pass + ' ✓ / ' + fail + ' ✗');
  process.exit(fail ? 1 : 0);
})();
