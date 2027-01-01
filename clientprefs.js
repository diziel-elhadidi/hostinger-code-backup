'use strict';
// ============================================================================
// clientprefs.js — تفضيلات العميل (بند CLIENT-THEME-SETTINGS)
//
// محمد (قواعد المنتج): ثيم فاتح وغامق، ومفيش مساحات سودة في الفاتح، واللغة عربي/إنجليزي،
// والإعداد بيتحفظ على الحساب مش على الجهاز — يفضل مع العميل على أي جهاز.
//   GET  /api/portal/prefs   → { theme, lang, currency? }
//   PUT  /api/portal/prefs   → يحفظ (theme من [light,dark] · lang من [ar,en])
// ============================================================================
const D = require('./db');

const THEMES = ['light', 'dark'];
const LANGS = ['ar', 'en'];

function fail(status, msg) { const e = new Error(msg); e.status = status; return e; }

let _ready = false;
function ensure() {
  if (_ready) return;
  D.db.exec(`CREATE TABLE IF NOT EXISTS user_prefs (
    user_id INTEGER PRIMARY KEY,
    theme TEXT,
    lang TEXT,
    updated_at TEXT
  )`);
  _ready = true;
}

function get(userId) {
  ensure();
  const r = D.db.prepare('SELECT theme,lang,updated_at FROM user_prefs WHERE user_id=?').get(Number(userId));
  return {
    theme: r && THEMES.includes(String(r.theme)) ? r.theme : 'light',   // الافتراضي فاتح
    lang: r && LANGS.includes(String(r.lang)) ? r.lang : 'ar',
    saved: !!r,
    updated_at: r ? r.updated_at : null,
  };
}

function save(u, b) {
  ensure();
  const cur = get(u.id);
  const theme = b && b.theme != null ? String(b.theme).trim() : cur.theme;
  const lang = b && b.lang != null ? String(b.lang).trim() : cur.lang;
  if (!THEMES.includes(theme)) throw fail(400, 'الثيم لازم يكون light أو dark.');
  if (!LANGS.includes(lang)) throw fail(400, 'اللغة لازم تكون ar أو en.');
  D.db.prepare('INSERT INTO user_prefs(user_id,theme,lang,updated_at) VALUES(?,?,?,?) ON CONFLICT(user_id) DO UPDATE SET theme=?,lang=?,updated_at=?')
    .run(u.id, theme, lang, D.now(), theme, lang, D.now());
  try { D.audit(u.username, 'portal_prefs_update', 'users', String(u.id), { theme, lang }); } catch (e) { }
  return get(u.id);
}

function serve(p, method, ctx) {
  const { u, b, res, send, bad } = ctx;
  if (!(p[0] === 'portal' && p[1] === 'prefs' && !p[2])) return false;
  if (!u) throw bad('سجّل الدخول');
  if (method === 'GET') return send(res, 200, get(u.id)), true;
  if (method === 'PUT' || method === 'POST') return send(res, 200, Object.assign({ ok: true }, save(u, b || {}))), true;
  return false;
}

module.exports = { THEMES, LANGS, ensure, get, save, serve };
