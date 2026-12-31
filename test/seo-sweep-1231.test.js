/* SEO-SWEEP-1231 — قواعد السيو على ملفات الموقع الحقيقية، وبقاعدة السلاش اللي السيرفر نفسه بيستخدمها (trailingslash.js) */
const fs = require('fs'), path = require('path'), assert = require('assert'), crypto = require('crypto');
const ts = require('../trailingslash');
const ROOT = path.join(__dirname, '..', 'public'), SITE = 'https://diziel.com';
const SKIP = ['apk', 'node_modules', 'site-preview', 'site-preview-v1', 'game', '.git'];

function walk(d, out = []) {
  for (const e of fs.readdirSync(d, { withFileTypes: true })) {
    const p = path.join(d, e.name);
    if (e.isDirectory()) { if (!SKIP.includes(e.name)) walk(p, out); }
    else if (e.name.endsWith('.html') && !/backup/.test(e.name)) out.push(p);
  }
  return out;
}
const files = walk(ROOT), read = p => fs.readFileSync(p, 'utf8');
const rel = p => '/' + path.relative(ROOT, p).split(path.sep).join('/');
const tags = (s, re) => [...s.matchAll(re)].map(m => m[0]);
const linkTags = s => tags(s, /<link\b[^>]*>/g);
const metaTags = s => tags(s, /<meta\b[^>]*>/g);
const canonicalOf = s => { const t = linkTags(s).find(x => /rel="canonical"/.test(x)); return t && (t.match(/href="([^"]+)"/) || [])[1]; };
const alts = s => linkTags(s).filter(t => /rel="alternate"/.test(t) && /hreflang="/.test(t))
  .map(t => ({ lang: (t.match(/hreflang="([^"]+)"/) || [])[1], href: (t.match(/href="([^"]+)"/) || [])[1] }));
const noindex = s => metaTags(s).some(t => /name="robots"/i.test(t) && /noindex/i.test(t));
const existsHtml = r => fs.existsSync(path.join(ROOT, r)) || fs.existsSync(path.join(ROOT, '..', 'templates', 'legal', r));
// نفس منطق السيرفر: /faq/ ⇒ /faq لو فيه faq.html، وبعدها المسار النضيف بيتقري كملف
const resolves = u => {
  const p = new URL(u).pathname;
  const n = ts.normalize(p, existsHtml);
  const cands = [n, n + '.html', n.replace(/\/$/, '') + '/index.html', n + 'index.html', n.replace(/\.html$/, '')];
  return cands.some(c => { try { return fs.existsSync(path.join(ROOT, decodeURIComponent(c))); } catch (e) { return false; } });
};
const norm = u => String(u || '').replace(/\/+$/, '') || '/';
const locs = tags(read(path.join(ROOT, 'sitemap.xml')), /<loc>[^<]+<\/loc>/g).map(t => t.replace(/<\/?loc>/g, ''));
const all = files.map(p => ({ rel: rel(p), s: read(p) }));
const pub = all.filter(x => canonicalOf(x.s) && !noindex(x.s));
const isInternal = r => /^\/(app|ar|en)\/(client|partner|staff)\//.test(r);
const internal = all.filter(x => isInternal(x.rel));
const ownLang = r => /(^|\/)en\//.test(r) ? 'en' : 'ar';

const tests = [], t = (n, f) => tests.push([n, f]);

t('الصفحات العامة: canonical + hreflang بلغة الصفحة + x-default', () => {
  const bad = pub.filter(x => { const h = alts(x.s).map(a => a.lang); return !canonicalOf(x.s) || !h.includes(ownLang(x.rel)) || !h.includes('x-default'); });
  assert.deepStrictEqual(bad.map(x => x.rel), [], 'ناقص: ' + bad.map(x => x.rel).join(', '));
});

t('hreflang بيشاور بس على صفحات موجودة فعلًا', () => {
  const bad = [];
  for (const x of pub) for (const a of alts(x.s)) {
    if (a.lang === 'x-default' || !/^[a-z]{2}$/.test(a.lang)) continue;
    if (!resolves(a.href)) bad.push(`${x.rel} → ${a.lang} ${a.href}`);
  }
  assert.deepStrictEqual(bad, [], 'لينكات ميتة: ' + bad.join(' · '));
});

t('كل صفحة عامة: عنوانها الأساسي موجود في sitemap', () => {
  const set = new Set(locs.map(norm));
  const missing = pub.filter(x => !set.has(norm(canonicalOf(x.s))));
  assert.deepStrictEqual(missing.map(x => x.rel), [], 'مش في الخريطة: ' + missing.map(x => x.rel).join(', '));
});

t('كل رابط في sitemap بيفتح صفحة حقيقية', () => {
  const dead = locs.filter(u => !resolves(u));
  assert.deepStrictEqual(dead, [], 'روابط ميتة: ' + dead.join(', '));
});

t('الصفحات الداخلية: noindex + مش في sitemap', () => {
  assert.ok(internal.length >= 29, 'عدد الصفحات الداخلية: ' + internal.length);
  const inMap = new Set(locs.map(norm)), bad = [];
  for (const x of internal) {
    const c = canonicalOf(x.s);
    if (!noindex(x.s)) bad.push('من غير noindex: ' + x.rel);
    if (c && inMap.has(norm(c))) bad.push('لسه في sitemap: ' + x.rel);
  }
  assert.deepStrictEqual(bad, [], bad.join(' · '));
});

t('الصفحات اللي ولّدتها مش نسخة حرفية من صفحة عربية تانية', () => {
  const bodyOf = s => {
    const b = s.replace(/<script[\s\S]*?<\/script>/gi, '').replace(/<style[\s\S]*?<\/style>/gi, '').replace(/<head[\s\S]*?<\/head>/gi, '');
    return crypto.createHash('sha1').update(b.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim()).digest('hex');
  };
  const mine = ['/ar/trucks/index.html', '/ar/cargo/index.html', '/en/trucks/index.html', '/en/cargo/index.html'];
  const others = pub.filter(x => !mine.includes(x.rel));
  const bad = [];
  for (const r of mine) {
    const x = pub.find(y => y.rel === r);
    if (!x) { bad.push('مش موجودة: ' + r); continue; }
    const h = bodyOf(x.s);
    for (const o of others) if (bodyOf(o.s) === h && canonicalOf(o.s) !== canonicalOf(x.s)) bad.push(r + ' = ' + o.rel);
  }
  assert.deepStrictEqual(bad, [], 'نسخ متطابقة: ' + bad.join(' · '));
});

t('الصفحات الجديدة مولّدة وموجودة في الخريطة بعنوانها الصح', () => {
  for (const u of ['/ar/trucks/', '/ar/cargo/', '/en/trucks/', '/en/cargo/']) {
    const f = path.join(ROOT, u, 'index.html');
    assert.ok(fs.existsSync(f), 'الصفحة مش موجودة: ' + u);
    assert.strictEqual(canonicalOf(read(f)), SITE + u, 'canonical غلط في ' + u);
    assert.ok(locs.map(norm).includes(norm(SITE + u)), 'مش في sitemap: ' + u);
  }
});

t('الجذر /trucks و/cargo بيوحّدوا على النسخة العربي مش نسخة تانية', () => {
  assert.strictEqual(canonicalOf(read(path.join(ROOT, 'trucks.html'))), SITE + '/ar/trucks/');
  assert.strictEqual(canonicalOf(read(path.join(ROOT, 'cargo.html'))), SITE + '/ar/cargo/');
});

t('/ar/cargo/ ٢٠ نوع بوصف مختلف مش فاضي', () => {
  const h = read(path.join(ROOT, 'ar/cargo/index.html'));
  const cards = [...h.matchAll(/<a class="sp-card" href="\/ar\/cargo\/([^/"]+)\/"><b>([^<]+)<\/b><span>([^<]*)<\/span><\/a>/g)];
  assert.ok(cards.length >= 20, 'عدد الكروت: ' + cards.length);
  assert.deepStrictEqual(cards.filter(c => c[3].trim().length < 30).map(c => c[1]), [], 'كروت من غير وصف');
  const hashes = cards.map(c => crypto.createHash('sha1').update((c[2] + '|' + c[3]).trim()).digest('hex'));
  assert.strictEqual(new Set(hashes).size, cards.length, 'كروت بنفس الهاش: ' + (cards.length - new Set(hashes).size));
  const grid = h.split('<div class="sp-grid">')[1].split('</section>')[0];
  for (const w of ['الرئيسية', 'تسجيل الدخول', 'تتبع شحنة', 'EN'])
    assert.ok(!grid.includes(w), 'نص نافيجيشن جوه الكروت: ' + w);
});

t('/download/ = stub تحويل لـ/download — مش صفحة محتوى ولا ملفات APK', () => {
  // قرار محمد ٢٠٢٦-١٢-٣١: التوجيه كله على Google Play، والصفحة الحقيقية بيبنيها apkpage.js على /download.
  // stub موجود بس عشان مجلد public/download/apk/ بيرجع ٤٠٣ من سيرفر الويب لما مفيش index.html.
  const stub = path.join(ROOT, 'download/index.html');
  assert.ok(fs.existsSync(stub), 'مفيش stub لـ /download/');
  const h = read(stub);
  assert.ok(/http-equiv="refresh"[^>]*url=\/download/.test(h), 'الـstub مش بيحوّل على /download');
  assert.ok(/rel="canonical" href="https:\/\/diziel\.com\/download"/.test(h), 'canonical الـstub غلط');
  assert.ok(!/\.apk/.test(h), 'الـstub فيه لينك APK');
  const apk = read(path.join(__dirname, '..', 'apkpage.js'));
  assert.ok(!/\.apk["'?]/.test(apk), 'apkpage بيعرض ملف APK — القرار: جوجل بلاي بس');
  assert.ok(/play\.google\.com\/store\/apps\/details/.test(apk), 'apkpage مفيهوش لينكات جوجل بلاي');
});

t('/en/cargo/ مفيهوش وصف مكرر حرفيًا على كل الكروت', () => {
  const h = read(path.join(ROOT, 'en/cargo/index.html'));
  const cards = [...h.matchAll(/<a class="sp-card" href="\/en\/cargo\/([^/"]+)\/"><b>([^<]+)<\/b>/g)];
  assert.ok(cards.length >= 20, 'عدد الكروت: ' + cards.length);
  const grid = h.split('<div class="sp-grid">')[1].split('</div>')[0];
  const spans = [...grid.matchAll(/<span>([^<]*)<\/span>/g)].map(m => m[1].trim());
  assert.strictEqual(spans.length, 0, 'فيه ' + spans.length + ' وصف مكرر على الكروت');
  const titles = cards.map(c => c[2].trim());
  assert.strictEqual(new Set(titles).size, titles.length, 'عناوين كروت مكررة');
  for (const c of cards) assert.ok(fs.existsSync(path.join(ROOT, 'en/cargo', c[1], 'index.html')), 'صفحة مش موجودة: ' + c[1]);
});

t('النسخ الإنجليزي موجودة ومربوطة بالعربي بـhreflang', () => {
  for (const [en, ar] of [['/en/trucks/', '/ar/trucks/'], ['/en/cargo/', '/ar/cargo/']]) {
    const f = path.join(ROOT, en, 'index.html');
    assert.ok(fs.existsSync(f), 'الصفحة مش موجودة: ' + en);
    assert.strictEqual(canonicalOf(read(f)), SITE + en, 'canonical غلط في ' + en);
    const langs = alts(read(f)).map(a => a.lang + '→' + a.href);
    assert.ok(langs.includes('en→' + SITE + en), 'hreflang en ناقص في ' + en);
    assert.ok(langs.includes('ar→' + SITE + ar), 'hreflang ar ناقص في ' + en);
    const back = alts(read(path.join(ROOT, ar, 'index.html'))).map(a => a.lang + '→' + a.href);
    assert.ok(back.includes('en→' + SITE + en), 'الصفحة العربي ' + ar + ' مش بتشاور على الإنجليزي');
  }
});

let fail = 0;
for (const [n, f] of tests) { try { f(); console.log('✅ ' + n); } catch (e) { fail++; console.log('❌ ' + n + '\n   ' + e.message); } }
console.log(`\n${tests.length - fail}/${tests.length} نجحوا · صفحات عامة ${pub.length} · داخلية ${internal.length} · sitemap ${locs.length}`);
process.exit(fail ? 1 : 0);
