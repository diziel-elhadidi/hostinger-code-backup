import io

# ---------- cargo.js ----------
p = "cargo.js"
s = io.open(p, encoding="utf-8").read()


def rep(a, b, src=None):
    global s
    assert s.count(a) == 1, "COUNT %d :: %s" % (s.count(a), a[:70])
    s = s.replace(a, b, 1)


rep("const D = require('./db');",
    "const D = require('./db');\ntry { D.db.exec('CREATE TABLE IF NOT EXISTS cargo_trucks (cargo TEXT NOT NULL, truck TEXT NOT NULL, PRIMARY KEY(cargo,truck))'); } catch (e) {}")

rep("const mapOf = () => {",
    "const truckMap = () => { const m = {}; for (const r of D.db.prepare('SELECT cargo, truck FROM cargo_trucks').all()) (m[r.cargo] || (m[r.cargo] = [])).push(r.truck); return m; };\nconst mapOf = () => {")

# GET /api/cargo/active
rep("    const m = mapOf();\n    return send(res, 200, { cargo: cargoList(false).map(c => ({ code: c.code, name_ar: c.name_ar, name_en: c.name_en, trailers: m[c.code] || [] })), trailers: trailerList(false).map(t => ({ code: t.code, name_ar: t.name_ar })) }), true;",
    "    const m = mapOf(); const mt = truckMap();\n    return send(res, 200, { cargo: cargoList(false).map(c => ({ code: c.code, name_ar: c.name_ar, name_en: c.name_en, trailers: m[c.code] || [], trucks: mt[c.code] || [] })), trailers: trailerList(false).map(t => ({ code: t.code, name_ar: t.name_ar })) }), true;")

# GET /api/cargo
rep("    const m = mapOf();\n    return send(res, 200, { cargo: cargoList(true).map(c => Object.assign({}, c, { trailers: m[c.code] || [] })), trailers: trailerList(true), map: m }), true;",
    "    const m = mapOf(); const mt = truckMap();\n    return send(res, 200, { cargo: cargoList(true).map(c => Object.assign({}, c, { trailers: m[c.code] || [], trucks: mt[c.code] || [] })), trailers: trailerList(true), map: m, truck_types: (D.getSettings().lists.truck_types || []) }), true;")

# POST /api/cargo — vehicle mapping
rep("    if (Array.isArray(body.trailers)) { D.db.prepare('DELETE FROM cargo_trailers WHERE cargo=?').run(code); for (const t of body.trailers) D.db.prepare('INSERT OR IGNORE INTO cargo_trailers (cargo,trailer) VALUES (?,?)').run(code, String(t)); }",
    "    if (Array.isArray(body.trailers)) { D.db.prepare('DELETE FROM cargo_trailers WHERE cargo=?').run(code); for (const t of body.trailers) D.db.prepare('INSERT OR IGNORE INTO cargo_trailers (cargo,trailer) VALUES (?,?)').run(code, String(t)); }\n    if (Array.isArray(body.trucks)) {   // المركبات المطابقة: أنواع الشاحنات من إعدادات النظام\n      const allowed = new Set(D.getSettings().lists.truck_types || []); D.db.prepare('DELETE FROM cargo_trucks WHERE cargo=?').run(code);\n      for (const t of body.trucks) if (allowed.has(String(t))) D.db.prepare('INSERT OR IGNORE INTO cargo_trucks (cargo,truck) VALUES (?,?)').run(code, String(t));\n    }")

io.open(p, "w", encoding="utf-8").write(s)
print("cargo.js patched")

# ---------- public/app.js ----------
p = "public/app.js"
s = io.open(p, encoding="utf-8").read()

rep("canWrite ? h('button', { class: 'btn', onclick: () => ctForm(tab, null, d, draw) }, '+ نوع جديد') : null",
    "canWrite ? h('button', { class: 'btn', onclick: () => ctForm(tab, null, d, draw) }, tab === 'cargo' ? '+ إضافة نوع' : '+ إضافة نوع مقطورة') : null")

rep("h('div', { class: 'head' }, h('h2', {}, 'أنواع البضاعة والمقطورات'),",
    "h('div', { class: 'head' }, h('h2', {}, 'أنواع الشحنات (البضاعة) والمقطورات'),")

rep("h('p', { class: 'muted' }, 'القايمة دي هي المصدر الوحيد في كل مكان: إنشاء الشحنة، ترشيح الشاحنات، الفلاتر، وصفحة الهبوط.",
    "h('p', { class: 'muted' }, 'القايمة دي هي المصدر الوحيد في كل مكان: إنشاء الشحنة، ترشيح الشاحنات، الفلاتر، وصفحة الهبوط. وكل نوع ليه المركبات المطابقة ليه (أنواع الشاحنات) والمقطورات المقبولة.",)

rep("      h('td', {}, (c.trailers || []).map(t => trName[t] || t).join(' • ') || h('span', { class: 'muted' }, 'مفيش ربط')),",
    "      h('td', {}, (c.trucks || []).length ? (c.trucks || []).join(' • ') : h('span', { class: 'muted' }, 'مفيش مركبات مربوطة')),\n      h('td', {}, (c.trailers || []).map(t => trName[t] || t).join(' • ') || h('span', { class: 'muted' }, 'مفيش ربط')),")

rep("tbl(['الكود', 'الاسم بالعربي', 'English', 'المركبات المطابقة', 'الحالة', ''], cargoRows)",
    "tbl(['الكود', 'الاسم بالعربي', 'English', 'المركبات المطابقة', 'المقطورات المقبولة', 'الحالة', ''], cargoRows)")

# form: vehicle checkboxes
rep("  const trBoxes = kind === 'cargo' ?",
    "  const tkBoxes = kind === 'cargo' ? h('div', { style: 'display:flex;flex-wrap:wrap;gap:10px;margin-top:6px' }, ((d.truck_types || []).length ? d.truck_types : []).map(t => h('label', { class: 'chk' }, h('input', { type: 'checkbox', 'data-tk': t, checked: row && (row.trucks || []).includes(t) ? '' : null }), ' ' + t))) : null;\n  const trBoxes = kind === 'cargo' ?")

rep("    kind === 'cargo' ? h('label', {}, 'أنواع المقطورات المقبولة (الترشيح بيطابقها)') : null, trBoxes,",
    "    kind === 'cargo' ? h('label', {}, 'المركبات المطابقة (أنواع الشاحنات)') : null, tkBoxes,\n    kind === 'cargo' ? h('label', {}, 'أنواع المقطورات المقبولة (الترشيح بيطابقها)') : null, trBoxes,")

rep("    if (kind === 'cargo') payload.trailers = [...document.querySelectorAll('input[data-tr]:checked')].map(x => x.getAttribute('data-tr'));",
    "    if (kind === 'cargo') payload.trailers = [...document.querySelectorAll('input[data-tr]:checked')].map(x => x.getAttribute('data-tr'));\n    if (kind === 'cargo') payload.trucks = [...document.querySelectorAll('input[data-tk]:checked')].map(x => x.getAttribute('data-tk'));")

io.open(p, "w", encoding="utf-8").write(s)
print("app.js patched")
