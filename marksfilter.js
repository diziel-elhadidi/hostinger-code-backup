'use strict';
// =======================================================================================
// marksfilter.js — فلتر صفوف التيست المولّد من جدول العلامات (test_row_marks).
// الفكرة: لا قائمة جداول ثابتة في الكود. أي جدول فيه علامة يُفلتر تلقائيًا.
// الكاش: جدول مؤقت _trm في نفس الاتصال، بيتعمّر مرة ويتحدّث كل TTL أو بـ refreshMarks().
// الفشل الآمن: إن لم يكن جدول العلامات موجودًا أو كان فارغًا، نرجع للقائمة القديمة الستة بعمود is_test —
// أي نخفي زيادة، لا نظهر داتا عرض.
// التركيب: سطر واحد في آخر db.js:  require('./marksfilter')(module.exports);
// =======================================================================================
module.exports = function install(D) {
  if (!D || !D.db) throw new Error('marksfilter: لازم ياخد موديول db');
  if (D.db.__marksFilter) return D.db.__marksFilter;

  const db = D.db;
  const MARKS_TABLE = 'test_row_marks';
  const TTL_MS = 60000;
  const FALLBACK_TABLES = ['operations', 'places', 'trucks', 'drivers', 'offers', 'parties'];
  const FALLBACK_SQL = "CAST(ifnull(is_test,'0') AS INTEGER)=0";
  const rawExec = db.exec.bind(db);
  const rawPrepare = db.prepare.bind(db);
  const ALIAS_STOP = new Set(['where','on','group','order','limit','left','right','inner','outer','cross','join','using','set','values','select','union','having','as','natural','window','returning','when','then','else','end','and','or','from','indexed','not','exists','offset']);
  const isWordCh = (ch) => !!ch && (/[A-Za-z0-9_$]/.test(ch));

  const marks = { ready: false, at: 0, rows: 0, tables: new Set(), mode: 'flag', refreshes: 0 };
  const idCol = new Map();
  const stmtCache = new Map();
  const stats = { filtered: 0, bypassed: 0, plain: 0, rewrites: 0 };

  function tableHasId(t) {
    if (idCol.has(t)) return idCol.get(t);
    let v = false;
    try { v = rawPrepare('PRAGMA table_info("' + t + '")').all().some((r) => r.name === 'id'); } catch (e) { v = false; }
    idCol.set(t, v); return v;
  }
  function tableHasIsTest(t) {
    try { return rawPrepare('PRAGMA table_info("' + t + '")').all().some((r) => r.name === 'is_test'); } catch (e) { return false; }
  }
  function marksCache(force) {
    const now = Date.now();
    if (!force && marks.ready && (now - marks.at) < TTL_MS) return marks;
    const tables = new Set(); let rows = 0;
    try {
      rawExec('CREATE TEMP TABLE IF NOT EXISTS _trm (tbl TEXT NOT NULL, row_id INTEGER NOT NULL, PRIMARY KEY (tbl, row_id))');
      rawExec('DELETE FROM _trm');
      rawExec('INSERT OR IGNORE INTO _trm (tbl, row_id) SELECT tbl, row_id FROM ' + MARKS_TABLE);
      for (const r of rawPrepare('SELECT tbl, count(*) c FROM _trm GROUP BY tbl').all()) { tables.add(String(r.tbl)); rows += Number(r.c); }
    } catch (e) { tables.clear(); rows = 0; }
    const changed = (tables.size !== marks.tables.size) || Array.from(tables).some((t) => !marks.tables.has(t));
    marks.tables = tables; marks.rows = rows; marks.at = now; marks.ready = true; marks.refreshes++;
    marks.mode = tables.size ? 'marks' : 'flag';
    if (changed) { stmtCache.clear(); idCol.clear(); }
    return marks;
  }
  function refreshMarks() { envCache.at = 0; return marksCache(true); }
  // فلتر يعمل أو لا: يُسأل مرة كل ٥ ثوانٍ بدل كل استعلام.
  // مهم: D.isTestEnv() بيسأل القاعدة، وده بيدخل على db.prepare الملفوف — فلو الحارس
  // بيتسأل جوه rewrite نفسها، النداء بيتلف على نفسه (recursion) لحد ما الذاكرة تخلص.
  // الحل: نتيجة متخزنة + قفل إعادة دخول.
  const envCache = { at: 0, on: true };
  // MARKSFILTER-FORCE-TEST-NO-ENV-CHECK (2026-12-25): نفس قاعدة db.js:_forceFilterAllowed (قرار محمد 218010972،
  // 22 ديسمبر) — المفتاح القسري مايشتغلش بره بيئة التيست. كان هنا لسه بيفعّل الفلتر بمتغير البيئة لوحده،
  // فأي حد يحط FORCE_TEST_FILTER على برود بيصفّر الشاشات كلها.
  const _forceAllowed = () => {
    try { const G = require('./envguard'); return G.forceFilterAllowed(process.env.FORCE_TEST_FILTER, G.envOfCode(__dirname)); } catch (e) { return false; }
  };
  function filterOn() {
    // 2027-01-01 (FILTERON-ASKED-EVERY-CALL): النداء كان **قبل** كاش الـ٥ ثواني، فكان بيستدعي
    //   require('envguard') + envOfCode على **كل استعلام** — قياس: ٢٩٠٥٩ نداء في computeAll واحدة.
    //   الكاش بقى الأول؛ نفس السلوك المعلن في التعليق تحت (يُسأل مرة كل ٥ ثوانٍ بدل كل استعلام).
    const now = Date.now();
    if (now - envCache.at < 5000) return envCache.on;
    try { envCache.on = _forceAllowed(); } catch (e) { envCache.on = false; }   // EX-132 (2026-12-12): الفلتر يعمل في بيئة test فقط. على برود (env_name=ops) test_row_marks فيه 9796 صف فكل البيانات والـusers استُبعدوا. ممنوع أن يعمل على برود.
    envCache.at = now;
    return envCache.on;
  }
  function activeFilter() {
    const m = marksCache();
    if (m.mode === 'marks') return { mode: 'marks', tables: m.tables };
    return { mode: 'flag', tables: new Set(FALLBACK_TABLES) };
  }
  function filterPred(t, mode) {
    if (mode === 'flag') return FALLBACK_SQL;
    return "NOT EXISTS (SELECT 1 FROM _trm k WHERE k.tbl='" + t + "' AND k.row_id=\"" + t + "\".id)";
  }
  function findTableRefs(text, tables) {
    const refs = []; const low = text.toLowerCase();
    for (let i = 0; i < low.length; i++) {
      const isFrom = low.startsWith('from', i); const isJoin = low.startsWith('join', i);
      if (!isFrom && !isJoin) continue;
      if (isWordCh(low[i - 1])) continue;
      let j = i + 4;
      if (!/\s/.test(low[j] || '')) continue;
      while (j < low.length && /\s/.test(low[j])) j++;
      const quote = (low[j] === '"' || low[j] === '`' || low[j] === '[') ? low[j] : null;
      if (quote) j++;
      const startName = j;
      while (j < low.length && /[a-z0-9_]/.test(low[j])) j++;
      const tbl = low.slice(startName, j);
      if (!tables.has(tbl)) continue;
      if (quote && (low[j] === '"' || low[j] === '`' || low[j] === ']')) j++;
      refs.push({ kw: low.slice(i, i + 4), tbl, kwAt: i, nameEnd: j });
      i = j - 1;
    }
    return refs;
  }
  let inRewrite = false;
  function rewrite(sql) {
    if (inRewrite) return null;                                        // قفل إعادة دخول
    inRewrite = true;
    try { return rewrite0(sql); } finally { inRewrite = false; }
  }
  function rewrite0(sql) {
    const text = String(sql == null ? '' : sql);
    if (text.indexOf('_trm') !== -1 || text.indexOf(FALLBACK_SQL) !== -1) return null;
    if (!filterOn()) return null;
    if (D.showTest && D.showTest()) return null;                       // شاشة إدارة عايزة التجريبي
    const head = text.replace(/^\s+/, '').slice(0, 8).toLowerCase();
    if (!(head.startsWith('select') || head.startsWith('with'))) return null;
    const act = activeFilter();
    const refs = findTableRefs(text, act.tables).filter((r) => (act.mode === 'flag' ? tableHasIsTest(r.tbl) : tableHasId(r.tbl)));
    if (!refs.length) return null;
    let out = '', last = 0;
    for (const r of refs) {
      let i = r.nameEnd, alias = r.tbl, consume = 0;
      const m = /^\s+(?:as\s+)?([A-Za-z_][A-Za-z0-9_]*)/i.exec(text.slice(i));
      if (m && !ALIAS_STOP.has(m[1].toLowerCase())) { alias = m[1]; consume = m[0].length; }
      out += text.slice(last, r.kwAt) + r.kw + ' (SELECT * FROM ' + r.tbl + ' WHERE ' + filterPred(r.tbl, act.mode) + ') ' + alias;
      last = i + consume;
    }
    stats.rewrites++;
    return out + text.slice(last);
  }
  db.prepare = function (sql) {
    const text = String(sql);
    const plain = rawPrepare(text);
    const rw = rewrite(text);
    if (!rw) { stats.plain++; return plain; }
    let filtered = stmtCache.get(rw);
    if (!filtered) { filtered = rawPrepare(rw); stmtCache.set(rw, filtered); }
    const pick = () => { if (D.showTest && D.showTest()) { stats.bypassed++; return plain; } stats.filtered++; return filtered; };
    return {
      get: (...a) => pick().get(...a),
      all: (...a) => pick().all(...a),
      iterate: (...a) => pick().iterate(...a),
      run: (...a) => pick().run(...a),
      columns: () => plain.columns(),
      setReadBigInts: (v) => { plain.setReadBigInts(v); filtered.setReadBigInts(v); },
      setAllowBareNamedParameters: (v) => { plain.setAllowBareNamedParameters(v); filtered.setAllowBareNamedParameters(v); },
      sourceSQL: text,
    };
  };
  //   stats() ينادي marksCache أولًا لتبقى الأرقام حقيقية حتى لو لم يُلف استعلام بعد
  db.__marksFilter = { forceFilterAllowed: (e, c) => { try { return require('./envguard').forceFilterAllowed(e, c); } catch (_e) { return false; } }, marksCache, refreshMarks, stats: () => { const m = marksCache(); return Object.assign({}, stats, { on: filterOn(), mode: m.mode, marked_tables: m.tables.size, marked_rows: m.rows, refreshes: m.refreshes, cache: stmtCache.size }); } };
  D.refreshMarks = refreshMarks;                 // للاستخدام بعد أي ترحيل علامات
  D.marksFilterStats = db.__marksFilter.stats;
  return db.__marksFilter;
};
