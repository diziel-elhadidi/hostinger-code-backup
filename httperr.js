'use strict';
// ============================================================================
// httperr.js — رد خطأ واحد بالعربي والإنجليزي (بند تدقيق النصوص ٣ — ١٨ ديسمبر ٢٠٢٦)
// كان فيه ردود res.end عربية مباشرة في مسارات مختلفة، كل واحد بيكتب الرد بنفسه ومن غير نسخة إنجليزية.
// من هنا ورايح: أي رد خطأ بيتبعت من الدالة دي، وبيرجع { error, error_en } — والواجهة بتختار بلغتها.
// لو النسخة الإنجليزية مش موجودة، بترجع العربي (مش فاضية) — نفس قاعدة errMsgOf في public/app.js.
// ============================================================================
function sendErr(res, status, ar, en, opts) {
  const o = opts || {};
  const body = Object.assign({ error: String(ar == null ? '' : ar), error_en: String(en == null || en === '' ? ar : en) }, o.extra || {});
  const headers = Object.assign({ 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' }, o.headers || {});
  try {
    res.writeHead(status || 400, headers);
    return res.end(JSON.stringify(body));
  } catch (e) { try { return res.end(); } catch (e2) { return undefined; } }
}
module.exports = { sendErr };
