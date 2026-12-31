'use strict';
// ============================================================================
// PROD-PERSONAL-PHONE (2026-12-22) — أمر محمد: رقمه الشخصي يتشال من أي صفحة مخدومة،
// وcompany_phone يفضل فاضي للأبد. الصفحة تطبع رقم الشركة من الإعدادات، ولما تكون فاضية
// السطر كله يختفي (مش خانة فاضية ولا فاصل معلّق) ويفضل الإيميل كوسيلة تواصل.
//   node test/prod-personal-phone.test.js
// ============================================================================
const fs = require('node:fs');
const path = require('node:path');
const { fill } = require('../legaladdr');

let fails = 0, checks = 0;
const ok = (c, l, x) => { checks++; if (!c) { fails++; console.log('✗ ' + l + (x !== undefined ? ' — ' + String(x).slice(0, 200) : '')); } else console.log('✓ ' + l); };

const ROOT = path.join(__dirname, '..');
const rd = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');
const PATTERNS = [/\+?20\s*100\s*019\s*2313/, /0020\s*100\s*019\s*2313/, /1000192313/, /0100\s*019\s*2313/];

{
  const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => e.isDirectory() ? walk(path.join(d, e.name)) : [path.join(d, e.name)]);
  const hits = [];
  for (const dir of ['public', 'templates', 'private']) {
    const p = path.join(ROOT, dir);
    if (!fs.existsSync(p)) continue;
    for (const f of walk(p)) {
      let t = ''; try { t = fs.readFileSync(f, 'utf8'); } catch (e) { continue; }
      if (PATTERNS.some((re) => re.test(t))) hits.push(path.relative(ROOT, f));
    }
  }
  ok(hits.length === 0, 'الرقم الشخصي مش موجود في public/ ولا templates/ ولا private/', hits.join(', '));
}

const TPL = [
  'templates/legal/privacy.html',
  'templates/legal/account-deletion.html',
  'templates/legal/terms.html',
  'templates/legal/preview/site-preview/privacy/index.html',
  'templates/legal/preview/site-preview/account-deletion/index.html',
  'templates/legal/preview/site-preview-v1/privacy/index.html',
  'templates/legal/preview/site-preview-v1/account-deletion/index.html',
];
for (const t of TPL) {
  if (!fs.existsSync(path.join(ROOT, t))) { ok(false, t + ': مش موجود'); continue; }
  const src = rd(t);
  const empty = fill(src, '', '');
  ok(empty.indexOf('__PHONE') === -1, t + ': برقم فاضي — مفيش placeholder');
  ok(!PATTERNS.some((re) => re.test(empty)), t + ': برقم فاضي — مفيش رقم');
  const badEl = [];
  for (const m of empty.matchAll(/<(p|dd|li|footer)\b[^>]*>([\s\S]*?)<\/\1>/g)) {
    const txt = m[2].replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
    if (/^·|·$/.test(txt) || /·\s*·/.test(txt)) badEl.push(txt.slice(0, 50));
  }
  ok(badEl.length === 0, t + ': برقم فاضي — مفيش فاصل «·» معلّق', badEl.join(' | '));
  const hasPhoneSlot = src.indexOf('__PHONE__') >= 0;
  const withPhone = fill(src, '', '+20 111 222 3333');
  if (hasPhoneSlot) {
    ok(withPhone.indexOf('111 222 3333') > 0, t + ': برقم موجود — الرقم بيظهر');
    ok(withPhone.indexOf('__PHONE') === -1, t + ': برقم موجود — مفيش placeholder');
  }
  ok(/diziel\.eg@gmail\.com|info@diziel\.com/.test(empty), t + ': الإيميل لسه موجود كوسيلة تواصل');
}

{
  const S = rd('server.js');
  ok(S.indexOf('_s.company_address, _s.company_phone') > 0, 'server.js: addrFill بيمرّر company_phone');
  ok(S.indexOf('_s2.company_address, _s2.company_phone') > 0, 'server.js: servePreview بيمرّر company_phone');
}

console.log('\n' + (checks - fails) + '/' + checks + ' نجحوا');
process.exit(fails ? 1 : 0);
