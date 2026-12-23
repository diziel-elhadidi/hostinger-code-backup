#!/usr/bin/env node
'use strict';
// ============================================================================
// UJ-LEGAL-AUTOCHECK (2026-12-22): فحص آلي لصفحات الشروط والخصوصية وحذف الحساب.
// بيحوّل الجزء اللي بيتكرر من المراجعة القانونية لكود.
//
//   node scripts/check-legal-pages.js https://diziel.app
//   node scripts/check-legal-pages.js https://diziel.com --paths /terms,/privacy,/terms/en/,/privacy/en/
//   node scripts/check-legal-pages.js --local          # ملفات الريبو نفسها (من غير شبكة)
//
// قواعد الفشل (FAIL):
//   - الصفحة مش 200
//   - فيها «جاري التجهيز للنشر» أو أي «تحت الإنشاء»
//   - فيها placeholder زي __ADDR__ (أي __...__)
//   - مفيش تاريخ آخر تحديث/إصدار سنة ٢٠٢٦
//   - مفيش طريقة تواصل (إيميل/واتساب/تليفون)
// قواعد تحذير (WARN — بتتطبع ومش بتوقف النشر):
//   - اسم الشركة القانوني مش ظاهر
//   - مفيش بند/رابط حذف الحساب
// ============================================================================
const fs = require('node:fs');
const path = require('node:path');

const DEFAULTS = ['/terms', '/privacy', '/terms/ar', '/privacy/ar'];
const LOCAL_FILES = {
  '/terms': 'templates/legal/terms.html',
  '/privacy': 'templates/legal/privacy.html',
  '/terms/ar': 'templates/legal/terms.html',
  '/privacy/ar': 'templates/legal/privacy.html',
  '/account-deletion': 'templates/legal/account-deletion.html',
  '/account-deletion-en': 'public/account-deletion-en.html',
  '/en/privacy': 'public/en/privacy.html',
};

const NAME_AR = 'الشبكة العنكبوتية للنقل البري';
const NAME_EN = /Spider Network|Spider\s+Network/i;

function check(html) {
  const fail = [], warn = [];
  const t = String(html || '');
  if (/جاري التجهيز|تحت الإنشاء|under construction|coming soon/i.test(t)) fail.push('الصفحة بتقول «جاري التجهيز للنشر»');
  const ph = t.match(/__[A-Z][A-Z0-9_]*__/g);
  if (ph) fail.push('placeholder في الصفحة: ' + Array.from(new Set(ph)).join(' · '));
  const arDate = /(آخر تحديث|الإصدار)\s*[:：]?[^<]{0,40}٢٠٢٦/.test(t);
  const enDate = /(Last updated|Version)\s*[:：]?[^<]{0,40}2026/i.test(t);
  if (!arDate && !enDate) fail.push('مفيش تاريخ آخر تحديث/إصدار لسنة ٢٠٢٦');
  const contact = /mailto:|[\w.+-]+@diziel\.(app|com)|wa\.me\/|tel:\+|واتساب|تليفون|phone/i.test(t);
  if (!contact) fail.push('مفيش طريقة تواصل (إيميل/واتساب/تليفون)');
  if (t.indexOf(NAME_AR) === -1 && !NAME_EN.test(t)) fail.push('اسم الشركة القانوني مش ظاهر');
  const del = /حذف الحساب|حذف بيانات|حذف البيانات|account-deletion|\bdelet(e|ion)/i.test(t);
  if (!del) fail.push('مفيش بند أو رابط حذف الحساب');
  return { fail, warn };
}

async function getPage(base, p) {
  const url = base.replace(/\/+$/, '') + p;
  try {
    const r = await fetch(url, { redirect: 'follow', headers: { 'user-agent': 'diziel-legal-check/1.0' } });
    const body = await r.text();
    return { url, status: r.status, finalUrl: r.url, body };
  } catch (e) { return { url, status: 0, finalUrl: url, body: '', error: e && e.message }; }
}

function getLocal(p) {
  const rel = LOCAL_FILES[p] || LOCAL_FILES['/terms'];
  const fp = path.join(__dirname, '..', rel);
  // القوالب فيها __ADDR__ وبتتستبدل وقت التقديم (legaladdr). الفحص المحلي بيشغّل نفس الاستبدال
  // بأسوأ حالة (مفيش عنوان في الإعدادات) — يعني أي placeholder بيتبقى = هيظهر للزوار.
  // ٢٣ ديسمبر ٢٠٢٦: نفس خط التقديم في server.js — العنوان (legaladdr) ثم نسبة عمولة الوكيل (legalpct).
  try { const _h = require('../legaladdr').fill(fs.readFileSync(fp, 'utf8'), ''); return { url: rel, status: 200, finalUrl: rel, body: require('../legalpct').fill(_h, null) }; }
  catch (e) { return { url: rel, status: 0, finalUrl: rel, body: '', error: 'ملف مش موجود: ' + rel }; }
}

async function main() {
  const argv = process.argv.slice(2);
  const local = argv.includes('--local');
  const pi = argv.indexOf('--paths');
  const paths = pi >= 0 && argv[pi + 1] ? argv[pi + 1].split(',').map((s) => s.trim()).filter(Boolean) : DEFAULTS;
  const base = argv.find((a) => /^https?:\/\//.test(a)) || '';

  let bad = 0, warned = 0;
  console.log('فحص الصفحات القانونية — ' + (local ? 'ملفات الريبو' : base));
  console.log('—'.repeat(64));
  for (const p of paths) {
    const r = local ? getLocal(p) : (base ? await getPage(base, p) : null);
    if (!r) { console.log('✗ ' + p + ' — محتاج دومين (مثال: node scripts/check-legal-pages.js https://diziel.app)'); bad++; continue; }
    const { fail, warn } = check(r.body);
    if (r.status !== 200) fail.unshift('HTTP ' + r.status + (r.error ? ' (' + r.error + ')' : ''));
    if (r.finalUrl && r.finalUrl !== r.url && !local) fail.push('اتحوّلت لـ ' + r.finalUrl);
    const verdict = fail.length ? 'FAIL' : 'OK';
    if (fail.length) bad++; else if (warn.length) warned++;
    console.log((fail.length ? '✗ ' : (warn.length ? '!' : '✓')) + ' ' + p + ' — ' + verdict + (r.status !== 200 ? ' · HTTP ' + r.status : ''));
    fail.forEach((x) => console.log('    FAIL: ' + x));
    warn.forEach((x) => console.log('    WARN: ' + x));
  }
  console.log('—'.repeat(64));
  console.log('النتيجة: ' + (paths.length - bad) + '/' + paths.length + ' صفحة سليمة · ' + bad + ' فاشلة · ' + warned + ' بتحذير');
  process.exit(bad ? 1 : 0);
}

if (require.main === module) main();
module.exports = { check };
