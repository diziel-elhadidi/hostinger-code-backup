'use strict';
// 2026-12-19 (قرار main): مصدر واحد لكوميت الكود الشغال — يكتبه الرفع، وتقراه شاشة سجل التغييرات.
// ملف: <DATA_DIR>/deployed.json  { commit, at, files, pid }
const fs = require('node:fs'), path = require('node:path');
function read(D) {
  const f = path.join(D.DATA_DIR, 'deployed.json');
  let j = null; try { j = JSON.parse(fs.readFileSync(f, 'utf8')); } catch (e) { return { ok: false, why: 'مفيش ملف deployed.json — الرفع مش مسجّل', file: f }; }
  const pid = +j.pid || 0; let live = false;
  try { if (pid) { process.kill(pid, 0); live = true; } } catch (e) { live = false; }
  return { ok: !!live, live, commit: j.commit || null, at: j.at || null, files: j.files || [], pid, why: live ? null : 'الـpid المسجّل مش مطابق للعملية الشغالة — مش متحقق', file: f };
}
module.exports = { read };
