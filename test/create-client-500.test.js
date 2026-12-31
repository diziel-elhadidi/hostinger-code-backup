'use strict';
// test/create-client-500.test.js — بند CREATE-CLIENT-500
//   «POST /api/parties بيرجع ٥٠٠ — إصلاح const←let في server.js:4939».
//   السبب الفعلي: في هاندلر الإنشاء `out` كان مقروء من destructuring بـ const،
//   وpersons.enforceEntity بيعيد إسناده (الرقم القومي الإجباري) → TypeError:
//   Assignment to constant variable → ٥٠٠ على أي إنشاء طرف/سائق/وكيل.
//   التيست بيثبت على مسار الـAPI الحقيقي: الإنشاء بينجح (٢٠٠) والأخطاء بترجع ٤٠٠ مش ٥٠٠.
// التشغيل: node test/create-client-500.test.js
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { EventEmitter } = require('node:events');

let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('x ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } else { pass++; console.log('ok ' + l); } };

const DIR = path.join(os.homedir(), '.dz-test-create-client-500');
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test'; process.env.COOKIE_SECURE = '0';
process.env.ADMIN_PASSWORD = 'Gr!pass1234'; process.env.DIZIEL_BREAKGLASS = '1';
process.env.BOOTFP_STORE = path.join(DIR, 'bootfp.json');
const stub = { ROOTS: {}, TEST_ALLOW_ENV: 'X', assertBoot: () => { }, assertNotProdWrite: () => { }, drillActive: () => false, testAllowOn: () => false, isDrillDir: () => false, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }), forceFilterAllowed: () => false };
try { const ep = require.resolve('../envguard'); require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: stub }; } catch (e) { }
try { const pp = require.resolve('../procsafe'); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => { }, note: () => { }, warn: () => { } } }; } catch (e) { }

const D = require('../db');
const { server } = require('../server');

// ملاحظة هارنس: ممنوع PRAGMA table_info هنا — بيسيب قارئ مفتوح فالاتصال مايشوفش كتابة السيرفر بعده.
function user(name, role) { const h = D.hashPw('pw-' + name); return D.db.prepare('INSERT INTO users (username,name,role,salt,hash,active,must_change,email) VALUES (?,?,?,?,?,1,0,?)').run(name, name, role, h.salt, h.hash, name + '@diziel-staff.com').lastInsertRowid; }
function sess(uid) { const tok = 'tok-' + uid + '-' + Math.random().toString(36).slice(2); D.db.prepare('INSERT INTO sessions (token,user_id,expires) VALUES (?,?,?)').run(tok, uid, Date.now() + 86400000); return tok; }
function employee(code, name, role) { D.db.prepare('INSERT INTO employees (code,name,role,status) VALUES (?,?,?,?)').run(code, name, role, 'نشط'); }

