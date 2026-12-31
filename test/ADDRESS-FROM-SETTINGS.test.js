'use strict';
// ============================================================================
// test/ADDRESS-FROM-SETTINGS.test.js — ٣١ ديسمبر ٢٠٢٦ (أمر main)
//   «٦٦ شارع جامعة الدول العربية» كان عنوان مكتب قديم مكتوب بإيد في ١١٥ ملف، وكمان في JSON-LD
//   (PostalAddress) اللي بيوصل لجوجل — وcompany_address في الإعدادات فاضي.
//   القاعدة (قرار محمد ١٧ ديسمبر + أمر ٣١ ديسمبر): العنوان من الإعداد، والإعداد فاضي ⇒ العنوان يختفي
//   (من الصفحة ومن PostalAddress — عنوان غلط أسوأ من عنوان ناقص).
//   node test/ADDRESS-FROM-SETTINGS.test.js
// ============================================================================
const fs = require('node:fs');
const path = require('node:path');
const ROOT = path.join(__dirname, '..');
const H = require('./_evharness').boot('addrsrc');
const ok = H.ok;
const D = require(path.join(ROOT, 'db'));

const OLD = 'جامعة الدول';
function walk(dir, out) {
  let ents = [];
  try { ents = fs.readdirSync(dir, { withFileTypes: true }); } catch (e) { return out; }
  for (const e of ents) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) { if (/^(site-preview|site-preview-v1|guide|preview)$/.test(e.name)) continue; walk(p, out); }
    else if (/\.html?$/i.test(e.name)) out.push(p);
  }
  return out;
}

(async () => {
  // ١) مفيش عنوان قديم مكتوب في أي HTML
  const hits = [];
  for (const f of walk(path.join(ROOT, 'public'), []).concat(walk(path.join(ROOT, 'templates'), []))) {
    let t = ''; try { t = fs.readFileSync(f, 'utf8'); } catch (e) { continue; }
    if (t.indexOf(OLD) >= 0 || /"streetAddress"\s*:\s*"[^"_]/.test(t)) hits.push(path.relative(ROOT, f));
  }
  ok(hits.length === 0, '١) مفيش عنوان مكتب مكتوب بإيد في أي HTML', JSON.stringify(hits.slice(0, 6)));

  // ٢) الإعداد فاضي ⇒ مفيش عنوان ولا PostalAddress على الصفحة
  D.db.prepare("INSERT INTO settings(k,v) VALUES('company_address','\"\"') ON CONFLICT(k) DO UPDATE SET v=excluded.v").run();
  D.bump();
  const r1 = await H.call('GET', '/ar/zones/obour/', {});
  const b1 = String(r1.body || '');
  ok(r1.status === 200, '٢) صفحة منطقة ⇒ ٢٠٠', r1.status);
  ok(b1.indexOf('__ADDR_JSONLD__') < 0 && b1.indexOf('__ADDR__') < 0, '٣) مفيش علامة خام في الصفحة');
  ok(b1.indexOf(OLD) < 0, '٤) العنوان القديم مش في الصفحة');
  ok(!/"streetAddress"\s*:\s*"[^"]+"/.test(b1), '٥) مفيش PostalAddress بعنوان على الصفحة والإعداد فاضي');

  // ٣) نحط عنوان ⇒ يظهر في الصفحة وفي JSON-LD
  const own = H.user('own5', 'admin');
  try { H.ins('owner_accounts', { username: 'own5' }); } catch (e) { }
  const ck = H.sess(own);
  const ADDR = '١٢٣ شارع التجربة، القاهرة';
  const put = await H.call('PUT', '/api/settings', { cookie: ck, body: { company_address: ADDR } });
  ok(put.status === 200, '٦) العنوان اتحفظ في الإعدادات', put.status + ' ' + String(put.body).slice(0, 120));
  const r2 = await H.call('GET', '/ar/zones/obour/', {});
  const b2 = String(r2.body || '');
  ok(b2.indexOf(ADDR) >= 0, '٧) العنوان الجديد ظاهر على الصفحة', ADDR);
  ok(/"streetAddress"\s*:\s*"١٢٣ شارع التجربة/.test(b2), '٨) العنوان الجديد في PostalAddress');

  // ٤) JSON-LD سليم بعد الاستبدال
  const m = b2.match(/<script[^>]*application\/ld\+json[^>]*>([\s\S]*?)<\/script>/);
  let parsed = null; try { parsed = m ? JSON.parse(m[1]) : null; } catch (e) { parsed = null; }
  ok(!!parsed, '٩) JSON-LD لسه JSON صالح بعد الاستبدال', m ? String(m[1]).slice(0, 80) : 'مفيش بلوك');

  H.done();
})().catch((e) => { console.log('FAIL exception: ' + (e && e.stack || e)); process.exit(1); });
