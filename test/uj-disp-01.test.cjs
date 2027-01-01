'use strict';
/* UJ-DISP-01 — «أنواع النزاع والحادث» (النزاعات والحوادث والعجز).
   معيار القبول في الشيت: كل واقعة ليها سجل مستقل بنوعها ودرجتها وحالتها، ومفيش حذف.
   التيست بيثبت على مسار الـAPI الحقيقي (سيرفر داخلي، من غير بورت):
     · النوع إجباري وبياخد قيمته من قايمة الإعدادات (مصدر واحد: meta.DEFAULT_LISTS.incident_types).
     · قايمة الأنواع فيها كل أنواع الرحلة التسعة، ومفيش نوع قديم اتشال (إضافة لا استبدال).
     · الدرجة إجبارية على السجل الجديد (blocked_if «الدرجة فاضية»)، والسجل القديم يتصلح بالتدريج.
     · الحالة الافتراضية «مفتوح».
     · كل واقعة بتاخد سجل مستقل بكودها ونوعها ودرجتها — مش سطر مشترك.
     · الحذف مرفوض والسجل بيفضل موجود (مفيش حذف).
     · النوع الجديد «شكوى وكيل» ليه إجراء استجابة في disputeguide (مش سايب على «أخرى»).
*/
const path = require('node:path');
const os = require('node:os');
const fs = require('node:fs');
const { EventEmitter } = require('node:events');

let pass = 0, fail = 0;
const ok = (c, label, extra) => {
  if (c) { pass++; console.log('✓ ' + label); }
  else { fail++; console.log('✗ ' + label + (extra !== undefined ? ' :: ' + JSON.stringify(extra) : '')); }
};

const DIR = path.join(os.homedir(), '.dz-test-ujdisp01');
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test'; process.env.COOKIE_SECURE = '0';
process.env.ADMIN_PASSWORD = 'Disp01!pass1'; process.env.FEATURE_2FA = '0';
process.env.BOOTFP_STORE = path.join(DIR, 'bootfp.json');
try { const ep = require.resolve('../envguard'); require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: { ROOTS: {}, TEST_ALLOW_ENV: 'DZ_ENVGUARD_TEST_ALLOW', assertBoot: () => { }, assertNotProdWrite: () => { }, drillActive: () => false, testAllowOn: () => false, isDrillDir: () => false, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) { }
try { const pp = require.resolve('../procsafe'); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => { }, note: () => { }, warn: () => { } } }; } catch (e) { }

const D = require('../db');
const M = require('../meta');
const DG = require('../disputeguide');
const L = require('../i18nlists');
const { server } = require('../server');

const cols = (tb) => new Set(D.db.prepare(`PRAGMA table_info("${tb}")`).all().map((r) => r.name));
function ins(tb, o) { const have = cols(tb); const k = Object.keys(o).filter((x) => have.has(x)); return D.db.prepare(`INSERT INTO "${tb}" (${k.map((x) => '"' + x + '"').join(',')}) VALUES (${k.map(() => '?').join(',')})`).run(...k.map((x) => o[x])).lastInsertRowid; }
function user(name, role) { const h = D.hashPw('pw-' + name); return ins('users', { username: name, name: name, role, salt: h.salt, hash: h.hash, active: 1, must_change: 0, email: name + '@diziel-staff.com', email_verified: 1, phone_verified: 1 }); }
function sess(uid) { const tok = 'tok-' + uid + '-' + Math.random().toString(36).slice(2); ins('sessions', { token: tok, user_id: uid, expires: Date.now() + 86400000 }); return tok; }
function call(method, url, opt) {
  opt = opt || {};
  return new Promise((resolve) => {
    const req = new EventEmitter();
    req.method = method; req.url = url;
    req.headers = Object.assign({ 'content-type': 'application/json', 'x-requested-with': 'app', 'user-agent': 't-ujdisp01' }, opt.headers || {});
    if (opt.cookie) req.headers.cookie = opt.cookie;
    req.socket = { remoteAddress: '9.9.9.5' }; req.destroy = () => { };
    let done = false; const finish = (v) => { if (!done) { done = true; resolve(v); } };
    const res = new EventEmitter(); res.status = 0; res.headers = {}; res.body = '';
    res.setHeader = function (k, v) { this.headers[k] = v; }; res.getHeader = function (k) { return this.headers[k]; };
    res.writeHead = function (s, h) { this.status = s; if (h) Object.assign(this.headers, h); };
    res.write = function () { return true; };
    res.end = function (b) { this.body = String(b || ''); let j = null; try { j = JSON.parse(this.body); } catch (e) { } finish({ status: this.status, json: j, body: this.body }); };
    server.emit('request', req, res);
    setTimeout(() => { if (opt.body !== undefined) req.emit('data', Buffer.from(JSON.stringify(opt.body))); req.emit('end'); }, 20);
    setTimeout(() => finish({ status: 0, json: null, body: '', timeout: true }), 8000);
  });
}

