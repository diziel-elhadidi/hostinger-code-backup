'use strict';
// ============================================================================
// retention.js — UJ-AQC-7: الاحتفاظ بالعميل (تقرير متابعة العملاء)
//   لكل عميل: آخر طلب · عدد الطلبات في آخر ١٢ شهر · متوسط الفترة بين الطلبات · حالة «ساكن».
//   «ساكن» = عدّى X يوم من غير طلب جديد. **X مش في الكود** — بيتقرا من settings.retention_days،
//   والافتراضي ٩٠ يوم لو الإعداد مش متسجل (قرار محمد على الرقم لسه، والقيمة بتتغير من الإعدادات
//   من غير أي تعديل كود). مفيش أي كتابة على بيانات — التقرير قراءة بس.
//   GET /api/retention            التقرير كامل + الإعداد الحالي
//   GET /api/retention?days=120   نفس التقرير بمعيار مختلف (للعرض بس، مش بيحفظ)
// ============================================================================
const D = require('./db');

const VIEW = ['admin', 'executive', 'sales', 'accountant', 'operations', 'ops_mgr', 'reports', 'data'];
const DEFAULT_DAYS = 90;
const canView = (u) => !!u && VIEW.includes(String(u.role || ''));

const days = (S) => {
  const s = S || (() => { try { return D.getSettings() || {}; } catch (e) { return {}; } })();
  const v = Number(s.retention_days);
  return Number.isFinite(v) && v > 0 ? Math.round(v) : DEFAULT_DAYS;
};
const dayOf = (v) => { const s = String(v || '').slice(0, 10); return /^\d{4}-\d{2}-\d{2}$/.test(s) ? s : null; };
const diffDays = (a, b) => Math.round((Date.parse(b + 'T00:00:00Z') - Date.parse(a + 'T00:00:00Z')) / 864e5);
const today = () => { try { return require('./dzday').today(); } catch (e) { return new Date().toISOString().slice(0, 10); } };

// طلبات العميل من جدول العروض (نفس مصدر الشغل) — الملغاة مش بتتحسب
function ordersOf(clientCode, allOffers) {
  return (allOffers || []).filter((o) => String(o.client || '') === String(clientCode) && String(o.status || '') !== 'ملغاة' && dayOf(o.date))
    .map((o) => dayOf(o.date)).sort();
}

function report(opts) {
  const o = opts || {};
  const t = today();
  const X = Number.isFinite(Number(o.days)) && Number(o.days) > 0 ? Math.round(Number(o.days)) : days();
  const S = (() => { try { return D.getSettings() || {}; } catch (e) { return {}; } })();
  const from12 = (() => { const d = new Date(t + 'T00:00:00Z'); d.setUTCFullYear(d.getUTCFullYear() - 1); return d.toISOString().slice(0, 10); })();
  let parties = [], offers = [];
  try { parties = D.db.prepare("SELECT code,name,type,status FROM parties WHERE COALESCE(type,'') LIKE '%عميل%'" + D.noTest('parties')).all(); } catch (e) { parties = []; }
  try { offers = D.db.prepare('SELECT code,client,date,status FROM offers WHERE 1=1' + D.noTest('offers')).all(); } catch (e) { offers = []; }

  const rows = parties.map((p) => {
    const ds = ordersOf(p.code, offers);
    const last = ds.length ? ds[ds.length - 1] : null;
    const in12 = ds.filter((d) => d >= from12);
    let avgGap = null;
    if (ds.length >= 2) { let sum = 0; for (let i = 1; i < ds.length; i++) sum += diffDays(ds[i - 1], ds[i]); avgGap = Math.round(sum / (ds.length - 1)); }
    const idle = last ? diffDays(last, t) : null;
    const state = !last ? 'بدون طلبات' : (idle > X ? 'ساكن' : 'نشط');
    return { client: p.code, name: p.name || p.code, last_order: last, orders_12m: in12.length, orders_total: ds.length,
      avg_gap_days: avgGap, idle_days: idle, state, needs_followup: state === 'ساكن' };
  });
  rows.sort((a, b) => (b.idle_days == null ? -1 : b.idle_days) - (a.idle_days == null ? -1 : a.idle_days));
  return {
    days: X, days_source: Number.isFinite(Number(S.retention_days)) && Number(S.retention_days) > 0 ? 'settings' : 'default',
    days_changeable: true, today: t, count: rows.length,
    sleeping: rows.filter((r) => r.needs_followup).length,
    clients: rows, followup: rows.filter((r) => r.needs_followup),
  };
}

async function route(ctx) {
  const { req, res, p, method, u, send, forbid, url } = ctx;
  if (!p || p[0] !== 'retention') return false;
  if (method !== 'GET' && method !== 'HEAD') return false;
  if (!canView(u)) throw forbid('تقرير الاحتفاظ للمكتب والإدارة والمبيعات');
  const q = new URL(String(url || ''), 'http://x').searchParams;
  const d = q.get('days');
  return send(res, 200, report(d ? { days: Number(d) } : {})), true;
}

module.exports = { route, report, days, canView, DEFAULT_DAYS, VIEW };
