/* PH-01-F04: لو الملفات الأساسية فشلت على شبكة ضعيفة نعرض رسالة وزر إعادة محاولة بدل صفحة خام */
window.addEventListener('error',function(e){var t=e.target;if(!t||(t.tagName!=='SCRIPT'&&t.tagName!=='LINK'))return;var s=document.getElementById('splash');if(!s||s.getAttribute('data-err'))return;s.setAttribute('data-err','1');s.style.animation='none';var lg=s.querySelector('.sp');if(lg)lg.style.display='none';s.removeAttribute('aria-hidden');var d=document.createElement('div');d.setAttribute('role','alert');d.style.cssText='position:absolute;bottom:18%;left:0;right:0;text-align:center;color:#fff;font:17px Tahoma,Arial,sans-serif;padding:0 24px';d.innerHTML='\u0627\u0644\u0627\u062a\u0635\u0627\u0644 \u0636\u0639\u064a\u0641 \u0648\u0627\u0644\u0635\u0641\u062d\u0629 \u0644\u0645 \u062a\u0643\u062a\u0645\u0644 \u0627\u0644\u062a\u062d\u0645\u064a\u0644.<br><br><button type="button" style="font:inherit;padding:10px 22px;border:0;border-radius:10px;background:#5B4BF5;color:#fff" onclick="location.reload()">\u0625\u0639\u0627\u062f\u0629 \u0627\u0644\u0645\u062d\u0627\u0648\u0644\u0629</button>';s.appendChild(d);var gb=document.createElement('div');gb.style.cssText='position:absolute;top:0;left:0;right:0;bottom:0;pointer-events:none';var gi=document.createElement('div');gi.style.cssText='pointer-events:auto;position:absolute;bottom:0;left:0;right:0;padding-bottom:10px';d.style.bottom='auto';d.style.top='6%';gi.id='dz-offline-game-in';gb.appendChild(gi);s.appendChild(gb);if(window.dzGameMount)window.dzGameMount(gi)},true);

