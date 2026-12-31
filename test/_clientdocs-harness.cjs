'use strict';
// ============================================================================
// test/_clientdocs-harness.cjs — فيكستشر طرف عميل «معتمد الأوراق» (DEF-333)
//
// البوابة الحقيقية (reqquote.assertClientDocs) بتقرا **قاعدة التطبيق** — مش قاعدة التيست
// في الميموري. فأي تيست بيعدّي على مسار بيطلب من عميل (زي «اطلب من خطة النقل») كان بيقع
// على طرف مش موجود، ويبان كأنه عيب منتج وهو فيكستشر.
//
// الاستخدام:
//   const CD = require('./_clientdocs-harness.cjs');
//   const f = CD.setup({ code: 'CL01', cls: 'شركة' });   // قبل require('../db') بتاع التيست
//   ... التيست ...
//   f.cleanup();                                          // اختياري — المجلد مؤقت
//
// اللي بيعمله: يظبط DATA_DIR على مجلد مؤقت + يستثني حارس البيئة (زي باقي التيستات)،
// يعمل طرف بالكود المطلوب بفئة حساب، ويرفع أوراقه معتمدة من نفس مصدر المتطلبات
// (idverify.requirements) — مش قايمة مكتوبة بالإيد هنا.
// ============================================================================
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

function stubGuards() {
  try { const ep = require.resolve('../envguard'); require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: { ROOTS: {}, TEST_ALLOW_ENV: 'X', assertBoot: () => { }, assert: () => { }, assertNotProdWrite: () => { }, drillActive: () => false, testAllowOn: () => false, isDrillDir: () => false, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) { }
  try { const pp = require.resolve('../procsafe'); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => { }, note: () => { }, warn: () => { } } }; } catch (e) { }
}

// بيرجّع { code, kind, dir, docs, cleanup }
function setup(opts) {
  const o = opts || {};
  const code = String(o.code || 'CL01');
  const cls = String(o.cls || 'شركة');
  const tag = String(o.tag || 'clientdocs');
  const dir = path.join(os.homedir(), '.dz-' + tag + '-' + process.pid);
  fs.rmSync(dir, { recursive: true, force: true });
  fs.mkdirSync(dir, { recursive: true });
  process.env.DATA_DIR = dir;
  process.env.NODE_ENV = 'test';
  process.env.BOOTFP_STORE = path.join(dir, 'bootfp.json');
  stubGuards();

  const D = require('../db');
  const IV = require('../idverify');
  const RQ = require('../reqquote');

  // الطرف: عميل بفئة حساب (الغياب = رفض في البوابة)
  const hasCol = D.db.prepare('PRAGMA table_info(parties)').all().some((c) => c.name === 'client_class');
  const exists = D.db.prepare('SELECT code FROM parties WHERE code=?').get(code);
  if (!exists) {
    const cols = ['code', 'name', 'type'].concat(hasCol ? ['client_class'] : []);
    const vals = [code, o.name || ('عميل تيست ' + code), 'عميل'].concat(hasCol ? [cls] : []);
    D.db.prepare('INSERT INTO parties(' + cols.join(',') + ') VALUES (' + cols.map(() => '?').join(',') + ')').run(...vals);
  } else if (hasCol) {
    D.db.prepare('UPDATE parties SET client_class=? WHERE code=?').run(cls, code);
  }

  // الأوراق: نفس قايمة idverify.requirements — مرفوعة ومعتمدة
  const need = IV.requirements('client', cls);
  const docs = [];
  const insAtt = D.db.prepare("INSERT INTO attachments(entity,ref_code,kind,name,mime,size,stored,review,created_at,created_by) VALUES('parties',?,?,?,?,?,?,?,?,?)");
  for (const k of need) {
    const already = D.db.prepare("SELECT 1 FROM attachments WHERE entity='parties' AND ref_code=? AND kind=?").get(code, k);
    if (!already) insAtt.run(code, k, k + '.pdf', 'application/pdf', 10, 'docs-store/' + code + '-' + k, 'معتمد', D.now(), 'test');
    docs.push(k);
  }
  try { D.bump(); } catch (e) { }

  // تحقّق فعلي من البوابة قبل ما نسلّم الفيكستشر — لو الفيكستشر نفسه غلط، التيست يفشل بصوت عالي
  let ok = false, why = '';
  try { const d = RQ.clientDocs(code); ok = !!d.ok; why = d.why || (d.missing || []).join(' · '); } catch (e) { why = e.message; }

  return {
    code, kind: cls, dir, docs, ok, why,
    cleanup() { try { fs.rmSync(dir, { recursive: true, force: true }); } catch (e) { } }
  };
}

module.exports = { setup, stubGuards };
