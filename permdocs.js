'use strict';
// ============================================================================
// permdocs.js — قسم التوثيق: جدول بكل دور وصلاحياته، ومين يقدر يعمل إيه.
//
// نسختان من نفس المصدر (permissions.js TABLE):
//   • داخلي  (/api/permissions/doc?view=internal) — كل صف، مع مصدره في الكود (src)،
//     ومسارات التقييم، وأرقام التشغيل من القاعدة (حسابات · منح سارية · تصاريح مالية).
//   • خارجي  (/api/permissions/doc?view=external) — للمستثمرين والشركاء: وصف الدور والقدرات
//     بالعربي والإنجليزي، من غير أي اسم حساب، ومن غير أرقام تشغيل أو تفاصيل أمنية.
//
// القاعدة الملزمة: **الخارجي ما يقولش أكتر من اللي الداخلي يثبته** — كل صف خارجي لازم يكون
// موجود في الداخلي (بيتفرّع منه بالكود)، والتيست بيثبتها.
//
// كل الأرقام من القاعدة. مفيش رقم مكتوب بالإيد، ومفيش تقدير.
// ============================================================================
const P = require('./permissions');

const GROUPS = {
  screen: { ar: 'شاشات الكيانات', en: 'Entity screens' },
  it: { ar: 'أقسام IT', en: 'IT sections' },
  fin: { ar: 'الصلاحيات المالية', en: 'Finance permissions' },
  party: { ar: 'صلاحيات الطرف (تطبيق الشريك والبوابة)', en: 'Party permissions (partner app and portal)' },
  money: { ar: 'قوائم الأدوار المالية', en: 'Money role lists' },
  team: { ar: 'أدوار الفريق', en: 'Team roles' },
  vendor: { ar: 'أدوار المورد والتاجر', en: 'Supplier and merchant roles' },
  comp: { ar: 'سقوف التعويضات', en: 'Compensation caps' },
  admin: { ar: 'بوابات إدارية', en: 'Administrative gates' },
};

// الصفوف اللي بتطلع للخارج: القدرات التنظيمية بس. مفيش أقسام IT ولا بوابات إدارية ولا مالية.
const EXTERNAL_KINDS = ['screen', 'party', 'money', 'team', 'vendor', 'comp'];

function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }

// ---- أرقام من القاعدة بس ----
function counts() {
  const DB = require('./db');
  const q = (sql) => { try { return DB.db.prepare(sql).get() || {}; } catch (e) { return {}; } };
  const usersByRole = (() => { try { return DB.db.prepare("SELECT COALESCE(NULLIF(TRIM(role),''),'(بدون)') AS role, COUNT(*) AS n FROM users WHERE COALESCE(active,1)=1 GROUP BY 1 ORDER BY n DESC").all(); } catch (e) { return []; } })();
  return {
    users: q('SELECT COUNT(*) AS n FROM users WHERE COALESCE(active,1)=1').n || 0,
    usersByRole,
    capGrants: q("SELECT COUNT(*) AS n FROM caps WHERE revoked_at IS NULL AND (expires_at IS NULL OR expires_at > datetime('now'))").n || 0,
    itGrants: q('SELECT COUNT(*) AS n FROM admin_grants WHERE revoked_at IS NULL AND expires_at > ' + Date.now()).n || 0,
    finPermits: q('SELECT COUNT(*) AS n FROM fin_permits WHERE active=1').n || 0,
    entities: Object.keys((() => { try { return require('./meta').entities || {}; } catch (e) { return {}; } })()).length,
  };
}

function rowsFor(view) {
  const all = P.all();
  if (view === 'external') return all.filter((r) => EXTERNAL_KINDS.includes(r.kind));
  return all;
}

// مين عنده الصلاحية: من الجدول (قوايم الأدوار) — مش من منح فردية.
function rolesOf(row) { return P.rolesFor(row.key); }

