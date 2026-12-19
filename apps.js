'use strict';
// تاب «التطبيقات»: كل تطبيق بمراحله والدليل. جدول app_stages هو مصدر الحالة، والدليل بيتقرأ من الملفات نفسها
const fs = require('node:fs'); const path = require('node:path');
const PUB = path.join(__dirname, 'public');
const ART = {   // أين يوجد أثر كل تطبيق فعليًا (مسار البناء + ملف الحزمة) — هذا تفصيل تقني لا كيان
  client: { apk: 'diziel-client.apk', web: 'app/client' },
  staff: { apk: 'diziel-staff.apk', web: 'app/staff' },
  driver: { apk: 'diziel-partner.apk', web: 'app/partner' },
  partner: { apk: 'diziel-partner.apk', web: 'app/partner' },
  win: { apk: '', web: '' },
};
const APP_SEED = [
  ['client', 'تطبيق العميل'],
  ['staff', 'داشبورد الموظفين'],
  ['driver', 'تطبيق السائق'],
  ['partner', 'بوابة الشريك'],
  ['win', 'نسخة ويندوز'],
];
const OWNER_AGENT = 'وكيل التطوير والاختبار';
const OWNER_HUMAN = 'EM-001';
const STAGES = [[1, 'المواصفات والبنود'], [2, 'البناء (Flutter ويب + موبايل)'], [3, 'الربط بالباك إند (API)'], [4, 'الاختبار'], [5, 'الحزمة (APK)'], [6, 'الرفع على Google Play']];
// الحالة الابتدائية: ما عليه دليل فقط، والباقي «غير متتبَّع» حتى يوضع له دليل
const SEED = {
  client: { 1: ['مؤجل', 'بنود تطبيق الهاتف (٢٣ بندًا) في الخطة — البند ٥٤، والتنفيذ مؤجل'], 6: ['شغال', 'على محمد: بند «رفع تطبيقات ديزل على Google Play»'] },
  staff: { 1: ['مؤجل', 'بنود تطبيق الهاتف (٢٣ بندًا) في الخطة — البند ٥٤، والتنفيذ مؤجل'], 6: ['شغال', 'على محمد: بند «رفع تطبيقات ديزل على Google Play»'] },
  driver: { 6: ['شغال', 'على محمد: بند «رفع تطبيقات ديزل على Google Play»'] },
  partner: { 6: ['شغال', 'على محمد: بند «رفع تطبيقات ديزل على Google Play»'] },
  win: {},
};
const stat = (rel) => { if (!rel) return null; try { const st = fs.statSync(path.join(PUB, rel)); return { at: st.mtime.toISOString().slice(0, 10), mb: Math.round(st.size / 1048576 * 10) / 10 }; } catch { return null; } };
module.exports = (D) => {
  function ensureApps() {
    D.db.exec('CREATE TABLE IF NOT EXISTS apps(key TEXT PRIMARY KEY, name TEXT NOT NULL, owner_agent TEXT, owner_human TEXT, project_code TEXT, status TEXT DEFAULT \'نشط\', created_at TEXT, updated_at TEXT)');
    const n = D.db.prepare('SELECT COUNT(*) n FROM apps').get().n;
    if (!n) { const at = new Date().toISOString(); const ins = D.db.prepare('INSERT OR IGNORE INTO apps(key,name,owner_agent,owner_human,project_code,status,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?)');
      for (const [k, nm] of APP_SEED) ins.run(k, nm, OWNER_AGENT, OWNER_HUMAN, null, 'نشط', at, at); }
  }
  function appsList() {
    ensureApps();
    const rows = D.db.prepare('SELECT key,name,owner_agent,owner_human,project_code,status FROM apps ORDER BY rowid').all();
    const out = [];
    for (const r of rows) {
      const art = ART[r.key] || { apk: '', web: '' };
      const hum = r.owner_human ? D.db.prepare('SELECT code,name FROM employees WHERE code=?').get(r.owner_human) : null;
      out.push({ key: r.key, name: r.name, apk: art.apk, web: art.web, owner_agent: r.owner_agent || '', owner_human: hum ? (hum.name + ' (' + hum.code + ')') : 'بدون مسؤول' });
    }
    return out;
  }
  function ensure() {
    D.db.exec('CREATE TABLE IF NOT EXISTS app_stages(id INTEGER PRIMARY KEY AUTOINCREMENT, app TEXT NOT NULL, stage_no INTEGER NOT NULL, stage_name TEXT NOT NULL, status TEXT, note TEXT, updated_at TEXT, UNIQUE(app,stage_no))');
    const n = D.db.prepare('SELECT COUNT(*) n FROM app_stages').get().n;
    if (!n) { const ins = D.db.prepare('INSERT INTO app_stages(app,stage_no,stage_name,status,note,updated_at) VALUES(?,?,?,?,?,?)'); const at = new Date().toISOString();
      for (const a of appsList()) for (const [no, name] of STAGES) { const s = (SEED[a.key] || {})[no] || ['مش متتبَّع', '']; ins.run(a.key, no, name, s[0], s[1] || '', at); } }
  }
  function list() {
    ensure();
    const rows = D.db.prepare('SELECT app,stage_no,stage_name,status,note FROM app_stages ORDER BY app,stage_no').all();
    const apps = appsList().map((a) => {
      const web = stat(a.web), apk = stat('download/' + a.apk);
      const stages = rows.filter((r) => r.app === a.key).map((r) => {
        let ev = '';
        if (r.stage_no === 2 && web) ev = 'نسخة ويب مبنية — ' + web.at;
        if (r.stage_no === 5 && apk) ev = a.apk + ' — ' + apk.mb + ' ميجا، ' + apk.at;
        const status = (r.stage_no === 2 && web && r.status === 'مش متتبَّع') ? 'تم' : (r.stage_no === 5 && apk && r.status === 'مش متتبَّع') ? 'تم' : r.status;
        return { no: r.stage_no, name: r.stage_name, status: status === 'مش متتبَّع' ? 'غير متتبَّع' : status, note: r.note || '', evidence: ev };
      });
      const done = stages.filter((s) => s.status === 'تم').length;
      const wip = stages.filter((s) => s.status === 'شغال').pop();
      const open = stages.find((s) => s.status !== 'تم');
      return { key: a.key, name: a.name, owner_agent: a.owner_agent, owner_human: a.owner_human, stages, pct: Math.round(done / stages.length * 100),
        now: wip ? 'م' + wip.no + ': ' + wip.name : (open ? 'م' + open.no + ': ' + open.name : 'مكتمل'),
        first_open: open ? 'م' + open.no + ': ' + open.name + ' (' + open.status + ')' : '—',
        blocker: wip ? (wip.note || '') : (open && open.status === 'مؤجل' ? open.note : ''),
        apk: apk ? { at: apk.at, size_mb: apk.mb, file: a.apk } : null };
    });
    return { apps, stages: STAGES.map(([no, name]) => ({ no, name })) };
  }
  function ensureItems() {
    D.db.exec('CREATE TABLE IF NOT EXISTS app_items(id INTEGER PRIMARY KEY AUTOINCREMENT, app_key TEXT NOT NULL, src TEXT NOT NULL, ref TEXT NOT NULL, note TEXT, added_by TEXT, added_at TEXT, UNIQUE(app_key,src,ref))');
    const n = D.db.prepare("SELECT COUNT(*) n FROM app_items").get().n;
    if (!n) {
      const ins = D.db.prepare('INSERT OR IGNORE INTO app_items(app_key,src,ref,note,added_by,added_at) VALUES(?,?,?,?,?,?)');
      const at = new Date().toISOString(); const by = 'جرد آلي من الخطة والمهام وسجل الأعطال';
      for (const id of [54, 61, 167]) ins.run('client', 'plan', String(id), '', by, at);
      for (const code of ['TK-069', 'TK-014', 'TK-015']) ins.run('client', 'task', code, '', by, at);
      for (const r of D.db.prepare("SELECT id FROM dev_defects WHERE title LIKE '%تطبيق%' OR title LIKE '%موبايل%' OR title LIKE '%PWA%' OR screen LIKE '%موبايل%'").all()) ins.run('client', 'defect', String(r.id), '', by, at);
    }
  }
  function ensureProofCol() { try { D.db.exec('ALTER TABLE dev_plan_proof ADD COLUMN item_ref TEXT'); } catch (e) { } }
  function addItemProof(b, by, bad) {   // دليل من صف البند نفسه: يُكتب في نفس جدول dev_plan_proof الذي يقرأ منه تاب التطبيقات
    ensureProofCol();
    const src = String(b.src || ''), ref = String(b.ref || '').trim();
    if (!['plan', 'task', 'defect'].includes(src) || !ref) throw bad('البند غير محدد');
    let planId = -1;
    if (src === 'plan') planId = +ref;
    else if (src === 'task') { const t = D.db.prepare('SELECT plan_item FROM tasks WHERE code=?').get(ref); planId = (t && t.plan_item) ? +t.plan_item : -1; }
    else { const d = D.db.prepare('SELECT plan_id FROM dev_defects WHERE id=?').get(+ref); planId = (d && d.plan_id) ? +d.plan_id : -1; }
    const defectRef = (src === 'defect') ? ('DF-' + String(ref).replace(/\D/g, '').padStart(3, '0')) : ref;   // البند يُسجل بنفس شكل المفتاح الذي يدور به العرض (defect:DF-013)
    const itemRef = src + ':' + defectRef, title = String(b.title || '').trim().slice(0, 160), at = new Date().toISOString();
    if (b.kind === 'note') { const tx = String(b.text || b.title || '').trim().slice(0, 600); if (tx.length < 3) throw bad('اكتب الملاحظة (3 حروف على الأقل)'); const i = D.db.prepare('INSERT INTO dev_plan_proof(plan_id,kind,title,item_ref,by,at) VALUES(?,?,?,?,?,?)').run(planId, 'note', tx, itemRef, by, at); return { id: Number(i.lastInsertRowid) }; }
    if (b.kind === 'link') { const url = String(b.url || '').trim().slice(0, 500); if (!/^https?:\/\/[^\s]+$/i.test(url)) throw bad('اكتب رابط صحيح يبدأ بـ http أو https'); const i = D.db.prepare('INSERT INTO dev_plan_proof(plan_id,kind,title,url,item_ref,by,at) VALUES(?,?,?,?,?,?,?)').run(planId, 'link', title || url, url, itemRef, by, at); return { id: Number(i.lastInsertRowid) }; }
    const EX = require('./extras'); const f = EX.storeUpload(b.name, b.data, bad);
    const i = D.db.prepare('INSERT INTO dev_plan_proof(plan_id,kind,title,name,mime,size,stored,item_ref,by,at) VALUES(?,?,?,?,?,?,?,?,?,?)').run(planId, 'file', title || f.name, f.name, f.mime, f.size, f.stored, itemRef, by, at); return { id: Number(i.lastInsertRowid), name: f.name };
  }
  function items(appKey) {
    ensure(); ensureItems();
    ensureProofCol();
    const byRef = (ir) => { try { return D.db.prepare('SELECT id,kind,title,url,name FROM dev_plan_proof WHERE item_ref=? ORDER BY id DESC').all(ir).map((x) => ({ id: x.id, kind: x.kind, title: x.title || x.name || '', url: x.kind === 'link' ? x.url : (x.kind === 'note' ? '' : ('/api/devplan/proof/' + x.id)), review: '' })); } catch (e) { return []; } };
    const rows = D.db.prepare('SELECT src,ref FROM app_items WHERE app_key=? ORDER BY src,ref').all(appKey);
    const out = [];
    for (const r of rows) {
      if (r.src === 'plan') { const p = D.db.prepare('SELECT id,title,status,owner,due,pct FROM dev_plan WHERE id=?').get(+r.ref); if (p) out.push({ src: 'plan', code: 'PL-' + String(p.id).padStart(4, '0'), title: p.title, status: p.status, owner: p.owner || '', due: p.due || '', evidence: p.pct ? p.pct + '%' : '', proofs: D.db.prepare('SELECT id,kind,title,url,name,review_status FROM dev_plan_proof WHERE plan_id=? ORDER BY id DESC').all(+r.ref).map((x) => ({ kind: x.kind, title: x.title || x.name || '', url: x.kind === 'link' ? x.url : (x.kind === 'note' ? '' : ('/api/devplan/proof/' + x.id)), review: x.review_status || '' })).concat(byRef('plan:' + r.ref).filter((y) => !D.db.prepare('SELECT 1 FROM dev_plan_proof WHERE id=? AND plan_id=?').get(y.id, +r.ref))) }); }
      else if (r.src === 'task') { const t = D.db.prepare('SELECT t.code,t.title,t.status,t.assignee,t.due,t.proof_url,e.name en FROM tasks t LEFT JOIN employees e ON e.code=t.assignee WHERE t.code=?').get(r.ref); if (t) { const pu = String(t.proof_url || ''), isU = /^https?:\/\//i.test(pu); out.push({ src: 'task', code: t.code, title: t.title, status: t.status, owner: t.en || t.assignee || '', due: t.due || '', evidence: isU ? 'دليل مرفق' : (pu ? pu.slice(0, 140) : ''), proofs: (isU ? [{ kind: 'link', title: 'دليل المهمة', url: pu, review: '' }] : []).concat(byRef('task:' + t.code)) }); } }
      else if (r.src === 'defect') { const d = D.db.prepare('SELECT id,title,status,severity,screen FROM dev_defects WHERE id=?').get(+r.ref); if (d) out.push({ src: 'defect', code: 'DF-' + String(d.id).padStart(3, '0'), title: d.title, status: d.status, owner: d.screen || '', due: '', evidence: d.severity || '', proofs: byRef('defect:DF-' + String(d.id).padStart(3, '0')) }); }
    }
    const counts = {}; for (const x of out) counts[x.status] = (counts[x.status] || 0) + 1;
    const nm = D.db.prepare('SELECT name FROM apps WHERE key=?').get(appKey);
    return { app: appKey, name: nm ? nm.name : appKey, items: out, counts, total: out.length };
  }
  function allItems() {
    ensure(); ensureItems();
    const byTask = {};
    const apps = appsList().map((a) => {
      const it = items(a.key);
      it.items.forEach((x) => { if (x.src === 'task') byTask[x.code] = a.name; });
      return { key: a.key, name: a.name, owner_agent: a.owner_agent, owner_human: a.owner_human, total: it.total, counts: it.counts, items: it.items };
    });
    return { apps: apps, byTask: byTask };
  }
  return { ensure, list, items, allItems, addItemProof };
};