/* لعبة «شاحنة ديزل»: 3 حارات، صناديق تتجمع وعوائق تتجنب. كلها Canvas هنا من غير أي أصول أو طلبات شبكة (تشتغل والنت مقطوع). */
(function () {
  var BEST = 'dz_game_best', SND = 'dz_game_snd';
  function mount(box) {
    if (!box || box.getAttribute('data-game')) return; box.setAttribute('data-game', '1');
    var W = 300, H = 400, LANES = 3, LW = W / LANES;
    var wrap = document.createElement('div'); wrap.style.cssText = 'margin:18px auto 0;max-width:320px;text-align:center;color:#fff;font:15px Tahoma,Arial,sans-serif';
    var bar = document.createElement('div'); bar.style.cssText = 'display:flex;justify-content:space-between;align-items:center;margin-bottom:6px;font-weight:700';
    var sc = document.createElement('span'), bs = document.createElement('span'), snd = document.createElement('button');
    snd.type = 'button'; snd.style.cssText = 'font:inherit;background:transparent;color:inherit;border:1px solid rgba(255,255,255,.4);border-radius:8px;padding:2px 8px;cursor:pointer';
    bar.appendChild(sc); bar.appendChild(snd); bar.appendChild(bs);
    var cv = document.createElement('canvas'); cv.width = W; cv.height = H; cv.tabIndex = 0; cv.setAttribute('aria-label', '\u0644\u0639\u0628\u0629 \u0627\u0644\u0634\u0627\u062d\u0646\u0629'); cv.style.cssText = 'width:100%;max-width:300px;border-radius:12px;background:#1B2250;touch-action:none;outline:none;display:block;margin:0 auto';
    var hint = document.createElement('div'); hint.style.cssText = 'font-size:13px;opacity:.75;margin-top:6px';
    wrap.appendChild(bar); wrap.appendChild(cv); wrap.appendChild(hint); box.appendChild(wrap);
    var g = cv.getContext('2d'), best = 0, sound = false, ac = null;
    try { best = +localStorage.getItem(BEST) || 0; sound = localStorage.getItem(SND) === '1'; } catch (e) {}
    var state = 'idle', lane = 1, tx = LW * 1.5, x = tx, items = [], score = 0, speed = 120, t = 0, spawn = 0, last = 0, raf = 0, shake = 0;
    function setTxt() { sc.textContent = '\u0627\u0644\u0646\u062a\u064a\u062c\u0629: ' + score; bs.textContent = '\u0623\u0639\u0644\u0649 \u0646\u062a\u064a\u062c\u0629: ' + best; snd.textContent = sound ? '\u0627\u0644\u0635\u0648\u062a: \u0634\u063a\u0627\u0644' : '\u0627\u0644\u0635\u0648\u062a: \u0645\u0642\u0641\u0648\u0644'; snd.setAttribute('aria-pressed', sound ? 'true' : 'false'); }
    function beep(f, d) { if (!sound) return; try { ac = ac || new (window.AudioContext || window.webkitAudioContext)(); var o = ac.createOscillator(), v = ac.createGain(); o.frequency.value = f; v.gain.value = .06; o.connect(v); v.connect(ac.destination); o.start(); o.stop(ac.currentTime + d); } catch (e) {} }
    snd.onclick = function () { sound = !sound; try { localStorage.setItem(SND, sound ? '1' : '0'); } catch (e) {} if (sound) beep(660, .08); setTxt(); cv.focus(); };
    function reset() { lane = 1; x = tx = LW * 1.5; items = []; score = 0; speed = 120; t = 0; spawn = 0; shake = 0; setTxt(); }
    function start() { reset(); state = 'run'; last = 0; hint.textContent = '\u0627\u0633\u062d\u0628 \u064a\u0645\u064a\u0646 \u0648\u0634\u0645\u0627\u0644 (\u0623\u0648 \u0627\u0644\u0623\u0633\u0647\u0645 / \u0627\u0644\u0645\u0633\u0627\u0641\u0629 \u0644\u0644\u0628\u062f\u0627\u064a\u0629)'; cancelAnimationFrame(raf); raf = requestAnimationFrame(loop); }
    function move(d) { if (state !== 'run') return; lane = Math.max(0, Math.min(LANES - 1, lane + d)); tx = LW * (lane + .5); }
    function over() { state = 'over'; shake = 0; if (score > best) { best = score; try { localStorage.setItem(BEST, String(best)); } catch (e) {} } setTxt(); beep(140, .3); hint.textContent = '\u0627\u0636\u063a\u0637 \u0645\u0633\u0627\u0641\u0629 \u0623\u0648 \u0627\u0644\u0645\u0633 \u0627\u0644\u0644\u0639\u0628\u0629 \u0639\u0634\u0627\u0646 \u062a\u0644\u0639\u0628 \u062a\u0627\u0646\u064a'; draw(); }
    function loop(ts) { if (state !== 'run') return; if (!last) last = ts; var dt = Math.min(.05, (ts - last) / 1000); last = ts; t += dt; speed = 120 + Math.min(260, t * 7);
      spawn -= dt; if (spawn <= 0) { var l = Math.floor(Math.random() * LANES), bad = Math.random() < .42; items.push({ l: l, y: -30, bad: bad }); if (Math.random() < .3) items.push({ l: (l + 1 + Math.floor(Math.random() * 2)) % LANES, y: -30, bad: !bad }); spawn = Math.max(.38, 1.0 - t * .012); }
      x += (tx - x) * Math.min(1, dt * 14);
      for (var i = items.length - 1; i >= 0; i--) { var it = items[i]; it.y += speed * dt; if (it.y > H - 92 && it.y < H - 38 && it.l === lane) { if (it.bad) { over(); return; } score++; beep(880, .05); items.splice(i, 1); continue; } if (it.y > H + 30) items.splice(i, 1); }
      setTxt(); draw(); raf = requestAnimationFrame(loop); }
    function truck(cx, y) { g.fillStyle = '#5B4BF5'; g.fillRect(cx - 20, y, 40, 26); g.fillStyle = '#F5B301'; g.fillRect(cx - 20, y + 26, 40, 12); g.fillStyle = '#fff'; g.fillRect(cx - 12, y + 4, 24, 8); g.fillStyle = '#111'; g.fillRect(cx - 24, y + 24, 7, 12); g.fillRect(cx + 17, y + 24, 7, 12); }
    function draw() { g.clearRect(0, 0, W, H); g.fillStyle = '#1B2250'; g.fillRect(0, 0, W, H); g.strokeStyle = 'rgba(255,255,255,.25)'; g.setLineDash([14, 14]); g.lineDashOffset = -(t * speed) % 28; for (var k = 1; k < LANES; k++) { g.beginPath(); g.moveTo(k * LW, 0); g.lineTo(k * LW, H); g.stroke(); } g.setLineDash([]);
      for (var i = 0; i < items.length; i++) { var it = items[i], cx = LW * (it.l + .5); if (it.bad) { g.fillStyle = '#E5533D'; g.beginPath(); g.moveTo(cx, it.y - 18); g.lineTo(cx + 20, it.y + 16); g.lineTo(cx - 20, it.y + 16); g.closePath(); g.fill(); g.fillStyle = '#fff'; g.fillRect(cx - 2, it.y - 4, 4, 11); } else { g.fillStyle = '#C98B3C'; g.fillRect(cx - 16, it.y - 14, 32, 28); g.strokeStyle = '#7A4E1A'; g.strokeRect(cx - 16, it.y - 14, 32, 28); g.beginPath(); g.moveTo(cx - 16, it.y); g.lineTo(cx + 16, it.y); g.stroke(); } }
      truck(x, H - 78);
      if (state !== 'run') { g.fillStyle = 'rgba(14,19,48,.72)'; g.fillRect(0, 0, W, H); g.fillStyle = '#fff'; g.textAlign = 'center'; g.font = 'bold 22px Tahoma,Arial,sans-serif'; g.fillText(state === 'over' ? '\u062e\u0644\u0635\u062a \u0627\u0644\u0631\u062d\u0644\u0629! ' + score : '\u0634\u0627\u062d\u0646\u0629 \u062f\u064a\u0632\u0644', W / 2, H / 2 - 20); g.font = '15px Tahoma,Arial,sans-serif'; g.fillText('\u0627\u062c\u0645\u0639 \u0627\u0644\u0635\u0646\u0627\u062f\u064a\u0642 \u0648\u062a\u062c\u0646\u0628 \u0627\u0644\u0639\u0648\u0627\u0626\u0642', W / 2, H / 2 + 10); g.fillText(state === 'over' ? '\u0627\u0644\u0645\u0633 \u0644\u0644\u0639\u0628 \u0645\u0646 \u062c\u062f\u064a\u062f' : '\u0627\u0644\u0645\u0633 \u0644\u0644\u0628\u062f\u0627\u064a\u0629', W / 2, H / 2 + 36); } }
    var sx = null, moved = false;
    cv.addEventListener('touchstart', function (e) { sx = e.touches[0].clientX; moved = false; e.preventDefault(); }, { passive: false });
    cv.addEventListener('touchmove', function (e) { if (sx === null) return; var dx = e.touches[0].clientX - sx; if (Math.abs(dx) > 28) { move(dx > 0 ? 1 : -1); sx = e.touches[0].clientX; moved = true; } e.preventDefault(); }, { passive: false });
    cv.addEventListener('touchend', function (e) { if (!moved && state !== 'run') start(); sx = null; e.preventDefault(); }, { passive: false });
    cv.addEventListener('mousedown', function (e) { if (state !== 'run') { start(); return; } var r = cv.getBoundingClientRect(); move((e.clientX - r.left) / r.width * W > x ? 1 : -1); });
    document.addEventListener('keydown', function (e) { if (!box.isConnected) return; var k = e.key; if (k === 'ArrowLeft' || k === 'a') { move(-1); if (state === 'run') e.preventDefault(); } else if (k === 'ArrowRight' || k === 'd') { move(1); if (state === 'run') e.preventDefault(); } else if (k === ' ' && (document.activeElement === cv || state === 'run')) { e.preventDefault(); if (state !== 'run') start(); } });
    document.addEventListener('visibilitychange', function () { if (document.hidden && state === 'run') { state = 'idle'; hint.textContent = '\u0627\u062a\u0648\u0642\u0641\u062a. \u0627\u0644\u0645\u0633 \u0644\u0644\u0628\u062f\u0627\u064a\u0629.'; draw(); } });
    setTxt(); hint.textContent = '\u0627\u0644\u0645\u0633 \u0627\u0644\u0644\u0639\u0628\u0629 \u0623\u0648 \u0627\u0636\u063a\u0637 \u0645\u0633\u0627\u0641\u0629 \u0639\u0634\u0627\u0646 \u062a\u0628\u062f\u0623'; draw();
  }
  window.dzGameMount = mount;
  function auto() { var b = document.getElementById('dz-offline-game'); if (b) mount(b); }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', auto); else auto();
})();

