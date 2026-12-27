'use strict';
// PAY-METHOD-LIST — وسيلة السداد على الطلب لازم تكون من القايمة، وأي نص برّاها مرفوض.
//   العيب (8d31c892^): الحقل pay_method معرّف text مش select، فتحقق القوايم العام ماكانش بيشتغل عليه
//   وطلب اتقبل ٢٠٠ بـ«شيك مؤجل ٩٠ يوم» والقايمة فيها ٥ قيم.
//   الإصلاح: 8d31c892 (paymethod.assert جوه prepare لـoffers).
//   القياس من الراوت الحقيقي PUT /api/offers/<code> (تعديل جزئي على عرض موجود) — والفيكستشر بيتحط قبل إقلاع السيرفر عشان الموديل يقراه.
//   node test/pay-method-list.route.test.cjs
const N = require('./_named')('PAY-METHOD-LIST');
const { EventEmitter } = require('node:events');

const D = N.req('db');
try { N.req('schemaboot').applyOn(D.db); } catch (e) { }
// الفيكستشر بإدخال مباشر في نفس قاعدة DATA_DIR (D.insert بيرجع كود من غير ما الصف يظهر في القراءة)
try { D.db.prepare("INSERT INTO parties (code,name,type,status,approval,is_test) VALUES ('C-PM-1','عميل سداد','عميل مباشر','نشط','معتمد',0)").run(); } catch (e) { console.log('WARN party', e.message); }
try { D.db.prepare("INSERT INTO offers (code,client,from_place,to_place,status,date,cargo,tons,qty_plan,deliver_by,weigh_tol,pay_method,approval,is_test) VALUES ('OF-PM-1','C-PM-1','القاهرة','طنطا','جديد','2026-12-20','حديد',20,20,'2026-12-25',0.02,'كاش','معتمد',0)").run(); } catch (e) { console.log('WARN offer', e.message); }
const partyCode = 'C-PM-1', offerCode = 'OF-PM-1';

const { server } = N.req('server');
const h = D.hashPw('pw-pm');
const uid = Number(D.db.prepare('INSERT INTO users (username,name,role,salt,hash,active,must_change,email,email_verified) VALUES (?,?,?,?,?,?,?,?,?)').run('adm1', 'adm1', 'admin', h.salt, h.hash, 1, 0, 'adm1@example.test', 1).lastInsertRowid);
const tok = 'ev-pm-' + Math.random().toString(36).slice(2);
D.db.prepare('INSERT INTO sessions (token, user_id, expires) VALUES (?,?,?)').run(tok, uid, Date.now() + 86400000);
try { const LS = require('../legal'); const uu = { id: uid, username: 'adm1', role: 'admin', party: null }; LS.record(uu, LS.requiredFor(LS.audienceOfUser(uu)), null, 'test'); } catch (e) { }

function call(method, url, body) {
  return new Promise((resolve) => {
    const req = new EventEmitter();
    req.method = method; req.url = url;
    req.headers = { 'content-type': 'application/json', 'x-requested-with': 'app', cookie: 'sid=' + tok };
    req.socket = { remoteAddress: '10.9.9.9' }; req.destroy = () => { };
    let done = false; const finish = (v) => { if (!done) { done = true; resolve(v); } };
    const res = new EventEmitter();
    Object.assign(res, { status: 0, statusCode: 200, headers: {}, body: '',
      setHeader(k, v) { this.headers[k] = v; }, getHeader(k) { return this.headers[k]; }, getHeaders() { return this.headers; }, removeHeader(k) { delete this.headers[k]; },
      writeHead(s, hh) { this.status = s; this.statusCode = s; if (hh) Object.assign(this.headers, hh); },
      write(b) { this.body += String(b || ''); return true; }, flushHeaders() { }, destroy() { },
      end(b) { if (b) this.body += String(b); const s = this.status || this.statusCode || 200; let j = null; try { j = JSON.parse(this.body); } catch (e) { } finish({ status: s, json: j, body: this.body }); } });
    server.emit('request', req, res);
    setTimeout(() => { if (body !== undefined) req.emit('data', Buffer.from(JSON.stringify(body))); req.emit('end'); }, 25);
    setTimeout(() => finish({ status: 0, json: null, body: '', timeout: true }), 8000);
  });
}

const body = (pm) => ({ pay_method: pm });   // تعديل جزئي على عرض موجود — بيتحقق من الحقول المتغيّرة بس

(async () => {
  const bad = await call('PUT', '/api/offers/' + offerCode, body('شيك مؤجل ٩٠ يوم'));
  const bt = String(bad.body || '');
  N.ok(bad.status === 400 && /كاش|شيك|القايمة|مسموح/.test(bt),
    'طلب بوسيلة سداد برّه القايمة بيترفض ٤٠٠ ورسالته بتسمّي المسموح',
    'status=' + bad.status + ' · ' + bt.slice(0, 200));
  const good = await call('PUT', '/api/offers/' + offerCode, body('كاش'));
  const gt = String(good.body || '');
  N.ok(!/القايمة|مسموح|وسيلة السداد/.test(gt), 'طلب بوسيلة من القايمة (كاش) مابيتوقفش على بوابة وسيلة السداد', 'status=' + good.status + ' · ' + gt.slice(0, 160));
  try { server.close(); } catch (e) { }
  N.done();
})();
