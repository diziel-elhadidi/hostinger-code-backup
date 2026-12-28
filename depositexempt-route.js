'use strict';
/**
 * depositexempt-route.js — مسار الإعفاء اليدوي من الديبوزيت (لوحة التحكم).
 *
 * مصدر القرار: محمد ٢٨ ديسمبر ٨:٠٧م (عبر main) — الإعفاء قرار يدوي على عميل محدد، للمالك/الإدارة بس،
 * بسبب، وساري لحد ما يتشال، وكل إعفاء/إلغاء في التدقيق. وmain ٩:١٠م: الراوت في ملف جديد + سطر
 * تسجيل واحد في server.js.
 *
 *   GET  /api/admin/deposit-exempt?party=CODE     → حالة الإعفاء
 *   POST /api/admin/deposit-exempt                → { party, reason } إعفاء
 *   POST /api/admin/deposit-exempt/revoke         → { party, reason } إلغاء
 *
 * الصلاحية بتتحقق جوه الملف (مش في server.js) — الإدارة/المالك بس، والمحاسب مرفوض.
 */
const EX = require('./depositexempt');

const MANAGERS = ['admin', 'owner', 'management'];

function route(ctx) {
  const { p, method, u, send, readBody, bad, forbid } = ctx;
  if (!Array.isArray(p)) return false;
  if (p[0] !== 'admin' || p[1] !== 'deposit-exempt') return false;
  const revoke = p[2] === 'revoke';
  const role = String((u && u.role) || '');
  if (MANAGERS.indexOf(role) < 0) throw forbid('الإعفاء من الديبوزيت للمالك/الإدارة بس.');

  if (method === 'GET' && !revoke) {
    const q = String((ctx.url || '').split('?')[1] || '');
    const party = (q.match(/(?:^|&)party=([^&]*)/) || [])[1] || '';
    const row = EX.activeFor(require('./db').db, decodeURIComponent(party));
    return send(ctx.res, 200, { ok: true, party: decodeURIComponent(party), exempt: !!row, exemption: row ? { by: row.granted_by, at: row.granted_at, reason: row.reason } : null }), true;
  }
  if (method !== 'POST') throw bad('استخدم POST.');
  return (async () => {
    const b = (await readBody(ctx.req, 4000)) || {};
    const db = require('./db');
    const audit = (who, action, entity, code, detail) => { try { require('./db').audit(who, action, entity, code, detail); } catch (e) {} };
    if (revoke) {
      EX.revoke(db.db, b.party, { role: role, by: (u && u.username) || null, reason: b.reason, at: new Date().toISOString() }, { audit: audit });
      return send(ctx.res, 200, { ok: true, revoked: true, party: b.party }), true;
    }
    const row = EX.grant(db.db, { party: b.party, reason: b.reason, role: role, by: (u && u.username) || null, at: new Date().toISOString() }, { audit: audit });
    return send(ctx.res, 200, { ok: true, exempt: true, party: b.party, by: row.granted_by, at: row.granted_at }), true;
  })();
}

module.exports = { route, MANAGERS };