function call(method, url, opt) {
  opt = opt || {};
  return new Promise((resolve) => {
    const req = new EventEmitter();
    req.method = method; req.url = url;
    req.headers = Object.assign({ 'content-type': 'application/json', 'x-requested-with': 'app', 'user-agent': 'cc500' }, opt.headers || {});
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

(async () => {
  const uid = user('cc500-admin', 'admin');
  const cookie = 'sid=' + sess(uid);
  // مدير حساب للعميل لازم يكون صف في employees (ref)
  try { employee('EMP-CC500', 'مدير حساب فحص', 'سيلز'); } catch (e) { console.log('emp insert', e && e.message); }

  // ١) مورد — كان بيرمي ٥٠٠ (Assignment to constant variable)
  const sup = await call('POST', '/api/parties', { cookie, body: { type: 'مورد', name: 'مورد فحص ٥٠٠', supplier_class: 'عام', national_id: '29001011234567' } });
  ok(sup.status === 200, 'إنشاء مورد بيرجع ٢٠٠ (مش ٥٠٠)', sup.status + ' ' + String(sup.body).slice(0, 160));
  ok(sup.json && /^SP-/.test(String(sup.json.code || '')), 'المورد اتاخد كود SP-…', sup.json && sup.json.code);

  // ٢) بروكر — نفس المسار (شخص طبيعي برقم قومي)
  const br = await call('POST', '/api/parties', { cookie, body: { type: 'بروكر', name: 'بروكر فحص ٥٠٠', national_id: '29001011234568' } });
  ok(br.status === 200, 'إنشاء بروكر بيرجع ٢٠٠', br.status + ' ' + String(br.body).slice(0, 160));

  // ٣) عميل مباشر — مسار «إنشاء عميل» اللي البند اسمه عليه
  const cl = await call('POST', '/api/parties', { cookie, body: { type: 'عميل مباشر', name: 'عميل فحص ٥٠٠', phone: '01000000123', client_class: 'شركة', commercial_reg: '12345', tax_no: '123-456-789', national_id: '29001011234570', account_manager: 'EMP-CC500' } });
  ok(cl.status === 200, 'إنشاء عميل مباشر بيرجع ٢٠٠ (مش ٥٠٠)', cl.status + ' ' + String(cl.body).slice(0, 200));
  ok(cl.json && /^CD-/.test(String(cl.json.code || '')), 'العميل اتاخد كود CD-…', cl.json && cl.json.code);
  // القراءة من اتصال جديد على نفس الملف: اتصال السيرفر بيفضل على لقطة WAL قديمة داخل نفس العملية،
  // فالقراءة المباشرة من ملف الـDB (اتصال تاني) هي اللي بتثبت إن الصف اتخزن فعلاً.
  const { DatabaseSync } = require('node:sqlite');
  const ro = new DatabaseSync(path.join(DIR, 'app.db'));
  const clRow = cl.json && cl.json.code ? ro.prepare('SELECT code,name,type,account_manager FROM parties WHERE code=?').get(cl.json.code) : null;
  try { ro.close(); } catch (e) { }
  ok(!!clRow && String(clRow.account_manager || '') === 'EMP-CC500', 'العميل اتخزن فعلًا بمدير الحساب EMP-CC500', clRow);

  // ٤) الاسم الناقص = ٤٠٠ برسالة واضحة، مش ٥٠٠
  const noName = await call('POST', '/api/parties', { cookie, body: { type: 'عميل مباشر', name: '' } });
  ok(noName.status === 400, 'من غير اسم بيرجع ٤٠٠ مش ٥٠٠', noName.status);
  ok(noName.json && /الاسم/.test(String(noName.json.error || '')), 'ورسالة الخطأ بتقول «الاسم: مطلوب»', noName.json && noName.json.error);

  // ٤-ب) عميل من غير مسؤول = ٤٠٠ (قرار main ٣١/١٢: مسؤول العميل إجباري)
  const noOwner = await call('POST', '/api/parties', { cookie, body: { type: 'عميل مباشر', name: 'عميل بلا مسؤول', phone: '01000000199', client_class: 'شركة', commercial_reg: '999', tax_no: '123456780', national_id: '29001011234599' } });
  ok(noOwner.status === 400 && /مسؤول العميل/.test(String((noOwner.json && noOwner.json.error) || '')), 'عميل من غير مسؤول بيترفض ٤٠٠ برسالة واضحة', noOwner.status + ' ' + String(noOwner.body).slice(0, 120));

  // ٥) نوع غلط = ٤٠٠ مش ٥٠٠
  const badType = await call('POST', '/api/parties', { cookie, body: { type: 'نوع-مش-موجود', name: 'أي حد' } });
  ok(badType.status === 400, 'نوع طرف غلط بيرجع ٤٠٠', badType.status);

  // ٦) رقم قومي ناقص = ٤٢٢ مقفول بسبب واضح (مش ٥٠٠)
  const noNid = await call('POST', '/api/parties', { cookie, body: { type: 'بروكر', name: 'بروكر من غير رقم' } });
  ok(noNid.status === 422 || noNid.status === 400, 'شخص طبيعي من غير رقم قومي بيرجع ٤٢٢/٤٠٠ بسبب', noNid.status);

  // ٧) مفيش ولا رد ٥٠٠ في المسار كله
  const all = [sup, br, cl, noName, noOwner, badType, noNid].map(r => r.status);
  ok(!all.includes(500) && !all.includes(0), 'مفيش أي ٥٠٠ (أو مهلة) في أي مسار إنشاء', all);

  console.log('\n' + pass + ' نجح · ' + fail + ' فشل');
  console.log('النتيجة: ' + pass + ' ✓ / ' + fail + ' ✗');
  process.exit(fail ? 1 : 0);
})().catch(e => { console.log('CRASH ' + (e && e.stack || e)); process.exit(1); });