// ============================================================================
// الرسم
// ============================================================================
function render(opts) {
  const view = opts && opts.view === 'external' ? 'external' : 'internal';
  const lang = opts && opts.lang === 'en' ? 'en' : 'ar';
  const ar = lang === 'ar';
  const T = (a, b) => (ar ? a : b);
  const rows = rowsFor(view);
  const C = counts();
  const roles = P.roleUniverse().filter((r) => r && r !== 'seed');

  // تجميع بالصلاحية
  const byKind = new Map();
  for (const r of rows) { if (!byKind.has(r.kind)) byKind.set(r.kind, []); byKind.get(r.kind).push(r); }

  // تجميع بالدور
  const byRole = new Map();
  for (const r of roles) byRole.set(r, []);
  for (const r of rows) for (const role of rolesOf(r)) { if (!byRole.has(role)) byRole.set(role, []); byRole.get(role).push(r); }

  const other = view === 'external' ? 'internal' : 'external';
  const otherLang = ar ? 'en' : 'ar';
  const qs = (o) => '?' + Object.entries(o).map(([k, v]) => k + '=' + encodeURIComponent(v)).join('&');

  const css = `
  :root{--ink:#12232b;--mut:#5b7480;--line:#dbe4e8;--bg:#f7fafb;--acc:#1B2A31;--chip:#eef4f6}
  *{box-sizing:border-box}
  body{margin:0;font:15px/1.65 system-ui,"Segoe UI",Tahoma,Arial,sans-serif;color:var(--ink);background:var(--bg)}
  header{background:var(--acc);color:#fff;padding:22px 26px}
  header h1{margin:0 0 4px;font-size:22px;font-weight:700}
  header .sub{opacity:.85;font-size:13px}
  nav{padding:12px 26px;background:#fff;border-bottom:1px solid var(--line);display:flex;gap:14px;flex-wrap:wrap;font-size:13px}
  nav a{color:#0b5c73;text-decoration:none;border:1px solid var(--line);padding:4px 10px;border-radius:999px}
  main{padding:22px 26px 60px;max-width:1200px}
  h2{font-size:18px;margin:30px 0 10px;border-inline-start:5px solid var(--acc);padding-inline-start:10px}
  h3{font-size:15px;margin:18px 0 6px;color:var(--mut)}
  table{width:100%;border-collapse:collapse;background:#fff;border:1px solid var(--line);border-radius:10px;overflow:hidden}
  th,td{padding:8px 10px;border-bottom:1px solid var(--line);vertical-align:top;text-align:start;font-size:13.5px}
  th{background:var(--chip);font-weight:600}
  tr:last-child td{border-bottom:0}
  .chip{display:inline-block;background:var(--chip);border:1px solid var(--line);border-radius:999px;padding:1px 9px;margin:1px 3px 1px 0;font-size:12px}
  .src{color:var(--mut);font-size:12px;direction:ltr;text-align:start;unicode-bidi:plaintext}
  .kpi{display:flex;gap:14px;flex-wrap:wrap;margin:14px 0 4px}
  .kpi div{background:#fff;border:1px solid var(--line);border-radius:10px;padding:10px 14px;min-width:130px}
  .kpi b{display:block;font-size:20px}
  .kpi span{color:var(--mut);font-size:12px}
  .note{background:#fff;border:1px solid var(--line);border-radius:10px;padding:12px 14px;color:var(--mut);font-size:13px}
  @media print{nav{display:none}body{background:#fff}main{padding:0}header{background:#fff;color:#000;border-bottom:2px solid #000}}
  `;

  const head = `<!doctype html><html lang="${lang}" dir="${ar ? 'rtl' : 'ltr'}"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(T('دليل الصلاحيات — ديزل', 'Permissions guide — Diziel'))}</title><style>${css}</style></head><body>
<header><h1>${esc(T('دليل الصلاحيات', 'Permissions guide'))}</h1>
<div class="sub">${esc(view === 'internal' ? T('النسخة الداخلية — كل الصلاحيات ومصدرها في الكود وأرقام التشغيل', 'Internal edition — every permission with its code source and live counts') : T('النسخة الخارجية — القدرات التنظيمية للمستثمرين والشركاء', 'External edition — organisational capabilities for investors and partners'))}</div></header>
<nav>
 <a href="${qs({ view: other, lang })}">${esc(view === 'internal' ? T('النسخة الخارجية', 'External edition') : T('النسخة الداخلية', 'Internal edition'))}</a>
 <a href="${qs({ view, lang: otherLang })}">${esc(ar ? 'English' : 'العربية')}</a>
 <a href="${qs({ view, lang, format: 'md' })}">${esc(T('تنزيل Markdown', 'Download Markdown'))}</a>
 <a href="javascript:window.print()">${esc(T('طباعة / PDF', 'Print / PDF'))}</a>
</nav><main>`;

  const kpis = `<div class="kpi">
 <div><b>${roles.length}</b><span>${esc(T('دور معرّف', 'defined roles'))}</span></div>
 <div><b>${rows.length}</b><span>${esc(T('صلاحية موثّقة', 'documented permissions'))}</span></div>
 <div><b>${C.entities}</b><span>${esc(T('كيان في النظام', 'system entities'))}</span></div>
 ${view === 'internal' ? `<div><b>${C.users}</b><span>${esc(T('حساب نشط', 'active accounts'))}</span></div>
 <div><b>${C.capGrants}</b><span>${esc(T('منحة صلاحية سارية', 'active permission grants'))}</span></div>
 <div><b>${C.itGrants}</b><span>${esc(T('منحة قسم IT سارية', 'active IT section grants'))}</span></div>
 <div><b>${C.finPermits}</b><span>${esc(T('تصريح مالي معتمد', 'approved finance permits'))}</span></div>` : ''}
 </div>`;

  const rule = `<p class="note">${esc(T(
    'القاعدة: كل سطر هنا مقروء من جدول الصلاحيات الواحد في النظام (permissions.js). النسخة الخارجية بتعرض نفس الصلاحيات من غير أسماء حسابات ولا أرقام تشغيل ولا تفاصيل أمنية — يعني ما بتقولش أكتر من اللي النسخة الداخلية بتثبته.',
    'Rule: every line here is read from the single permissions table (permissions.js). The external edition shows the same permissions without account names, operational counts or security detail — so it never claims more than the internal edition proves.'))}</p>`;

  // ---- الأدوار ----
  let roleHtml = `<h2>${esc(T('الأدوار وصلاحياتها', 'Roles and their permissions'))}</h2>
  <table><thead><tr><th>${esc(T('الدور', 'Role'))}</th><th>${esc(T('عدد الصلاحيات', 'Permissions'))}</th><th>${esc(T('أهم القدرات', 'Main capabilities'))}</th></tr></thead><tbody>`;
  for (const [role, list] of byRole) {
    const lbl = P.roleLabel(role);
    const top = list.slice(0, 14).map((r) => `<span class="chip">${esc(ar ? r.label_ar : r.label_en)}</span>`).join('');
    roleHtml += `<tr><td><b>${esc(ar ? lbl.ar : lbl.en)}</b><div class="src">${esc(role)}</div></td><td>${list.length}</td><td>${top}${list.length > 14 ? ' …' : ''}</td></tr>`;
  }
  roleHtml += '</tbody></table>';

  // ---- الصلاحيات ----
  let permHtml = `<h2>${esc(T('الصلاحيات ومين يقدر عليها', 'Permissions and who holds them'))}</h2>`;
  for (const [kind, list] of byKind) {
    const g = GROUPS[kind] || { ar: kind, en: kind };
    permHtml += `<h3>${esc(ar ? g.ar : g.en)} — ${list.length}</h3><table><thead><tr><th>${esc(T('الصلاحية', 'Permission'))}</th><th>${esc(T('الأدوار', 'Roles'))}</th>${view === 'internal' ? `<th>${esc(T('المصدر في الكود', 'Source in code'))}</th>` : ''}</tr></thead><tbody>`;
    for (const r of list) {
      const who = rolesOf(r);
      permHtml += `<tr><td>${esc(ar ? r.label_ar : r.label_en)}<div class="src">${esc(r.key)}</div></td><td>${who.length ? who.map((x) => `<span class="chip">${esc(x)}</span>`).join('') : `<span class="src">${esc(T('بمنح صريح بس', 'explicit grant only'))}</span>`}</td>${view === 'internal' ? `<td class="src">${esc(r.src || '')}</td>` : ''}</tr>`;
    }
    permHtml += '</tbody></table>';
  }

  const foot = `<p class="note" style="margin-top:26px">${esc(T('اتولّد من الجدول الواحد — أي تعديل على الصلاحيات بيظهر هنا تلقائيًا.', 'Generated from the single table — any permission change appears here automatically.'))}</p>`;

  return head + kpis + rule + roleHtml + permHtml + foot + '</main></body></html>';
}

