'use strict';
// test/uj-pay-04-unload-papers.test.js — بند UJ-PAY-04 «المستندات الأصلية اللي مع العربية»
//   معيار الشيت: النظام بيسأل وقت الطلب أوراق التفريغ (ورقية / واتساب / توقيع إلكتروني) ويسجل عنوان الإرسال،
//   والسواق بيحدد حالة الأصل (مع السائق / تم تسليمها للعميل).
//   التيست بيشتغل على السيرفر الحقيقي: إنشاء عرض من الـAPI + قراءة الصف من ملف الـDB + راوت السواق.
// التشغيل: node test/uj-pay-04-unload-papers.test.js
// ملاحظة هارنس: اتصال السيرفر بيفضل على لقطة WAL قديمة جوه نفس العملية، فالتهيئة (عميل + موظف + سواق + إعداد)
// بتتعمل في عملية ابن منفصلة الأول (P04_PHASE=seed)، وبعدين العملية الأم بتشتغل على قاعدة فيها التهيئة.
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { EventEmitter } = require('node:events');

const DIR = path.join(os.homedir(), '.dz-test-uj-pay-04');
fs.rmSync(DIR, { recursive: true, force: true });
fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test'; process.env.COOKIE_SECURE = '0';
process.env.ADMIN_PASSWORD = 'Gr!pass1234'; process.env.DIZIEL_BREAKGLASS = '1';
process.env.BOOTFP_STORE = path.join(DIR, 'bootfp.json');
const stub = { ROOTS: {}, TEST_ALLOW_ENV: 'X', assertBoot: () => { }, assertNotProdWrite: () => { }, drillActive: () => false, testAllowOn: () => false, isDrillDir: () => false, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }), forceFilterAllowed: () => false };
try { const ep = require.resolve('../envguard'); require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: stub }; } catch (e) { }
try { const pp = require.resolve('../procsafe'); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => { }, note: () => { }, warn: () => { } } }; } catch (e) { }

// التهيئة بتتعمل قبل ما الاتصال يتفتح — عشان العملية الأم تشوف صفوف التهيئة من أول لحظة.

const D = require('../db');
const PD = require('../poldeliv');
const { server } = require('../server');
const { DatabaseSync } = require('node:sqlite');