/* PH-01-F05 (2026-12-05): حارس الشاشة الفاضية — لو #app فضل فاضي 8 ثواني بعد تحميل الصفحة نعرض رسالة عربية وزرار إعادة محاولة بدل شاشة سودة/فاضية. بيشتغل على كل المسارات، وبيشيل الرسالة لو الصفحة رجعت اشتغلت. */
(function () {
  var shown = false, box = null;
  function appEmpty() {
    var a = document.getElementById('app');
    if (!a) return false;
    return a.children.length === 0 && (a.textContent || '').replace(/\s+/g, '') === '';
  }
  function killSplash() { var s = document.getElementById('splash'); if (s) { s.style.animation = 'none'; s.style.display = 'none'; } }
  function probe() {
    if (shown || !appEmpty()) return;
    shown = true;
    killSplash();
    box = document.createElement('div');
    box.id = 'dz-bootfail';
    box.setAttribute('role', 'alert');
    box.style.cssText = 'position:fixed;top:0;left:0;right:0;bottom:0;z-index:100000;background:#0E1330;color:#fff;display:flex;flex-direction:column;align-items:center;justify-content:center;padding:28px;text-align:center;font-family:Tahoma,Arial,sans-serif;direction:rtl';
    var h = document.createElement('div');
    h.style.cssText = 'font-size:19px;font-weight:700;line-height:1.7';
    h.textContent = 'الصفحة مش راضية تفتح';
    var p = document.createElement('div');
    p.style.cssText = 'font-size:15px;line-height:1.9;opacity:.85;max-width:330px;margin:12px 0 20px';
    p.textContent = 'حصلت مشكلة والصفحة ما اكتملتش. اضغط الزرار وحاول تاني — بياناتك محفوظة ومفيش حاجة اتلغي.';
    var b = document.createElement('button');
    b.type = 'button';
    b.textContent = 'إعادة المحاولة';
    b.style.cssText = 'font:inherit;font-size:16px;font-weight:700;padding:13px 34px;border:0;border-radius:12px;background:#5B4BF5;color:#fff;cursor:pointer';
    b.onclick = function () { location.reload(); };
    box.appendChild(h); box.appendChild(p); box.appendChild(b);
    document.body.appendChild(box);
    try { b.focus(); } catch (e) {}
  }
  function unshow() {
    if (!shown) return;
    if (appEmpty()) return;
    if (box && box.parentNode) box.parentNode.removeChild(box);
    box = null; shown = false;
  }
  window.dzBootFailCheck = probe;
  if (document.readyState === 'complete') setTimeout(probe, 8000);
  else window.addEventListener('load', function () { setTimeout(probe, 8000); });
  setTimeout(probe, 12000);
  setInterval(unshow, 1500);
})();
