'use strict';
// needs: empty-db — التيست بيفترض قاعدة فاضية (بيانات البذر من القاعدة الحقيقية بتخليه يفشل في الران الكامل).
// ============================================================================
// TEST-ACCOUNT-ROUTE — مسار حذف الحساب من جوه التطبيق (بند ٤٧٦/حذف الحساب)
//   تشغيل: node test/accountroute.test.js
//
//   2026-12-19 (أمر main): التيست القديم كان بيضرب GET /api/account/delete ويقفل على
//   جملة تأكيد قديمة — الراوت ده اتشال والمسار الحالي:
//     POST /api/portal/account/delete  →  { ok, id, due_at }  (طلب حذف، الحساب يفضل شغال)
//   والشروط: صاحب الحساب بس (x.perms.owner) · confirm === 'حذف' · ترويسة التطبيق.
//
//   لا أي بورت TCP: بنضرب السيرفر في نفس العملية بـserver.emit('request').
// ============================================================================
const fs = require('node:fs'), os = require('node:os'), path = require('node:path'), { EventEmitter } = require('node:events');
const _OWN_DIR = !process.env.DATA_DIR;   // 2026-12-19: بنمسح بس اللي التيست عمله — لو DATA_DIR جاي من بره مايتلمسش
const DIR = process.env.DATA_DIR || require('./_drill').mk('ar-');
process.env.DATA_DIR = DIR;
// 2026-12-19 (أمر main): مفيش أطلال في الـhome — المجلد المؤقت بيتشال على أي مسار خروج (sync، جوه 'exit').
process.on('exit', () => { if (_OWN_DIR) { try { fs.rmSync(DIR, { recursive: true, force: true }); } catch (e) { } } });
process.env.ADMIN_PASSWORD = 'Ar!pass1234';
process.env.FEATURE_2FA = '0';
process.env.DIZIEL_BREAKGLASS = '1';
process.env.NODE_ENV = 'test';

// حارس /tmp في db.js بيرفض المجلد المؤقت على الاستضافة — skip واضح، الـCI بيشغّله.
{ const { tmpRefusedByGuard } = require('../ops/tmpguard');
  if (tmpRefusedByGuard(DIR, __dirname)) { try { fs.rmSync(DIR, { recursive: true, force: true }); } catch (e) {} console.log('SKIP: حارس /tmp رفض مجلد مؤقت — شغّل من الـCI (TMPDIR=$RUNNER_TEMP)'); process.exit(0); } }

const D = require('../db');
const T = { pass: 0, fail: [] };
const ok = (name, cond, extra) => { if (cond) { T.pass++; console.log('✓ ' + name); } else { T.fail.push(name + (extra !== undefined ? ' :: ' + extra : '')); console.log('✗ ' + name + (extra !== undefined ? ' :: ' + extra : '')); } };

const hasTable = (t) => !!D.db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name=?").get(t);
const cols = (t) => { try { return new Set(D.db.prepare(`PRAGMA table_info("${t}")`).all().map(r => r.name)); } catch (e) { return new Set(); } };
function ins(t, o) {
  const have = cols(t); const k = Object.keys(o).filter(x => have.has(x));
  if (!k.length || !have.size) return null;
  return D.db.prepare(`INSERT INTO "${t}" (${k.map(x => `"${x}"`).join(',')}) VALUES (${k.map(() => '?').join(',')})`).run(...k.map(x => o[x])).lastInsertRowid;
}
function user(name, role, party, opts) {
  const h = D.hashPw('pw-' + name);
  const id = ins('users', Object.assign({ username: name, name: name, role, salt: h.salt, hash: h.hash, active: 1, must_change: 0, email: name + '@example.com', phone: '0100' + name.length, party: party || null }, opts || {}));
  // ٢٢ ديسمبر ٢٠٢٦: بوابة الموافقة القانونية (server.js:2449) بترفض أي مسار لحساب عليه نصوص
  // مطلوبة وماوافقش عليها — بيرجع ٤٠٣ «لازم توافق على النصوص القانونية الأول» قبل أي منطق حذف.
  // الحارس سليم ومقصود؛ الناقص إن حساب الاختبار ماكانش بيسجّل موافقته زي المستخدم الحقيقي عند أول دخول.
  // بنسجّل الموافقة بنفس مسار المنتج (legal.record) — مفيش استثناء في الحارس ولا تعديل كود.
  try {
    const LS = require('../legal'); const uu = { id, username: name, role, party: party || null };
    LS.record(uu, LS.requiredFor(LS.audienceOfUser(uu)), null, 'test');
  } catch (e) { console.log('WARN accountroute: تسجيل الموافقة القانونية فشل — ' + (e && e.message)); }
  return id;
}
function sess(uid) { const tok = 'tok-' + uid + '-' + Math.random().toString(36).slice(2); ins('sessions', { token: tok, user_id: uid, expires: Date.now() + 86400000 }); return tok; }

