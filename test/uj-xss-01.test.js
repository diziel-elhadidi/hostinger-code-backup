'use strict';
// UJ-XSS-01 — مسح innerHTML في public/app.js: كل حالة إما تفريغ، أو بتنضيف، أو SVG ثابت ومعاه سبب مكتوب.
const { execFileSync } = require('node:child_process');
const fs = require('node:fs'), path = require('node:path');
let pass = 0, fail = 0;
const t = (l, f) => { try { f(); console.log('✓ ' + l); pass++; } catch (e) { console.log('✗ ' + l + ' — ' + e.message); fail++; } };
const ok = (c, m) => { if (!c) throw new Error(m || 'شرط مش متحقق'); };
const ROOT = path.join(__dirname, '..');
const app = fs.readFileSync(path.join(ROOT, 'public', 'app.js'), 'utf8');

t('قاعدة lint بتمنع innerHTML من غير تنظيف أو سبب', () => {
  let out = '', code = 0;
  try { out = execFileSync(process.execPath, [path.join(ROOT, 'scripts', 'lint-innerhtml.js')], { encoding: 'utf8' }); } catch (e) { code = e.status; out = String(e.stdout || ''); }
  ok(code === 0, 'الـlint فشل:\n' + out);
  ok(/lint-innerhtml: \d+ حالة · 0 مخالفة/.test(out), 'الملخص غلط: ' + out.trim().split('\n').pop());
});

t('dzSafeHtml موجود وبيشيل script و on*', () => {
  ok(/function dzSafeHtml\(/.test(app), 'المساعد مش موجود');
  ok(/n\.startsWith\('on'\)/.test(app), 'مش بيشيل معالجات الأحداث');
  ok(/javascript:/i.test(app), 'مش بيرفض javascript:');
});

t('dzSafeHtml بيمنع data: و iframe و object (مش بس script)', () => {
  ok(/javascript\|data\|vbscript\|blob/.test(app), 'السكيمات الخطرة مش متغطية');
  ok(/srcdoc/.test(app), 'srcdoc مش متغطي');
  const ALLOW = (app.match(/function dzSafeHtml\(markup, allowTags\)[\s\S]{0,400}/) || [''])[0];
  ok(ALLOW.indexOf("'iframe'") === -1 && ALLOW.indexOf("'object'") === -1 && ALLOW.indexOf("'embed'") === -1, 'iframe/object/embed في القايمة البيضاء');
});

t('QR — بقى رسم محلي من otpauth_uri (مفيش حقن خالص)', () => {
  // UJ-QR-LOCAL: vaultgate بقى بيرجّع otpauth_uri بدل SVG، والشاشة بترسمه على canvas.
  ok(!/r\.body\.qr/.test(app), 'لسه بيقرا r.body.qr');
  ok(/dzQR\.draw\(qrBox, r\.body\.otpauth_uri/.test(app), 'مش بيرسم من otpauth_uri');
});

t('مستندات الماركداون بتتنضف قبل الحقن', () => {
  ok(/box\.innerHTML = dzSafeHtml\(mdToHtml\(/.test(app), 'حقن المستندات لسه خام');
});

t('كل حالة SVG ثابتة معاها سبب مكتوب', () => {
  const lines = app.split('\n');
  let missing = 0;
  lines.forEach((l, i) => {
    if (!/\.innerHTML\s*=/.test(l)) return;
    if (/^\s*(''|""|``)/.test(l.slice(l.indexOf('=') + 1))) return;
    if (/dzSafeHtml\(|mdEsc\(|\besc\(/.test(l)) return;
    if (!/SAFE:/.test(l) && !(i > 0 && /SAFE:/.test(lines[i - 1]))) missing++;
  });
  ok(missing === 0, missing + ' حالة من غير سبب');
});
console.log('\nuj-xss-01: ' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
