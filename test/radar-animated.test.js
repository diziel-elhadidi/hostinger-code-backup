'use strict';
// test/radar-animated.test.js — RADAR-ANIMATED (قرار محمد ٢٥ ديسمبر، ٨:٣٥م)
// الشاشة: شعاع بيلف · نقط بلون نوعها · عدّاد «لقينا ن» بيزيد · أزرار النطاق من الإعدادات ·
// كارت النقطة (النوع · المسافة · توصلك خلال · آخر تحديث · اطلب عربية زي دي) · العربيات القديمة متلمومة ·
// وحالة «مفيش عربيات». والتيست بيقيس الخمسة المطلوبين + الحركة (تقليل الحركة) + قارئ الشاشة والكيبورد.
const path = require('node:path'), fs = require('node:fs'), os = require('node:os');
const ROOT = path.join(__dirname, '..');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('PASS ' + l); } else { fail++; console.log('FAIL ' + l + (x !== undefined ? ' :: ' + JSON.stringify(x) : '')); } };

const RC = require(path.join(ROOT, 'public', 'radar-client.js'));
ok(!!RC && typeof RC.render === 'function', 'موديول شاشة الرادار موجود', RC && typeof RC.render);
if (!RC || typeof RC.render !== 'function') { console.log('\n' + pass + ' ✓ / ' + fail + ' ✗'); process.exit(1); }

// ---------- بيانات: ٣ عربيات حديثة + ٢ موقعهم قديم ----------
const truck = (o) => Object.assign({ truck: 'T', plate: 'ط س 1', type: 'تريلا', distance_km: 10, last: { age_min: 2, state: 'live' } }, o);
const DATA = {
  radius_km: 50, radii: [25, 50, 100, 250], updated_min: 3,
  trucks: [
    truck({ truck: 'T1', plate: 'ط س 1111', type: 'تريلا', distance_km: 8.2, heading: { deg: 0 }, distance_kind: 'road', road_minutes: 14 }),
    truck({ truck: 'T2', plate: 'ط ص 2222', type: 'جامبو', distance_km: 21.5, heading: { deg: 90 }, distance_kind: 'road', road_minutes: 33 }),
    truck({ truck: 'T3', plate: 'ط ع 3333', type: 'تريلا', distance_km: 44.9, heading: { deg: 180 }, distance_kind: 'straight', approx: true }),
    truck({ truck: 'T4', plate: 'ط ق 4444', type: 'قلاب', distance_km: 12, heading: { deg: 45 }, last: { age_min: 190, state: 'stale', stale: true } }),
    truck({ truck: 'T5', plate: 'ط ك 5555', type: 'جامبو', distance_km: 30, heading: { deg: 270 }, last: { age_min: 400, state: 'stale', stale: true } }),
  ],
};
const H = RC.render(DATA);
const HM = RC.render(Object.assign({}, DATA, { hideIdentity: true }));

// ---------- (١) العدّاد من غير العربيات القديمة ----------
ok(typeof RC.countFound === 'function' && RC.countFound(DATA) === 3, 'العدّاد = ٣ (الحديثة بس من ٥)', RC.countFound && RC.countFound(DATA));
ok(RC.liveOf(DATA).length === 3 && RC.oldOf(DATA).length === 2, 'والقديمة متفرزة لوحدها (٢)', [RC.liveOf(DATA).length, RC.oldOf(DATA).length]);
ok(/لقينا <b data-found>3<\/b> عربية/.test(H), 'العدّاد «لقينا ن» مكتوب بالرقم الصح', (H.match(/لقينا[^<]*<b[^>]*>\d+<\/b>/) || [])[0]);
ok(/<b>3<\/b> متاحة الآن/.test(H), 'و«متاحة الآن» برضه ٣', null);
ok(/<details class="rdr-old"><summary>2 عربية موقعها قديم/.test(H), 'العربيات القديمة متلمومة في سطر واحد بيتفتح', (H.match(/<summary>[^<]*/) || [])[0]);
ok(/ط ق 4444/.test(H) && /ط ك 5555/.test(H), 'والقديمة لسه ظاهرة جوه السطر المتلموم (مش مخفية)', null);

