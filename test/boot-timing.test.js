'use strict';
// test/boot-timing.test.js — INFRA-COLD-BOOT-IDLE (2026-12-25)
//
// البند: LiteSpeed بيقتل عملية التطبيق بعد ٥ دقايق خمول (LSAPI_PGRP_MAX_IDLE=300)، وأول طلب
// بعدها بيقلّع من جديد في ~٢ ثانية. الرقم ده كان **محكيّ** — مفيش قياس في اللوج.
//
// اللي بيقيسه التيست:
//   ١) الإقلاع نفسه سليم وبيرجّع وقت مقاس في سطر `[boot] db ready in Nms`.
//   ٢) السطر بيطلع على قاعدة نضيفة وعلى قاعدة موجودة (الحالتين اللي بيشوفهم برود).
//   ٣) الوقت رقم موجب ومعقول (مش صفر ولا رقم وهمي).
//
// ملاحظة أمانة: ده **قياس** مش إصلاح لخمول LiteSpeed — الخمول نفسه إعداد سيرفر (LSAPI_PGRP_MAX_IDLE).
//
//   node test/boot-timing.test.js

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const cp = require('node:child_process');

const ROOT = path.join(__dirname, '..');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } else { pass++; console.log('✓ ' + l); } };

const SRC = fs.readFileSync(path.join(ROOT, 'db.js'), 'utf8');
ok(/\[boot\] db ready in ' \+ Math\.round\(process\.uptime\(\) \* 1000\) \+ 'ms/.test(SRC), 'INFRA-COLD-BOOT-IDLE: سطر قياس الإقلاع موجود في db.js');

const boot = (dir) => {
  const t0 = Date.now();
  const out = cp.execFileSync(process.execPath, ['-e', "require('./db.js')"], {
    cwd: ROOT, encoding: 'utf8', timeout: 120000, stdio: ['ignore', 'pipe', 'pipe'],
    env: Object.assign({}, process.env, { DATA_DIR: dir }),
  });
  return { out: String(out || ''), wall: Date.now() - t0 };
};

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'dz-test-boot-'));
fs.writeFileSync(path.join(tmp, '.drill'), '');
try {
  const cold = boot(tmp);
  const m1 = cold.out.match(/\[boot\] db ready in (\d+)ms/);
  ok(!!m1, 'INFRA-COLD-BOOT-IDLE: قاعدة نضيفة — سطر القياس طلع', cold.out.split('\n').filter((l) => /\[boot\]/.test(l)).slice(0, 1));
  ok(m1 && Number(m1[1]) > 0, 'INFRA-COLD-BOOT-IDLE: قاعدة نضيفة — الرقم موجب', m1 && m1[1]);
  ok(m1 && Number(m1[1]) <= cold.wall + 50, 'INFRA-COLD-BOOT-IDLE: الرقم مش أكبر من الزمن الفعلي', { boot: m1 && m1[1], wall: cold.wall });

  const warm = boot(tmp);
  const m2 = warm.out.match(/\[boot\] db ready in (\d+)ms/);
  ok(!!m2, 'INFRA-COLD-BOOT-IDLE: قاعدة موجودة — سطر القياس طلع', warm.out.split('\n').filter((l) => /\[boot\]/.test(l)).slice(0, 1));
  ok(m2 && Number(m2[1]) > 0, 'INFRA-COLD-BOOT-IDLE: قاعدة موجودة — الرقم موجب', m2 && m2[1]);
  console.log('   قياس محلي: cold=' + (m1 && m1[1]) + 'ms · warm=' + (m2 && m2[1]) + 'ms · wall cold=' + cold.wall + 'ms');
} finally {
  try { fs.rmSync(tmp, { recursive: true, force: true }); } catch (e) {}
}

console.log('\nINFRA-COLD-BOOT-IDLE: ' + pass + ' ✓ / ' + fail + ' ✗');
process.exitCode = fail ? 1 : 0;
