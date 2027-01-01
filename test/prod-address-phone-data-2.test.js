'use strict';
// ============================================================================
// PROD-ADDRESS-PHONE-DATA-2 — بيانات التواصل في الصفحات المولّدة
//   node test/prod-address-phone-data-2.test.js
// العيوب اللي بيقفلها:
//   ١) <a href="tel:إيميل"> — لينك تليفون جوّه قيمة مش رقم.
//   ٢) تليفون أرضي قديم (+20233367605) مخزّن في الفوتر وJSON-LD وإعداد company_phone فاضي.
//   ٣) زرار «واتساب» كان href بتاعه tel: على نفس الرقم القديم.
//   ٤) الإيميل الشخصي diziel.eg@gmail.com كوسيلة تواصل عامة (قرار محمد ٢٢ ديسمبر: info@diziel.com).
// ============================================================================
const fs = require('node:fs');
const path = require('node:path');
const ROOT = path.join(__dirname, '..');
let pass = 0, fail = 0;
const t = (l, f) => { try { f(); console.log('✓ ' + l); pass++; } catch (e) { console.log('✗ ' + l + ' — ' + e.message); fail++; } };
const ok = (c, m) => { if (!c) throw new Error(m); };

function walk(dir, out) {
  for (const f of fs.readdirSync(dir)) {
    const p = path.join(dir, f);
    let st; try { st = fs.lstatSync(p); } catch (e) { continue; }          // لينك مكسور
    if (st.isSymbolicLink()) { try { st = fs.statSync(p); } catch (e) { continue; } }
    if (st.isDirectory()) walk(p, out); else if (/\.(html?|js)$/.test(f)) out.push(p);
  }
  return out;
}
// public/site-preview* مستثنى من sparse-checkout بتاع الريبو (باندلات مولّدة)، فمش جزء من نسخة العمل.
// لو اتولّد تاني لازم يتولّد من نفس المصدر اللي فيه الإيميل الصح.
const files = [...walk(path.join(ROOT, 'public'), []), ...walk(path.join(ROOT, 'templates'), [])]
  .filter((p) => !/\/site-preview(-v1)?\//.test(p));
const rel = (p) => path.relative(ROOT, p).split(path.sep).join('/');
const LEGAL = /(^templates\/legal\/|^public\/en\/privacy\.html$|^public\/account-deletion-en\.html$|site-preview.*\/(privacy|account-deletion)\/en\/index\.html$)/;
const OLD = '33367605';

t('مفيش tel: بقيمة مش رقم في أي صفحة', () => {
  const bad = [];
  for (const p of files) {
    if (!/\.html?$/.test(p)) continue;
    const s = fs.readFileSync(p, 'utf8');
    for (const m of s.matchAll(/href="tel:([^"]*)"/g)) if (/[A-Za-z@]/.test(m[1])) bad.push(rel(p) + ' → ' + m[1]);
  }
  ok(bad.length === 0, bad.slice(0, 6).join(' · '));
});

t('الرقم الأرضي القديم مش مخزّن في أي صفحة أو JSON-LD', () => {
  const bad = files.filter((p) => fs.readFileSync(p, 'utf8').includes(OLD)).map(rel);
  ok(bad.length === 0, bad.slice(0, 6).join(' · '));
});

t('زرار «واتساب» بيفتح واتساب (مش تليفون ولا إيميل)', () => {
  const bad = [];
  for (const p of files) {
    if (!/\.html?$/.test(p)) continue;
    const s = fs.readFileSync(p, 'utf8');
    for (const m of s.matchAll(/<a href="((?:tel|mailto):[^"]*)">[^<]*<svg[^>]*>[\s\S]{0,900}?<span>واتساب<\/span>/g)) bad.push(rel(p) + ' → ' + m[1]);
  }
  ok(bad.length === 0, bad.slice(0, 6).join(' · '));
});

t('الإيميل الشخصي مش وسيلة تواصل عامة (ما عدا security.txt والصفحات القانونية)', () => {
  const bad = files.filter((p) => !LEGAL.test(rel(p)) && fs.readFileSync(p, 'utf8').includes('diziel.eg@gmail.com')).map(rel);
  ok(bad.length === 0, bad.slice(0, 8).join(' · '));
});

t('security.txt سايب قناة الأمان زي ما هي', () => {
  const s = fs.readFileSync(path.join(ROOT, 'public/.well-known/security.txt'), 'utf8');
  ok(s.includes('diziel.eg@gmail.com'), 'security.txt اتغيّر — القناة الأمنية لازم تفضل');
});

t('تيمبليت السوشيال مش فيه رقم وهمي', () => {
  const s = fs.readFileSync(path.join(ROOT, 'public/social.js'), 'utf8');
  ok(!s.includes('201000000000'), 'لسه فيه wa.me/201000000000');
});

console.log('\nprod-address-phone-data-2: ' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
