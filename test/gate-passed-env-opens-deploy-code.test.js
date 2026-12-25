'use strict';
// GATE-PASSED-ENV-OPENS-DEPLOY — بوابة النشر ما تتفتحش بمتغيّر بيئة.
// العيب اللي اتسجل: ops/deploy-guarded.sh:37 كان بيتحقق من [ "${GATE_PASSED:-0}" != "1" ] ⇒ أي حد يصدّر
// المتغيّر بيعدّي البوابة (آخر نشرتين عدّوا بـGATE_PASSED=1 من غير تشغيل run-all خالص).
// الإصلاح (٢٣ ديسمبر، أمر-٢٣٤) موجود في الشجرة؛ التيست ده بيثبّته كبوابة انحدار: أي متغيّر بيئة بيفتح رفعة = فشل.
const fs = require('node:fs'), path = require('node:path'), os = require('node:os');
const { spawnSync } = require('node:child_process');
const ROOT = path.join(__dirname, '..');
const DG = path.join(ROOT, 'ops', 'deploy-guarded.sh');
const GP = path.join(ROOT, 'ops', 'gate-proof.sh');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('x GATE-PASSED-ENV-OPENS-DEPLOY: ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } else { pass++; console.log('ok GATE-PASSED-ENV-OPENS-DEPLOY: ' + l); } };
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'dz-gate-'));
const log = path.join(tmp, 'deploy.log');
fs.writeFileSync(log, '');
const run = (file, args, env) => spawnSync('bash', [file].concat(args), { cwd: ROOT, encoding: 'utf8', timeout: 60000, env: Object.assign({}, process.env, env) });

// ١) المصدر: مفيش تفعيل بمتغيّر، وفيه رفض بالاسم لكل متغيّر معروف
{
  const src = fs.readFileSync(DG, 'utf8');
  ok(!/GATE_PASSED:-0/.test(src), 'GATE-PASSED-ENV-OPENS-DEPLOY: النمط القديم (GATE_PASSED:-0) اتشال من deploy-guarded.sh');
  ok(/DEPLOY_REFUSED_ENV_BYPASS/.test(src), 'GATE-PASSED-ENV-OPENS-DEPLOY: السكربت بيرفض متغيّرات التخطي بالاسم');
  for (const v of ['GATE_PASSED', 'GATE_SKIP', 'SKIP_GATE', 'GATE_BYPASS']) {
    ok(new RegExp('for _v in[^;]*' + v).test(src), 'GATE-PASSED-ENV-OPENS-DEPLOY: ' + v + ' في قايمة الرفض');
  }
}

// ٢) عمليًا: كل متغيّر لوحده بيرفض الرفعة بكود ١ وقبل أي نشر
for (const v of ['GATE_PASSED', 'GATE_SKIP', 'GATE_BYPASS', 'SKIP_TESTS']) {
  const r = run(DG, ['0000000', '1'], { [v]: '1', DEPLOY_LOG: log, DEPLOY_ORDER: '999' });
  ok(r.status === 1 && /DEPLOY_REFUSED_ENV_BYPASS/.test(r.stdout), 'GATE-PASSED-ENV-OPENS-DEPLOY: ' + v + '=1 مبيوصلش لبوابة النشر (رفض قبل أي حاجة)', (r.stdout || '').trim().slice(0, 120));
}

// ٣) الإثبات نفسه: مفيش إثبات = مفيش نشر، والمتغيّر مش بيعوّض
{
  const r = run(GP, ['verify', 'deadbeef', '6'], { GATE_PROOF_FILE: path.join(tmp, 'none.json'), GATE_PASSED: '1' });
  ok(r.status === 1 && /GATE_PROOF_MISSING/.test(r.stdout), 'GATE-PASSED-ENV-OPENS-DEPLOY: من غير إثبات البوابة بتفشل، وGATE_PASSED مش بيعوّض', (r.stdout || '').trim());
}

// ٤) إثبات مزوّر: نفس الـsha وresult=pass بس من غير self_sha256 = مرفوض
{
  const f = path.join(tmp, 'forged.json');
  fs.writeFileSync(f, JSON.stringify({ sha: 'deadbeef', head: 'deadbeef', result: 'pass', at: new Date().toISOString().slice(0, 19) + 'Z', files: [] }));
  const r = run(GP, ['verify', 'deadbeef', '6'], { GATE_PROOF_FILE: f, GATE_PASSED: '1' });
  ok(r.status === 1 && /GATE_PROOF_NO_SELF_HASH/.test(r.stdout), 'GATE-PASSED-ENV-OPENS-DEPLOY: إثبات مزوّر من غير توقيع ذاتي مرفوض', (r.stdout || '').trim());
}

// ٥) إثبات لـsha تاني = مرفوض (مفيش إعادة استخدام إثبات ران قديم)
{
  const f = path.join(tmp, 'other.json');
  fs.writeFileSync(f, JSON.stringify({ sha: 'aaa111', head: 'aaa111', result: 'pass', at: new Date().toISOString().slice(0, 19) + 'Z', files: [], self_sha256: 'x' }));
  const r = run(GP, ['verify', 'deadbeef', '6'], { GATE_PROOF_FILE: f });
  ok(r.status === 1 && /GATE_PROOF_SHA_MISMATCH/.test(r.stdout), 'GATE-PASSED-ENV-OPENS-DEPLOY: إثبات كوميت تاني مرفوض', (r.stdout || '').trim());
}

fs.rmSync(tmp, { recursive: true, force: true });
console.log('\ndeploy-gate-env-bypass: ' + pass + ' ناجح، ' + fail + ' فاشل');
process.exit(fail ? 1 : 0);
