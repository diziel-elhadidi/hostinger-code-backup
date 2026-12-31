'use strict';
// ============================================================================
// LEGAL-PARITY-GUARD (2026-12-31)
//
// العربي هو المصدر. الإنجليزي لازم يكون ترجمة كاملة لنفس الأقسام، بنفس رقم
// الإصدار ونفس التاريخ. الحارس ده بيفشل لو:
//   - عدد الأقسام مختلف بين العربي والإنجليزي
//   - قسم في العربي مالوش مقابل في legal/section-map.json
//   - عنوان إنجليزي مش مطابق للخريطة
//   - رقم الإصدار أو التاريخ مختلف بين اللغتين، أو مختلف عن config/site-facts.json
//   - نفس المستند بيتخدم على أكتر من مسار بمحتوى مختلف
//
//   PF_BASE=https://diziel.com node test/legal-parity.test.js
// ============================================================================

const path = require('node:path');
const ROOT = path.join(__dirname, '..');
const F = require(path.join(ROOT, 'config', 'site-facts.json'));
const MAP = require(path.join(ROOT, 'legal', 'section-map.json'));
const BASE = process.env.PF_BASE || 'http://127.0.0.1:3000';

const DOCS = [
  { key: 'terms',            ar: F.legal_docs.paths.terms_ar,            en: F.legal_docs.paths.terms_en,            dup: '/en/terms/' },
  { key: 'privacy',          ar: F.legal_docs.paths.privacy_ar,          en: F.legal_docs.paths.privacy_en,          dup: '/en/privacy/' },
  { key: 'account_deletion', ar: F.legal_docs.paths.account_deletion_ar, en: F.legal_docs.paths.account_deletion_en, dup: null }
];

const fails = [];
const note = (m) => fails.push(m);

async function get(u) {
  const r = await fetch(BASE + u, { redirect: 'follow' });
  return { status: r.status, text: await r.text(), final: r.url };
}

const stripTags = (s) => s.replace(/<[^>]+>/g, ' ').replace(/&[a-z#0-9]+;/gi, ' ').replace(/\s+/g, ' ').trim();
const norm = (s) => stripTags(s).toLowerCase()
  .replace(/^[\s]*[٠-٩0-9]+[.)\s]*/, '')   // رقم القسم
  .replace(/[أإآ]/g, 'ا').replace(/ى/g, 'ي').replace(/ة/g, 'ه')
  .replace(/[^\w\u0600-\u06FF ]/g, '').replace(/\s+/g, ' ').trim();

function headings(html) {
  // الأقسام المرقّمة بس — عناوين زي «باختصار» و«محتويات الصفحة» مش أقسام
  return [...html.matchAll(/<h2[^>]*>([\s\S]*?)<\/h2>/gi)]
    .map((m) => m[1])
    .filter((h) => /^\s*(?:<[^>]+>\s*)*[٠-٩0-9]+\s*[.)]?/.test(h));
}

function stamp(text) {
  const v = text.match(/(?:الإصدار|Version)\s*([٠-٩0-9]+)/i);
  const d = text.match(/(\d{1,2})\s+(January|February|March|April|May|June|July|August|September|October|November|December)\s+(\d{4})/i);
  return { version: v ? v[1] : null, date: d ? `${d[3]}-${d[2]}-${d[1]}` : null };
}

(async () => {
  for (const doc of DOCS) {
    const map = MAP[doc.key];
    const ar = await get(doc.ar);
    const en = await get(doc.en);

    if (ar.status !== 200) { note(`${doc.key}: العربي مش 200 (${doc.ar})`); continue; }
    if (en.status !== 200) { note(`${doc.key}: الإنجليزي مش 200 (${doc.en})`); continue; }

    const arH = headings(ar.text), enH = headings(en.text);
    const expected = map ? map.map.length : null;

    if (expected && arH.length !== expected) note(`${doc.key}: العربي فيه ${arH.length} قسم والخريطة بتقول ${expected}`);

    // كل قسم عربي لازم يكون في الخريطة
    if (map) {
      for (const h of arH) {
        const n = norm(h);
        if (!map.map.some((m) => norm(m.ar) === n)) note(`${doc.key}: قسم عربي مش في الخريطة → «${stripTags(h).slice(0, 40)}»`);
      }
    }

    // العدد لازم يتساوى
    if (arH.length !== enH.length) {
      note(`${doc.key}: عدد الأقسام مختلف — عربي ${arH.length} / إنجليزي ${enH.length}`);
    }

    // العناوين الإنجليزية لازم تطابق الخريطة
    if (map && arH.length === enH.length) {
      enH.forEach((h, i) => {
        const want = map.map[i] && map.map[i].en;
        if (want && norm(h) !== norm(want)) note(`${doc.key}: القسم ${i + 1} إنجليزي «${stripTags(h).slice(0, 40)}» مش «${want}»`);
      });
    }

    // الإصدار والتاريخ
    const cfg = F.legal_docs[doc.key] || {};
    const sAr = stamp(stripTags(ar.text)), sEn = stamp(stripTags(en.text));
    if (sAr.version && sEn.version && sAr.version !== sEn.version) note(`${doc.key}: الإصدار مختلف — عربي ${sAr.version} / إنجليزي ${sEn.version}`);
    if (sAr.date && sEn.date && sAr.date !== sEn.date) note(`${doc.key}: التاريخ مختلف — عربي ${sAr.date} / إنجليزي ${sEn.date}`);
    if (cfg.version != null) {
      for (const [lang, s] of [['عربي', sAr], ['إنجليزي', sEn]]) {
        if (s.version && Number(s.version) !== Number(cfg.version)) note(`${doc.key}: ${lang} إصدار ${s.version} والملف بيقول ${cfg.version}`);
      }
    }

    // مسار مكرر بمحتوى مختلف
    if (doc.dup) {
      const d = await get(doc.dup);
      if (d.status === 200 && d.final.replace(/\/$/, '') === (BASE + doc.dup).replace(/\/$/, '')) {
        if (d.text.length !== en.text.length) note(`${doc.key}: ${doc.dup} نسخة تانية بمحتوى مختلف عن ${doc.en} — لازم يتحول 301`);
      }
    }
  }

  console.log('\n════ حارس تطابق المستندات القانونية ════');
  console.log('المصدر: ' + BASE + ' · اللغة المصدر: ' + MAP._meta.source_language + '\n');
  if (!fails.length) { console.log('✓ العربي والإنجليزي متطابقين قسم بقسم\n'); return; }
  console.log('✗ ' + fails.length + ' مخالفة:\n');
  for (const f of fails) console.log('  • ' + f);
  console.log('');
  process.exit(1);
})();