// ---------- (٢) النطاق جاي من الإعدادات ----------
const btns = H.match(/<button[^>]*class="rdr-range[^"]*"[^>]*>/g) || [];
ok(btns.length === 4, 'أزرار النطاق = ٤ (من data.radii)', btns.length);
ok(btns.some((b) => /data-km="50"/.test(b) && /aria-pressed="true"/.test(b)), 'المختار ٥٠ معلّم aria-pressed=true', btns);
ok(btns.filter((b) => /aria-pressed="true"/.test(b)).length === 1, 'ومختار واحد بس', btns);
ok(btns.map((b) => (b.match(/data-km="(\d+)"/) || [])[1]).join(',') === '25,50,100,250', 'والأرقام زي الإعدادات بالترتيب', btns);
const src = fs.readFileSync(path.join(ROOT, 'public', 'radar-client.js'), 'utf8');
ok(!/\b25,\s*50,\s*100,\s*250\b/.test(src), 'مفيش قايمة نطاقات مكتوبة في كود الشاشة', null);
const narrowed = RC.withRange(DATA, 25);
ok(narrowed.radius_km === 25 && narrowed.trucks.every((t) => !(t.distance_km > 25)), 'اختيار ٢٥ بيقصّر القايمة على ٢٥ كم', narrowed.trucks.map((t) => t.distance_km));
ok(RC.render(narrowed).match(/data-km="25"[^>]*aria-pressed="true"|aria-pressed="true"[^>]*data-km="25"/) !== null, 'والزرار ٢٥ بقى المختار', null);

