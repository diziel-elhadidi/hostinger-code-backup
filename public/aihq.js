/* ==========================================================================
   aihq.js — غرفة المحرك (v3)
   صفحة جوه تطبيق الستاف على المسار #/aihq

   مبنى مغلق بواجهة ومدخل، وجواه صالة فيها مكاتب الوكلاء. كل وكيل ليه شخصية
   بتقعد على مكتبه، ولما يبقى شغال بتطلع تمشي في الصالة لحد مكتب تاني وتساعد،
   وبعدين ترجع. الحركة كلها transforms/opacity (WAAPI + CSS) — مفيش إعادة رسم.

   البيانات: /aihq-agents.json (إعداد يدوي). مفيش أرقام إنتاجية مخترعة.
   التركيب: سطر <script> في صفحة /staff/ + سطر في الراوتر بـ app.js.
   ========================================================================== */
(function () {
  'use strict';
  if (window.pageAIHQ) return;

  var CONFIG_URL = '/api/aihq/agents';
  /* عشوائية ثابتة لما يتبعت ?seed= — بتخلي تسجيل الحركة متكرر بنفس الشكل */
  var _seed = (function () { var m = /[?&]seed=(\d+)/.exec(location.search); return m ? (+m[1] || 1) : (Date.now() % 100000); })();
  var CLIP = /[?&]clip=1/.test(location.search);
  function RND() { _seed = (_seed * 1103515245 + 12345) & 0x7fffffff; return _seed / 0x7fffffff; }
  var NAV_LABEL = 'غرفة المحرك';
  var TITLE = 'غرفة المحرك';

  /* لوحة ألوان المكان (المبنى داكن في الثيمين — ده إحساس المكان) */
  var C = {
    hall: '#0a1d29', hall2: '#0e2836', deep: '#071520',
    gold: '#C6952D', accent: '#00C2CB',
    ink: '#E9F3F6', mut: '#96AFB8',
    good: '#5BD69A', warn: '#F2C467', bad: '#FF8F84'
  };

  /* ------------------------------ الستايل ------------------------------ */
  var CSS = [
    '.hq-wrap{display:flex;flex-direction:column;gap:14px;max-width:1560px}',
    '.hq-head{display:flex;align-items:flex-start;gap:14px;flex-wrap:wrap}',
    '.hq-ht{min-width:0}',
    '.hq-title{margin:0;font-size:20px;color:var(--ink);display:flex;align-items:center;gap:8px;flex-wrap:wrap}',
    '.hq-title svg{color:var(--accent-ink);flex-shrink:0}',
    '.hq-sub{margin:3px 0 0;color:var(--mut);font-size:12.5px;line-height:1.7}',
    '.hq-note{margin:4px 0 0;color:var(--mut);font-size:11.5px;line-height:1.6;opacity:.85}',,
    '.hq-kpis{display:flex;gap:8px;flex-wrap:wrap;margin-inline-start:auto}',
    '.hq-kpi{display:inline-flex;align-items:center;gap:7px;background:var(--card);border:1px solid var(--line);border-radius:999px;padding:5px 12px;font-size:12.5px;color:var(--mut);box-shadow:var(--sh1);white-space:nowrap}',
    '.hq-kpi b{font-size:15px;font-weight:800;color:var(--ink)}',
    '.hq-dot{width:8px;height:8px;border-radius:50%;background:currentColor;flex-shrink:0}',
    '.hq-kpi.w{color:var(--good)}.hq-kpi.t{color:var(--warn-fg)}.hq-kpi.s{color:var(--bad)}',
    '.hq-body{display:grid;grid-template-columns:320px minmax(0,1fr);gap:16px;align-items:start;position:relative}',
    '.hq-rail{position:sticky;top:12px;display:flex;flex-direction:column;gap:0;min-width:0;background:var(--card);border:1px solid var(--line);border-radius:22px;box-shadow:var(--sh1);overflow:hidden}',
    '.hq-rail-h{display:flex;align-items:center;gap:7px;padding:12px 14px;border-bottom:1px solid var(--line);font-size:12.5px;color:var(--mut)}',
    '.hq-rail-h svg{color:var(--accent-ink);flex-shrink:0}',
    '.hq-rail-h b{font-size:13px;color:var(--ink);font-weight:700}',
    '.hq-rail-h span{margin-inline-start:auto;font-size:11.5px;color:var(--mut)}',
    '.hq-tlist{display:flex;flex-direction:column;gap:12px;overflow:auto;max-height:min(58vh,540px);padding:12px;scrollbar-width:thin}',
    '.hq-fchips{display:flex;gap:6px;padding:10px 12px;border-bottom:1px solid var(--line)}',
    '.hq-fchip{height:26px;padding:0 11px;border-radius:999px;border:1px solid var(--line);background:var(--card);font:inherit;font-size:12px;font-weight:600;color:var(--mut);cursor:pointer}',
    '.hq-fchip.on{background:rgba(0,194,203,.10);border-color:rgba(0,194,203,.45);color:var(--accent-ink)}',
    '.hq-rail-f{padding:10px 14px;border-top:1px solid var(--line);font-size:11px;color:var(--mut);line-height:1.7}',
    '.hq-tcard{display:block;position:relative;width:100%;text-align:start;font:inherit;color:var(--ink);cursor:pointer;background:var(--card);border:1px solid var(--line);border-radius:14px;padding:10px 12px;transition:background .15s ease,border-color .15s ease}',
    '.hq-tcard:hover{background:#F7FAFB;border-color:var(--line2)}',
    '.hq-tcard:focus-visible{outline:2px solid ' + C.accent + ';outline-offset:2px}',
    '.hq-tcard.on{background:rgba(0,194,203,.07);border-color:rgba(0,194,203,.45)}',
    '.hq-tcard.on:before{content:"";position:absolute;inset-inline-start:4px;top:12px;bottom:12px;width:3px;border-radius:3px;background:' + C.accent + '}',
    '.hq-tcard-top{display:flex;align-items:center;gap:6px;font-size:11px;color:var(--mut);margin-bottom:3px}',
    '.hq-tcard-top .hq-st{margin-inline-start:auto;font-size:10px;padding:1px 7px}',
    '.hq-tcard-t{display:flex;align-items:flex-start;gap:7px;font-size:15px;line-height:1.45;color:var(--ink);font-weight:700}',
    '.hq-sdot{width:6px;height:6px;border-radius:50%;background:' + C.mut + '}',
    '.hq-sdot.w{background:' + C.good + '}',
    '.hq-sdot.t{background:' + C.warn + '}',
    '.hq-sdot.s{background:' + C.bad + '}',
    '.hq-tcard-who{display:flex;align-items:center;gap:6px;margin-top:4px;font-size:12px;color:var(--mut);min-width:0}',
    '.hq-tmore{display:none;margin-top:10px;padding-top:10px;border-top:1px dashed var(--line)}',
    '.hq-tcard.on .hq-tmore{display:block}',
    '.hq-tmore .hq-lbl{margin:0 0 5px}',
    '.hq-tcard-b{margin-top:8px;font-size:11px;color:var(--mut);display:flex;gap:7px;align-items:center}',
    '.hq-tbar{height:3px;border-radius:99px;background:#E9EFF1;flex:1;overflow:hidden;min-width:26px}',
    '.hq-tbar i{display:block;height:100%;background:' + C.good + ';border-radius:99px}',
    '.hq-tdet-h{font-size:11px;color:var(--mut);font-weight:700;margin:0 0 7px;display:flex;align-items:center;gap:5px}',
    '.hq-tdet{background:var(--tint);border:1px solid var(--line);border-radius:14px;padding:12px;box-shadow:var(--sh1);max-height:min(40vh,360px);overflow:auto}',
    '.hq-tdet-t{margin:6px 0 0;font-size:14px;line-height:1.5;color:var(--ink)}',
    '.hq-line{position:absolute;inset:0;pointer-events:none;z-index:6;overflow:visible}',
    '.hq-line path.hq-halo{stroke:var(--bg);stroke-width:5;fill:none;stroke-linecap:round;stroke-linejoin:round}',
    '.hq-ht{position:relative}',
    '.hq-help-b{width:22px;height:22px;border-radius:50%;border:1px solid var(--line);background:var(--card);color:var(--mut);font:inherit;font-size:12px;font-weight:700;line-height:1;cursor:pointer;display:inline-grid;place-items:center;flex:0 0 auto}',
    '.hq-help-pop{position:absolute;top:34px;inset-inline-start:0;z-index:30;width:min(330px,86vw);background:var(--card);border:1px solid var(--line);border-radius:14px;box-shadow:var(--sh2);padding:12px;display:flex;flex-direction:column;gap:8px;font-size:12px}',
    '.hq-bld.lit{box-shadow:0 30px 70px rgba(0,0,0,.5),inset 0 1px 0 rgba(255,255,255,.06),0 0 0 1px rgba(0,194,203,.45),0 0 40px rgba(0,194,203,.22)}',

    /* ===== المبنى ===== */
    '.hq-bld{position:relative;border-radius:22px;overflow:hidden;background:' + C.deep + ';border:1px solid rgba(198,149,45,.28);box-shadow:0 30px 70px rgba(0,0,0,.5),inset 0 1px 0 rgba(255,255,255,.06)}',
    /* الواجهة */
    '.hq-facade{position:relative;display:flex;align-items:center;gap:14px;padding:13px 18px 15px;background:linear-gradient(180deg,#143444,#0c2130 70%,#0a1b26);border-bottom:1px solid rgba(198,149,45,.35)}',
    '.hq-facade:before{content:"";position:absolute;inset-inline:0;top:0;height:2px;background:linear-gradient(90deg,transparent,' + C.gold + ',transparent);opacity:.7}',
    '.hq-facade:after{content:"";position:absolute;inset-inline:0;bottom:-1px;height:1px;background:linear-gradient(90deg,transparent,rgba(198,149,45,.9),transparent)}',
    '.hq-sign{display:flex;flex-direction:column;line-height:1.25;min-width:0}',
    '.hq-sign b{font-family:Kufi,"Plex Arabic",sans-serif;font-size:15px;color:' + C.ink + ';letter-spacing:.01em}',
    '.hq-sign small{font-size:10.5px;color:' + C.mut + ';letter-spacing:.14em}',
    '.hq-mark2{margin-inline-start:auto;font-size:11px;color:' + C.mut + ';text-align:end;line-height:1.6}',
    /* المدخل */
    '.hq-door{position:relative;flex:0 0 auto;width:150px;height:44px;border-radius:8px 8px 0 0;border:1px solid rgba(198,149,45,.55);border-bottom:0;background:linear-gradient(180deg,rgba(0,194,203,.10),rgba(255,255,255,.04));display:flex;align-items:center;justify-content:center;overflow:hidden}',
    '.hq-door span{position:absolute;top:0;bottom:0;width:50%;background:linear-gradient(180deg,rgba(255,255,255,.10),rgba(255,255,255,.02));border-inline:1px solid rgba(198,149,45,.25)}',
    '.hq-door span:first-child{inset-inline-start:0}',
    '.hq-door span:last-child{inset-inline-end:0}',
    '.hq-door b{position:relative;z-index:2;font-size:10px;font-weight:700;color:' + C.gold + ';letter-spacing:.12em}',
    '.hq-door:after{content:"";position:absolute;inset-inline:10%;bottom:0;height:26px;background:radial-gradient(60% 100% at 50% 100%,rgba(0,194,203,.35),transparent 70%);pointer-events:none}',
    /* الصالة */
    '.hq-hall{position:relative;padding:14px 16px 18px;background:radial-gradient(120% 55% at 50% -8%,rgba(255,214,150,.13),transparent 62%),radial-gradient(90% 60% at 50% 118%,rgba(0,194,203,.10),transparent 70%),repeating-linear-gradient(118deg,rgba(255,255,255,.035) 0 1px,transparent 1px 8px),repeating-linear-gradient(58deg,rgba(255,255,255,.02) 0 1px,transparent 1px 13px),linear-gradient(165deg,' + C.hall2 + ',' + C.hall + ' 55%,' + C.deep + ')}',
    '.hq-cols{display:flex;justify-content:space-around;align-items:flex-end;gap:0;margin:0 6px 14px;pointer-events:none}',
    '.hq-col{flex:0 0 13px;height:34px;border-radius:2px;background:linear-gradient(90deg,rgba(255,255,255,.06),rgba(255,255,255,.20) 35%,rgba(255,255,255,.06));box-shadow:0 8px 14px rgba(0,0,0,.4),inset 0 0 0 1px rgba(198,149,45,.18)}',
    '.hq-col:first-child,.hq-col:last-child{height:46px}',
    '.hq-plinth{display:flex;align-items:center;gap:13px;flex-wrap:wrap;padding:9px 18px 11px;background:linear-gradient(180deg,#0b1e2a,#071520);border-top:1px solid rgba(198,149,45,.22);font-size:11px;color:' + C.mut + '}',
    '.hq-plinth b{font-weight:800;color:' + C.gold + ';letter-spacing:.16em;font-size:10px}',
    '.hq-lg{display:inline-flex;align-items:center;gap:6px;white-space:nowrap}',
    '.hq-lg i{width:7px;height:7px;border-radius:50%;background:currentColor;font-style:normal;box-shadow:0 0 6px currentColor}',
    '.hq-lg.w{color:' + C.good + '}',
    '.hq-lg.t{color:' + C.warn + '}',
    '.hq-lg.s{color:' + C.bad + '}',
    '.hq-plinth .hq-end{margin-inline-start:auto;letter-spacing:.1em;opacity:.8}',
    '.hq-stage2{position:relative}',
    '.hq-row{display:grid;grid-template-columns:repeat(5,1fr);gap:9px}',
    '@media (max-width:760px){.hq-row{grid-template-columns:repeat(2,1fr);gap:10px}.hq-hall{min-height:0}.hq-sign b{font-size:14px}}',
    '.hq-hall{min-height:432px;display:flex;flex-direction:column;justify-content:space-around}',
    '.hq-aisle{position:relative;display:flex;align-items:center;justify-content:center;margin:12px 0;height:104px;border-radius:12px;background:linear-gradient(90deg,rgba(255,255,255,.02),rgba(255,255,255,.05),rgba(255,255,255,.02));border-block:1px solid rgba(255,255,255,.055);overflow:hidden}',
    '.hq-aisle:before{content:"";position:absolute;inset-inline:11%;inset-block:22px;border-radius:6px;background:linear-gradient(180deg,#3c0f1a,#561826 55%,#300b14);border:1px solid rgba(198,149,45,.32);box-shadow:inset 0 0 34px rgba(0,0,0,.45),0 6px 18px rgba(0,0,0,.3)}',
    '.hq-aisle i{position:relative;z-index:2;font-style:normal;font-size:10px;letter-spacing:.22em;color:rgba(255,232,200,.9);background:rgba(20,10,14,.6);padding:3px 12px;border-radius:999px;border:1px solid rgba(198,149,45,.4)}',
    '.hq-aisle:after{content:"";position:absolute;width:88px;height:88px;border-radius:50%;border:1px solid rgba(198,149,45,.38);box-shadow:inset 0 0 26px rgba(198,149,45,.12),0 0 16px rgba(0,0,0,.35)}',

    /* ===== مكاتب ===== */
    '.hq-desk{position:relative;display:flex;flex-direction:column;gap:3px;text-align:start;padding:8px 9px 9px;border-radius:12px;border:1px solid rgba(255,255,255,.10);background:linear-gradient(180deg,rgba(255,255,255,.075),rgba(255,255,255,.025));cursor:pointer;font:inherit;color:' + C.ink + ';min-width:0;transition:transform .16s ease,border-color .16s ease,box-shadow .16s ease;animation:hqIn .5s cubic-bezier(.2,.7,.3,1) both}',
    '.hq-desk:hover{transform:translateY(-2px);border-color:rgba(198,149,45,.6);box-shadow:0 10px 24px rgba(0,0,0,.35)}',
    '.hq-desk:focus-visible{outline:2px solid ' + C.accent + ';outline-offset:2px}',
    '.hq-desk.on{border-color:' + C.accent + ';box-shadow:0 0 0 2px rgba(0,194,203,.28),0 10px 24px rgba(0,0,0,.4)}',
    '@keyframes hqIn{from{opacity:0;transform:translateY(10px) scale(.98)}to{opacity:1;transform:none}}',
    '.hq-desk-top{display:flex;align-items:center;gap:5px;min-height:14px}',
    '.hq-code{font-size:9px;letter-spacing:.1em;color:rgba(150,175,184,.85);border:1px solid rgba(255,255,255,.12);border-radius:4px;padding:0 4px;line-height:13px;direction:ltr;font-family:ui-monospace,Menlo,Consolas,monospace}',
    '.hq-st{display:inline-flex;align-items:center;gap:5px;font-size:10px;font-weight:700;border-radius:999px;padding:1px 7px;background:rgba(255,255,255,.07);color:' + C.mut + ';white-space:nowrap}',
    '.hq-desk-top .hq-st{margin-inline-start:auto}',
    '.hq-st.w{background:rgba(91,214,154,.14);color:' + C.good + '}',
    '.hq-st.t{background:rgba(242,196,103,.14);color:' + C.warn + '}',
    '.hq-st.s{background:rgba(255,143,132,.13);color:' + C.bad + '}',
    '.hq-st.w .hq-dot{animation:hqDot 1.6s ease-in-out infinite}',
    '.hq-st.t .hq-dot{animation:hqDot 4s ease-in-out infinite}',
    '@keyframes hqDot{50%{transform:scale(1.5);opacity:.4}}',
    '.hq-desk-mid{display:flex;align-items:center;gap:7px;min-width:0}',
    '.hq-tile{width:26px;height:26px;border-radius:8px;display:grid;place-items:center;background:rgba(0,194,203,.13);color:' + C.accent + ';flex-shrink:0}',
    '.hq-tile.lg{width:44px;height:44px;border-radius:13px;background:var(--accent-soft);color:var(--accent-ink)}',
    '.hq-nm{font-weight:700;font-size:12px;line-height:1.35;color:' + C.ink + ';overflow-wrap:anywhere;min-width:0}',
    '.hq-rm{font-size:9.5px;color:rgba(150,175,184,.9);margin-top:1px;overflow-wrap:anywhere}',
    /* نبض المكتب حسب الحالة */
    '.hq-desk:before{content:"";position:absolute;inset:0;border-radius:12px;pointer-events:none;opacity:0;transition:opacity .5s ease}',
    '.hq-desk.st-working:before{box-shadow:inset 0 0 0 1px rgba(91,214,154,.55),inset 0 0 24px -8px ' + C.good + ';animation:hqGlow 2.8s ease-in-out infinite}',
    '.hq-desk.st-waiting:before{box-shadow:inset 0 0 0 1px rgba(242,196,103,.45),inset 0 0 20px -10px ' + C.warn + ';animation:hqGlowSlow 5.5s ease-in-out infinite}',
    '.hq-desk.st-idle:before{opacity:.2;box-shadow:inset 0 0 0 1px rgba(255,255,255,.12)}',
    '@keyframes hqGlow{0%,100%{opacity:.3}50%{opacity:.95}}',
    '@keyframes hqGlowSlow{0%,100%{opacity:.16}50%{opacity:.5}}',
    '.hq-desk.hq-flash{animation:hqFlash 1.3s ease-out 1}',
    '@keyframes hqFlash{0%{box-shadow:0 0 0 3px ' + C.accent + ',0 0 40px -6px ' + C.accent + '}100%{box-shadow:0 0 0 0 transparent}}',

    /* ===== الشخصيات ===== */
    '.hq-actors{position:absolute;inset:0;pointer-events:none;z-index:6}',
    '.hq-deskart{position:relative;height:82px;margin:-2px 0 7px;border-radius:9px;overflow:hidden;background:linear-gradient(180deg,rgba(255,255,255,.03),rgba(0,0,0,.18))}',
    '.hq-chair{position:absolute;left:50%;bottom:12px;width:40px;height:28px;margin-left:-20px;border-radius:5px 5px 3px 3px;background:linear-gradient(180deg,#22343f,#16252e);box-shadow:inset 0 1px 0 rgba(255,255,255,.08)}',
    '.hq-seat{position:absolute;left:50%;bottom:12px;width:31px;height:52px;margin-left:-15.5px;transition:opacity .18s ease}',
    '.hq-seat svg{display:block;width:100%;height:100%}',
    '.hq-desk[data-out="1"] .hq-seat{opacity:0}',
    '.hq-desk.st-waiting .hq-seat{animation:hqSwayS 3.6s ease-in-out infinite}',
    '.hq-surface{position:absolute;inset-inline:5px;bottom:0;height:13px;border-radius:3px 3px 0 0;background:linear-gradient(180deg,#6b4a2f,#4a3220 60%,#3a2718);box-shadow:inset 0 1px 0 rgba(255,214,150,.35),0 -2px 6px rgba(0,0,0,.35)}',
    '.hq-surface:after{content:"";position:absolute;inset-inline:0;top:0;height:1px;background:rgba(198,149,45,.5)}',
    '.hq-mon{position:absolute;inset-inline-start:8px;bottom:11px;width:50px;height:32px;border-radius:2px;background:#07161f;border:1px solid rgba(255,255,255,.18);box-shadow:0 0 12px rgba(0,194,203,.18),inset 0 0 6px rgba(0,194,203,.12);overflow:hidden}',
    '.hq-mon svg{display:block;width:100%;height:100%}',
    '.hq-mug{position:absolute;inset-inline-end:12px;bottom:11px;width:7px;height:8px;border-radius:1px 1px 2px 2px;background:rgba(255,255,255,.22)}',
    '@keyframes hqSwayS{0%,100%{transform:translateX(-1.5px)}50%{transform:translateX(1.5px)}}',
    '@keyframes hqDotMove{0%{transform:translate(0,0)}50%{transform:translate(13px,-5px)}100%{transform:translate(26px,-10px)}}',
    '@keyframes hqProg{0%,100%{width:20px}50%{width:30px}}',
    '.hq-dotmove{animation:hqDotMove 4.5s ease-in-out infinite alternate}',
    '.hq-prog{animation:hqProg 5s ease-in-out infinite}',
    '.hq-person{display:block;width:100%;height:100%}',
    '.hq-person svg{display:block;width:100%;height:100%}',
    '.hq-ava{flex:0 0 auto;width:56px;height:86px;border-radius:12px;display:grid;place-items:center;background:linear-gradient(180deg,rgba(255,255,255,.09),rgba(255,255,255,.02));border:1px solid rgba(255,255,255,.12);box-shadow:inset 0 1px 0 rgba(255,255,255,.1)}',
    '.hq-ava .hq-person{width:44px;height:74px}',
    '.hq-actor{opacity:0;transition:opacity .18s ease}',
    '.hq-actor.is-walking{opacity:1}',
    '.hq-actor{position:absolute;top:0;left:0;width:26px;height:42px;color:' + C.good + ';will-change:transform;transform:translate3d(0,0,0)}',
    '.hq-actor-b{display:block;transform-origin:50% 100%}',
    '.hq-actor-b svg{display:block;filter:drop-shadow(0 3px 4px rgba(0,0,0,.45))}',
    '.hq-actor:after{content:"";position:absolute;inset-inline:-3px;bottom:-2px;height:5px;border-radius:50%;background:#000;opacity:.3;filter:blur(1.5px)}',
    '.hq-actor.is-walking .hq-actor-b{animation:hqStep .46s ease-in-out infinite}',
    '.hq-actor.is-waiting{color:' + C.warn + '}',
    '.hq-actor.is-waiting .hq-actor-b{animation:hqSway 3.4s ease-in-out infinite}',
    '.hq-actor.is-idle{color:' + C.mut + ';opacity:.5}',
    '.hq-actor.is-idle .hq-actor-b{animation:none}',
    '@keyframes hqStep{50%{transform:translateY(-2.5px)}}',
    '@keyframes hqSway{0%,100%{transform:translateX(-5px)}50%{transform:translateX(5px)}}',

    /* ===== لوحة التفاصيل ===== */
    '.hq-rail{min-height:0}',
    '.hq-det-top{display:flex;align-items:center;gap:10px}',
    '.hq-det-id{min-width:0;flex:1}',
    '.hq-det-id h3{margin:0;font-size:15.5px;color:var(--ink);line-height:1.35}',
    '.hq-det-id p{margin:2px 0 0;font-size:11.5px;color:var(--mut)}',
    '.hq-rail .hq-st{background:var(--tint2);color:var(--mut);font-size:11px;padding:2px 9px}',
    '.hq-rail .hq-st.w{background:var(--good-bg);color:var(--good)}',
    '.hq-rail .hq-st.t{background:var(--warn-bg);color:var(--warn-fg)}',
    '.hq-rail .hq-st.s{background:var(--bad-bg);color:var(--bad)}',
    '.hq-sec{margin-top:12px;padding-top:10px;border-top:1px solid var(--line)}',
    '.hq-lbl{font-size:11px;color:var(--mut);margin:0 0 4px;font-weight:700}',
    '.hq-sec p{margin:0;font-size:13px;line-height:1.8;color:var(--txt)}',
    '.hq-ul{margin:0;padding-inline-start:16px;font-size:12.5px;line-height:1.9;color:var(--txt)}',
    '.hq-ago{margin-top:5px!important;font-size:11px;color:var(--mut)}',
    '.hq-src{margin-top:14px;padding:9px 10px;border:1px dashed var(--line2);border-radius:10px;background:var(--tint);font-size:11px;color:var(--mut);line-height:1.8}',
    '.hq-src code{font-family:ui-monospace,Menlo,Consolas,monospace;font-size:10.5px;color:var(--ink);background:var(--tint2);padding:1px 5px;border-radius:5px;direction:ltr;display:inline-block}',
    '.hq-empty{display:flex;flex-direction:column;gap:9px}',
    '.hq-empty h3{margin:0;font-size:14.5px;color:var(--ink)}',
    '.hq-empty p{margin:0;font-size:12.5px;color:var(--mut);line-height:1.85}',
    '.hq-leg{display:flex;flex-direction:column;gap:8px;margin-top:4px}',
    '.hq-leg-row{display:flex;gap:8px;align-items:flex-start;font-size:12px;color:var(--mut);line-height:1.6}',
    '.hq-leg-row b{color:var(--ink)}',
    '.hq-close{display:none;align-items:center;justify-content:center;width:32px;height:32px;border-radius:9px;border:1px solid var(--line);background:var(--surf);color:var(--mut);cursor:pointer;margin-inline-start:auto;font-size:14px;line-height:1}',
    '.hq-bd{display:none}',
    '.hq-err{padding:12px 14px;border:1px solid var(--bad);border-radius:12px;background:var(--bad-bg);color:var(--bad);font-size:13px;line-height:1.8}',
    '.hq-err button{margin-top:8px}',
    '.hq-skel{height:170px;border-radius:16px;background:var(--tint2);opacity:.55}',

    '@media (min-width:1024px) and (max-width:1279px){',
    ' .hq-body{grid-template-columns:260px minmax(0,1fr)}',
    '}',
    '@media (max-width:1023px){',
    ' .hq-body{grid-template-columns:minmax(0,1fr);gap:10px}',
    ' .hq-rail{position:static;order:-1}',
    ' .hq-kpis{display:flex;flex-wrap:wrap;width:100%;margin-inline-start:0;order:2;margin-top:2px}', /* الموبايل: شريط الأعداد فوق قائمة المهام */
    ' .hq-tlist{flex-direction:row;overflow-x:auto;overflow-y:hidden;max-height:none;padding:8px 12px;gap:8px;scroll-snap-type:x mandatory;-webkit-overflow-scrolling:touch}',
    ' .hq-tcard{flex:0 0 calc(100% - 28px);scroll-snap-align:start;padding:9px 11px}',
    ' .hq-tcard-t{font-size:14px;line-height:1.35}',
    ' .hq-tcard-t span{display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}',
    ' .hq-tcard-b{margin-top:6px}',
    ' .hq-tmore{display:none!important}',  /* الأكورديون على الموبايل مش في الشريط */
    ' .hq-rail-f{display:none}',
    ' .hq-tdet{max-height:none}',
    ' .hq-line{display:none}',
    '}',
    /* موبايل: المكاتب عمود، والصالة ممر رأسي على الجنب */
    '@media (max-width:760px){',
    ' .hq-facade{flex-wrap:wrap;gap:10px;padding:11px 12px 13px}',
    ' .hq-door{width:110px;height:36px}',
    ' .hq-mark2{display:none}',
    ' .hq-hall{padding:10px 10px 14px}',
    ' .hq-cols{display:none}',
    ' .hq-stage2{display:grid;grid-template-columns:minmax(0,1fr) 46px;gap:0 8px;align-items:start}',
    ' .hq-row{grid-template-columns:1fr;grid-column:1;gap:7px}',
    ' .hq-aisle{grid-column:2;grid-row:1 / span 2;height:auto;min-height:100%;margin:0;width:46px;flex-direction:column}',
    ' .hq-aisle i{writing-mode:vertical-rl;letter-spacing:.16em;padding:8px 3px}',
    ' .hq-aisle:after{width:80px;height:80px}',
    ' .hq-desk{padding:7px 8px 8px}',
    ' .hq-nm{font-size:12.5px}',
    '}',
    '@media (prefers-reduced-motion:reduce){',
    ' .hq-desk,.hq-desk:before,.hq-st .hq-dot,.hq-actor-b{animation:none!important}',
    ' .hq-actor{transition:none!important}',
    ' .hq-desk:before{opacity:.3}',
    ' .hq-line{transition:none}',
    '}'
  ].join('\n');

  /* ------------------------------- أيقونات ------------------------------- */
  var ICONS = {
    building: ['M4 21V5a1 1 0 0 1 1-1h9a1 1 0 0 1 1 1v16', 'M15 9h4a1 1 0 0 1 1 1v11', 'M8 8h3', 'M8 12h3', 'M8 16h3', 'M3 21h18'],
    crown: ['M3 8l4 3 5-6 5 6 4-3-2 10H5z', 'M5 18h14'],
    pulse: ['M3 12h4l3 8 4-16 3 8h4'],
    megaphone: ['M4 11v3a1 1 0 0 0 1 1h2l6 3V7L7 10H5a1 1 0 0 0-1 1z', 'M17 9a4 4 0 0 1 0 6', 'M9 15v4'],
    shield: ['M12 3l7 3v6c0 4-3 7-7 9-4-2-7-5-7-9V6z', 'M9 12l2 2 4-4'],
    code: ['M9 8l-4 4 4 4', 'M15 8l4 4-4 4'],
    rocket: ['M12 3c3 2 5 5 5 9l-5 4-5-4c0-4 2-7 5-9z', 'M9 16l-2 5 5-2 5 2-2-5', 'M12 9v3'],
    pen: ['M4 20l4-1L18 9l-3-3L5 16z', 'M14 6l3 3'],
    package: ['M12 3l8 4v10l-8 4-8-4V7z', 'M4 7l8 4 8-4', 'M12 11v10'],
    truck: ['M3 16V7h11v9', 'M14 10h4l3 3v3h-7', 'M6.5 19a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3z', 'M17.5 19a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3z'],
    support: ['M4 13a8 8 0 0 1 16 0', 'M4 13v3a2 2 0 0 0 2 2h1v-5H6a2 2 0 0 0-2 2z', 'M20 13v3a2 2 0 0 1-2 2h-1v-5h1a2 2 0 0 1 2 2z', 'M17 18v1a2 2 0 0 1-2 2h-3']
  };

  function svgIcon(name, size) {
    var ns = 'http://www.w3.org/2000/svg';
    var s = document.createElementNS(ns, 'svg');
    s.setAttribute('viewBox', '0 0 24 24');
    s.setAttribute('width', size || 20);
    s.setAttribute('height', size || 20);
    s.setAttribute('fill', 'none');
    s.setAttribute('stroke', 'currentColor');
    s.setAttribute('stroke-width', '1.8');
    s.setAttribute('stroke-linecap', 'round');
    s.setAttribute('stroke-linejoin', 'round');
    s.setAttribute('aria-hidden', 'true');
    (ICONS[name] || ICONS.building).forEach(function (d) {
      var p = document.createElementNS(ns, 'path');
      p.setAttribute('d', d);
      s.appendChild(p);
    });
    return s;
  }

  /* شخص صغير بلون الحالة */
  /* --------------------------- شخصية الوكيل ---------------------------
     بنت/ولد صغيرين: شعر وشكل ولبس بلون المكتب. نفس الدالة بتطلع الشخصية
     اللي بتمشي في الصالة وبرضه الصورة الكبيرة في لوحة التفاصيل. */
  var SKIN = ['#F3CBA9', '#E0AC80', '#C08A5F', '#8E5C3C'];
  var HAIRC = ['#1E1613', '#3A2A20', '#5A3B26', '#141419', '#6E4B31'];
  function hexA(hex, a) {
    var h = String(hex || '').replace('#', '');
    if (h.length === 3) h = h[0] + h[0] + h[1] + h[1] + h[2] + h[2];
    var n = parseInt(h, 16);
    if (isNaN(n)) return 'rgba(0,194,203,' + a + ')';
    return 'rgba(' + ((n >> 16) & 255) + ',' + ((n >> 8) & 255) + ',' + (n & 255) + ',' + a + ')';
  }
  /* -------------------------- شاشة المكتب --------------------------
     كل وكيل قدامه شاشة عليها حاجة من شغله: خريطة أسطول، شحنة بتتحرك،
     جدول، أرقام. الحركة خفيفة (CSS) وبتقف مع تقليل الحركة. */
  function screenSVG(kind) {
    var A = 'fill="rgba(0,194,203,.75)"', B = 'fill="rgba(255,255,255,.22)"', G = 'fill="rgba(91,214,154,.85)"';
    var o = [];
    if (kind === 'map') {
      o.push('<rect width="40" height="26" fill="#07161f"/>');
      o.push('<path d="M4 18q8-10 16-6t16-6" stroke="rgba(198,149,45,.55)" stroke-width="1" fill="none" stroke-dasharray="2 2"/>');
      o.push('<circle cx="8" cy="17" r="1.6" ' + A + '/><circle cx="21" cy="12" r="1.6" ' + B + '/><circle cx="33" cy="7" r="1.6" ' + B + '/>');
      o.push('<circle class="hq-dotmove" cx="8" cy="17" r="2.2" ' + G + '/>');
    } else if (kind === 'chart') {
      o.push('<rect width="40" height="26" fill="#07161f"/>');
      o.push('<polyline points="3,20 9,14 15,17 21,9 27,12 33,6 37,8" stroke="rgba(0,194,203,.9)" stroke-width="1.4" fill="none"/>');
      o.push('<rect x="3" y="22" width="34" height="1" ' + B + '/>');
    } else if (kind === 'bars') {
      o.push('<rect width="40" height="26" fill="#07161f"/>');
      [7, 12, 9, 16, 11, 18, 14].forEach(function (h, i) { o.push('<rect x="' + (4 + i * 5) + '" y="' + (22 - h) + '" width="3" height="' + h + '" rx="1" fill="rgba(0,194,203,' + (0.45 + i * 0.07) + ')"/>'); });
    } else if (kind === 'check') {
      o.push('<rect width="40" height="26" fill="#07161f"/>');
      for (var i = 0; i < 4; i++) { o.push('<rect x="4" y="' + (5 + i * 5) + '" width="4" height="3" rx="1" ' + (i < 3 ? G : B) + '/><rect x="11" y="' + (5.5 + i * 5) + '" width="' + (18 - i * 2) + '" height="2" rx="1" ' + B + '/>'); }
    } else if (kind === 'code') {
      o.push('<rect width="40" height="26" fill="#07161f"/>');
      var ws = [10, 16, 8, 20, 12, 18];
      ws.forEach(function (w, i) { o.push('<rect x="' + (4 + (i % 2) * 4) + '" y="' + (4 + i * 3.6) + '" width="' + w + '" height="1.6" rx=".8" fill="rgba(' + (i % 3 === 0 ? '0,194,203' : '255,255,255') + ',' + (i % 3 === 0 ? '.8' : '.28') + ')"/>'); });
    } else if (kind === 'ship') {
      o.push('<rect width="40" height="26" fill="#07161f"/>');
      o.push('<rect x="4" y="6" width="32" height="3" rx="1.5" fill="rgba(255,255,255,.16)"/><rect class="hq-prog" x="4" y="6" width="20" height="3" rx="1.5" fill="rgba(91,214,154,.9)"/>');
      o.push('<rect x="4" y="13" width="22" height="2" rx="1" ' + B + '/><rect x="4" y="18" width="16" height="2" rx="1" ' + B + '/>');
    } else if (kind === 'layout') {
      o.push('<rect width="40" height="26" fill="#07161f"/>');
      o.push('<rect x="3" y="4" width="34" height="7" rx="1.5" fill="rgba(0,194,203,.5)"/><rect x="3" y="14" width="16" height="8" rx="1.5" fill="rgba(255,255,255,.18)"/><rect x="21" y="14" width="16" height="8" rx="1.5" fill="rgba(255,255,255,.12)"/>');
    } else if (kind === 'app') {
      o.push('<rect width="40" height="26" fill="#07161f"/>');
      for (var j = 0; j < 6; j++) { o.push('<rect x="' + (5 + (j % 3) * 11) + '" y="' + (5 + Math.floor(j / 3) * 10) + '" width="8" height="8" rx="2" fill="rgba(0,194,203,' + (0.35 + j * 0.08) + ')"/>'); }
    } else {
      o.push('<rect width="40" height="26" fill="#07161f"/>');
      o.push('<rect x="4" y="5" width="12" height="6" rx="1" fill="rgba(198,149,45,.85)"/><rect x="4" y="14" width="12" height="6" rx="1" fill="rgba(255,255,255,.2)"/>');
      o.push('<polyline points="20,19 25,13 29,16 34,8 38,11" stroke="rgba(0,194,203,.9)" stroke-width="1.4" fill="none"/>');
    }
    return '<svg viewBox="0 0 40 26" aria-hidden="true">' + o.join('') + '</svg>';
  }

  function deskArt(a) {
    var art = el('div', 'hq-deskart');
    var seat = el('span', 'hq-seat');
    seat.innerHTML = personSVG(a);
    var mon = el('span', 'hq-mon');
    mon.innerHTML = screenSVG(a.screen);
    art.append(el('span', 'hq-chair'), seat, mon, el('span', 'hq-surface'), el('span', 'hq-mug'));
    return art;
  }

  function personSVG(a, big) {
    var av = a.avatar || {};
    var sex = av.sex || 'm';
    var skin = SKIN[av.skin || 0];
    var hair = HAIRC[av.hairColor || 0];
    var shirt = av.shirt || '#00C2CB';
    var pants = av.pants || '#243743';
    var hs = av.hair || (sex === 'f' ? 'long' : 'short');
    var p = [];
    if (hs === 'long') {
      p.push('<path d="M5.4 7.2v9.6c0 1.6 1.1 2.6 2.6 2.8V7.2z" fill="' + hair + '"/>');
      p.push('<path d="M14.6 7.2v9.6c0 1.6-1.1 2.6-2.6 2.8V7.2z" fill="' + hair + '"/>');
    }
    if (hs === 'pony') p.push('<path d="M14.2 6.6c2 .8 2.8 2.6 2.2 4.9-.4 1.4-1.2 2.4-2.2 2.9z" fill="' + hair + '"/>');
    if (sex === 'f') {
      p.push('<path d="M6.5 19.6h7l1.3 6.1H5.2z" fill="' + pants + '"/>');
      p.push('<rect x="8.2" y="25.2" width="1.5" height="6" rx=".7" fill="' + skin + '"/>');
      p.push('<rect x="10.3" y="25.2" width="1.5" height="6" rx=".7" fill="' + skin + '"/>');
      p.push('<rect x="7.9" y="30.6" width="2.1" height="1.5" rx=".7" fill="#1b2a33"/>');
      p.push('<rect x="10" y="30.6" width="2.1" height="1.5" rx=".7" fill="#1b2a33"/>');
    } else {
      p.push('<rect x="7.9" y="19.4" width="1.9" height="11.4" rx=".9" fill="' + pants + '"/>');
      p.push('<rect x="10.2" y="19.4" width="1.9" height="11.4" rx=".9" fill="' + pants + '"/>');
      p.push('<rect x="7.7" y="30" width="2.3" height="1.7" rx=".8" fill="#1b2a33"/>');
      p.push('<rect x="10" y="30" width="2.3" height="1.7" rx=".8" fill="#1b2a33"/>');
    }
    p.push('<path d="M6.3 12.4c1.1-1.1 2.3-1.6 3.7-1.6s2.6.5 3.7 1.6v7.4H6.3z" fill="' + shirt + '"/>');
    p.push('<path d="M6.3 12.4c1.1-1.1 2.3-1.6 3.7-1.6s2.6.5 3.7 1.6" fill="none" stroke="rgba(0,0,0,.18)" stroke-width=".5"/>');
    p.push('<rect x="5" y="12.8" width="1.7" height="6.4" rx=".85" fill="' + shirt + '" opacity=".85"/>');
    p.push('<rect x="13.3" y="12.8" width="1.7" height="6.4" rx=".85" fill="' + shirt + '" opacity=".85"/>');
    p.push('<circle cx="5.85" cy="19.9" r="1" fill="' + skin + '"/>');
    p.push('<circle cx="14.15" cy="19.9" r="1" fill="' + skin + '"/>');
    p.push('<rect x="9" y="10.1" width="2" height="2" fill="' + skin + '"/>');
    p.push('<ellipse cx="10" cy="7.3" rx="3.9" ry="4.2" fill="' + skin + '"/>');
    var cap = '<path d="M5.9 7.6c-.5-3.2 1.4-5.6 4.1-5.6s4.6 2.4 4.1 5.6c-.5-1.9-1.3-3-2.4-3.3-1.3 1-3.3 1.3-4.6.5-.6.6-1 1.5-1.2 2.8z" fill="' + hair + '"/>';
    if (hs === 'short' || hs === 'long' || hs === 'bun' || hs === 'pony') p.push(cap);
    if (hs === 'bun') p.push('<circle cx="10" cy="1.9" r="1.9" fill="' + hair + '"/>');
    if (hs === 'crop') p.push('<path d="M6.2 7.4c-.3-2.8 1.5-5 3.8-5s4.1 2.2 3.8 5c-.6-1.6-1.4-2.5-2.4-2.8-1.2.8-3 1-4.2.3-.5.5-.9 1.3-1 2.5z" fill="' + hair + '"/>');
    if (hs === 'curly') p.push('<circle cx="6.8" cy="5.6" r="2.1" fill="' + hair + '"/><circle cx="10" cy="3.7" r="2.4" fill="' + hair + '"/><circle cx="13.2" cy="5.6" r="2.1" fill="' + hair + '"/>');
    if (big) {
      p.push('<circle cx="8.5" cy="7.3" r=".55" fill="#22303a"/><circle cx="11.5" cy="7.3" r=".55" fill="#22303a"/>');
      p.push('<path d="M9.2 9.4q.8.7 1.6 0" fill="none" stroke="#a4564a" stroke-width=".55" stroke-linecap="round"/>');
    }
    return '<svg viewBox="0 0 20 34" aria-hidden="true" focusable="false">' + p.join('') + '</svg>';
  }
  function personEl(a, big) {
    var w = document.createElement('span');
    w.className = big ? 'hq-person lg' : 'hq-person';
    w.innerHTML = personSVG(a, big);
    return w;
  }

  function actorSvg() {
    var ns = 'http://www.w3.org/2000/svg';
    var s = document.createElementNS(ns, 'svg');
    s.setAttribute('viewBox', '0 0 16 26');
    s.setAttribute('width', '16');
    s.setAttribute('height', '26');
    s.setAttribute('aria-hidden', 'true');
    function add(tag, attrs) {
      var e = document.createElementNS(ns, tag);
      for (var k in attrs) e.setAttribute(k, attrs[k]);
      s.appendChild(e);
    }
    add('circle', { cx: 8, cy: 4.2, r: 3.4, fill: 'currentColor' });
    add('path', { d: 'M3.2 25v-9.1a4.8 4.8 0 0 1 9.6 0V25z', fill: 'currentColor', opacity: '.92' });
    add('path', { d: 'M3.2 20.6h9.6', stroke: 'rgba(0,0,0,.28)', 'stroke-width': '1' });
    return s;
  }

  /* ------------------------------ أدوات DOM ------------------------------ */
  function el(tag, cls, kids) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (kids != null) appendAll(e, kids);
    return e;
  }
  function svgNS(tag, attrs) {
    var e = document.createElementNS('http://www.w3.org/2000/svg', tag);
    for (var k in (attrs || {})) e.setAttribute(k, attrs[k]);
    return e;
  }
  function appendAll(e, kids) {
    var arr = Array.isArray(kids) ? kids.flat(Infinity) : [kids];
    for (var i = 0; i < arr.length; i++) {
      var k = arr[i];
      if (k == null || k === false) continue;
      e.append(k.nodeType ? k : document.createTextNode(String(k)));
    }
    return e;
  }
  function sec(label, body) { return el('div', 'hq-sec', [el('p', 'hq-lbl', label), body]); }

  /* ------------------------------- حالات -------------------------------- */
  var ST = {
    working: { label: 'شغال', plural: 'شغالين', cls: 'w', why: 'فيه شغل بيحصل منه دلوقتي — بيطلع من مكتبه ويساعد' },
    waiting: { label: 'مستني', plural: 'مستني', cls: 't', why: 'واقف على حاجة من حد أو من برّه' },
    idle: { label: 'واقف', plural: 'واقفين', cls: 's', why: 'مفيش شغل منه من فترة — قاعد على مكتبه' },
    nostate: { label: 'لا يوجد نبض', plural: 'من غير نبض', cls: 's', why: 'مفيش نبضة ولا حالة في ملف الغرف' }
  };
  function stOf(k) { return ST[k] || ST.idle; }
  function stPill(k, lbl) {
    var s = stOf(k);
    return el('span', 'hq-st ' + s.cls, [el('i', 'hq-dot'), (lbl && String(lbl).trim()) || s.label]);
  }
  function reduceMotion() {
    try { return window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches; } catch (e) { return false; }
  }

  /* ------------------------------- تواريخ ------------------------------- */
  function n2(x) { try { return Number(x).toLocaleString('ar-EG', { useGrouping: false }); } catch (e) { return String(x); } }
  function plural(n, one, two, few, many) {
    if (n === 1) return one;
    if (n === 2) return two;
    if (n >= 3 && n <= 10) return few;
    return many;
  }
  function ago(iso) {
    if (!iso) return '';
    var t = new Date(iso).getTime();
    if (isNaN(t)) return '';
    var m = Math.round((Date.now() - t) / 60000);
    if (m < 1) return 'دلوقتي';
    if (m < 60) return 'قبل ' + n2(m) + ' ' + plural(m, 'دقيقة', 'دقيقتين', 'دقايق', 'دقيقة');
    var h = Math.round(m / 60);
    if (h < 24) return 'قبل ' + n2(h) + ' ' + plural(h, 'ساعة', 'ساعتين', 'ساعات', 'ساعة');
    var d = Math.round(h / 24);
    if (d < 30) return 'قبل ' + n2(d) + ' ' + plural(d, 'يوم', 'يومين', 'أيام', 'يوم');
    var mo = Math.round(d / 30);
    return 'قبل ' + n2(mo) + ' ' + plural(mo, 'شهر', 'شهرين', 'شهور', 'شهر');
  }
  function absTime(iso) {
    if (!iso) return '';
    var t = new Date(iso);
    if (isNaN(t.getTime())) return '';
    try {
      return t.toLocaleString('ar-EG', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' });
    } catch (e) { return t.toISOString().slice(0, 16).replace('T', ' '); }
  }

  /* ------------------------------ الصلاحية ------------------------------ */
  function me() {
    try { return (typeof S !== 'undefined' && S && S.meta && S.meta.user) || null; } catch (e) { return null; }
  }
  /* غرفة المحرك مفتوحة لأي موظف مسجّل دخول (قرار محمد — ٥ ديسمبر) */
  function canSee() {
    return !!me();
  }

  /* ------------------------------ ستايل مرة واحدة ------------------------------ */
  function injectCSS() {
    if (document.getElementById('aihq-css')) return;
    var s = document.createElement('style');
    s.id = 'aihq-css';
    s.textContent = CSS;
    document.head.appendChild(s);
  }

  function loadConfig() {
    return fetch(CONFIG_URL + '?v=' + Date.now(), { credentials: 'same-origin', cache: 'no-store' })
      .then(function (r) {
        if (!r.ok) throw new Error('السيرفر رجّع ' + r.status + ' وبيانات الوكلاء ماقرتش.');
        return r.json();
      });
  }

  /* ======================================================================
     المشهد: مبنى + صالة + مكاتب + شخصيات بتمشي
     ====================================================================== */
  function buildScene(cfg, onPick) {
    var agents = (cfg.agents || []).slice();
    var timers = {};
    var stopped = false;
    var desks = {}, actors = {}, geo = {};

    var layer = el('div', 'hq-actors');
    var aisle = el('div', 'hq-aisle', el('i', '', 'الصالة'));
    var rowA = el('div', 'hq-row');
    var rowB = el('div', 'hq-row');

    function deskEl(a, idx) {
      var st = stOf(a.status);
      var lbl = (a.status_label && String(a.status_label).trim()) || st.label;
      var b = el('button', 'hq-desk st-' + (ST[a.status] ? a.status : 'idle'));
      b.type = 'button';
      b.style.animationDelay = (idx * 45) + 'ms';
      b.setAttribute('title', a.name + ' — ' + lbl);
      b.setAttribute('aria-pressed', 'false');
      b.dataset.id = a.id;
      b.append(
        deskArt(a),
        el('div', 'hq-desk-top', [a.code ? el('span', 'hq-code', a.code) : null, stPill(a.status, lbl)]),
        (function () { if (!(a.from_file && a.last_at)) return null; var u = el('div', 'hq-upd', 'آخر تحديث: ' + String(a.last_at).slice(0, 10)); u.style.cssText = 'font-size:10px;opacity:.75;margin-top:2px;direction:rtl'; return u; })(),
        el('div', 'hq-desk-mid', [
          el('div', 'hq-tile', svgIcon(a.icon, 15)),
          el('div', '', [el('div', 'hq-nm', a.name), el('div', 'hq-rm', a.room || '')])
        ])
      );
      var tile = b.querySelector('.hq-tile');
      if (tile && a.avatar && a.avatar.shirt) {
        tile.style.background = hexA(a.avatar.shirt, .18);
        tile.style.color = a.avatar.shirt;
      }
      b.addEventListener('click', function () { onPick(a); });
      return b;
    }

    agents.forEach(function (a, i) {
      var d = deskEl(a, i);
      desks[a.id] = d;
      (i < 5 ? rowA : rowB).append(d);
      var act = el('div', 'hq-actor ' + (a.status === 'idle' ? 'is-idle' : a.status === 'waiting' ? 'is-waiting' : ''),
        el('span', 'hq-actor-b', personEl(a)));
      actors[a.id] = act;
      layer.append(act);
    });

    var cols = el('div', 'hq-cols', [0, 1, 2, 3, 4, 5, 6].map(function () { return el('div', 'hq-col'); }));
    var stage2 = el('div', 'hq-stage2', [rowA, aisle, rowB, layer]);
    var hall = el('div', 'hq-hall', [cols, stage2]);

    var root = el('div', 'hq-bld', [
      el('div', 'hq-facade', [
        el('div', 'hq-sign', [el('b', '', TITLE), el('small', '', 'DIZIEL · ENGINE ROOM')]),
        el('div', 'hq-door', [el('span'), el('span'), el('b', '', 'المدخل')]),
        el('div', 'hq-mark2', [n2(agents.filter(function (x) { return x.has_pulse; }).length) + ' وكيل + ' + n2(agents.filter(function (x) { return !x.has_pulse; }).length) + ' مكاتب تعريفية', el('br'), 'الدور الأرضي'])
      ]),
      hall,
      el('div', 'hq-plinth', [
        el('b', '', 'الدور الأرضي'),
        el('span', 'hq-lg w', [el('i'), 'شغال — بيتحرك ويساعد']),
        el('span', 'hq-lg t', [el('i'), 'مستني — واقف على أمر']),
        el('span', 'hq-lg s', [el('i'), 'واقف — فاصل']),
        el('span', 'hq-end', TITLE + ' · DIZIEL')
      ])
    ]);

    /* ---------- قياس المسافات ---------- */
    function measure() {
      var hr = layer.getBoundingClientRect();
      var ar = aisle.getBoundingClientRect();
      var vertical = ar.height > ar.width * 1.3;
      geo = {
        vertical: vertical,
        ax: ar.left - hr.left + ar.width / 2,
        ay: ar.top - hr.top + ar.height / 2
      };
      agents.forEach(function (a) {
        var d = desks[a.id]; if (!d) return;
        var r = d.getBoundingClientRect();
        var cx = r.left - hr.left + r.width / 2;
        var cy = r.top - hr.top + r.height / 2;
        var ex, ey;
        if (vertical) {
          var toRight = (r.left - hr.left + r.width) < geo.ax;   // المكتب على يمين الممر
          ex = toRight ? (r.left - hr.left + r.width + 8) : (r.left - hr.left - 8);
          ey = cy;
        } else {
          var below = cy < geo.ay;
          ex = cx;
          ey = below ? (r.top - hr.top + r.height + 10) : (r.top - hr.top - 10);
        }
        geo[a.id] = { cx: cx, cy: cy, ex: ex, ey: ey };
      });
      // اقعد كل واحد على مكتبه
      agents.forEach(function (a) {
        var g = geo[a.id], act = actors[a.id];
        if (!g || !act) return;
        if (act.dataset.walking === '1') return;
        seat(a, act, g);
      });
    }

    function seat(a, act, g) {
      var ox = g.ex - 8, oy = g.ey - 24;
      act.style.transform = 'translate3d(' + ox + 'px,' + oy + 'px,0)';
      if (desks[a.id]) desks[a.id].dataset.out = '0';
    }

    /* ---------- المسار بين مكتبين ---------- */
    function path(a, b) {
      var A = geo[a], B = geo[b];
      if (!A || !B) return null;
      if (geo.vertical) return [[A.ex, A.ey], [geo.ax, A.ey], [geo.ax, B.ey], [B.ex, B.ey]];
      return [[A.ex, A.ey], [A.ex, geo.ay], [B.ex, geo.ay], [B.ex, B.ey]];
    }

    function walk(act, pts, speed, aid) {
      if (!pts || pts.length < 2) return Promise.resolve();
      var dist = 0, seg = [];
      for (var i = 1; i < pts.length; i++) {
        var dx = pts[i][0] - pts[i - 1][0], dy = pts[i][1] - pts[i - 1][1];
        var d = Math.sqrt(dx * dx + dy * dy);
        seg.push(d); dist += d;
      }
      var dur = Math.max(700, (dist / (speed || 95)) * 1000);
      var frames = [{ transform: 'translate3d(' + (pts[0][0] - 8) + 'px,' + (pts[0][1] - 24) + 'px,0)', offset: 0 }];
      var acc = 0;
      for (var j = 1; j < pts.length; j++) {
        acc += seg[j - 1];
        frames.push({ transform: 'translate3d(' + (pts[j][0] - 8) + 'px,' + (pts[j][1] - 24) + 'px,0)', offset: dist ? acc / dist : 1 });
      }
      act.dataset.walking = '1';
      act.classList.add('is-walking');
      if (desks[aid]) desks[aid].dataset.out = '1';
      var anim = act.animate(frames, { duration: dur, easing: 'linear', fill: 'forwards' });
      return anim.finished.then(function () {
        act.style.transform = frames[frames.length - 1].transform;
        try { anim.cancel(); } catch (e) { }
        act.classList.remove('is-walking');
        act.dataset.walking = '0';
      }).catch(function () { act.dataset.walking = '0'; act.classList.remove('is-walking'); });
    }

    /* ---------- جولات المساعدة ---------- */
    function pickTarget(i) {
      var n = agents.length;
      for (var k = 1; k <= n; k++) {
        var j = (i + k) % n;
        if (j !== i) return j;
      }
      return i;
    }

    function plan(i) {
      if (stopped || reduceMotion()) return;
      var a = agents[i];
      var st = a.status || 'idle';
      if (st === 'idle') return;
      var wait = CLIP ? (220 + i * 140) : (st === 'working' ? 3500 + RND() * 5000 : 8000 + RND() * 7000);
      timers[i] = setTimeout(function () { round(i); }, wait);
    }

    function round(i) {
      if (stopped) return;
      var a = agents[i], act = actors[a.id];
      if (!act || a.status !== 'working') { plan(i); return; }
      var j = pickTarget(i), b = agents[j];
      var out = path(a.id, b.id);
      walk(act, out, CLIP ? 120 : 92, a.id).then(function () {
        if (stopped) return;
        act.dataset.walking = '1';
        // يقف يشتغل جنب المكتب شوية
        timers['s' + i] = setTimeout(function () {
          if (stopped) return;
          var back = path(b.id, a.id).slice().reverse();
          walk(act, back, CLIP ? 120 : 92, a.id).then(function () {
            if (stopped) return;
            seat(a, act, geo[a.id]);
            plan(i);
          });
        }, CLIP ? 700 : (2400 + RND() * 1200));
      });
    }

    var scene = {
      root: root,
      start: function () {
        stopped = false;
        measure();
        if (reduceMotion()) return;
        agents.forEach(function (a, i) { plan(i); });
      },
      stop: function () {
        stopped = true;
        for (var k in timers) { clearTimeout(timers[k]); }
        timers = {};
      },
      relayout: function () { if (!stopped) measure(); },
      select: function (id) {
        Object.keys(desks).forEach(function (k) {
          var on = k === id;
          desks[k].classList.toggle('on', on);
          desks[k].setAttribute('aria-pressed', on ? 'true' : 'false');
        });
      }
    };

    // أول قياس بعد ما يتحط في الصفحة
    requestAnimationFrame(function () { requestAnimationFrame(function () { if (!stopped) measure(); }); });
    var rz = 0;
    window.addEventListener('resize', function () {
      clearTimeout(rz);
      rz = setTimeout(function () { if (!stopped) measure(); }, 200);
    });

    return scene;
  }

  /* ------------------------------ لوحة التفاصيل ------------------------------ */
  function countBy(agents) {
    var c = { working: 0, waiting: 0, idle: 0 };
    (agents || []).forEach(function (a) { c[ST[a.status] ? a.status : 'idle']++; });
    return c;
  }
  function legRow(k, n) {
    var s = stOf(k);
    return el('div', 'hq-leg-row', [
      el('span', 'hq-st ' + s.cls, [el('i', 'hq-dot'), (s.plural || s.label)]),
      el('span', '', [el('b', '', n2(n) + ' ' + (n === 1 ? 'وكيل' : 'وكلاء')), ' — ' + s.why])
    ]);
  }
  function srcNote(cfg) {
    return el('div', 'hq-src', [
      'الحالة هنا مستنتجة (derived) من قائمة مهام كل وكيل وآخر نبضة، مش حالة مبلّغة من الوكيل نفسه. ',
      cfg && cfg.updated_at ? ['آخر نبضة: ' + absTime(cfg.updated_at) + '. '] : '',
      'الشاشة بتحدّث نفسها كل 30 ثانية.'
    ]);
  }
  function emptyPanel(cfg) {
    var counts = countBy((cfg && cfg.agents) || []);
    return el('div', 'hq-empty', [
      el('div', 'hq-tile lg', svgIcon('building', 24)),
      el('h3', '', 'دوس على أي مكتب'),
      el('p', '', 'كل مكتب في الصالة دي لوكيل من وكلاء ديزل. اللي شغال بيطلع من مكتبه ويمشي في الصالة لحد مكتب تاني ويساعد، اللي مستني بيتحرك بالراحة حوالين مكتبه، واللي واقف قاعد ثابت.'),
      el('div', 'hq-leg', [legRow('working', counts.working), legRow('waiting', counts.waiting), legRow('idle', counts.idle)].concat(((counts.no_pulse || 0) - (counts.from_file || 0)) > 0 ? [legRow('nostate', (counts.no_pulse || 0) - (counts.from_file || 0))] : [])),
      srcNote(cfg)
    ]);
  }
  function detailPanel(a, cfg) {
    var st = stOf(a.status);
    return el('div', '', [
      el('div', 'hq-det-top', [
        el('div', 'hq-ava', personEl(a, true)),
        el('div', 'hq-det-id', [el('h3', '', a.name), el('p', '', (a.room || '') + (a.code ? ' · ' + a.code : ''))]),
        stPill(a.status)
      ]),
      a.role ? sec('الدور', el('p', '', a.role)) : null,
      a.duty ? sec('بيشتغل على إيه', el('p', '', a.duty)) : null,
      a.duties && a.duties.length ? sec('بنود المسؤولية', el('ul', 'hq-ul', a.duties.map(function (d) { return el('li', '', d); }))) : null,
      sec('آخر شغل', [
        el('p', '', a.last || 'مفيش شغل مسجّل للوكيل ده لحد دلوقتي.'),
        a.last_at ? el('p', 'hq-ago', ago(a.last_at) + ' · ' + absTime(a.last_at)) : null
      ]),
      sec('المهمة الحالية', [el('p', '', a.current_task || 'مفيش مهمة مسجّلة دلوقتي.'), a.last_heartbeat ? el('p', 'hq-ago', 'آخر نبضة: ' + ago(a.last_heartbeat) + ' · ' + absTime(a.last_heartbeat)) : null]),
      sec('مهامه', (a.todos && a.todos.length) ? el('ul', 'hq-ul', a.todos.map(function (t) { return el('li', '', [el('b', '', t.title || ''), t.status ? el('span', 'hq-ago', ' — ' + t.status) : null]); })) : el('p', 'hq-ago', 'مفيش مهام مسجّلة للوكيل ده.')),
      sec('الحالة', [stPill(a.status), el('p', 'hq-ago', st.why)]),
      srcNote(cfg)
    ]);
  }

  /* ------------------------------ الصفحة ------------------------------ */
  function pageAIHQ(main) {
    injectCSS();
    if (pageAIHQ._scene) { try { pageAIHQ._scene.stop(); } catch (e) { } pageAIHQ._scene = null; }
    if (pageAIHQ._timer) { try { clearInterval(pageAIHQ._timer); } catch (e) { } pageAIHQ._timer = null; }
    if (!main) return;
    if (!canSee()) {
      main.replaceChildren(el('div', 'card', [
        el('h3', '', 'الصفحة دي للإدارة'),
        el('p', 'muted', 'غرفة المحرك متاحة لمدير النظام والإدارة العليا. لو محتاجها كلّم مدير النظام.')
      ]));
      return;
    }

    var kpis = el('div', 'hq-kpis');
    var sceneHost = el('div', '', el('div', 'hq-skel'));
    var railN = el('span', '', '');
    var tlist = el('div', 'hq-tlist');
    var tdet = el('div', 'hq-tdet');
    var fchips = el('div', 'hq-fchips');
    var railFoot = el('div', 'hq-rail-f', 'الحالة بتتحسب من مهام كل وكيل وآخر نشاط ليه، مش مبلّغة من الوكيل. الشاشة بتحدّث كل ٣٠ ثانية.');
    var rail = el('aside', 'hq-rail', [
      el('div', 'hq-rail-h', [svgIcon('pulse', 14), el('b', '', 'المهام الحالية'), railN]),
      fchips,
      tlist,
      railFoot
    ]);
    var helpPop = el('div', 'hq-help-pop');
    helpPop.style.display = 'none';
    var helpBtn = el('button', 'hq-help-b', '؟');
    helpBtn.type = 'button';
    helpBtn.setAttribute('aria-label', 'إيه معنى الحالات؟');
    helpBtn.addEventListener('click', function (e) {
      e.stopPropagation();
      if (helpPop.style.display !== 'none') { helpPop.style.display = 'none'; return; }
      var c0 = countBy((cfg && cfg.agents) || []);
      helpPop.replaceChildren(
        el('div', 'hq-lbl', 'معنى الحالات'),
        legRow('working', c0.working), legRow('waiting', c0.waiting), legRow('idle', c0.idle),
        el('p', 'hq-ago', 'دوس على مهمة في القايمة، أو على مكتب في الصالة، تشوف تفاصيلها.')
      );
      helpPop.style.display = '';
    });
    document.addEventListener('click', function (e) {
      if (helpPop.style.display !== 'none' && !helpPop.contains(e.target) && e.target !== helpBtn) helpPop.style.display = 'none';
    });
    var body = el('div', 'hq-body', [rail, el('section', '', [sceneHost])]);
    var lineSvg = svgNS('svg', { class: 'hq-line', 'aria-hidden': 'true' });
    var linePath = svgNS('path', { fill: 'none', stroke: C.accent, 'stroke-width': '1.5', 'stroke-linecap': 'round', 'stroke-linejoin': 'round', opacity: '.8' });
    var lineHalo = svgNS('path', { class: 'hq-halo', fill: 'none', stroke: 'var(--bg)', 'stroke-width': '5', 'stroke-linecap': 'round', 'stroke-linejoin': 'round' });
    var lineDefs = svgNS('defs');
    var lineClip = svgNS('clipPath', { id: 'hq-gutter' });
    var lineClipRect = svgNS('rect', { x: '0', y: '0', width: '0', height: '0' });
    lineClip.append(lineClipRect);
    lineDefs.append(lineClip);
    lineHalo.setAttribute('clip-path', 'url(#hq-gutter)');
    var lineDotA = svgNS('circle', { r: '2.5', fill: C.accent });
    var lineDotB = svgNS('circle', { r: '3', fill: C.deep, stroke: C.accent, 'stroke-width': '1.5' });
    lineSvg.append(lineDefs, lineHalo, linePath, lineDotA, lineDotB);
    body.append(lineSvg);
    var wrap = el('div', 'hq-wrap', [
      el('div', 'hq-head', [
        el('div', 'hq-ht', [
          el('h2', 'hq-title', [svgIcon('building', 22), TITLE + ' — وكلاء ديزل', helpBtn]),
          el('p', 'hq-sub', 'مبنى واحد وصالة فيها مكاتب الوكلاء. اللي شغال بيطلع من مكتبه ويروح يساعد، واللي مستني بيتحرك بالراحة، واللي واقف قاعد ثابت.'),
          el('p', 'hq-note', 'المكاتب دي تعريفية. الحالة بتتغير لما وكيل يبعت نبضة.'),
          helpPop
        ]),
        kpis
      ]),
      body
    ]);
    main.replaceChildren(wrap);
    // صفحة المقر: مفيش بانرات (إعلان / تثبيت التطبيق / توثيق / نسخ احتياطي) — مكانها مركز التنبيهات
    try { document.querySelectorAll('.dz-ann,.dz-2fa-banner,.dz-al-bk,.app-ban').forEach(function (x) { x.remove(); }); } catch (e0) { }
    tdet.append(el('div', 'hq-empty', [el('p', 'muted', 'بيحمّل الغرفة…')]));
    if (pageAIHQ._onRz) window.removeEventListener('resize', pageAIHQ._onRz);
    pageAIHQ._onRz = function () { redraw(); };
    window.addEventListener('resize', pageAIHQ._onRz);
    tlist.addEventListener('scroll', drawLine);

    var scene = null, cfg = null, sel = pageAIHQ._sel || null;
    var filter = pageAIHQ._filter || 'all';

    function stKey(a) { return ST[a.status] ? a.status : 'idle'; }
    function isDone(t) { return /^(completed|closed|done|منجز|مكتمل)$/i.test(String((t && t.status) || '')); }
    function todoStats(a) {
      var t = a.todos || [], done = 0;
      t.forEach(function (x) { if (isDone(x)) done++; });
      return { total: t.length, done: done };
    }
    function hasTask(a) { return !!(a && a.current_task && a.current_task !== 'مفيش heartbeat'); }
    function taskAgents() {
      var rank = { working: 0, waiting: 1, idle: 2 };
      return ((cfg && cfg.agents) || []).filter(hasTask).slice().sort(function (x, y) {
        var d = (rank[stKey(x)] || 2) - (rank[stKey(y)] || 2);
        return d !== 0 ? d : String(x.code || '').localeCompare(String(y.code || ''));
      });
    }
    /* الخط الرفيع: من المهمة المختارة في القائمة لمكتب الوكيل في الغرفة */
    function drawLine() {
      var card = tlist.querySelector('.hq-tcard.on');
      var desk = sceneHost.querySelector('.hq-desk.on');
      var bld = sceneHost.querySelector('.hq-bld');
      if (!card || !desk || !bld) { lineSvg.style.display = 'none'; if (bld) bld.classList.remove('lit'); return; }
      var bb = body.getBoundingClientRect(), cr = card.getBoundingClientRect(), dr = desk.getBoundingClientRect();
      var w = Math.round(bb.width), hh = Math.round(bb.height);
      lineSvg.style.display = '';
      lineSvg.setAttribute('viewBox', '0 0 ' + w + ' ' + hh);
      lineSvg.setAttribute('width', w); lineSvg.setAttribute('height', hh);
      var x1 = cr.left - bb.left;
      var y1 = cr.top - bb.top + 20;
      var pr0 = bld.getBoundingClientRect();
      var gx = (pr0.right - bb.left) + 8, rr = 7;
      var x2 = dr.right - bb.left;
      var y2 = dr.top - bb.top + dr.height / 2;
      var dir = y2 > y1 ? 1 : -1;
      var d = 'M' + x1.toFixed(1) + ',' + y1.toFixed(1)
        + ' L' + (gx + rr).toFixed(1) + ',' + y1.toFixed(1)
        + ' Q' + gx.toFixed(1) + ',' + y1.toFixed(1) + ' ' + gx.toFixed(1) + ',' + (y1 + rr * dir).toFixed(1)
        + ' L' + gx.toFixed(1) + ',' + (y2 - rr * dir).toFixed(1)
        + ' Q' + gx.toFixed(1) + ',' + y2.toFixed(1) + ' ' + (gx - rr).toFixed(1) + ',' + y2.toFixed(1)
        + ' L' + x2.toFixed(1) + ',' + y2.toFixed(1);
      lineHalo.setAttribute('d', d);
      linePath.setAttribute('d', d);
      var pr2 = bld.getBoundingClientRect();
      var cut = Math.max(0, pr2.right - bb.left);
      lineClipRect.setAttribute('x', cut.toFixed(1));
      lineClipRect.setAttribute('width', Math.max(0, w - cut).toFixed(1));
      lineClipRect.setAttribute('height', String(hh));
      lineDotA.setAttribute('cx', x1.toFixed(1)); lineDotA.setAttribute('cy', y1.toFixed(1));
      lineDotB.setAttribute('cx', x2.toFixed(1)); lineDotB.setAttribute('cy', y2.toFixed(1));
      bld.classList.add('lit');
    }
    var dlz = 0;
    function redraw() { clearTimeout(dlz); dlz = setTimeout(drawLine, 60); }

    function taskMore(a, ts) {
      return [
        el('div', 'hq-lbl', 'المهام الفرعية'),
        ts.total ? el('ul', 'hq-ul', (a.todos || []).map(function (t) {
          return el('li', '', [el('b', '', t.title || ''), el('span', 'hq-ago', ' — ' + (isDone(t) ? 'خلصت' : 'مفتوحة'))]);
        })) : el('p', 'hq-ago', 'مفيش مهام فرعية للوكيل ده.'),
        a.last_heartbeat ? el('p', 'hq-ago', 'آخر نبضة: ' + ago(a.last_heartbeat) + ' · ' + absTime(a.last_heartbeat)) : null,
        a.duty ? el('p', 'hq-ago', a.duty) : null
      ];
    }
    function taskCard(a) {
      var ts = todoStats(a), st = stOf(stKey(a));
      var b = el('button', 'hq-tcard' + (sel === a.id ? ' on' : ''));
      b.type = 'button';
      b.dataset.id = a.id;
      b.setAttribute('aria-pressed', sel === a.id ? 'true' : 'false');
      var pct = ts.total ? Math.max(0, Math.min(100, Math.round(100 * ts.done / ts.total))) : 0;
      var bar = el('span', 'hq-tbar');
      if (ts.total) { var i2 = el('i'); i2.style.width = pct + '%'; bar.append(i2); }
      b.append(
        el('div', 'hq-tcard-t', [el('i', 'hq-sdot ' + st.cls), el('span', '', a.current_task || 'مهمة من غير عنوان')]),
        el('div', 'hq-tcard-who', [a.code ? el('span', 'hq-code', a.code) : null, el('span', '', a.name || '')]),
        el('div', 'hq-tcard-b', ts.total ? [bar, el('span', '', n2(ts.done) + ' من ' + n2(ts.total))] : el('span', '', 'مفيش مهام فرعية')),
        el('div', 'hq-tmore', taskMore(a, ts))
      );
      b.addEventListener('click', function () { pick(a); });
      return b;
    }

    function taskDetails(a) {
      var ts = todoStats(a), st = stOf(stKey(a));
      return el('div', '', [
        el('div', 'hq-tdet-h', 'تفاصيل المهمة'),
        el('div', 'hq-tcard-top', [el('span', 'hq-code', a.code || ''), el('span', '', a.name), stPill(stKey(a))]),
        el('h3', 'hq-tdet-t', a.current_task || 'مفيش مهمة مسجّلة'),
        el('p', 'hq-ago', a.last_heartbeat ? 'آخر نبضة: ' + ago(a.last_heartbeat) + ' · ' + absTime(a.last_heartbeat) : 'مفيش نبضة مسجّلة'),
        sec('المهام الفرعية', ts.total ? el('ul', 'hq-ul', (a.todos || []).map(function (t) {
          return el('li', '', [el('b', '', t.title || ''), el('span', 'hq-ago', ' — ' + (isDone(t) ? 'خلصت' : 'مفتوحة'))]);
        })) : el('p', 'hq-ago', 'مفيش مهام فرعية للوكيل ده.')),
        a.duty ? el('p', 'hq-ago', a.duty) : null,
        el('p', 'hq-ago', st.why)
      ]);
    }

    function renderRail() {
      var all = taskAgents();
      var list = all.filter(function (x) { return filter === 'all' || stKey(x) === filter; });
      railN.textContent = n2(list.length) + ' مهمة';
      var cnt = { all: all.length, working: 0, waiting: 0, idle: 0 };
      all.forEach(function (x) { cnt[stKey(x)]++; });
      fchips.replaceChildren();
      [['all', 'الكل'], ['working', 'شغال'], ['waiting', 'مستني']].forEach(function (p2) {
        var b = el('button', 'hq-fchip' + (filter === p2[0] ? ' on' : ''), p2[1] + ' ' + n2(cnt[p2[0]]));
        b.type = 'button';
        b.setAttribute('aria-pressed', filter === p2[0] ? 'true' : 'false');
        b.addEventListener('click', function () { filter = p2[0]; pageAIHQ._filter = filter; renderRail(); });
        fchips.append(b);
      });
      tlist.replaceChildren();
      if (!list.length) {
        tlist.append(el('div', 'hq-tcard', [el('div', 'hq-tcard-t', 'مفيش وكلاء شغالين دلوقتي'), el('div', 'hq-tcard-b', el('span', '', 'أول ما وكيل يبدأ شغل هيظهر هنا.'))]));
      } else {
        list.forEach(function (x) { tlist.append(taskCard(x)); });
      }
      requestAnimationFrame(drawLine);
    }

    function pick(a) {
      sel = a.id;
      pageAIHQ._sel = a.id;
      if (scene) scene.select(a.id);
      renderRail();
      var c = tlist.querySelector('.hq-tcard.on');
      if (c && c.scrollIntoView) { try { c.scrollIntoView({ block: 'nearest', inline: 'nearest' }); } catch (e) { } }
    }

    function offline() {
      kpis.replaceChildren();
      if (scene) { try { scene.stop(); } catch (e2) { } scene = null; pageAIHQ._scene = null; }
      var ob = el('div', 'hq-err', [el('div', '', 'غير متصل — مش قادر أوصل لبيانات الوكلاء دلوقتي. مش بعرض أرقام قديمة.'), el('button', { class: 'btn sm', type: 'button' }, 'حاول تاني')]);
      ob.querySelector('button').addEventListener('click', function () { pageAIHQ(main); });
      sceneHost.replaceChildren(ob);
      tlist.replaceChildren();
      tdet.replaceChildren();
    }

    function kpi(k, n) {
      var s = stOf(k);
      return el('span', 'hq-kpi ' + s.cls, [el('i', 'hq-dot'), el('b', '', n2(n)), (s.plural || s.label)]);
    }

    return loadConfig().then(function (data) {
      if (!document.body.contains(main)) return;
      cfg = data;
      (cfg.agents || []).forEach(function (a) { if (a.status === 'stopped') a.status = 'idle'; });
      if (sel && !(cfg.agents || []).some(function (a) { return a.id === sel; })) sel = null;
      var counts = countBy(cfg.agents || []);
      kpis.replaceChildren(kpi('working', counts.working), kpi('waiting', counts.waiting), kpi('idle', counts.idle)); var _ns = (counts.no_pulse || 0) - (counts.from_file || 0); if (_ns > 0) kpis.append(kpi('nostate', _ns));
      scene = buildScene(cfg, pick);
      pageAIHQ._scene = scene;
      sceneHost.replaceChildren(scene.root);
      if (sel) scene.select(sel);
      renderRail();
      scene.start();
      redraw();
      try { ensureNav(); } catch (e) { }
      pageAIHQ._timer = setInterval(function () {
        if (!document.body.contains(main)) { clearInterval(pageAIHQ._timer); pageAIHQ._timer = null; return; }
        loadConfig().then(function (d2) {
          (d2.agents || []).forEach(function (a) { if (a.status === 'stopped') a.status = 'idle'; });
          var sig = function (c) { return (c.agents || []).map(function (x) { return x.id + ':' + x.status; }).join('|'); };
          var changed = sig(d2) !== sig(cfg);
          cfg = d2;
          var c2 = countBy(cfg.agents || []);
          kpis.replaceChildren(kpi('working', c2.working), kpi('waiting', c2.waiting), kpi('idle', c2.idle));
          if (changed && scene) { try { scene.stop(); } catch (e3) { } scene = buildScene(cfg, pick); pageAIHQ._scene = scene; sceneHost.replaceChildren(scene.root); if (sel) scene.select(sel); scene.start(); }
          renderRail();
        }).catch(offline);
      }, 30000);
    }).catch(function (e) {
      if (!document.body.contains(main)) return;
      var box = el('div', 'hq-err', [
        el('div', '', 'تعذّر تحميل إعداد الغرفة: ' + (e && e.message ? e.message : 'خطأ غير معروف')),
        el('button', { class: 'btn sm', type: 'button' }, 'حاول تاني')
      ]);
      box.querySelector('button').addEventListener('click', function () { pageAIHQ(main); });
      sceneHost.replaceChildren(box);
    });
  }
  pageAIHQ._sel = null;
  pageAIHQ._scene = null;

  /* ------------------------------ لينك القايمة ------------------------------ */
  function navLink() {
    var a = document.createElement('a');
    a.href = '#/aihq';
    a.className = 'aihq-nav';
    a.title = NAV_LABEL;
    a.setAttribute('aria-label', NAV_LABEL);
    a.append(svgIcon('building', 19), el('span', 'lb', NAV_LABEL));
    if ((location.hash || '').indexOf('#/aihq') === 0) a.classList.add('on');
    return a;
  }
  function ensureNav() {
    if (!canSee()) return;
    var side = document.querySelector('.side');
    if (!side) return;
    var cur = side.querySelector('a[href="#/aihq"]');
    if (cur) { cur.classList.toggle('on', (location.hash || '').indexOf('#/aihq') === 0); return; }
    var host = document.createElement('div');
    host.className = 'grp';
    host.append(navLink());
    var anchor = side.querySelector('.grp.acc') || side.querySelector('.user');
    if (anchor && anchor.parentNode) anchor.parentNode.insertBefore(host, anchor);
    else side.append(host);
  }

  var raf = 0;
  function ensureNavSoon() {
    if (raf) return;
    raf = requestAnimationFrame(function () {
      raf = 0;
      try { ensureNav(); } catch (e) { }
      // صفحة المقر: مفيش بانرات (إعلان / تثبيت / توثيق / نسخ احتياطي)
      try {
        if ((location.hash || '').indexOf('#/aihq') === 0) {
          document.querySelectorAll('.dz-ann,.dz-2fa-banner,.dz-al-bk,.app-ban').forEach(function (x) { x.remove(); });
        }
      } catch (e2) { }
    });
  }
  try {
    new MutationObserver(ensureNavSoon).observe(document.body || document.documentElement, { childList: true, subtree: true });
  } catch (e) { }
  window.addEventListener('hashchange', function () {
    ensureNavSoon();
    if (pageAIHQ._scene && (location.hash || '').indexOf('#/aihq') !== 0) {
      try { pageAIHQ._scene.stop(); } catch (e) { }
      pageAIHQ._scene = null;
    }
  });
  document.addEventListener('DOMContentLoaded', function () { injectCSS(); ensureNav(); });
  setTimeout(function () { injectCSS(); ensureNav(); }, 0);

  window.pageAIHQ = pageAIHQ;
  window.AIHQ = { ensureNav: ensureNav, canSee: canSee };
})();
