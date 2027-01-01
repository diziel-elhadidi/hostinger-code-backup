'use strict';
// بند ١٢٦: مشاكل الرحلة — مصدر واحد للشارة الفورية على كارت العملية، والتنبيه اللحظي للمدير والمالك، وبطاقة اللوحة.
// الشارة بتتحسب من تلات حاجات: بلاغ/حادث مفتوح على النقلة، عجز معلّق، أو خانة «مشكلة» (operations.issue) مكتوبة.
// الجسيم = عاجل: بلاغ خطورته جسيم/عالي، أو نص المشكلة فيه كلمة عاجل/حادث/خطير.
const D = require('../db');
const NT = require('../notify');
const CLOSED_INC = ['تم الحل', 'مغلق بدون حل'];
const CLOSED_SH = ['معتمد', 'ملغى'];
const URGENT = /جسيم|عالي|عالٍ|خطير|عاجل|حادث/;
const CACHE_MS = 5000;
let cache = { at: 0, map: null };

function q(sql) {
  try {
    return D.db.prepare(sql).all();
  } catch (e) {
    return [];
  }
}

function index() {
  const now = Date.now();
  if (cache.map && now - cache.at < CACHE_MS) return cache.map;
  const map = new Map();
  const put = (code, part) => {
    if (!code) return;
    const cur = map.get(code) || { incidents: [], shortages: [], issue: '', urgent: false, count: 0 };
    if (part.inc) cur.incidents.push(part.inc);
    if (part.sh) cur.shortages.push(part.sh);
    if (part.issue) cur.issue = part.issue;
    map.set(code, cur);
  };
  for (const r of q('SELECT code, type, severity, status, title, operation FROM incidents')) {
    if (CLOSED_INC.includes(String(r.status || ''))) continue;
    put(r.operation, { inc: { code: r.code, type: r.type, severity: r.severity, title: r.title } });
  }
  for (const r of q('SELECT code, status, details AS reason, operation FROM shortages')) {
    if (CLOSED_SH.includes(String(r.status || ''))) continue;
    put(r.operation, { sh: { code: r.code, status: r.status } });
  }
  for (const r of q("SELECT code, issue FROM operations WHERE COALESCE(issue,'') <> '' AND status NOT IN ('ملغاة','مقفلة مالياً')")) {
    put(r.code, { issue: String(r.issue || '').trim() });
  }
  for (const [code, v] of map) {
    v.count = v.incidents.length + v.shortages.length + (v.issue ? 1 : 0);
    v.urgent = v.incidents.some(x => URGENT.test(String(x.severity || '') + ' ' + String(x.type || ''))) || URGENT.test(v.issue);
    v.level = v.urgent ? 'urgent' : 'problem';
    v.text = text(v);
    map.set(code, v);
  }
  cache = { at: now, map };
  return map;
}

function text(v) {
  const bits = [];
  if (v.issue) bits.push(v.issue.slice(0, 80));
  if (v.incidents.length) bits.push('بلاغ مفتوح ' + v.incidents.length);
  if (v.shortages.length) bits.push('عجز معلّق ' + v.shortages.length);
  return bits.join(' · ');
}

function forOp(op) {
  const code = op && (op.code || op);
  if (!code) return null;
  const v = index().get(String(code));
  if (!v) return null;
  return { level: v.level, urgent: !!v.urgent, text: v.text, count: v.count, incidents: v.incidents.length, shortages: v.shortages.length };
}

function decorate(rows) {
  if (!Array.isArray(rows)) return rows;
  for (const r of rows) {
    if (!r || !r.code) continue;
    const p = forOp(r);
    if (p) r.problem = p;
  }
  return rows;
}

function summary() {
  const map = index();
  let problems = 0, urgent = 0;
  const rows = [];
  for (const [code, v] of map) {
    problems++;
    if (v.urgent) urgent++;
    rows.push({ code: code, level: v.level, urgent: !!v.urgent, text: v.text, count: v.count });
  }
  rows.sort((a, b) => (b.urgent ? 1 : 0) - (a.urgent ? 1 : 0) || b.count - a.count);
  return { problems: problems, urgent: urgent, rows: rows };
}

// تنبيه لحظي: أي مشكلة تتكتب على نقلة توصل للمدير والمالك في نفس اللحظة، مرة واحدة لكل نص مشكلة.
function notifyIssue(code, row, actor) {
  return NT.safe(() => {
    const issue = String((row && row.issue) || '').trim();
    if (!issue || !code) return 0;
    const sig = code + '|' + issue.slice(0, 120);
    D.db.prepare('CREATE TABLE IF NOT EXISTS op_issue_alerts (sig TEXT PRIMARY KEY, at TEXT, code TEXT, sent INTEGER)').run();
    const seen = D.db.prepare('SELECT sig FROM op_issue_alerts WHERE sig=?').get(sig);
    if (seen) return 0;
    const p = forOp(code);
    const urgent = (p && p.urgent) || URGENT.test(issue);
    const roles = ['ops_mgr', 'admin', 'executive', 'owner'];
    const ids = NT.staff(roles).filter(id => !actor || id !== actor.id);
    D.db.prepare('INSERT OR REPLACE INTO op_issue_alerts(sig,at,code,sent) VALUES(?,?,?,?)').run(sig, D.now(), code, ids.length);
    if (!ids.length) return 0;
    return NT.notify(ids, {
      title: urgent ? 'مشكلة عاجلة على رحلة ' + code : 'مشكلة على رحلة ' + code,
      body: issue.slice(0, 180),
      url: '/staff/#/operations/' + encodeURIComponent(code),
      tag: 'opissue-' + code + '-' + Buffer.from(issue.slice(0, 40)).toString('hex').slice(0, 10)
    , type: 'trip'});
  });
}

module.exports = { forOp: forOp, decorate: decorate, summary: summary, notifyIssue: notifyIssue, index: index, URGENT: URGENT };
