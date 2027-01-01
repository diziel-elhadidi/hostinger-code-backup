'use strict';
/**
 * i18n/catalog.json — بناء القاموس المرجعي الواحد.
 *
 * المصادر:
 *   1. errtext.js   — رسائل الأخطاء (عربي → إنجليزي)      → err.NNNN
 *   2. public/i18n-en.js — كتالوج نصوص الواجهة            → ui.NNNN
 *   3. i18n.js      — قوائم النظام (نوع الحمولة، الشاحنة) → enum.<CATEGORY>.<CODE>
 *
 * القاعدة: المفتاح ثابت (id) — مش النص العربي. النص العربي بيتغيّر (فحص العامية)،
 * والـid بيفضل. الملف الناتج هو المصدر الوحيد: أي نص جديد يتضاف هنا أو في الكود
 * بمفتاح جديد من نفس الملف.
 *
 * التشغيل:  node scripts/i18n-build.js           (يبني ويكتب)
 *           node scripts/i18n-build.js --check   (يفشل لو الملف مش متزامن مع المصادر)
 */
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const CAT_PATH = path.join(ROOT, 'i18n', 'catalog.json');
const WEB_CAT_PATH = path.join(ROOT, 'public', 'i18n-en.js');

function loadErrText() {
  const mod = require(path.join(ROOT, 'errtext.js'));
  return mod.MAP || {};
}

function loadWebCatalog() {
  // المخرج مش مصدر: public/i18n-en.js بيتولّد من i18n/catalog.json،
  // وقراءته كمصدر كانت بتخلي كل مفتاح عربيته اتغيرت يفضل جواه للأبد كنسخة ميتة.
  return {};
  const src = fs.readFileSync(WEB_CAT_PATH, 'utf8');
  const win = {};
  // eslint-disable-next-line no-new-func
  new Function('window', src)(win);
  return win.I18N_EN || {};
}

function loadEnums() {
  const I = require(path.join(ROOT, 'i18n.js'));
  const T = I.T || {};
  const out = [];
  for (const cat of Object.keys(T)) {
    for (const ar of Object.keys(T[cat])) {
      const v = T[cat][ar] || [];
      out.push({ category: cat, ar, code: String(v[0] || ''), en: String(v[1] || '') });
    }
  }
  return out;
}

function readCatalog() {
  try {
    return JSON.parse(fs.readFileSync(CAT_PATH, 'utf8'));
  } catch (e) {
    return { meta: { version: 1, next: {} }, entries: {} };
  }
}

function pad(n) {
  return String(n).padStart(4, '0');
}