const { server } = require('../server');

function call(method, url, opt) {
  opt = opt || {};
  return new Promise((resolve) => {
    const req = new EventEmitter();
    req.method = method; req.url = url;
    req.headers = Object.assign({ 'content-type': 'application/json', 'x-requested-with': opt.noAppHeader ? '' : 'app' }, opt.headers || {});
    if (opt.cookie) req.headers.cookie = opt.cookie;
    req.socket = { remoteAddress: opt.ip || '9.9.9.9' };
    req.destroy = () => { };
    let done = false;
    const finish = (v) => { if (!done) { done = true; resolve(v); } };
    const res = {
      status: 0, headers: {}, body: '',
      setHeader(k, v) { this.headers[k] = v; },
      getHeader(k) { return this.headers[k]; },
      writeHead(s, h) { this.status = s; if (h) Object.assign(this.headers, h); },
      end(b) { this.body = String(b || ''); let j = null; try { j = JSON.parse(this.body); } catch (e) { } finish({ status: this.status, headers: this.headers, json: j, body: this.body }); }
    };
    server.emit('request', req, res);
    setTimeout(() => {
      if (opt.body !== undefined) req.emit('data', Buffer.from(JSON.stringify(opt.body)));
      req.emit('end');
    }, 25);
    setTimeout(() => finish({ status: 0, headers: {}, json: null, body: '', timeout: true }), 4000);
  });
}
const EXT = ['portal', 'driver', 'agent', 'applicant'];
const login = (tok, role) => (EXT.includes(role) ? 'csid=' : 'sid=') + tok;

// ---------- البيانات ----------
const OWN = 'CD-AR-10', MEMBER = 'CD-AR-11', BUSY = 'CD-AR-12';
ins('parties', { code: OWN, name: 'صاحب الحساب', type: 'عميل مباشر', status: 'نشط', approval: 'معتمد', phone: '01000000011', is_test: 0 });
ins('parties', { code: MEMBER, name: 'عضو مؤسسة', type: 'عميل مباشر', status: 'نشط', approval: 'معتمد', phone: '01000000012', is_test: 0 });
ins('parties', { code: BUSY, name: 'عليه حادثة', type: 'عميل مباشر', status: 'نشط', approval: 'معتمد', phone: '01000000013', is_test: 0 });
ins('incidents', { code: 'IN-AR-10', party: BUSY, details: 'حادثة مفتوحة', status: 'مفتوح' });

const uOwn = user('u-own', 'portal', OWN, { perms: JSON.stringify({ owner: true }) });
const uMember = user('u-member', 'portal', MEMBER, { perms: JSON.stringify({ member: true, owner: false }) });
const uBusy = user('u-busy2', 'portal', BUSY, { perms: JSON.stringify({ owner: true }) });
const tOwn = sess(uOwn), tMember = sess(uMember), tBusy = sess(uBusy);

const reqRows = (uid) => { try { return D.db.prepare('SELECT * FROM account_delete_requests WHERE user_id=?').all(uid); } catch (e) { return []; } };

