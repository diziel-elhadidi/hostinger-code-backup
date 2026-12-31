'use strict';
// 2026-12-19 (أمر main): كل تيست محتاج مجلد بيانات مؤقت ياخده من هنا.
// القاعدة واحدة في كل مكان (envguard.js isDrillDir): الاسم يبدأ `dz-test-` + ملف `.drill` جوه المجلد.
// مفيش استثناء واسع في الـCI — كان بيسمح بأي مسار جوه RUNNER_TEMP، والتيست اللي كان المفروض يمسكه كان محجوب.
// 2026-12-22 (أمر main): كل مجلد بيتعمله هنا بيتشال لما العملية تخلص — كانت المجلدات بتتراكم
// (٣٦ مجلد × ١٦٠ ميغا في ٢٠ دقيقة) لحد ما كوتا السيرفر تقرب من الحد. KEEP_DRILL=1 بيوقف المسح للتشخيص.
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const DRILL_ROOT = '/home/u203575446/domains/test.diziel.app';
const _made = [];
let _hooked = false;

function _hook() {
  if (_hooked) return;
  _hooked = true;
  process.on('exit', () => {
    if (String(process.env.KEEP_DRILL || '') === '1') return;
    for (const d of _made) { try { fs.rmSync(d, { recursive: true, force: true }); } catch (e) { } }
  });
}

function mk(tag) {
  const t = String(tag || 't').replace(/[^A-Za-z0-9]+/g, '') || 't';
  // 2026-12-19: نفس القاعدة في المكانين — الـCI بياخد dz-test-* تحت os.tmpdir() (=RUNNER_TEMP)،
  // وعلى السيرفر بياخد restore-drill-* تحت شجرة التيست (الاسمين هما اللي envguard.isDrillDir بيقبلهم).
  let d;
  const rnd = () => Math.random().toString(36).slice(2, 8);
  if (String(process.env.DZ_ENVGUARD_CI || '') === '1' || !fs.existsSync(DRILL_ROOT)) {
    d = path.join(os.tmpdir(), 'dz-test-' + t + '-' + rnd());
  } else {
    d = path.join(DRILL_ROOT, 'restore-drill-' + t + '-' + rnd());
  }
  fs.mkdirSync(d, { recursive: true });
  try { fs.writeFileSync(path.join(d, '.drill'), ''); } catch (e) { }
  _made.push(d);
  _hook();
  return d;
}

// 2026-12-22 (أمر main): مسح دوري للمجلدات اللي سابها رن سابق (رنات بتعمل spawn لسيرفر ومابتلحقش
// تتشال في exit). بنمسح اللي أقدم من minAgeMinutes ومش ماسكه أي عملية.
function _inUse() {
  const set = new Set();
  let pids = [];
  try { pids = fs.readdirSync('/proc').filter((x) => /^\d+$/.test(x)); } catch (e) { return set; }
  for (const pid of pids) {
    const add = (t) => { const m = String(t || '').match(/((?:restore-drill|dz-test|\.testdata)-[A-Za-z0-9_-]+)/); if (m) set.add(m[1]); };
    try { add(fs.readlinkSync('/proc/' + pid + '/cwd')); } catch (e) { }
    try { for (const fd of fs.readdirSync('/proc/' + pid + '/fd')) { try { add(fs.readlinkSync('/proc/' + pid + '/fd/' + fd)); } catch (e) { } } } catch (e) { }
  }
  return set;
}
function sweep(opts) {
  const o = opts || {};
  const minAge = Number(o.minAgeMinutes != null ? o.minAgeMinutes : 10);
  const root = o.root || DRILL_ROOT;
  const out = { removed: 0, kept_in_use: 0, kept_young: 0, bytes: 0 };
  // 2026-12-23 (أمر main، H282): المخلفات مش بس restore-drill-* في شجرة التيست.
  // تيستات بتعمل .testdata-* جوه الشجرة، وdz-test-* في /tmp. الاتنين كانوا بيتراكموا (٩.٨ جيجا في /tmp).
  // ٣١ ديسمبر ٢٠٢٦ (بند RUN-ALL-STALE-DRILL-CLEANUP / TEARDOWN-SINGLE-RUNS): التيستات الفردية
  // بتعمل مجلدات في الهوم كمان (‎.dz-test-*‎ و‎.dz-uj-*‎) — كانت بتتراكم: ٣٨٥ مجلد بـ٤٫٥ جيجا.
  // الهوم دخل جوه الجذور، والأنماط بقت تشمل الشكل المنقّط. ‎.dz-security‎ مستثنى بالقصد (إعداد مش سكراتش).
  const ROOTS = [root, os.tmpdir(), os.homedir()];
  const PAT = /^(restore-drill-|dz-test-|\.testdata-|\.dz-)/;
  // مستثنى: مجلد إعداد حقيقي مش سكراتش
  const KEEP = /^\.dz-security$/;
  let names = [];
  for (const r of ROOTS) { try { for (const n of fs.readdirSync(r)) if (PAT.test(n)) names.push(path.join(r, n)); } catch (e) { } }
  if (!names.length) return out;
  const busy = _inUse();
  const now = Date.now();
  for (const d of names) {
    const n = path.basename(d);
    if (KEEP.test(n)) continue;
    let st; try { st = fs.statSync(d); } catch (e) { continue; }
    if (!st.isDirectory()) continue;
    if (busy.has(n)) { out.kept_in_use++; continue; }
    if (minAge > 0 && now - st.mtimeMs < minAge * 60000) { out.kept_young++; continue; }
    try { const sz = dirSize(d); fs.rmSync(d, { recursive: true, force: true }); out.removed++; out.bytes += sz; } catch (e) { }
  }
  return out;
}
function dirSize(d) {
  let total = 0;
  try { for (const n of fs.readdirSync(d)) { const p = path.join(d, n); let st; try { st = fs.lstatSync(p); } catch (e) { continue; } if (st.isDirectory()) total += dirSize(p); else total += st.size; } } catch (e) { }
  return total;
}

module.exports = { mk, sweep };
