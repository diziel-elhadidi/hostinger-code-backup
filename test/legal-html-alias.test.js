'use strict';
// ============================================================================
// LEGAL-HTML-ALIAS — /terms.html بيرجع صفحة الشروط للزائر، مش 401.
//   محمد ٢ يناير ٢٠٢٧: لينك الشروط القديم (/terms.html) كان بياخد «سجّل الدخول الأول».
//   السبب: بوابة /.html في server.js بترفض أي صفحة مش في PUB_HTML، و/terms.html كانت ناقصة
//   من القايمة بينما /privacy.html و/account-deletion.html موجودين. والملف نفسه بيتخدم صح
//   من templates/legal عبر فرع LEGAL-SINGLE-SOURCE — يعني الملف مش ناقص، البوابة كانت بتقف قبله.
//   وpublic/app.js:19478 بيعمل location.replace('/terms.html') لأي تنقل للشروط جوه الموقع.
//   التشغيل: node test/legal-html-alias.test.js
// ============================================================================
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { EventEmitter } = require('node:events');
const ROOT = path.join(__dirname, '..');

let pass = 0; const fails = [];
const ok = (c, l, extra) => { if (c) { pass++; console.log('✓ ' + l); } else { fails.push(l); console.log('✗ ' + l + (extra !== undefined ? ' :: ' + extra : '')); } };

// ---------- ١) ثابت: /terms.html في قايمة الصفحات العامة ----------
const src = fs.readFileSync(path.join(ROOT, 'server.js'), 'utf8');
const pubLine = (src.match(/const PUB_HTML = new Set\(\[([\s\S]*?)\]\);/) || [])[1] || '';
ok(pubLine.length > 0, 'لقيت قايمة PUB_HTML في server.js');
ok(pubLine.includes("'/terms.html'"), 'PUB_HTML فيها /terms.html');
ok(pubLine.includes("'/privacy.html'"), 'PUB_HTML فيها /privacy.html (متشالتش في الإصلاح)');

// ---------- ٢) سلوكي: السيرفر نفسه ----------
const DIR = process.env.DATA_DIR || require('./_drill').mk('lg-');
process.env.DATA_DIR = DIR;
process.env.ADMIN_PASSWORD = 'Lg!pass1234';
process.env.FEATURE_2FA = '0';
process.env.DIZIEL_BREAKGLASS = '1';
process.env.NODE_ENV = 'test';
process.on('exit', () => { try { fs.rmSync(DIR, { recursive: true, force: true }); } catch (e) { } });
{ const { tmpRefusedByGuard } = require('../ops/tmpguard');
  if (tmpRefusedByGuard(DIR, __dirname)) { try { fs.rmSync(DIR, { recursive: true, force: true }); } catch (e) {} console.log('SKIP: حارس /tmp رفض مجلد مؤقت — شغّل من الـCI (TMPDIR=$RUNNER_TEMP)'); process.exit(0); } }

const { server } = require('../server');
function call(url) {
  return new Promise((resolve) => {
    const req = new EventEmitter();
    req.method = 'GET'; req.url = url;
    req.headers = { accept: 'text/html' };
    req.socket = { remoteAddress: '9.9.9.9' };
    req.destroy = () => { };
    let done = false;
    const finish = (v) => { if (!done) { done = true; resolve(v); } };
    const res = {
      status: 0, headers: {}, body: '',
      setHeader(k, v) { this.headers[k] = v; }, getHeader(k) { return this.headers[k]; },
      writeHead(s, h) { this.status = s; if (h) Object.assign(this.headers, h); },
      end(b) { this.body = String(b || ''); finish({ status: this.status, headers: this.headers, body: this.body }); }
    };
    server.emit('request', req, res);
    setTimeout(() => finish({ status: 0, headers: {}, body: '', timeout: true }), 6000);
  });
}

(async () => {
  const t = await call('/terms.html');
  ok(t.status === 200, '/terms.html للزائر = 200', t.status);
  ok(!/سجّل الدخول الأول|Please sign in first/.test(t.body), '/terms.html مش صفحة دخول');
  ok(t.body.length > 2000, '/terms.html بيرجّع نص الشروط الحقيقي مش صفحة فاضية', t.body.length);
  ok(/<html/i.test(t.body), '/terms.html HTML فعلي');

  const p = await call('/privacy.html');
  ok(p.status === 200, '/privacy.html للزائر = 200 (مفيش كسر)', p.status);

  const tn = await call('/terms');
  ok(tn.status === 200, '/terms للزائر = 200 (مفيش كسر)', tn.status);

  // بوابة الحماية لسه شغالة على صفحات الستاف
  const priv = await call('/dash.html');
  ok(priv.status === 401, 'صفحة ستاف (/dash.html) لسه بترفض الزائر بـ401', priv.status);

  console.log('\n' + (fails.length ? '✗ فشل ' + fails.length + ' من ' + (pass + fails.length) : '✓ نجح ' + pass + ' فحص'));
  process.exit(fails.length ? 1 : 0);
})();