(async () => {
  // ١) صاحب الحساب + الكلمة الصح → ٢٠٠ وطلب مسجل
  const good = await call('POST', '/api/portal/account/delete', { cookie: login(tOwn, 'portal'), body: { confirm: 'حذف' } });
  ok('POST /api/portal/account/delete لصاحب الحساب: ٢٠٠', good.status === 200, good.status);
  ok('الرد فيه id و due_at', !!(good.json && good.json.ok && good.json.id && good.json.due_at), good.json && JSON.stringify(good.json).slice(0, 120));
  ok('الطلب اتسجل في الطابور', reqRows(uOwn).length === 1, reqRows(uOwn).length);
  const acc = D.db.prepare('SELECT active FROM users WHERE id=?').get(uOwn);
  ok('الحساب لسه شغال بعد الطلب (٣٠ يوم)', acc && acc.active === 1, acc && acc.active);

  // ٢) عضو مؤسسة مش صاحب → ٤٠٣ (سلوك مقصود — لازم يتثبت)
  const notOwner = await call('POST', '/api/portal/account/delete', { cookie: login(tMember, 'portal'), body: { confirm: 'حذف' } });
  ok('عضو مش صاحب الحساب: ٤٠٣', notOwner.status === 403, notOwner.status);
  ok('الرسالة بتقول لصاحب الحساب بس', !!(notOwner.json && /صاحب الحساب/.test(String(notOwner.json.error || ''))), notOwner.json && notOwner.json.error);
  ok('مفيش طلب اتسجل لعضو المؤسسة', reqRows(uMember).length === 0, reqRows(uMember).length);

  // ٣) من غير جلسة → ٤٠١
  const anon = await call('POST', '/api/portal/account/delete', { body: { confirm: 'حذف' } });
  ok('من غير جلسة: ٤٠١', anon.status === 401, anon.status);

  // ٤) من غير ترويسة التطبيق → ٤٠٣ (حارس CSRF العام)
  const noHdr = await call('POST', '/api/portal/account/delete', { cookie: login(tMember, 'portal'), noAppHeader: true, body: { confirm: 'حذف' } });
  ok('من غير ترويسة التطبيق: ٤٠٣', noHdr.status === 403, noHdr.status);

  // ٥) كلمة التأكيد غلط → ٤٠٠، والرسالة بتقول الكلمة الصح
  const bad = await call('POST', '/api/portal/account/delete', { cookie: login(tBusy, 'portal'), body: { confirm: 'أوافق على حذف حسابي نهائياً ومفيش رجوع' } });
  ok('كلمة تأكيد قديمة/غلط: ٤٠٠', bad.status === 400, bad.status);
  ok('الرسالة بتطلب كلمة «حذف»', !!(bad.json && String(bad.json.error || '').includes('حذف')), bad.json && bad.json.error);

  // ٦) حساب عليه موانع (حادثة مفتوحة) → ٤٠٩ blocked، ومفيش طلب
  // (قرار main 2026-12-19: ٥٠٣ للخدمة اللي مش قادرة تتحقق · ٤٠٩ لحالة الحساب اللي بتمنع العمل)
  const blocked = await call('POST', '/api/portal/account/delete', { cookie: login(tBusy, 'portal'), body: { confirm: 'حذف' } });
  ok('حساب عليه حادثة مفتوحة: ٤٠٩', blocked.status === 409, blocked.status);
  ok('الرد بيقول blocked', !!(blocked.json && blocked.json.blocked === true), blocked.json && JSON.stringify(blocked.json).slice(0, 120));
  ok('مفيش طلب اتسجل للحساب الممنوع', reqRows(uBusy).length === 0, reqRows(uBusy).length);

  try { fs.rmSync(DIR, { recursive: true, force: true }); } catch (e) { }
  if (T.fail.length) { console.log('\nFAIL ' + T.fail.length + '\n' + T.fail.map((f) => '  ✗ ' + f).join('\n')); process.exit(1); }
  console.log('\nOK — حذف الحساب من التطبيق: ' + T.pass + ' فحص ناجح');
  process.exit(0);
})();
