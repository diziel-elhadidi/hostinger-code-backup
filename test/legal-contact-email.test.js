// SITE-PREVIEW-V1-REMOVED (٣١ ديسمبر ٢٠٢٦): مجلد public/site-preview-v1 اتشال بقرار main.
// المسار اتغيّر من site-preview-v1 لـsite-preview — نفس الفحوص.
'use strict';
// ============================================================================
// LEGAL-CONTACT-EMAIL-UNIFY (2026-12-22) — قرار main: info@diziel.com الأول،
// وdiziel.eg@gmail.com بعده (مش بيتشال لحد ما محمد يأكد إن info@ بيستقبل)،
// والاتنين لينكات mailto (كانوا نص ميت).
//   node test/legal-contact-email.test.js
// ============================================================================
const fs = require('node:fs');
const path = require('node:path');
const { fill } = require('../legaladdr');

let fails = 0, checks = 0;
const ok = (c, l, x) => { checks++; if (!c) { fails++; console.log('✗ ' + l + (x !== undefined ? ' — ' + String(x).slice(0, 200) : '')); } else console.log('✓ ' + l); };

const ROOT = path.join(__dirname, '..');
const rd = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');
const INFO = 'mailto:info@diziel.com', GMAIL = 'mailto:diziel.eg@gmail.com';

const PAGES = [
  'templates/legal/privacy.html',
  'templates/legal/account-deletion.html',
  'templates/legal/terms.html',
  'templates/legal/preview/site-preview/privacy/index.html',
  'templates/legal/preview/site-preview/account-deletion/index.html',
  'templates/legal/preview/site-preview/privacy/index.html',
  'templates/legal/preview/site-preview/account-deletion/index.html',
  'public/en/privacy.html',
  'public/account-deletion-en.html',
  'public/site-preview/privacy/en/index.html',
  'public/site-preview/privacy/en/index.html',
  'public/site-preview/account-deletion/en/index.html',
  'public/site-preview/account-deletion/en/index.html',
];

for (const p of PAGES) {
  if (!fs.existsSync(path.join(ROOT, p))) { ok(false, p + ': مش موجود'); continue; }
  const html = fill(rd(p), '', '');
  const iInfo = html.indexOf(INFO), iGmail = html.indexOf(GMAIL);
  ok(iInfo >= 0, p + ': فيه لينك info@diziel.com');
  if (p.indexOf('terms.html') === -1) {
    ok(iGmail >= 0, p + ': الجيميل لسه موجود');
    ok(iInfo >= 0 && iGmail >= 0 && iInfo < iGmail, p + ': info@ قبل الجيميل');
  }
  const dead = (mail) => {
    let i = -1, bad = 0;
    while ((i = html.indexOf(mail, i + 1)) >= 0) if (html.slice(Math.max(0, i - 120), i).indexOf('mailto:') === -1) bad++;
    return bad;
  };
  ok(dead('diziel.eg@gmail.com') === 0, p + ': الجيميل كله لينكات mailto');
  ok(dead('info@diziel.com') === 0, p + ': info@ كله لينكات mailto');
  ok(!html.includes('info@diziel.com</a> · <a href="mailto:info@diziel.com">'), p + ': مفيش لينك info@ مكرر');
}

console.log('\n' + (checks - fails) + '/' + checks + ' نجحوا');
process.exit(fails ? 1 : 0);