// ---- نسخة Markdown (للتنزيل والمشاركة) ----
function renderMarkdown(opts) {
  const view = opts && opts.view === 'external' ? 'external' : 'internal';
  const lang = opts && opts.lang === 'en' ? 'en' : 'ar';
  const ar = lang === 'ar';
  const rows = rowsFor(view);
  const out = [];
  out.push(ar ? '# دليل الصلاحيات — ديزل' : '# Permissions guide — Diziel');
  out.push('');
  out.push(ar ? ('النسخة: ' + (view === 'internal' ? 'داخلية' : 'خارجية')) : ('Edition: ' + view));
  out.push('');
  const byKind = new Map();
  for (const r of rows) { if (!byKind.has(r.kind)) byKind.set(r.kind, []); byKind.get(r.kind).push(r); }
  for (const [kind, list] of byKind) {
    const g = GROUPS[kind] || { ar: kind, en: kind };
    out.push('## ' + (ar ? g.ar : g.en));
    out.push('');
    out.push('| ' + (ar ? 'الصلاحية' : 'Permission') + ' | ' + (ar ? 'الأدوار' : 'Roles') + ' |' + (view === 'internal' ? ' ' + (ar ? 'المصدر' : 'Source') + ' |' : ''));
    out.push('|---|---|' + (view === 'internal' ? '---|' : ''));
    for (const r of list) {
      const who = rolesOf(r).join(', ') || (ar ? 'بمنح صريح بس' : 'explicit grant only');
      out.push('| ' + (ar ? r.label_ar : r.label_en) + ' | ' + who + ' |' + (view === 'internal' ? ' `' + (r.src || '') + '` |' : ''));
    }
    out.push('');
  }
  return out.join('\n');
}