// ---------- (٣) مفيش لوحة في الرد (السيرفر) ----------
const DIR = path.join(os.homedir(), '.dz-test-radaranim-' + process.pid);
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
fs.writeFileSync(path.join(DIR, '.drill'), '');
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
try { const ep = require.resolve(path.join(ROOT, 'envguard')); require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: { ROOTS: {}, assertBoot: () => { }, assertNotProdWrite: () => { }, drillActive: () => false, testAllowOn: () => false, isDrillDir: () => true, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) { }
try { const pp = require.resolve(path.join(ROOT, 'procsafe')); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => { }, note: () => { }, warn: () => { } } }; } catch (e) { }
const D = require(path.join(ROOT, 'db'));
const R = require(path.join(ROOT, 'radar'));
R.ensure();
const cols = (t) => new Set(D.db.prepare('PRAGMA table_info("' + t + '")').all().map((r) => r.name));
const ins = (t, o) => { const have = cols(t); const k = Object.keys(o).filter((x) => have.has(x)); return D.db.prepare('INSERT INTO "' + t + '" (' + k.map((x) => '"' + x + '"').join(',') + ') VALUES (' + k.map(() => '?').join(',') + ')').run(...k.map((x) => o[x])); };
ins('trucks', { code: 'TR-ANIM', head_plate: 'ط ح 777', type: 'تريلا', tons: 30, status: 'متاحة', approval: 'معتمد', owner1: 'مالك سر', agent: 'AG-1' });
ins('truck_positions', { truck: 'TR-ANIM', lat: 30.05, lng: 31.25, acc: 20, speed: 0, ts: Date.now(), source: 'app', driver: 'DRV-9' });
async function callRoute(role, party, seg) {
  let body = null;
  const ctx = { req: { url: '/api/radar/' + (seg || 'client') + '?lat=30.04&lng=31.23&radius_km=50' }, res: {}, p: ['radar', seg || 'client'], method: 'GET',
    u: { role: role, party: party }, send: (res, code, b) => { body = b; return true; }, readBody: async () => null,
    bad: (m) => { throw new Error(m); }, forbid: (m) => { throw new Error(m); } };
  const handled = await R.route(ctx);
  return { handled: handled, body: body };
}
(async () => {
  const asClient = await callRoute('portal', 'C-1');
  ok(asClient.handled === true && !!asClient.body && Array.isArray(asClient.body.trucks), 'راوت العميل بيرد ببيانات الرادار', asClient.body && Object.keys(asClient.body));
  const raw = JSON.stringify(asClient.body);
  ok(asClient.body.trucks.length === 1, 'العربية ظاهرة للعميل', asClient.body.trucks.length);
  ok(!/ط ح 777/.test(raw), 'مفيش لوحة في الرد خالص (لا في القيمة ولا في النص)', null);
  ok(!/"plate"/.test(raw) && !/"owner"/.test(raw) && !/"agent_name"/.test(raw) && !/"driver"/.test(raw), 'ولا مفاتيح اللوحة/المالك/السواق/الوكيل', null);
  const asOps = await callRoute('operations', '', 'empty-trucks');
  ok(/"plate":"ط ح 777"/.test(JSON.stringify(asOps.body)), 'وللعمليات اللوحة موجودة — يعني الحجب للعميل مش للكل', null);

  // الشاشة كمان: وضع العميل مابيطبعش اللوحة
  const hid = RC.render(Object.assign({}, DATA, { hideIdentity: true }));
  ok(!/ط س 1111/.test(hid) && !/ط ق 4444/.test(hid), 'وشاشة العميل مابتطبعش اللوحات (حتى القديمة)', null);

  // ---------- (٤) زرار الطلب بيفتح النوع الصح ----------
  const href = RC.orderHref('تريلا');
  ok(href === '/app/client/?truck_type=' + encodeURIComponent('تريلا') + '&from=radar', 'لينك الطلب بيحمل النوع نفسه', href);
  ok(!/تريلا/.test(href), 'والنوع مترمّز في اللينك (مش نص عربي عريان)', href);
  ok(RC.orderHref('جامبو') !== href, 'ونوعين مختلفين = لينكين مختلفين', [href, RC.orderHref('جامبو')]);
  const cards = H.match(/<a class="rdr-order" href="[^"]*"[^>]*>اطلب عربية زي دي<\/a>/g) || [];
  ok(cards.length === 5, 'زرار «اطلب عربية زي دي» على كل نقطة', cards.length);
  const jamCard = H.match(/<a class="rdr-order" href="[^"]*" data-type="جامبو"/g) || [];
  ok(jamCard.length === 2 && jamCard.every((c) => /truck_type=%D8%AC%D8%A7%D9%85%D8%A8%D9%88/.test(c)), 'وزرار عربية الجامبو بيحمل نوع الجامبو', jamCard);
  ok(fs.existsSync(path.join(ROOT, 'public', 'app', 'client', 'index.html')), 'ولينك الطلب بيوصل لصفحة موجودة فعلًا (مش لينك ميت)', null);

  // ---------- (٥) حالة «مفيش عربيات» ----------
  const EMPTY = RC.render({ radius_km: 25, radii: [25, 50, 100, 250], trucks: [] });
  ok(/مفيش عربيات في 25 كم/.test(EMPTY), 'حالة فاضية: «مفيش عربيات في ٢٥ كم»', (EMPTY.match(/rdr-empty-t">[^<]*/) || [])[0]);
  ok(/<button[^>]*class="rdr-try"[^>]*data-km="50"[^>]*>جرّب 50 كم<\/button>/.test(EMPTY), 'ومعاها زرار «جرّب ٥٠ كم»', (EMPTY.match(/rdr-try[^>]*>[^<]*/) || [])[0]);
  ok(RC.nextRadius({ radius_km: 25, radii: [25, 50, 100, 250] }) === 50, 'والزرار بيودّي على النطاق اللي بعده', RC.nextRadius({ radius_km: 25, radii: [25, 50, 100, 250] }));
  ok(!/class="rdr-empty"/.test(H), 'ومابتظهرش لما فيه عربيات', null);

  // ---------- كارت النقطة: النوع · المسافة · توصلك خلال · آخر تحديث ----------
  const c1 = (H.match(/<div class="rdr-card" id="rdr-c-0"[\s\S]*?<\/div>/) || [])[0] || '';
  ok(/تريلا/.test(c1) && /8.2 كم/.test(c1), 'الكارت فيه النوع والمسافة', c1.slice(0, 120));
  ok(/توصلك خلال 14 دقيقة/.test(c1), 'و«توصلك خلال» من مسافة الطريق (١٤ دقيقة)', c1);
  ok(/آخر تحديث قبل 2 دقيقة/.test(c1), 'وآخر تحديث', c1);
  const straightCard = (H.match(/<div class="rdr-card" id="rdr-c-2"[\s\S]*?<\/div>/) || [])[0] || '';
  ok(/خط مستقيم/.test(straightCard), 'والعربية اللي مسافتها خط مستقيم الكارت بيقول كده صريح', straightCard.slice(0, 140));

  // ---------- لون النقطة حسب النوع + مفتاح الألوان ----------
  const map = RC.typeColors(DATA);
  const fills = (H.match(/<circle cx="[\d.]+" cy="[\d.]+" r="5" fill="(#[0-9a-f]{6})"/g) || []).map((s) => (s.match(/fill="(#[0-9a-f]{6})"/) || [])[1]);
  ok(fills.length === 5, '٥ نقط مرسومة', fills.length);
  ok(map['تريلا'] && map['جامبو'] && map['قلاب'] && map['تريلا'] !== map['جامبو'] && map['جامبو'] !== map['قلاب'], 'لكل نوع لون مختلف', map);
  ok(fills[0] === map['تريلا'] && fills[1] === map['جامبو'], 'ولون النقطة على الخريطة = لون نوعها', [fills[0], map['تريلا'], fills[1], map['جامبو']]);
  const lg = (H.match(/<div class="rdr-legend"[\s\S]*?<\/div>/) || [])[0] || '';
  ok(/مفتاح ألوان/.test(lg) && (lg.match(/class="rdr-lg"/g) || []).length === 3, 'ومفتاح ألوان تحت الرادار لكل نوع', (lg.match(/class="rdr-lg"/g) || []).length);
  ok(Object.keys(map).every((k) => new RegExp('background:' + map[k]).test(lg)), 'وألوان المفتاح هي نفس ألوان النقط', null);

  // ---------- قارئ الشاشة + الكيبورد ----------
  const dotTags = H.match(/<g class="rdr-dot"[^>]*>/g) || [];
  ok(dotTags.length === 5, 'كل نقطة عنصر تفاعلي', dotTags.length);
  ok(dotTags.every((g) => /role="button"/.test(g) && /tabindex="0"/.test(g) && /aria-label="[^"]+"/.test(g)), 'ولكل واحدة role=button وtabindex=0 ووصف لقارئ الشاشة', dotTags[0]);
  ok(dotTags.every((g, i) => new RegExp('aria-controls="rdr-c-' + i + '"').test(g)), 'وكل نقطة مربوطة بكارتها (aria-controls)', dotTags[0]);
  ok(!/ط س 1111/.test(dotTags.join(' ')), 'ووصف النقطة مافيهوش لوحة', null);
  ok(dotTags[0].includes('تريلا') && dotTags[0].includes('8.2 كم'), 'والوصف فيه النوع والمسافة', dotTags[0]);

  // ---------- الحركة: خطة الظهور + العدّاد ----------
  const plan = RC.appearPlan(3, false);
  ok(plan.length === 3 && plan[0].delay < plan[1].delay && plan[1].delay < plan[2].delay, 'النقط بتظهر واحدة ورا التانية (تأخير متزايد)', plan.map((p) => p.delay));
  ok(plan.map((p) => p.count).join(',') === '1,2,3', 'والعدّاد بيزيد ١ ٢ ٣ مع الظهور', plan.map((p) => p.count));
  const zero = RC.appearPlan(3, true);
  ok(zero.every((p) => p.delay === 0), 'وتقليل الحركة: كلهم فورًا بلا تأخير', zero.map((p) => p.delay));

  // ---------- تقليل الحركة: بنقيسه مش بنكتبه ----------
  const cssTxt = (RC.css() || '').replace(/\/\*[\s\S]*?\*\//g, '');
  function cutBlock(txt, head) { // بيرجّع [قبل، جوه، بعد] لأول بلوك بيبدأ بـ head
    const i = txt.indexOf(head);
    if (i < 0) return null;
    let depth = 0, start = -1;
    for (let k = i; k < txt.length; k++) {
      if (txt[k] === '{') { if (depth === 0) start = k; depth++; }
      else if (txt[k] === '}') { depth--; if (depth === 0) return [txt.slice(0, i), txt.slice(start + 1, k), txt.slice(k + 1)]; }
    }
    return null;
  }
  function parseRules(txt) {
    const out = [];
    const re = /([^{}]+)\{([^{}]*)\}/g;
    let m;
    while ((m = re.exec(txt))) out.push({ sel: m[1].trim(), decls: m[2] });
    return out;
  }
  let baseCss = cssTxt;
  const rm = cutBlock(baseCss, '@media (prefers-reduced-motion: reduce)');
  ok(!!rm, 'في الشاشة قاعدة prefers-reduced-motion', null);
  const reduceRules = rm ? parseRules(rm[1]) : [];
  if (rm) baseCss = rm[0] + rm[2];
  let guard = 0;
  while (/@keyframes/.test(baseCss) && guard++ < 20) { const kf = cutBlock(baseCss, '@keyframes'); if (!kf) break; baseCss = kf[0] + kf[2]; }
  const animated = parseRules(baseCss).filter((r) => /(^|;)\s*animation\s*:\s*(?!none)/.test(r.decls));
  ok(animated.length >= 3, 'في ٣ عناصر متحركة على الأقل (الشعاع · النبض · ظهور النقط)', animated.map((r) => r.sel));
  const sels = animated.reduce((a, r) => a.concat(r.sel.split(',').map((s) => s.trim())), []);
  ok(sels.indexOf('.rdr-beam') > -1 && sels.indexOf('.rdr-pulse') > -1 && sels.indexOf('.rdr-dot') > -1, 'منهم الشعاع والنبض وظهور النقط', sels);
  const off = (s) => reduceRules.some((r) => r.sel.split(',').map((x) => x.trim()).indexOf(s) > -1 && /animation\s*:\s*none/.test(r.decls));
  ok(sels.every(off), 'وكل عنصر متحرك بيتقفل تحت «تقليل الحركة» — مش سطر مكتوب وبس', sels.filter((s) => !off(s)));
  ok(!/stroke-dasharray/.test(cssTxt), 'والـCSS مابيلخبطش رسم دواير المسافة', null);

  // ---------- السلوك وقت التشغيل: الضغط والكيبورد والعدّاد (بيت قياس مزيّف) ----------
  function el() {
    const h = {}, attrs = {};
    return { hidden: true, textContent: '', attrs: attrs,
      addEventListener: function (t, f) { h[t] = f; },
      fire: function (t, ev) { return h[t] ? h[t](ev || {}) : undefined; },
      setAttribute: function (k, v) { attrs[k] = v; } };
  }
  const dotEls = [el(), el(), el()];
  const cardEls = { '#rdr-c-0': el(), '#rdr-c-1': el(), '#rdr-c-2': el() };
  const counterEl = el();
  const host = { querySelectorAll: () => dotEls, querySelector: (s) => (s === '[data-found]' ? counterEl : (cardEls[s] || null)) };
  const calls = [];
  const fakeSchedule = (fn, ms) => { calls.push({ fn: fn, ms: ms }); return calls.length; };
  const m1 = RC.mount(host, DATA, { schedule: fakeSchedule, reduced: false });
  ok(calls.length === 3, 'الحركة جدولت ظهور ٣ عربيات (واحدة ورا التانية)', calls.length);
  ok(calls[0].ms < calls[1].ms && calls[1].ms < calls[2].ms, 'بفواصل متزايدة (مش كله مرة واحدة)', calls.map((c) => c.ms));
  calls.slice().sort((a, b) => a.ms - b.ms).forEach((c) => c.fn());
  ok(counterEl.textContent === '3', 'والعدّاد خلص على ٣', counterEl.textContent);
  ok(m1 && m1.anim && m1.anim.plan.map((p) => p.count).join(',') === '1,2,3', 'وعدّى ١ ٢ ٣ بالترتيب', m1 && m1.anim && m1.anim.plan);
  dotEls[1].fire('click');
  ok(cardEls['#rdr-c-1'].hidden === false && dotEls[1].attrs['aria-expanded'] === 'true', 'الضغط على النقطة بيفتح كارتها', [cardEls['#rdr-c-1'].hidden, dotEls[1].attrs]);
  dotEls[0].fire('keydown', { key: 'Enter', preventDefault: () => { } });
  ok(cardEls['#rdr-c-0'].hidden === false, 'وEnter بيفتحها كمان (كيبورد)', cardEls['#rdr-c-0'].hidden);
  dotEls[2].fire('keydown', { key: ' ', preventDefault: () => { } });
  ok(cardEls['#rdr-c-2'].hidden === false, 'والمسافة كمان', cardEls['#rdr-c-2'].hidden);
  dotEls[2].fire('keydown', { key: 'Escape' });
  ok(cardEls['#rdr-c-2'].hidden === true && dotEls[2].attrs['aria-expanded'] === 'false', 'وEscape بيقفلها', cardEls['#rdr-c-2'].hidden);

  const calls2 = [];
  const counter2 = el();
  const host2 = { querySelectorAll: () => [el(), el(), el()], querySelector: (s) => (s === '[data-found]' ? counter2 : null) };
  const m2 = RC.mount(host2, DATA, { schedule: (fn, ms) => { calls2.push(ms); return calls2.length; }, reduced: true });
  ok(calls2.length === 0, 'تقليل الحركة: مفيش أي مؤقت اشتغل', calls2.length);
  ok(counter2.textContent === '3', 'والعدّاد وصل ٣ على طول', counter2.textContent);
  ok(m2 && m2.reduced === true, 'والشاشة عارفة إن الحركة مقفولة', m2 && m2.reduced);
  ok(RC.prefersReduced({ matchMedia: () => ({ matches: true }) }) === true && RC.prefersReduced({ matchMedia: () => ({ matches: false }) }) === false, 'وقراية إعداد الجهاز بتشتغل صح', null);

  console.log('\n' + pass + ' ✓ / ' + fail + ' ✗');
  fs.rmSync(DIR, { recursive: true, force: true });
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.log('FAIL crash :: ' + (e && e.message)); console.log('\n' + pass + ' ✓ / ' + (fail + 1) + ' ✗'); process.exit(1); });
