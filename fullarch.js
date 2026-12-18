'use strict';
// fullarch.js — 2026-12-14: أرشيف كامل (كود + قاعدة + مرفقات) يشتغل تلقائيًا بعد نجاح النسخة الليلية.
// مستقل تمامًا عن قاعدة البيانات: أي فشل هنا ما بيلمسش نسخة التطبيق ولا last_ok.
const fs = require('node:fs'), path = require('node:path'), os = require('node:os'), { spawn } = require('node:child_process');
const HOME = process.env.HOME || os.homedir();
const DIR = path.join(HOME, 'work', 'arch');
const SCRIPT = path.join(HOME, 'private-backups-diziel', 'tools', 'backup', 'publish-archive.sh');
const ON = path.join(DIR, 'AUTO_ON');            // وجود الملف = مفعّل. مسحه = إيقاف فوري من غير كود
const STATE = path.join(DIR, 'auto-state.json');
const LOCK = path.join(DIR, '.auto.lock');
const MIN_FREE_GB = 15;      // اللقطة + tar + مشفّر + أجزاء ≈ 4.5 جيجا
const MAX_MS = 45 * 60 * 1000;
const WIN = [2, 6];          // نافذة قديمة (اتشال شرطها 2026-12-19) — سايبينها كمرجع للرقم اللي كان بيقفل الأرشف
const MAX_TRIES = 2;

const cairo = () => { const f = new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Cairo', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false }).formatToParts(new Date()).reduce((o, x) => (o[x.type] = x.value, o), {}); return { day: `${f.year}-${f.month}-${f.day}`, h: +f.hour % 24, m: +f.minute }; };
const readState = () => { try { const o = JSON.parse(fs.readFileSync(STATE, 'utf8')); return o && typeof o === 'object' ? o : {}; } catch { return {}; } };
const writeState = (o) => { try { fs.mkdirSync(DIR, { recursive: true, mode: 0o700 }); fs.writeFileSync(STATE, JSON.stringify(o, null, 1), { mode: 0o600 }); } catch {} };
const freeGb = () => { try { const s = fs.statfsSync(HOME); return Math.round(s.bavail * s.bsize / 1073741824 * 10) / 10; } catch { return -1; } };
function lockAgeMin() { try { const t = +String(fs.readFileSync(LOCK, 'utf8')).trim() || 0; return (Date.now() - t) / 60000; } catch { return -1; } }

function decide(o) {   // قرار واحد: يشتغل ولا لأ، والسبب. o.now بيستخدم في الاختبار بس
  const c = (o && o.now) || cairo(), st = readState();
  if (!fs.existsSync(ON)) return { go: false, why: 'off' };
  const la = lockAgeMin();
  if (la >= 0 && la < MAX_MS / 60000 + 10) return { go: false, why: 'running', lock_min: Math.round(la) };
  if (o.nightlyRunning) return { go: false, why: 'nightly-running' };
  if (!o.nightlyOkDay || o.nightlyOkDay !== c.day) return { go: false, why: 'nightly-not-ok-today', nightly_ok_day: o.nightlyOkDay || null };
  if (st.lastOkDay === c.day) return { go: false, why: 'done-today' };
  const tries = (st.tries && st.tries[c.day]) || 0;
  if (tries >= MAX_TRIES) return { go: false, why: 'tries-exhausted', tries };
  // 2026-12-19 (أمر main): شرط النافذة اتشال. البوابة الصح: «الليلي نجح النهاردة» — مش «نجح النهاردة وإحنا بين ٢ و٦».
  // الدليل: الأرشف التلقائي اشتغل مرة واحدة بس (١٥ ديسمبر) — اليوم الوحيد اللي الليلي خلص فيه 02:20Z قبل قفل النافذة 03:59Z.
  const fg = freeGb(); if (fg >= 0 && fg < MIN_FREE_GB) return { go: false, why: 'low-disk', free_gb: fg };
  return { go: true, day: c.day, tries };
}

function runNow(by, log) {   // ينفّذ الأرشيف فعليًا. بيرجّع Promise دايمًا، وعمره ما بيرمي استثناء للمتصل
  return new Promise((resolve) => {
    const c = cairo(), st = readState();
    st.tries = st.tries || {}; st.tries[c.day] = (st.tries[c.day] || 0) + 1;
    st.lastStartAt = new Date().toISOString(); st.lastBy = by || 'auto'; writeState(st);
    let done = false, out = '';
    const fin = (r) => { if (done) return; done = true; try { fs.unlinkSync(LOCK); } catch {} const st2 = readState(); st2.lastResult = r; if (r.ok) { st2.lastOkDay = c.day; st2.lastOkAt = new Date().toISOString(); } writeState(st2); try { log && log(r.ok ? 'fullarch_ok' : 'fullarch_fail', 'fullarch', { by: by || 'auto', name: r.name || null, parts: r.parts || null, bytes: r.bytes || null, ms: r.ms, note: r.note || null }); } catch {} resolve(r); };
    try { fs.mkdirSync(DIR, { recursive: true, mode: 0o700 }); fs.writeFileSync(LOCK, String(Date.now()), { mode: 0o600 }); } catch {}
    const t0 = Date.now();
    let ch;
    try { ch = spawn('bash', [SCRIPT], { cwd: HOME, env: Object.assign({}, process.env, { PATH: '/opt/alt/alt-nodejs22/root/bin:' + (process.env.PATH || '') }), stdio: ['ignore', 'pipe', 'pipe'] }); }
    catch (e) { return fin({ ok: false, note: 'spawn: ' + String(e && e.message || e).slice(0, 120), ms: 0 }); }
    const cap = (b) => { out += String(b); if (out.length > 20000) out = out.slice(-20000); };
    ch.stdout.on('data', cap); ch.stderr.on('data', cap);
    const kill = setTimeout(() => { try { ch.kill('SIGKILL'); } catch {} }, MAX_MS);
    ch.on('error', (e) => { clearTimeout(kill); fin({ ok: false, note: 'error: ' + String(e && e.message || e).slice(0, 120), ms: Date.now() - t0 }); });
    ch.on('close', (code) => {
      clearTimeout(kill);
      const ready = (out.match(/ARCHIVE_READY NAME=(\S+) PARTS=(\d+) BYTES=(\d+) SHA256=([0-9a-f]+)/) || []);
      const ok = code === 0 && ready.length === 5;
      fin({ ok, code, name: ready[1] || null, parts: ready[2] ? +ready[2] : null, bytes: ready[3] ? +ready[3] : null, sha256: ready[4] || null, ms: Date.now() - t0, note: ok ? null : (out.split('\n').filter(Boolean).slice(-2).join(' | ').slice(0, 240)) });
    });
  });
}

function maybeRun(o) {   // يتنادى من tick — خفيف، مابيرميش استثناء، ومابيستناش
  try {
    const d = decide(o || {});
    if (!d.go) { if (d.why !== 'off' && d.why !== 'done-today' && d.why !== 'outside-window') { try { o && o.log && o.log('fullarch_skip', 'fullarch', d); } catch {} } return d; }
    Promise.resolve(runNow('auto', o && o.log)).catch(() => {});
    return { started: true, day: d.day };
  } catch (e) { return { started: false, why: 'exception' }; }
}

module.exports = { maybeRun, runNow, decide, freeGb, info: () => ({ dir: DIR, on: fs.existsSync(ON), free_gb: freeGb(), state: readState(), lock_min: lockAgeMin() }) };
