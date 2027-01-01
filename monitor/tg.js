'use strict';
// monitor/tg.js — المرسل الوحيد لتنبيهات غرفة التحكم (TG-01).
//
// العيب القديم: التنبيهات كانت متوزعة على ٤ ملفات، وكلها بترجع لتوكن بوت الموردين
// (TELEGRAM_BOT_TOKEN) وشات الأدمن (ADMIN_CHAT_ID) لو متغيرات المراقبة فاضية.
// النتيجة: تنبيه التشغيل بيتلخبط مع محادثات الموردين، وأي تغيير في توكن الموردين
// بيوقف تنبيهات النظام من غير ما حد ياخد باله.
//
// الحل: بوت مستقل وشات مستقل — MONITOR_TELEGRAM_TOKEN + MONITOR_CHAT_ID — ومفيش رجوع
// لأي متغير تاني. لو الإعداد ناقص، الإرسال بيقول noenv صريح بدل ما يبعت من التوكن الغلط.
const API = 'https://api.telegram.org/bot';

function envOf(o) { return (o && o.env) || process.env; }

// MONITOR-SECRETS-FIRST (١ يناير ٢٠٢٧، أمر main — قرار محمد): التوكن وشات الآيدي في خزنة
//   الأسرار (`secrets_registry` + `settings` مشفّر) **الأول**، و`process.env` احتياطي بس.
//   السبب: التوكن في env على سيرفر واحد بس، وأي سيرفر تاني أو أي إعادة تركيب بيفقدوه في صمت،
//   والنسخ الاحتياطي بياخد القاعدة معاها فالسر بيفضل مربوط بالنسخة. اسم واحد: MONITOR_TELEGRAM_TOKEN.
//   (كان فيه TELEGRAM_BOT_TOKEN لتوكن بوت الموردين — ده مش بتاع التنبيهات ومالوش علاقة بيها.)
function secVal(name) {
  try {
    const S = require('../secrets');
    if (!S || typeof S.get !== 'function') return '';
    const v = S.get(name, { actor: 'monitor/tg', why: 'alert sender config' });
    return v == null ? '' : String(v).trim();
  } catch (e) { return ''; }   // خزنة مش متاحة (أو مفتاح مش مضبوط) — بنرجع للـenv بدل ما نقع
}

function target(env) {
  const e = env || process.env;
  return {
    token: secVal('MONITOR_TELEGRAM_TOKEN') || String(e.MONITOR_TELEGRAM_TOKEN || '').trim(),
    chat: secVal('MONITOR_CHAT_ID') || String(e.MONITOR_CHAT_ID || '').trim(),
  };
}

// أسماء المتغيرات الناقصة — بتتطبع في السجل بدل ما التنبيه يضيع في صمت
function missing(env) {
  const t = target(env);
  const out = [];
  if (!t.token) out.push('MONITOR_TELEGRAM_TOKEN');
  if (!t.chat) out.push('MONITOR_CHAT_ID');
  return out;
}

function configured(env) { return missing(env).length === 0; }

function dry(env) { return String((env || process.env).MONITOR_DRY || '') === '1'; }

// TG-09: التنبيهات تطلع من برود بس. على التيست/ستيدج (DZ_STAGING_NO_JOBS=1) كل نداء بيرجع
// «staging» ومش بيتبعت — عشان أي دخول أدمن أو عطل تجربة ما يزعجش غرفة التحكم الحقيقية.
// MONITOR_ALERTS_ON_STAGING=1 للتدريبات اللي عايزة رسالة حقيقية من التيست.
function staging(env) { return String((env || process.env).DZ_STAGING_NO_JOBS || '') === '1'; }

function allowed(env) { return !staging(env) || String((env || process.env).MONITOR_ALERTS_ON_STAGING || '') === '1'; }

// opts: { env, fetch }
async function send(text, o) {
  const env = envOf(o);
  if (!allowed(env)) return { via: 'staging', ok: false };
  if (dry(env)) return { via: 'dry', ok: false };
  const t = target(env);
  if (!t.token || !t.chat) return { via: 'noenv', ok: false, missing: missing(env) };
  const f = (o && o.fetch) || global.fetch;
  try {
    const r = await f(API + t.token + '/sendMessage', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ chat_id: t.chat, text, disable_web_page_preview: true }),
      signal: AbortSignal.timeout(10000),
    });
    const j = await r.json().catch(() => null);
    return { via: 'telegram', ok: !!(j && j.ok), status: r.status };
  } catch (e) {
    return { via: 'telegram', ok: false, error: String((e && e.message) || e).slice(0, 120) };
  }
}

module.exports = { API, target, missing, configured, dry, staging, allowed, send };
