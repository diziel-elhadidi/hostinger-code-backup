'use strict';
// wipeui.js — UJ-ADMIN-09 (2026-12-22): واجهة «تصفير بيانات التشغيل» في الداشبورد.
// قبل كده كان wipeops.js سكريبت سطر أوامر بس (DIZIEL_ALLOW_WIPE=1 + --confirm)، ومش متطلب من أي ملف:
// مفيش راوت ولا زر. الضوابط هنا نفس ضوابط السكريبت بالحرف:
//   • أدمن بس — ولو المالك معلّم في النظام، المالك وحده (زي بقية شاشات المالك).
//   • GET بيرجّع الخطة والأعداد بس (dry run) — مفيش أي مسح.
//   • POST محتاج توكن التأكيد نفسه (wipeops.CONFIRM) + متغير البيئة DIZIEL_ALLOW_WIPE=1.
//   • المسح نفسه بيعمل نسخة احتياطية وتصدير قبل أي حذف (جوه wipeops.run) ولو أي واحد فشل مفيش مسح.
function isOwner(u) {
  try { return require('./itperms').isOwner(u); } catch (e) { return false; }
}
function allowed(u) {
  if (!u || u.role !== 'admin') return false;
  let owners = [];
  try { owners = require('./backupx').ownerNames(); } catch (e) { owners = []; }
  if (owners.length) return owners.includes(String(u.username || '').toLowerCase());   // فيه مالك معلّم: المالك وحده
  return true;                                                                        // مفيش مالك معلّم: الأدمن (زي بيانات العرض التجريبية)
}

async function route(ctx) {
  const { req, res, p, method, u, send, readBody, bad, forbid, nf } = ctx;
  if (!p || p[0] !== 'wipe-ops') return false;
  if (!allowed(u)) throw forbid('تصفير بيانات التشغيل للمالك/الأدمن فقط');
  const W = require('./wipeops');
  if (method === 'GET') {
    const d = W.dryRun();
    return send(res, 200, { ok: true, dry: true, id: W.ID, opsTables: d.opsTables, opsRows: d.opsRows, referenceRows: d.referenceRows, blocking: d.blocking, enabled: String(process.env.DIZIEL_ALLOW_WIPE || '') === '1', need_confirm: W.CONFIRM }), true;
  }
  if (method === 'POST') {
    const b = (await readBody(req, 20000)) || {};
    if (String(process.env.DIZIEL_ALLOW_WIPE || '') !== '1') throw bad('التصفير مقفول على السيرفر ده: لازم DIZIEL_ALLOW_WIPE=1 مع أمر مكتوب. مفيش أي حاجة اتغيرت.');
    if (String(b.confirm || '').trim() !== W.CONFIRM) throw bad('توكن التأكيد غلط — مفيش أي حاجة اتغيرت.');
    try { const r = await W.run({ confirm: b.confirm, force: !!b.force }); return send(res, 200, { ok: true, result: r }), true; }
    catch (e) { throw bad(String((e && e.message) || 'فشل التصفير')); }
  }
  throw nf();
}

module.exports = { route, allowed, isOwner };