function build(prev) {
  const entries = Object.assign({}, prev.entries || {});
  const next = Object.assign({ err: 1, ui: 1, enum: 1 }, prev.meta && prev.meta.next);

  // استخراج أعلى رقم مستخدم لكل عائلة عشان الإضافة تكمل من بعده
  for (const id of Object.keys(entries)) {
    const m = /^(err|ui)\.(\d+)$/.exec(id);
    if (m) next[m[1]] = Math.max(next[m[1]], Number(m[2]) + 1);
  }

  // فهارس لإعادة استخدام نفس المفتاح لنفس النص
  const byAr = new Map();   // ar -> id (للأخطاء والواجهة)
  const byEnum = new Map(); // category|code -> id
  for (const [id, e] of Object.entries(entries)) {
    if (id.startsWith('enum.')) byEnum.set(e.category + '|' + e.code, id);
    else if (e && e.ar) byAr.set(e.ar, id);
  }

  const stats = { errors: 0, ui: 0, enums: 0, reused: 0, added: 0 };
  const conflicts = [];

  const put = (family, ar, en, extra) => {
    ar = String(ar || '').trim();
    en = String(en == null ? '' : en); // مسافات آخر النص معناها التحام بدون مسافة زيادة — متتشالش
    if (!ar) return null;
    if (byAr.has(ar)) {
      const id = byAr.get(ar);
      const cur = entries[id];
      if (cur && !cur.en && en) { cur.en = en; stats.added++; }
      else if (cur && cur.en && en && cur.en !== en && cur.src !== (extra && extra.src)) {
        conflicts.push({ ar: ar.slice(0, 60), kept: cur.en, dropped: en, id });
      }
      stats.reused++;
      return id;
    }
    const id = family + '.' + pad(next[family]++);
    entries[id] = Object.assign({ ar, en, src: extra && extra.src || family }, extra && extra.extra || {});
    byAr.set(ar, id);
    stats.added++;
    if (family === 'err') stats.errors++;
    else if (family === 'ui') stats.ui++;
    return id;
  };

  // ١. رسائل الأخطاء
  const errMap = loadErrText();
  for (const ar of Object.keys(errMap)) put('err', ar, errMap[ar], { src: 'error' });

  // ٢. نصوص الواجهة
  const web = loadWebCatalog();
  for (const ar of Object.keys(web)) put('ui', ar, web[ar], { src: 'ui' });

  // ٣. قوائم النظام (مفتاحها الكود الإنجليزي الثابت)
  for (const it of loadEnums()) {
    const key = it.category + '|' + it.code;
    if (byEnum.has(key)) continue;
    const id = 'enum.' + it.category.toUpperCase() + '.' + it.code;
    if (entries[id]) { byEnum.set(key, id); continue; }
    entries[id] = { ar: it.ar, en: it.en, src: 'enum', category: it.category, code: it.code };
    byEnum.set(key, id);
    stats.enums++;
  }

  // 2026-12-22 (قرار محمد 222136154): فحص التعارض جوّه الكتالوج نفسه.
  // قبل كده الفحص كان على النصوص الجديدة وقت الإضافة بس (put)، فأي تعارض قديم جوه الكتالوج
  // كان بيعدّي من غير ما يتبلّغ — وطلع لايف في فوتر كل صفحة إنجليزية (ui.60241 / ui.91515).
  const arSeen = new Map();
  for (const [id, e] of Object.entries(entries)) {
    if (!e || !e.ar || String(id).startsWith('enum.')) continue;
    const ar = String(e.ar);   // من غير trim: المفتاح في i18n-en.js هو العربي بالحرف، فالتطابق لازم يكون بالحرف
    const first = arSeen.get(ar);
    if (!first) { arSeen.set(ar, id); continue; }
    const a = entries[first];
    if (a && a.en && e.en && a.en !== e.en) {
      conflicts.push({ ar: ar.slice(0, 60), kept: a.en, dropped: e.en, id: first, dup_id: id, scope: 'catalog' });
    }
  }

  const catalog = {
    meta: {
      version: 1,
      note: 'القاموس المرجعي الواحد: مفتاح ثابت + عربي + إنجليزي. متعدّلش المفاتيح؛ عدّل النص.',
      next,
      counts: {
        total: Object.keys(entries).length,
        error: Object.values(entries).filter((e) => e.src === 'error').length,
        ui: Object.values(entries).filter((e) => e.src === 'ui').length,
        enum: Object.values(entries).filter((e) => e.src === 'enum').length
      }
    },
    entries
  };
  return { catalog, stats, conflicts };
}

function webBuild(catalog) {
  // نفس شكل الملف القديم (نص عربي → إنجليزي) عشان app.js والوثائق تفضل شغالة
  const lines = [
    '/* English catalog — BUILD: scripts/i18n-build.js من i18n/catalog.json. متعدّلوش بإيدكم. */',
    'window.I18N_EN={'
  ];
  const rows = [];
  // I18N-DUPLICATE-KEYS-132: نص عربي واحد بيتكتب مرة واحدة. قبل كده كان مفتاحين في القاموس
  // بنفس العربي (ids مختلفة، نفس الترجمة) بيكتبوا السطر مرتين — ١٣٢ مفتاح مكرر في الملف الناتج.
  const seenAr = new Set(); const seenKey = new Set();
  for (const [id, e] of Object.entries(catalog.entries)) {
    if (!e.ar || !e.en) continue;
    // 2026-12-24 (أمر محمد عبر main): قيم القوايم (enum) كانت بتترمي من كتالوج الواجهة —
    // القاعدة إن كل كلمة في النظام ليها عربي وإنجليزي، فبتتخرج زي أي نص تاني.
    // I18N-DUPLICATE-KEYS-132 (release): نفس العربي بيتكتب مرة واحدة — مفيش مفتاح مكرر في الملف الناتج.
    if (!seenAr.has(e.ar)) { seenAr.add(e.ar); rows.push('  ' + JSON.stringify(e.ar) + ':' + JSON.stringify(e.en)); }
    // مفاتيح صريحة (dash.* · ctx:*) — الشاشات اللي بتنادي بالمفتاح مش بالنص العربي
    if (e.key && !seenKey.has(e.key)) { seenKey.add(e.key); rows.push('  ' + JSON.stringify(e.key) + ':' + JSON.stringify(e.en)); }
  }
  lines.push(rows.join(',\n'));
  lines.push('};');
  let tail = '';
  try { tail = fs.readFileSync(path.join(ROOT, 'i18n', 'client.js'), 'utf8'); } catch (e) { tail = ''; }
  return lines.join('\n') + '\n' + (tail ? tail : '');
}

