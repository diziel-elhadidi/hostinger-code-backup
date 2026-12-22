'use strict';
// ops/bundle.js — UJ-PERF-01: أداة تجميع أصول الشاشة في حزمة واحدة.
//   node ops/bundle.js --base https://dashboard.diziel.app --page /staff/ --out /tmp/bundle-out
// بتقرا صفحة (HTML) زي اللي المتصفح بياخدها، بتجمع كل <script src> و<link rel=stylesheet> بالترتيب،
// بتنزّلهم، وبتكتب bundle.<hash>.js و bundle.<hash>.css + manifest.json — من غير أي تعديل في السورس.
// بتتحقق إن الحزمة JS صالحة (node --check) قبل ما تكتبها.
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { execFileSync } = require('node:child_process');

function arg(name, dflt) { const i = process.argv.indexOf('--' + name); return i > 0 ? process.argv[i + 1] : dflt; }
const BASE = arg('base', 'https://dashboard.diziel.app').replace(/\/$/, '');
const PAGE = arg('page', '/staff/');
const OUT = arg('out', path.join(process.cwd(), '_bundle'));
const COOKIE = arg('cookie', process.env.DZ_BUNDLE_COOKIE || '');

async function get(url, asText) {
  const h = { 'accept-encoding': 'gzip', 'user-agent': 'diziel-bundle/1' };
  if (COOKIE) h.cookie = COOKIE;
  const r = await fetch(url, { headers: h });
  if (!r.ok) throw new Error(url + ' → HTTP ' + r.status);
  return asText ? await r.text() : Buffer.from(await r.arrayBuffer());
}

(async () => {
  const html = await get(BASE + PAGE, true);
  const list = [];
  const re = /<(script|link)[^>]*?(?:src|href)="([^"]+)"/g;
  let m;
  while ((m = re.exec(html))) {
    const u = m[2];
    if (!/\.(js|css)(\?|$)/.test(u)) continue;
    if (/^https?:\/\//.test(u) && !u.startsWith(BASE)) continue;
    list.push({ kind: /\.css(\?|$)/.test(u) ? 'css' : 'js', url: u, abs: u.startsWith('http') ? u : BASE + (u.startsWith('/') ? '' : '/') + u });
  }
  if (!list.length) throw new Error('مفيش أصول في الصفحة: ' + PAGE);
  const js = [], css = [], manifest = [];
  for (const it of list) {
    const buf = await get(it.abs, false);
    manifest.push({ url: it.url, kind: it.kind, bytes: buf.length });
    if (it.kind === 'js') js.push({ url: it.url, src: buf.toString('utf8') });
    else css.push({ url: it.url, src: buf.toString('utf8') });
  }
  // لصق خام بنفس ترتيب الصفحة — من غير أي لف: الحزمة مكافئة تمامًا لـ٥١ <script> بالترتيب،
  // وأي var/function معرّف في النطاق العام بيفضل في النطاق العام (اللف بيدفنه ويكسر الترتيب).
  // بوابة السلامة: node --check بيمسك أي تعارض const/let/class مكرر في النطاق العام.
  const jsBody = js.map((f) => '/* ===== ' + f.url + ' ===== */\n' + f.src).join('\n;\n');
  const cssBody = css.map((f) => '/* ===== ' + f.url + ' ===== */\n' + f.src).join('\n');
  const hash = crypto.createHash('sha256').update(jsBody + '\n' + cssBody).digest('hex').slice(0, 10);
  fs.mkdirSync(OUT, { recursive: true });
  const jsFile = path.join(OUT, 'bundle.' + hash + '.js');
  const cssFile = path.join(OUT, 'bundle.' + hash + '.css');
  fs.writeFileSync(jsFile, jsBody); fs.writeFileSync(cssFile, cssBody);
  execFileSync(process.execPath, ['--check', jsFile], { stdio: 'pipe' });
  fs.writeFileSync(path.join(OUT, 'manifest.json'), JSON.stringify({ page: PAGE, hash, js: path.basename(jsFile), css: path.basename(cssFile), files: manifest }, null, 1));
  const before = manifest.reduce((a, x) => a + x.bytes, 0);
  const after = Buffer.byteLength(jsBody) + Buffer.byteLength(cssBody);
  console.log('files  ' + manifest.length + ' -> 2  (bundle.js + bundle.css)');
  console.log('bytes  ' + (before / 1024).toFixed(1) + 'KB -> ' + (after / 1024).toFixed(1) + 'KB (raw, before gzip)');
  console.log('out    ' + jsFile);
})().catch((e) => { console.error('BUNDLE FAIL: ' + e.message); process.exit(1); });
