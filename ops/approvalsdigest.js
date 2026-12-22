'use strict';
// ops/approvalsdigest.js — ملخص الموافقات المعلقة كل ساعة على غرفة التحكم (TG-06).
//
// العيب القديم: payreview.js بيبعت ملخص الدفعات المعلقة بس، ومفيش أي ملخص للموافقات
// المعلقة (حسابات · مستندات · عروض). الطلب ممكن يقعد أيام مستني اعتماد ومحدش شايفه.
//
// القاعدة: لو مفيش معلّق → مفيش رسالة (ما نزعجش الغرفة كل ساعة بالفاضي).
// لو فيه → رسالة واحدة فيها العدد لكل نوع وأقدم معلّق.
const PENDING = 'بانتظار الموافقة';
const LABELS = { parties: 'حسابات/أطراف', documents: 'مستندات', offers: 'عروض/طلبات', trucks: 'شاحنات', trailers: 'مقطورات', drivers: 'سواقين', operations: 'عمليات', employees: 'موظفين' };

function labelOf(M, e) {
  if (LABELS[e]) return LABELS[e];
  try { const m = (M.entities || {})[e] || {}; return m.title || m.name || e; } catch (x) { return e; }
}

function pendingByEntity(D) {
  let M = { entities: {} };
  try { M = require('../meta'); } catch (e) { M = { entities: {} }; }
  const ents = Object.keys(M.entities || {}).filter((e) => M.entities[e] && M.entities[e].approvable);
  const rows = [];
  for (const e of ents) {
    try {
      // 2026-12-22 (أمر main): صفوف التيست مش موافقات حقيقية — متتحسبش في الملخص
      const _cols = D.db.prepare('PRAGMA table_info("' + e + '")').all().map((c) => c.name);
      const _testFilter = _cols.indexOf('is_test') >= 0 ? " AND COALESCE(TRIM(CAST(is_test AS TEXT)),'') NOT IN ('1','1.0','true')" : '';
      const r = D.db.prepare('SELECT COUNT(*) c, MIN(created_at) oldest FROM "' + e + '" WHERE approval=?' + _testFilter).get(PENDING);
      const n = Number((r && r.c) || 0);
      if (n) rows.push({ entity: e, label: labelOf(M, e), count: n, oldest: (r && r.oldest) || null });
    } catch (x) { /* كيان مش موجود في القاعدة */ }
  }
  rows.sort((a, b) => b.count - a.count);
  return rows;
}

function ageDays(iso, now) {
  const t = Date.parse(String(iso || ''));
  if (!t) return null;
  return Math.max(0, Math.round((Number(now || Date.now()) - t) / 86400000));
}

function text(rows, now) {
  const total = rows.reduce((s, r) => s + r.count, 0);
  const lines = ['إجمالي المعلّق: ' + total].concat(rows.map((r) => {
    const a = ageDays(r.oldest, now);
    return '• ' + r.label + ': ' + r.count + (a == null ? '' : ' (أقدم واحد مستني ' + a + ' يوم)');
  }));
  lines.push('الرابط: /staff/#/approvals');
  return lines.join('\n');
}

// opts: { D, now, send }
async function tick(opts) {
  const o = opts || {};
  const D = o.D || require('../db');
  const now = Number(o.now || Date.now());
  const rows = pendingByEntity(D);
  const total = rows.reduce((s, r) => s + r.count, 0);
  if (!total) return { sent: false, reason: 'none', total: 0 };
  const send = o.send || ((x) => require('../monitor/alert').send(x));
  const body = text(rows, now);
  const res = await send({ D, key: 'approvals:hourly', level: 'info', title: 'موافقات معلقة — ' + total, body, dedupe_minutes: 0, now });
  return { sent: !!(res && res.sent), total, rows, via: res && res.via };
}

module.exports = { tick, pendingByEntity, text, PENDING };