function main() {
  const check = process.argv.includes('--check');
  const prev = readCatalog();
  const { catalog, stats, conflicts } = build(prev);
  const web = webBuild(catalog);

  const catalogText = JSON.stringify(catalog, null, 1) + '\n';
  const before = prev.entries ? Object.keys(prev.entries).length : 0;
  const after = Object.keys(catalog.entries).length;

  if (check) {
    let bad = 0;
    try {
      const cur = fs.readFileSync(CAT_PATH, 'utf8');
      if (cur !== catalogText) { console.error('i18n/catalog.json مش متزامن مع المصادر — شغّل scripts/i18n-build.js'); bad = 1; }
    } catch (e) { console.error('i18n/catalog.json مش موجود'); bad = 1; }
    try {
      const cur = fs.readFileSync(WEB_CAT_PATH, 'utf8');
      if (cur !== web) { console.error('public/i18n-en.js مش متزامن مع القاموس — شغّل scripts/i18n-build.js'); bad = 1; }
    } catch (e) { console.error('public/i18n-en.js مش موجود'); bad = 1; }
    // 2026-12-22 (قرار محمد 222136154): --check كمان بيمسك تعارض الكتالوج نفسه،
    // مش بس عدم تطابق الملفات — عشان البايپلاين يقع بدل ما نص غلط يوصل لايف.
    // I18N-SPLIT-STRINGS-1143 (حارس): النصوص العربية الملزوقة/القوالب عمرها ما تبقى
    // مفتاح كامل، فـcompound() بيقسّمها على الشاشة. أي نص جديد من النوع ده = فشل.
    try {
      const S = require('./i18n-split-strings');
      const sp = S.check();
      if (!sp.ok) {
        console.error('نصوص عربية ملزوقة/قوالب جديدة (لازم تتحوّل لقالب واحد بـtrf): ' + sp.fresh.length);
        for (const h of sp.fresh.slice(0, 10)) console.error('  ' + h.file + ':' + h.line + '  ' + h.text.replace(/\s+/g, ' ').slice(0, 110));
        bad = 1;
      }
    } catch (e) { console.error('حارس النصوص الملزوقة مشتغلش: ' + (e && e.message)); bad = 1; }
    // I18N-SERVER-STRINGS (١ يناير ٢٠٢٧): نصوص compute.js/meta.js الظاهرة — أي نص عربي جديد
    // مالوش ترجمة في القاموس بيوقع البناء (شاشة عربية سليمة وإنجليزي فيها عربي خام).
    try {
      const SV = require('./i18n-server-strings');
      const sv = SV.check();
      if (!sv.ok) {
        console.error('نصوص عربية جديدة في compute.js/meta.js بلا ترجمة: ' + sv.fresh.length);
        for (const h of sv.fresh.slice(0, 10)) console.error('  ' + h.file + ':' + h.line + '  ' + String(h.text).slice(0, 110));
        bad = 1;
      }
    } catch (e) { console.error('حارس نصوص السيرفر مشتغلش: ' + (e && e.message)); bad = 1; }
    const catConf = conflicts.filter((c) => c.scope === 'catalog');
    if (catConf.length) {
      console.error('تعارض في الكتالوج: ' + catConf.length + ' نص عربي بترجمتين — أولها ' + catConf[0].id + ' / ' + catConf[0].dup_id);
      bad = 1;
    }
    process.exit(bad ? 1 : 0);
  }

  fs.mkdirSync(path.join(ROOT, 'i18n'), { recursive: true });
  fs.writeFileSync(CAT_PATH, catalogText);
  fs.writeFileSync(WEB_CAT_PATH, web);
  console.log(JSON.stringify({
    keys_before: before,
    keys_after: after,
    added: stats.added,
    reused: stats.reused,
    by_source: catalog.meta.counts,
    conflicts: conflicts.slice().sort((x, y) => (x.scope === 'catalog' ? 0 : 1) - (y.scope === 'catalog' ? 0 : 1)).slice(0, 5),
    conflict_count: conflicts.length
  }, null, 1));
}

main();
