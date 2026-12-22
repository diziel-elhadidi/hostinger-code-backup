'use strict';
// TG-01 (2026-12-22): بوت تليجرام واحد لرسائل التشغيل.
// قبل كده ٤ ملفات (monitor/alert · adminwatch · payreview · telegrambot.notifyOps) كل واحدة كانت بتبعت لوحدها،
// وبترجع لتوكن بوت الموردين/المستشار (TELEGRAM_BOT_TOKEN / ADVISOR_TELEGRAM_BOT_TOKEN) — يعني رسائل
// التشغيل الداخلية بتخرج من بوت بيكلّم الموردين. ده خلط قنوات وفتح نطاق مش نطاقه.
// دلوقتي: بوت مستقل بمتغيرين بس — OPS_TELEGRAM_TOKEN و OPS_CHAT_ID. مفيش أي رجوع لتوكن الموردين.
// لو المتغيرين مش موجودين: الرسالة بتتسجل في قاعدة البيانات/التدقيق (via=noenv) ومفيش إرسال — مش بنكسر الصمت بالكذب.
const SEND_URL = (t) => 'https://api.telegram.org/bot' + t + '/sendMessage';

function target(env) {
  const e = env || process.env;
  const token = String(e.OPS_TELEGRAM_TOKEN || e.MONITOR_TELEGRAM_TOKEN || '').trim();
  const chat = String(e.OPS_CHAT_ID || e.MONITOR_CHAT_ID || '').trim();
  return (token && chat) ? { token, chat } : { token: '', chat: '' };
}

function configured(env) { const t = target(env); return !!(t.token && t.chat); }

// opts: { env, fetch } — بيرجّع { via: 'ops'|'noenv', ok, status?, desc?, error? }
async function send(text, opts) {
  const o = opts || {};
  const t = target(o.env);
  if (!t.token || !t.chat) return { via: 'noenv', ok: false };
  const f = o.fetch || global.fetch;
  try {
    const r = await f(SEND_URL(t.token), {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ chat_id: t.chat, text: String(text == null ? '' : text).slice(0, 4000), disable_web_page_preview: true }),
      signal: AbortSignal.timeout(10000),
    });
    const j = await r.json().catch(() => null);
    return { via: 'ops', ok: !!(j && j.ok), status: r.status, desc: (j && j.description) || null };
  } catch (e) {
    return { via: 'ops', ok: false, error: String((e && e.message) || e).slice(0, 120) };
  }
}

// أسماء المتغيرات اللي بيقراها — التقارير بتقول اسم المفتاح بس، مش قيمته
const ENV_NAMES = ['OPS_TELEGRAM_TOKEN', 'OPS_CHAT_ID'];

module.exports = { target, configured, send, ENV_NAMES };
