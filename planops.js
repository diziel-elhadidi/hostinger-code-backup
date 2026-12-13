'use strict';
/* planops.js — خطوات التنفيذ، المستشارون، والمراجعات التلاتة لكل بند
   قرارات محمد: كل بند ليه خطوات مرقّمة (مسؤول + حالة لكل خطوة)، ومستشار مسجّل (وإلا أحمر «بلا مستشار»)،
   وكل بوست بيعدي ٣ مراجعات: قبل الصياغة، قبل النشر، بعد النشر — ومفيش نشر قبل التلاتة. */
const D = require('./db');
const STAGES = [['pre_draft', 'قبل الصياغة'], ['pre_publish', 'قبل النشر'], ['post_publish', 'بعد النشر']];
const STEP_ST = ['منتظر', 'شغال', 'تم'];
const REV_ST = ['منتظر', 'تم', 'مرفوض'];
const now = () => new Date().toISOString();

function ensure() {
  D.db.exec(`CREATE TABLE IF NOT EXISTS plan_steps(id INTEGER PRIMARY KEY AUTOINCREMENT, item_id INTEGER NOT NULL, no INTEGER, text TEXT NOT NULL, owner_code TEXT, status TEXT DEFAULT 'منتظر', due TEXT, proof_id INTEGER, note TEXT, created_at TEXT, updated_at TEXT)`);
  D.db.exec(`CREATE TABLE IF NOT EXISTS plan_advisor(id INTEGER PRIMARY KEY AUTOINCREMENT, item_id INTEGER NOT NULL, advisor_code TEXT NOT NULL, stance TEXT, opinion TEXT, source TEXT, at TEXT, by TEXT)`);
  D.db.exec(`CREATE TABLE IF NOT EXISTS plan_reviews(id INTEGER PRIMARY KEY AUTOINCREMENT, item_id INTEGER NOT NULL, stage TEXT NOT NULL, status TEXT DEFAULT 'منتظر', by TEXT, at TEXT, note TEXT)`);
  D.db.exec(`CREATE TABLE IF NOT EXISTS advisors(code TEXT PRIMARY KEY, name TEXT, specialty TEXT, kind TEXT, contact TEXT, active INTEGER DEFAULT 1, note TEXT, created_at TEXT, real_name TEXT)`);
}
ensure();

const item = (id) => D.db.prepare('SELECT id,title,status,plan_id,channel,mkt_msg,app_key FROM dev_plan WHERE id=?').get(+id);

function steps(itemId) { return D.db.prepare('SELECT * FROM plan_steps WHERE item_id=? ORDER BY COALESCE(no,999), id').all(+itemId); }
function addStep(b, by) {
  const it = item(b.item); if (!it) return null;
  const text = String(b.text || '').trim().slice(0, 400); if (text.length < 3) throw new Error('نص الخطوة قصير');
  const mx = D.db.prepare('SELECT COALESCE(MAX(no),0) n FROM plan_steps WHERE item_id=?').get(it.id).n;
  const st = STEP_ST.includes(b.status) ? b.status : 'منتظر';
  const id = D.db.prepare('INSERT INTO plan_steps(item_id,no,text,owner_code,status,due,note,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?)').run(it.id, mx + 1, text, b.owner_code || null, st, b.due || null, b.note || null, now(), now()).lastInsertRowid;
  return { ok: true, id: Number(id), no: mx + 1 };
}
function setStep(b) {
  const r = D.db.prepare('SELECT * FROM plan_steps WHERE id=?').get(+b.id); if (!r) return null;
  const st = STEP_ST.includes(b.status) ? b.status : r.status;
  const text = b.text != null ? String(b.text).trim().slice(0, 400) : r.text;
  D.db.prepare('UPDATE plan_steps SET text=?, owner_code=?, status=?, due=?, note=?, updated_at=? WHERE id=?')
    .run(text, b.owner_code != null ? b.owner_code : r.owner_code, st, b.due != null ? b.due : r.due, b.note != null ? b.note : r.note, now(), r.id);
  return { ok: true, id: r.id, status: st };
}
function delStep(id) { const r = D.db.prepare('SELECT id FROM plan_steps WHERE id=?').get(+id); if (!r) return null; D.db.prepare('DELETE FROM plan_steps WHERE id=?').run(r.id); return { ok: true }; }