// ============================================================================
// الراوت
// ============================================================================
async function route(ctx) {
  const { p, method, u, send } = ctx;
  if (!p || p[0] !== 'permissions' || p[1] !== 'doc') return false;
  if (method !== 'GET') { send(ctx.res, 405, { error: 'الطريقة غير مسموحة' }); return true; }
  if (!u) { send(ctx.res, 401, { error: 'سجّل الدخول' }); return true; }
  let q = null; try { q = ctx.url && ctx.url.searchParams; } catch (e) { q = null; }
  const view = String((q && q.get('view')) || 'internal') === 'external' ? 'external' : 'internal';
  const lang = String((q && q.get('lang')) || 'ar') === 'en' ? 'en' : 'ar';
  const format = String((q && q.get('format')) || 'html');
  if (view === 'internal' && !P.can(u, 'perms:doc:internal')) {
    // الداخلي فيه مصدر كل صلاحية وتفاصيل أمنية — للأدمن والتنفيذي والمالك.
    send(ctx.res, 403, { error: 'النسخة الداخلية من دليل الصلاحيات للإدارة فقط' });
    return true;
  }
  if (format === 'json') { send(ctx.res, 200, { view, lang, rows: rowsFor(view).map((r) => ({ key: r.key, kind: r.kind, roles: rolesOf(r), ar: r.label_ar, en: r.label_en, src: view === 'internal' ? r.src : undefined })), counts: view === 'internal' ? counts() : undefined }); return true; }
  if (format === 'md') {
    const body = renderMarkdown({ view, lang });
    try { ctx.res.writeHead(200, { 'Content-Type': 'text/markdown; charset=utf-8', 'Cache-Control': 'no-store' }); ctx.res.end(body); } catch (e) { send(ctx.res, 200, { markdown: body }); }
    return true;
  }
  const body = render({ view, lang });
  try { ctx.res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' }); ctx.res.end(body); } catch (e) { send(ctx.res, 200, { html: body }); }
  return true;
}

module.exports = { route, render, renderMarkdown, rowsFor, counts, GROUPS, EXTERNAL_KINDS };
