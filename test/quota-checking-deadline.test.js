'use strict';
// test/quota-checking-deadline.test.js
// عطل quota:checking المعلّق: child معلّق كان بيسيب _q.busy=true للأبد، فالحالة تفضل «checking»
// و«unknown» عمره ما بيتوصل. التيست ده بيحاكي child معلّق ويقيس السلوك الحقيقي.
//   node test/quota-checking-deadline.test.js
const path = require('node:path');
const fs = require('node:fs');
const os = require('node:os');
const { EventEmitter } = require('node:events');

let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('✓ ' + l); } else { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + String(x).slice(0, 200) : '')); } };

// نحقن spawn وهمي قبل تحميل health.js (health.js بيعمل destructure وقت التحميل)
const cp = require('node:child_process');
const realSpawn = cp.spawn;
let spawnCount = 0;
let lastChild = null;
cp.spawn = function fakeSpawn() {
  spawnCount++;
  const p = new EventEmitter();
  p.stdout = new EventEmitter();
  p.killed = false;
  p.kill = () => { p.killed = true; };
  lastChild = p;
  return p; // طفل بيعلّق: مفيش close ولا error
};

const H = require(path.join(__dirname, '..', 'health.js'));
const Q = H._checks.quotaCheck;
const DATA = fs.mkdtempSync(path.join(os.tmpdir(), 'pi-test-quota-deadline-'));
const TIMEOUT = H.QUOTA_CHILD_TIMEOUT_MS;
const RETRY = H.QUOTA_RETRY_MS;

(async () => {
  ok(TIMEOUT === 15000, 'مهلة الـchild = ١٥ ثانية', TIMEOUT);
  ok(RETRY === 5 * 60 * 1000, 'إعادة المحاولة بعد ٥ دقايق', RETRY);

  const first = Q('/home/example', DATA);
  ok(first.status === 'checking', 'أول نداء: checking (القياس بدأ فعلًا)', JSON.stringify(first));
  ok(spawnCount === 1, 'الـchild اتشغّل مرة واحدة', spawnCount);

  // الـchild معلّق: نداءات كتير جوه المهلة — لازم تفضل checking ومن غير spawn جديد
  for (let i = 0; i < 5; i++) Q('/home/example', DATA);
  ok(spawnCount === 1, 'مفيش spawn جديد والقياس لسه جاري', spawnCount);
  ok(H._quotaState().busy === true, 'busy = true والقياس لسه جاري');

  // نستنى المهلة (١٥ ثانية) + سماحية
  await new Promise((r) => setTimeout(r, TIMEOUT + 2500));

  const st = H._quotaState();
  ok(lastChild && lastChild.killed === true, 'الـchild اتقتل عند المهلة', lastChild && lastChild.killed);
  ok(st.busy === false, 'busy رجع false بعد المهلة', JSON.stringify(st));
  ok(st.lastError === 'timeout', 'سبب الإنهاء متسجل = timeout', st.lastError);

  const after = Q('/home/example', DATA);
  ok(after.status === 'unknown', 'بعد المهلة: الحالة unknown مش checking', JSON.stringify(after));
  ok(spawnCount === 1, 'جوّه الـ٥ دقايق: مفيش محاولة جديدة', spawnCount);

  // محاكاة مرور الـ٥ دقايق: نقدّم وقت الفشل بدل ما نستنى
  const st2 = H._quotaState();
  ok(typeof st2.failedAt === 'number' && st2.failedAt > 0, 'failedAt متسجل (أساس الـ٥ دقايق)', st2.failedAt);
  ok(spawnCount === 1, 'لسه جوّه الـ٥ دقايق: مفيش محاولة جديدة', spawnCount);
  H._quotaTestAge(RETRY + 1000);
  const after2 = Q('/home/example', DATA);
  ok(spawnCount === 2, 'بعد الـ٥ دقايق: محاولة جديدة واحدة', spawnCount);
  ok(after2.status === 'checking', 'بعد الـ٥ دقايق: رجع checking (بيحاول تاني)', JSON.stringify(after2));
  const st3 = H._quotaState();
  ok(st3.failedAt === 0, 'بداية محاولة جديدة صفّرت failedAt', st3.failedAt);

  cp.spawn = realSpawn;
  fs.rmSync(DATA, { recursive: true, force: true });
  console.log('\nquota-checking-deadline: ' + pass + ' ok / ' + fail + ' fail');
  process.exit(fail ? 1 : 0);
})();
