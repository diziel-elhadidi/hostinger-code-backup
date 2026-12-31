'use strict';
// ============================================================================
// الترجمة — النسخ الإنجليزية لصفحتي /faq و/cargo (2026-12-31)
//   node test/i18n-en-public-pages-1231.test.js
//
// اللي بيثبته (تشغيل سيرفر حقيقي + قراءة الرد الحقيقي، مش grep على الكود):
//   ١) /faq و/cargo (اللي بيخدمهم seo.js) فيهم مفتاح ظاهر بيوصل على /en/...
//   ٢) /en/faq و/en/cargo بيردوا ٢٠٠ بـlang="en" dir="ltr" ومحتواهم إنجليزي
//      (مفيش حرف عربي في المتن — بعد استثناء مفتاح «العربية» وog:site_name)
//   ٣) النسخة العربية زي ما هي (٢٠٠ + lang="ar")
//   ٤) كل جملة في القاموس (i18n/catalog.json) طولها ٣٠ حرف أو أكتر وبتظهر في
//      الصفحتين العربيتين — لازم مقابلها الإنجليزي يظهر فعليًا في النسخة الإنجليزية
//   ٥) الشرطة الأخيرة بتشتغل على النسختين
// ============================================================================
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawn } = require('node:child_process');

const ROOT = path.join(__dirname, '..');
let pass = 0, fail = 0;
const t = async (label, fn) => { try { await fn(); console.log('✓ ' + label); pass++; } catch (e) { console.log('✗ ' + label + ' — ' + e.message); fail++; } };
const ok = (c, m) => { if (!c) throw new Error(m || 'شرط مش متحقق'); };

const DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'dz-test-enpages-'));
fs.writeFileSync(path.join(DIR, '.drill'), '');
const PORT = 3900 + Math.floor(Math.random() * 90);

const get = (p) => new Promise((resolve, reject) => {
  const http = require('node:http');
  const req = http.get({ host: '127.0.0.1', port: PORT, path: p, timeout: 8000 }, (res) => {
    let b = '';
    res.setEncoding('utf8');
    res.on('data', (c) => { b += c; });
    res.on('end', () => resolve({ status: res.statusCode, body: b }));
  });
  req.on('error', reject);
  req.on('timeout', () => { req.destroy(new Error('timeout ' + p)); });
});

const AR = /[\u0600-\u06FF]/;
// المتن بس: نشيل مفتاح اللغة وog:site_name — الاتنين مقصودين يكونوا بالعربي
const bodyOnly = (html) => html
  .replace(/<a[^>]*lang="ar"[^>]*>[\s\S]*?<\/a>/g, '')
  .replace(/<meta property="og:site_name"[^>]*>/g, '');

const cat = JSON.parse(fs.readFileSync(path.join(ROOT, 'i18n', 'catalog.json'), 'utf8')).entries;
const norm = (s) => String(s).replace(/\s+/g, ' ').trim();