const adminTok = sess(user('t-disp01-admin', 'admin'));
const cookie = 'sid=' + adminTok;

// أنواع الرحلة التسعة كما هي في ops/journeys/journeys.json (UJ-DISP-01-1) — المرجع اللي البند بيتقاس بيه
const JOURNEY_TYPES = ['حادث مروري', 'تلف بضاعة', 'تأخير', 'نزاع مالي', 'شكوى عميل', 'شكوى وكيل', 'مخالفة / غرامة', 'تقييم سلبي', 'أخرى'];
// الأنواع اللي كانت موجودة قبل البند — ولا واحد يتشال
const BEFORE_TYPES = ['حادث مروري', 'عطل', 'تلف بضاعة', 'تأخير', 'نزاع مالي', 'شكوى عميل', 'شكوى مورد', 'مخالفة / غرامة', 'تقييم سلبي', 'وفاة', 'سرقة بضاعة', 'سرقة العربية أو الوقود', 'غش في الوزن أو المستندات', 'حجز العربية (مرور أو جمارك)', 'أخرى', 'طوارئ سائق'];

(async () => {
  console.log('— مصدر واحد لقايمة الأنواع —');
  const def = M.DEFAULT_LISTS.incident_types || [];
  for (const t of JOURNEY_TYPES) ok(def.includes(t), 'نوع الرحلة موجود في قايمة الإعدادات: ' + t, def.slice(0, 20));
  const missingBefore = BEFORE_TYPES.filter((t) => !def.includes(t));
  ok(missingBefore.length === 0, 'مفيش نوع قديم اتشال من القايمة (إضافة لا استبدال)', missingBefore);
  ok(new Set(def).size === def.length, 'مفيش نوع مكرر في القايمة', def.length + ' قيمة / ' + new Set(def).size + ' مختلفة');

  const ent = M.entities.incidents;
  const fType = (ent.fields || []).find((x) => x.k === 'type') || {};
  const fSev = (ent.fields || []).find((x) => x.k === 'severity') || {};
  const fSt = (ent.fields || []).find((x) => x.k === 'status') || {};
  ok(fType.req === true && fType.opts === 'incident_types', 'النوع إجباري وبيقرا قايمة الإعدادات', [fType.req, fType.opts]);
  ok(fSev.reqNew === true && fSev.opts === 'incident_severity', 'الدرجة إجبارية على السجل الجديد وبتقرا قايمة الدرجات', [fSev.reqNew, fSev.opts]);
  ok(fSt.def === 'مفتوح', 'الحالة الافتراضية للسجل الجديد «مفتوح»', fSt.def);
  ok(Array.isArray(ent.del) && ent.del.length === 0, 'الحذف مقفول على سجل النزاع (del فاضية)', ent.del);

  console.log('— القايمة بتوصل للواجهة من الإعدادات —');
  let r = await call('GET', '/api/meta', { cookie });
  const metaTypes = (((r.json || {}).lists || {}).incident_types) || [];
  ok(r.status === 200 && metaTypes.includes('شكوى وكيل'), '/api/meta بيرجّع «شكوى وكيل» في الأنواع', r.status + ' ' + metaTypes.length);
  D.setSetting('lists', Object.assign({}, (D.getSettings().lists || {}), { incident_types: ['تأخير', 'أخرى'] }));
  r = await call('GET', '/api/meta', { cookie });
  const edited = (((r.json || {}).lists || {}).incident_types) || [];
  ok(edited[0] === 'تأخير' && edited.includes('شكوى وكيل'), 'قايمة عدّلها المستخدم في الإعدادات هي اللي بتظهر (والنوع الجديد بيوصل للقايمة المحفوظة القديمة)', edited.slice(0, 5));

  console.log('— سجل مستقل لكل واقعة —');
  r = await call('POST', '/api/incidents', { cookie, body: { type: 'حادث مروري', severity: 'جسيم', title: 'حادث تصادم على طريق الإسكندرية', details: 'خبط عربية ملاكي من الخلف، مفيش إصابات' } });
  ok(r.status === 200 && r.json && r.json.code, 'الواقعة الأولى اتسجلت وطلع لها كود', [r.status, r.json]);
  const c1 = r.json && r.json.code;
  r = await call('POST', '/api/incidents', { cookie, body: { type: 'شكوى وكيل', severity: 'بسيط', title: 'الوكيل بيشكي من تأخير الرد', details: 'الوكيل طلب رد على عميله ومفيش حد رد' } });
  ok(r.status === 200 && r.json && r.json.code && r.json.code !== c1, 'الواقعة التانية اتسجلت بكود مستقل', [r.status, r.json]);
  const c2 = r.json && r.json.code;
  const row1 = D.db.prepare('SELECT code,type,severity,status,title FROM incidents WHERE code=?').get(c1) || {};
  const row2 = D.db.prepare('SELECT code,type,severity,status,title FROM incidents WHERE code=?').get(c2) || {};
  ok(row1.type === 'حادث مروري' && row1.severity === 'جسيم' && row1.status === 'مفتوح', 'السجل الأول محفوظ بنوعه ودرجته وحالته', row1);
  ok(row2.type === 'شكوى وكيل' && row2.severity === 'بسيط' && row2.status === 'مفتوح', 'السجل التاني محفوظ بنوعه ودرجته وحالته (مش متأثر بالأول)', row2);
  const total = D.db.prepare('SELECT COUNT(*) c FROM incidents').get().c;
  ok(total === 2, 'واقعتين = سجلين (مفيش دمج)', total);

  console.log('— الرفض: نوع أو درجة فاضية أو قيمة مش من القايمة —');
  r = await call('POST', '/api/incidents', { cookie, body: { title: 'بلا نوع', severity: 'بسيط', details: 'تفاصيل' } });
  ok(r.status === 400 && /النوع: مطلوب/.test(String((r.json || {}).error || '')), 'سجل من غير نوع اترفض والسبب مكتوب', [r.status, (r.json || {}).error]);
  r = await call('POST', '/api/incidents', { cookie, body: { type: 'تأخير', title: 'بلا درجة', details: 'تفاصيل' } });
  ok(r.status === 400 && /الدرجة: مطلوب/.test(String((r.json || {}).error || '')), 'سجل من غير درجة اترفض (blocked_if «الدرجة فاضية»)', [r.status, (r.json || {}).error]);
  r = await call('POST', '/api/incidents', { cookie, body: { type: 'نوع مخترع', severity: 'بسيط', title: 'x', details: 'y' } });
  ok(r.status === 400 && /ليست من القائمة/.test(String((r.json || {}).error || '')), 'نوع مش من القايمة اترفض', [r.status, (r.json || {}).error]);
  ok(D.db.prepare('SELECT COUNT(*) c FROM incidents').get().c === 2, 'المحاولات المرفوضة ما سابتش صفوف زيادة', D.db.prepare('SELECT COUNT(*) c FROM incidents').get().c);

  console.log('— السجل القديم من غير درجة يتصلح بالتدريج —');
  D.db.prepare("INSERT INTO incidents(code,date,type,status,title,details) VALUES('IC-OLD','2026-12-01','تأخير','مفتوح','سجل قديم من غير درجة','تفاصيل قديمة')").run();
  r = await call('PUT', '/api/incidents/IC-OLD', { cookie, body: { title: 'سجل قديم — اتعدّل' } });
  ok(r.status === 200, 'تعديل سجل قديم من غير درجة مسموح (الإجبار على الجديد بس)', [r.status, r.json]);
  r = await call('PUT', '/api/incidents/IC-OLD', { cookie, body: { severity: 'جسيم' } });
  const oldRow = D.db.prepare("SELECT severity FROM incidents WHERE code='IC-OLD'").get() || {};
  ok(r.status === 200 && oldRow.severity === 'جسيم', 'الدرجة بتتسجل على السجل القديم لما تتحدد', [r.status, oldRow]);

  console.log('— مفيش حذف —');
  r = await call('DELETE', '/api/incidents/' + c1, { cookie });
  ok(r.status === 403 && /الحذف مقفول/.test(String((r.json || {}).error || '')), 'الحذف اترفض بقرار المالك', [r.status, (r.json || {}).error]);
  ok(!!D.db.prepare('SELECT 1 FROM incidents WHERE code=?').get(c1), 'السجل لسه موجود بعد محاولة الحذف', c1);

  console.log('— إجراء الاستجابة للنوع الجديد + الترجمة —');
  const pb = DG.playbookFor('شكوى وكيل');
  ok(pb && pb.key === 'شكوى مورد' && pb.steps.length > 0, '«شكوى وكيل» ليه إجراء استجابة (إجراء شكوى المورد) مش «أخرى»', pb && pb.key);
  const lbl = L.labelOf('incident_types', 'شكوى وكيل');
  ok(lbl && lbl.en === 'Agent complaint', 'النوع الجديد مترجم (Agent complaint)', lbl);

  console.log('\nالنتيجة: ' + pass + ' ✓ / ' + fail + ' ✗');
  console.log('COUNTER ok=' + pass + ' bad=' + fail);
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.log('CRASH ' + (e && e.stack || e)); console.log('COUNTER ok=' + pass + ' bad=' + (fail + 1)); process.exit(1); });