function advisors() { return D.db.prepare('SELECT code,name,real_name,specialty,kind,active FROM advisors ORDER BY code').all(); }
function itemAdvisors(itemId) { return D.db.prepare('SELECT a.*, d.name, d.real_name, d.specialty FROM plan_advisor a LEFT JOIN advisors d ON d.code=a.advisor_code WHERE a.item_id=? ORDER BY a.id').all(+itemId); }
function setAdvisor(b, by) {
  const it = item(b.item); if (!it) return null;
  const code = String(b.code || '').trim(); if (!D.db.prepare('SELECT 1 FROM advisors WHERE code=?').get(code)) throw new Error('المستشار غير مسجل');
  const old = D.db.prepare('SELECT id FROM plan_advisor WHERE item_id=? AND advisor_code=?').get(it.id, code);
  if (old) D.db.prepare('UPDATE plan_advisor SET stance=?, opinion=?, source=?, at=?, by=? WHERE id=?').run(b.stance || null, b.opinion || null, b.source || null, now(), by || null, old.id);
  else D.db.prepare('INSERT INTO plan_advisor(item_id,advisor_code,stance,opinion,source,at,by) VALUES(?,?,?,?,?,?,?)').run(it.id, code, b.stance || null, b.opinion || null, b.source || null, now(), by || null);
  return { ok: true };
}
function delAdvisor(id) { const r = D.db.prepare('SELECT id FROM plan_advisor WHERE id=?').get(+id); if (!r) return null; D.db.prepare('DELETE FROM plan_advisor WHERE id=?').run(r.id); return { ok: true }; }

function reviews(itemId) { return D.db.prepare('SELECT * FROM plan_reviews WHERE item_id=? ORDER BY id').all(+itemId); }
function setReview(b, by) {
  const it = item(b.item); if (!it) return null;
  const stage = String(b.stage || ''); if (!STAGES.some(s => s[0] === stage)) throw new Error('مرحلة المراجعة غير معروفة');
  const st = REV_ST.includes(b.status) ? b.status : 'منتظر';
  const old = D.db.prepare('SELECT id FROM plan_reviews WHERE item_id=? AND stage=?').get(it.id, stage);
  if (old) D.db.prepare('UPDATE plan_reviews SET status=?, by=?, at=?, note=? WHERE id=?').run(st, by || null, now(), b.note || null, old.id);
  else D.db.prepare('INSERT INTO plan_reviews(item_id,stage,status,by,at,note) VALUES(?,?,?,?,?,?)').run(it.id, stage, st, by || null, now(), b.note || null);
  return { ok: true, stage, status: st };
}

function flags(itemId, it) {
  const s = steps(itemId), rv = reviews(itemId), ad = itemAdvisors(itemId);
  const done = s.filter(x => x.status === 'تم').length;
  const rmap = {}; for (const st of STAGES) { const r = rv.find(x => x.stage === st[0]); rmap[st[0]] = r ? r.status : 'منتظر'; }
  const allRev = STAGES.every(st => rmap[st[0]] === 'تم');
  const isPost = !!(it && (it.channel || it.mkt_msg)) || (it && it.plan_id === 8);
  return {
    steps: { n: s.length, done, pct: s.length ? Math.round(100 * done / s.length) : 0 },
    advisor: { n: ad.length, missing: ad.length === 0 },
    reviews: { map: rmap, complete: allRev, is_post: isPost, can_publish: allRev },
    red: { no_advisor: ad.length === 0, no_steps: s.length === 0, missing_reviews: isPost && !allRev }
  };
}

function payload(itemId) {
  const it = item(+itemId); if (!it) return null;
  return { item: it, steps: steps(it.id), advisors: advisors(), item_advisors: itemAdvisors(it.id), reviews: reviews(it.id), flags: flags(it.id, it), stages: STAGES.map(s => ({ k: s[0], label: s[1] })), step_statuses: STEP_ST, review_statuses: REV_ST };
}

// أرقام التابات: كل بند/ميزة ناقص حاجة
function overview() {
  const items = D.db.prepare('SELECT id,title,plan_id,channel,mkt_msg FROM dev_plan').all();
  const withSteps = new Set(D.db.prepare('SELECT DISTINCT item_id FROM plan_steps').all().map(r => r.item_id));
  const withAdv = new Set(D.db.prepare('SELECT DISTINCT item_id FROM plan_advisor').all().map(r => r.item_id));
  const revs = D.db.prepare('SELECT item_id,stage,status FROM plan_reviews').all();
  const doneRev = new Set(); for (const r of revs) if (r.status === 'تم') doneRev.add(r.item_id + '|' + r.stage);
  const feats = D.db.prepare('SELECT code,title FROM features').all();
  const featAdv = new Set(D.db.prepare('SELECT DISTINCT feature_code FROM feature_advisor').all().map(r => r.feature_code));
  const posts = items.filter(x => x.channel || x.mkt_msg || x.plan_id === 8);
  const postsReady = posts.filter(p => STAGES.every(s => doneRev.has(p.id + '|' + s[0])));
  return {
    items: items.length,
    steps_missing: items.filter(x => !withSteps.has(x.id)).length,
    advisor_missing_items: items.filter(x => !withAdv.has(x.id)).length,
    advisor_missing_features: feats.filter(f => !featAdv.has(f.code)).length,
    posts: posts.length, posts_ready: postsReady.length, posts_blocked: posts.length - postsReady.length,
    steps_total: D.db.prepare('SELECT COUNT(*) c FROM plan_steps').get().c,
    advisors_registered: D.db.prepare('SELECT COUNT(*) c FROM advisors WHERE active=1').get().c
  };
}

module.exports = { payload, addStep, setStep, delStep, setAdvisor, delAdvisor, setReview, overview, steps, reviews, itemAdvisors, advisors, flags, STAGES, STEP_ST, REV_ST, ensure };