(async () => {
  const srv = spawn(process.execPath, [path.join(ROOT, 'server.js')], {
    env: Object.assign({}, process.env, { DATA_DIR: DIR, PORT: String(PORT), NODE_ENV: 'test' }),
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let log = '';
  srv.stdout.on('data', (d) => { log += d; });
  srv.stderr.on('data', (d) => { log += d; });
  const up = async () => {
    for (let i = 0; i < 60; i++) {
      try { await get('/robots.txt'); return; } catch (e) { await new Promise((r) => setTimeout(r, 500)); }
    }
    throw new Error('السيرفر ما قامش: ' + log.slice(-400));
  };

  try {
    await up();

    const arFaq = await get('/faq');
    const arCargo = await get('/cargo');
    const enFaq = await get('/en/faq');
    const enCargo = await get('/en/cargo');

    await t('/faq عربي ٢٠٠ وفيه مفتاح English', async () => {
      ok(arFaq.status === 200, 'الحالة ' + arFaq.status);
      ok(/lang="ar"/.test(arFaq.body), 'lang=ar مش موجود');
      ok(/<a href="\/en\/faq"[^>]*>English<\/a>/.test(arFaq.body), 'مفتاح /en/faq مش موجود في /faq');
    });

    await t('/cargo عربي ٢٠٠ وفيه مفتاح English', async () => {
      ok(arCargo.status === 200, 'الحالة ' + arCargo.status);
      ok(/lang="ar"/.test(arCargo.body), 'lang=ar مش موجود');
      ok(/<a href="\/en\/cargo"[^>]*>English<\/a>/.test(arCargo.body), 'مفتاح /en/cargo مش موجود في /cargo');
    });

    await t('/en/faq إنجليزي ٢٠٠ ومفيش عربي في المتن', async () => {
      ok(enFaq.status === 200, 'الحالة ' + enFaq.status);
      ok(/lang="en" dir="ltr"/.test(enFaq.body), 'lang/dir غلط');
      ok(/Frequently asked questions/.test(enFaq.body), 'العنوان الإنجليزي مش موجود');
      ok(/<a [^>]*href="\/faq"[^>]*lang="ar"/.test(enFaq.body), 'مفتاح العربية للرجوع مش موجود');
      const bad = bodyOnly(enFaq.body).match(AR);
      ok(!bad, 'فيه حرف عربي في المتن: ' + (bad ? bodyOnly(enFaq.body).slice(Math.max(0, bad.index - 40), bad.index + 40) : ''));
    });

    await t('/en/cargo إنجليزي ٢٠٠ ومفيش عربي في المتن', async () => {
      ok(enCargo.status === 200, 'الحالة ' + enCargo.status);
      ok(/lang="en" dir="ltr"/.test(enCargo.body), 'lang/dir غلط');
      ok(/Cargo types in the system/.test(enCargo.body), 'محتوى إنجليزي مش موجود');
      ok(/<a [^>]*href="\/cargo"[^>]*lang="ar"/.test(enCargo.body), 'مفتاح العربية للرجوع مش موجود');
      ok(!bodyOnly(enCargo.body).match(AR), 'فيه حرف عربي في المتن');
    });

    await t('الشرطة الأخيرة بتشتغل على النسختين', async () => {
      for (const p of ['/en/faq/', '/en/cargo/']) {
        const r = await get(p);
        ok(r.status === 200, p + ' رد ' + r.status);
        ok(/lang="en"/.test(r.body), p + ' مش إنجليزي');
      }
    });

    await t('قاموس الترجمة مطابق للصفحتين: كل جملة عربية في الملفين ليها مقابل ظاهر في النسخة الإنجليزية', async () => {
      // النص الظاهر بس (نفس استخراج البوابة): عقد نص بين > و<، بعد شيل السكربت والستايل والتعليقات
      const nodes = new Set();
      for (const f of ['public/faq.html', 'public/cargo.html']) {
        const src = fs.readFileSync(path.join(ROOT, f), 'utf8')
          .replace(/<script[\s\S]*?<\/script>/gi, ' ').replace(/<style[\s\S]*?<\/style>/gi, ' ').replace(/<!--[\s\S]*?-->/g, ' ');
        for (const m of src.matchAll(/>([^<>]+)</g)) nodes.add(norm(m[1]));
        for (const m of src.matchAll(/(?:placeholder|title|alt|aria-label)="([^"]*)"/gi)) nodes.add(norm(m[1]));
      }
      const enSrc = norm(enFaq.body + ' ' + enCargo.body);
      const missing = [];
      for (const [k, v] of Object.entries(cat)) {
        if (!v || !v.ar || !v.en) continue;
        const ar = norm(v.ar);
        if (ar.length < 30) continue;                     // الجمل الكاملة بس — الشظايا بتتقاس بالملف
        if (!nodes.has(ar)) continue;                     // مش عقد نص كامل في الصفحتين دول
        if (!enSrc.includes(norm(v.en))) missing.push(k + ': ' + norm(v.en).slice(0, 50));
      }
      ok(!missing.length, 'مقابل إنجليزي مش ظاهر في الصفحة: ' + missing.slice(0, 4).join(' | '));
    });
  } finally {
    srv.kill('SIGKILL');
    fs.rmSync(DIR, { recursive: true, force: true });
  }

  console.log((fail ? 'FAILED' : 'OK') + ' — ' + pass + ' ناجح / ' + fail + ' فاشل');
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error('✗ ' + e.message); process.exit(1); });