let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('x ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } else { pass++; console.log('ok ' + l); } };
function user(name, role) { const h = D.hashPw('pw-' + name); return D.db.prepare('INSERT INTO users (username,name,role,salt,hash,active,must_change,email) VALUES (?,?,?,?,?,1,0,?)').run(name, name, role, h.salt, h.hash, name + '@diziel-staff.com').lastInsertRowid; }
function sess(uid) { const tok = 'tok-' + uid + '-' + Math.random().toString(36).slice(2); D.db.prepare('INSERT INTO sessions (token,user_id,expires) VALUES (?,?,?)').run(tok, uid, Date.now() + 86400000); return 'sid=' + tok; }
function row(sql, ...a) { const ro = new DatabaseSync(path.join(DIR, 'app.db')); try { return ro.prepare(sql).get(...a); } finally { try { ro.close(); } catch (e) { } } }

function call(method, url, opt) {
  opt = opt || {};
  return new Promise((resolve) => {
    const req = new EventEmitter();
    req.method = method; req.url = url;
    req.headers = Object.assign({ 'content-type': 'application/json', 'x-requested-with': 'app', 'user-agent': 'ujpay04' }, opt.headers || {});
    if (opt.cookie) req.headers.cookie = opt.cookie;
    req.socket = { remoteAddress: '9.9.9.9' };
    req.destroy = () => { };
    let done = false;
    const finish = (v) => { if (!done) { done = true; resolve(v); } };
    const res = {
      status: 0, headers: {}, writableEnded: false,
      setHeader(k, v) { this.headers[k] = v; }, getHeader(k) { return this.headers[k]; },
      on() { return this; }, once() { return this; }, emit() { return true; }, removeListener() { return this; }, destroy() { },
      writeHead(s, h) { this.status = s; if (h) Object.assign(this.headers, h); },
      end(b) { this.body = String(b || ''); this.writableEnded = true; let j = null; try { j = JSON.parse(this.body); } catch (e) { } finish({ status: this.status, headers: this.headers, json: j, body: this.body }); }
    };
    server.emit('request', req, res);
    setTimeout(() => { if (opt.body !== undefined) req.emit('data', Buffer.from(JSON.stringify(opt.body))); req.emit('end'); }, 20);
    setTimeout(() => finish({ status: 0, headers: {}, json: null, body: '', timeout: true }), 8000);
  });
}

async function main() {
  const admin = sess(user('p04-admin', 'admin'));
  D.db.prepare('INSERT INTO employees (code,name,role,status) VALUES (?,?,?,?)').run('EMP-P04', 'مدير حساب فحص', 'سيلز', 'نشط');
  D.setSetting('unload_papers_courier_cost', '150');
  // عميل كتهيئة مباشرة على نفس الاتصال (اللي بيتقرا من الـAPI)
  D.db.prepare("INSERT INTO parties (code,name,type,client_class,phone,national_id,account_manager,approval) VALUES ('CD-P04','عميل المستندات','عميل مباشر','شركة','01000000123','29001011234570','EMP-P04','معتمد')").run();
  const duid = user('p04-drv', 'driver');
  D.db.prepare('UPDATE users SET phone_verified=1,email_verified=1 WHERE id=?').run(duid);
  D.db.prepare('INSERT INTO drivers (code,name,phone,status,approval,user_id) VALUES (?,?,?,?,?,?)').run('DRV-P04', 'سواق فحص', '01000000009', 'نشط', 'معتمد', duid);
  D.db.prepare("INSERT INTO operations (code,driver,status,start_date,need_waybill,approval) VALUES ('OP-P04','DRV-P04','جاري التنفيذ','2026-12-30','نعم','معتمد')").run();
  const drv = sess(duid);
  console.log('ok التهيئة جاهزة (عميل + سواق + نقلة + إعداد عمولة التوصيل ١٥٠)');

  const base = { client: 'CD-P04', from_place: 'القاهرة', to_place: 'الجيزة', deliver_by: '2026-12-31', weigh_tol: 0.003, unit: 'طن', calc: 'بالوزن (طن)', qty_plan: 25 };

  const p1 = await call('POST', '/api/offers', { cookie: admin, body: Object.assign({}, base, { unload_papers: 'ورق', unload_papers_addr: 'مكتب ديزل — المعادي' }) });
  ok(p1.status === 200, 'عرض بأوراق ورقية بقيمة قديمة («ورق») بيتقبل ويتحول للمفردات الرسمية', p1.status + ' ' + String(p1.body).slice(0, 200));
  const r1 = p1.json && p1.json.code ? row('SELECT unload_papers, unload_papers_addr, unload_papers_cost FROM offers WHERE code=?', p1.json.code) : null;
  ok(!!r1 && r1.unload_papers === PD.PAPER, 'القيمة اتخزنت «' + PD.PAPER + '»', r1 && r1.unload_papers);
  ok(!!r1 && String(r1.unload_papers_addr || '') === 'مكتب ديزل — المعادي', 'عنوان إرسال الأوراق اتسجل على الطلب', r1 && r1.unload_papers_addr);
  ok(!!r1 && Number(r1.unload_papers_cost) === 150, 'عمولة التوصيل جت من الإعدادات (١٥٠)', r1 && r1.unload_papers_cost);

  const p2 = await call('POST', '/api/offers', { cookie: admin, body: Object.assign({}, base, { to_place: 'طنطا', unload_papers: 'تسليم واتساب' }) });
  ok(p2.status === 200, 'عرض بتسليم واتساب بيتقبل', p2.status + ' ' + String(p2.body).slice(0, 200));
  const r2 = p2.json && p2.json.code ? row('SELECT unload_papers, unload_papers_addr, unload_papers_cost FROM offers WHERE code=?', p2.json.code) : null;
  ok(!!r2 && r2.unload_papers === PD.WHATSAPP && Number(r2.unload_papers_cost) === 0, 'واتساب: مفيش عمولة توصيل', r2);
  ok(!!r2 && !r2.unload_papers_addr, 'واتساب: مفيش عنوان إرسال مسجل', r2 && r2.unload_papers_addr);

  const p3 = await call('POST', '/api/offers', { cookie: admin, body: Object.assign({}, base, { to_place: 'المنصورة', unload_papers: 'فاكس' }) });
  ok(p3.status === 400, 'قيمة أوراق تفريغ غريبة بتترفض ٤٠٠', p3.status);

  const w1 = await call('POST', '/api/driver/waybill', { cookie: drv, body: { code: 'OP-P04', status: 'مع السائق' } });
  ok(w1.status === 200 && w1.json && w1.json.waybill_status === 'مع السائق', 'السواق بيسجل «الأصل مع السائق»', w1.status + ' ' + String(w1.body).slice(0, 160));
  const op1 = row('SELECT waybill_status FROM operations WHERE code=?', 'OP-P04');
  ok(!!op1 && op1.waybill_status === 'مع السائق', 'الحالة اتخزنت على النقلة', op1 && op1.waybill_status);
  const w2 = await call('POST', '/api/driver/waybill', { cookie: drv, body: { code: 'OP-P04', status: 'تم تسليمها للعميل' } });
  ok(w2.status === 200, 'وبيسجل «تم تسليمها للعميل»', w2.status);
  const w3 = await call('POST', '/api/driver/waybill', { cookie: drv, body: { code: 'OP-P04', status: 'ضاع' } });
  ok(w3.status === 400, 'وأي حالة غريبة بتترفض ٤٠٠', w3.status);

  console.log('\nالنتيجة: ' + pass + ' ✓ / ' + fail + ' ✗');
  console.log('COUNTER ok=' + pass + ' bad=' + fail);
  process.exit(fail ? 1 : 0);
}

main().catch(e => { console.log('CRASH ' + (e && e.stack || e)); process.exit(1); });
