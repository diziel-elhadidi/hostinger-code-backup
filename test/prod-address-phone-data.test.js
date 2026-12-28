'use strict';
// ============================================================================
// PROD-ADDRESS-PHONE-DATA (2026-12-22) — أمر محمد: العنوان القديم ممنوع في أي صفحة،
// والقيمة الرسمية في الإعدادات «مصر»، وcompany_phone يفضل فاضي للأبد.
//   ١) مفيش أثر للعنوان القديم في public/ ولا templates/.
//   ٢) كل قالب قانوني بعنوان فاضي: مفيش عنوان ومفيش فاصل معلّق «·» ولا مسافتين.
//   ٣) نفس القوالب بعنوان «مصر»: العنوان ظاهر والفاصل في مكانه.
//   ٤) مستندات الطباعة (docsen) مابتطبعش فاصل في الأول لما العنوان فاضي.
//   node test/prod-address-phone-data.test.js
// ============================================================================
const fs = require('node:fs');
const path = require('node:path');
const { fill } = require('../legaladdr');

let fails = 0, checks = 0;
const ok = (c, l, x) => { checks++; if (!c) { fails++; console.log('✗ ' + l + (x !== undefined ? ' — ' + String(x).slice(0, 220) : '')); } else console.log('✓ ' + l); };

const ROOT = path.join(__dirname, '..');
const rd = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');
// ٢٨ ديسمبر ٢٠٢٦ (قرار محمد — العنوان «مصر»): العنوان القديم بقى بأربع صور.
// قبل كده كان النص العربي بس، فالصفحات الإنجليزية كانت بتعدّي وهي شايلة العنوان.
const OLD = ['جامعة الدول', 'المهندسين', 'Gameat', 'Mohandessin'];
const NEW = 'مصر';

{
  const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => e.isDirectory() ? walk(path.join(d, e.name)) : [path.join(d, e.name)]);
  const hits = [];
  for (const dir of ['public', 'templates']) {
    const p = path.join(ROOT, dir);
    if (!fs.existsSync(p)) continue;
    for (const f of walk(p)) {
      let t = ''; try { t = fs.readFileSync(f, 'utf8'); } catch (e) { continue; }
      if (OLD.some((x) => t.indexOf(x) >= 0)) hits.push(path.relative(ROOT, f) + ' [' + OLD.filter((x) => t.indexOf(x) >= 0).join('+') + ']');
    }
  }
  ok(hits.length === 0, 'مفيش العنوان القديم (جامعة الدول · المهندسين · Gameat · Mohandessin) في public/ ولا templates/', hits.join(', '));
}

const TPL = [
  'templates/legal/terms.html',
  'templates/legal/privacy.html',
  'templates/legal/account-deletion.html',
  'templates/legal/preview/site-preview/privacy/index.html',
  'templates/legal/preview/site-preview/account-deletion/index.html',
  'templates/legal/preview/site-preview-v1/privacy/index.html',
  'templates/legal/preview/site-preview-v1/account-deletion/index.html',
];
for (const t of TPL) {
  if (!fs.existsSync(path.join(ROOT, t))) { ok(false, t + ': القالب مش موجود (على الأساس كان في public/)'); continue; }
  const src = rd(t);
  const empty = fill(src, '');
  ok(empty.indexOf('__ADDR') === -1, t + ': فاضي — مفيش placeholder');
  ok(!OLD.some((x) => empty.indexOf(x) >= 0), t + ': فاضي — مفيش العنوان القديم (عربي أو إنجليزي)');
  ok(!/[.،]\s+·/.test(empty), t + ': فاضي — مفيش «·» معلّق بعد نقطة', (empty.match(/[.،]\s+·[^<]{0,30}/) || [''])[0]);
  ok(!/\.\s{2,}/.test(empty), t + ': فاضي — مفيش مسافتين ورا نقطة', (empty.match(/\.\s{2,}/) || [''])[0]);
  // مفيش عنصر (p/footer/dd/li) نصه بيبدأ أو بينتهي بفاصل «·»
  const badEl = [];
  for (const m of empty.matchAll(/<(p|footer|dd|li)\b[^>]*>([\s\S]*?)<\/\1>/g)) {
    const txt = m[2].replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
    if (/^·|·$/.test(txt) || /·\s*·/.test(txt)) badEl.push(txt.slice(0, 60));
  }
  ok(badEl.length === 0, t + ': فاضي — مفيش فاصل «·» في أول/آخر عنصر', badEl.join(' | '));
  const withAddr = fill(src, NEW);
  ok(withAddr.indexOf(NEW) > 0, t + ': بعنوان «مصر» — العنوان ظاهر');
  ok(withAddr.indexOf('__ADDR') === -1, t + ': بعنوان «مصر» — مفيش placeholder');
}

{
  const D = rd('docsen.js');
  ok(D.indexOf(".filter(Boolean).join(' · ')") > 0, 'docsen: بيبني الأجزاء وبعدين يحط الفاصل');
  ok(D.indexOf("${esc(S.company_address || '')} ${S.company_phone ?") === -1, 'docsen: النمط القديم اللي كان بيطلّع «·» في الأول اتشال');
}

{
  const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => e.isDirectory() ? walk(path.join(d, e.name)) : [path.join(d, e.name)]);
  const hits = [];
  for (const dir of ['public', 'templates']) {
    const root = path.join(ROOT, dir);
    if (!fs.existsSync(root)) continue;
    for (const f of walk(root)) {
      if (!/\.(html|js)$/i.test(f)) continue;
      let t = ''; try { t = fs.readFileSync(f, 'utf8'); } catch (e) { continue; }
      if (/(واتساب|WhatsApp)[^<]{0,30}@[a-z0-9.-]+\.[a-z]{2,}/i.test(t)) hits.push(path.relative(ROOT, f));
    }
  }
  ok(hits.length === 0, 'مفيش «واتساب على إيميل» في أي صفحة', hits.join(', '));
}

console.log('\n' + (checks - fails) + '/' + checks + ' نجحوا');
process.exit(fails ? 1 : 0);
