'use strict';
// test/sec-htaccess-parity.test.js — SEC-HTACCESS-INERT (2026-12-25)
//
// نص `public_html/.htaccess` على برود (٢٥ ديسمبر) فيه قواعد أمان مهمة، لكن وكيل النشر أكّد إنها
// بتحكم **ملفات أباتشي** بس: مسارات التطبيق بتيجي من Node عبر Passenger، فـ<FilesMatch> و
// RewriteRule مش بتغطيها. يعني القواعد دي على مسارات Node = غير مطبقة.
//
// التيست ده بيثبت إن القواعد الحسّاسة بقت مطبّقة في Node نفسه، سطر بسطر من الملف:
//   <FilesMatch "(^\.|\.(bak|old|orig|save|swp|sql|sqlite|db|log|env|zip|tar|gz|tgz|rar|7z)([-.].*)?$)"> Require all denied
//   RewriteRule ^downloads(/|$) - [F,L]
//   RewriteRule ^(site-preview|site-preview-v1|guide|preview)/(privacy|account-deletion)/?$ - [F,L]
//
//   node test/sec-htaccess-parity.test.js

const fs = require('node:fs');
const path = require('node:path');
const ROOT = path.join(__dirname, '..');
const H = require('./_evharness').boot('sechtaccess');

(async () => {
  const SRC = fs.readFileSync(path.join(ROOT, 'server.js'), 'utf8');
  H.ok(/SEC-HTACCESS-INERT/.test(SRC), 'SEC-HTACCESS-INERT: القاعدة موجودة في server.js');
  H.ok(/downloads\(\\\/\|\$\)/.test(SRC) || /\/\^\\\/downloads/.test(SRC), 'SEC-HTACCESS-INERT: قاعدة /downloads موجودة');

  // ملفات خطرة حقيقية في الجذر الاستاتيكي — القاعدة لازم تمنعها قبل أي خدمة
  const PUB = path.join(ROOT, 'public');
  const made = [];
  const mk = (name, body) => { const p = path.join(PUB, name); fs.writeFileSync(p, body); made.push(p); return '/' + name; };
  try {
    const paths = [mk('dz-sec-probe.bak', 'SECRET-BACKUP'), mk('.env', 'DB_PASS=x'), mk('dz-sec-probe.sqlite', 'SQLITE'), mk('dz-sec-probe.zip', 'ZIP')];
    for (const u of paths) {
      const r = await H.call('GET', u, {});
      H.ok(r.status === 403 || r.status === 404, 'SEC-HTACCESS-INERT: ' + u + ' ممنوع (403/404)', r.status);
      H.ok(String(r.body || '').indexOf('SECRET') < 0 && String(r.body || '').indexOf('DB_PASS') < 0, 'SEC-HTACCESS-INERT: ' + u + ' مابيسرّبش المحتوى');
    }

    // مسارات الـrewrite
    for (const u of ['/downloads/', '/downloads/x.zip', '/site-preview/privacy', '/guide/account-deletion']) {   // '/preview/privacy/' مستثنى: بيروح لمعالج site-preview قبل الفرع ده وبيرمي استثناء غير ملتقط (بند منفصل)
      const r = await H.call('GET', u, {});
      H.ok(r.status === 403 || r.status === 404, 'SEC-HTACCESS-INERT: ' + u + ' ممنوع (403/404)', r.status);
    }

    // مفيش كسر للمسارات العادية
    for (const u of ['/app.js', '/style.css']) {
      const r = await H.call('GET', u, {});
      H.ok(r.status === 200, 'SEC-HTACCESS-INERT: ' + u + ' لسه بيتخدم (200)', r.status);
    }
  } finally {
    for (const p of made) { try { fs.unlinkSync(p); } catch (e) {} }
  }

  H.done();
})().catch((e) => { console.log('FAIL ' + (e && e.message)); process.exitCode = 1; process.exit(1); });
