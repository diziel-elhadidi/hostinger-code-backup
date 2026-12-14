/* ديزل — كروت أول تشغيل (Onboarding) · مرة واحدة في العمر · ترجع من الإعدادات بس */
(function () {
  'use strict';
  var SCRIPT = document.currentScript;
  var APP = (SCRIPT && SCRIPT.getAttribute('data-app')) || 'driver';

  var ART = {
    steps: '<svg viewBox="0 0 140 140" fill="none" xmlns="http://www.w3.org/2000/svg">' +
      '<path d="M40 116c0-22 28-22 28-44S40 48 40 26" stroke="#27303A" stroke-width="4" stroke-linecap="round" stroke-dasharray="1 10"/>' +
      '<circle cx="40" cy="116" r="9" stroke="#48AFC7" stroke-width="4"/>' +
      '<circle cx="68" cy="72" r="9" stroke="#48AFC7" stroke-width="4"/>' +
      '<path d="M40 6a16 16 0 0 1 16 16c0 11-16 24-16 24S24 33 24 22A16 16 0 0 1 40 6Z" stroke="#48AFC7" stroke-width="4" stroke-linejoin="round"/>' +
      '<circle cx="40" cy="22" r="5" fill="#48AFC7"/>' +
      '<path d="M94 44h30M94 64h30M94 84h20" stroke="#27303A" stroke-width="4" stroke-linecap="round"/></svg>',
    camera: '<svg viewBox="0 0 140 140" fill="none" xmlns="http://www.w3.org/2000/svg">' +
      '<rect x="14" y="44" width="112" height="68" rx="14" stroke="#48AFC7" stroke-width="4"/>' +
      '<path d="M50 44l7-11h26l7 11" stroke="#48AFC7" stroke-width="4" stroke-linejoin="round"/>' +
      '<circle cx="70" cy="78" r="19" stroke="#48AFC7" stroke-width="4"/>' +
      '<circle cx="70" cy="78" r="7.5" fill="#48AFC7"/>' +
      '<circle cx="108" cy="60" r="4" fill="#27303A"/>' +
      '<path d="M30 126h80" stroke="#27303A" stroke-width="4" stroke-linecap="round"/></svg>',
    truckmoney: '<svg viewBox="0 0 140 140" fill="none" xmlns="http://www.w3.org/2000/svg">' +
      '<path d="M10 86h58V44H10z" stroke="#48AFC7" stroke-width="4" stroke-linejoin="round"/>' +
      '<path d="M68 58h20l14 14v14H68z" stroke="#48AFC7" stroke-width="4" stroke-linejoin="round"/>' +
      '<circle cx="34" cy="98" r="8.5" stroke="#48AFC7" stroke-width="4"/>' +
      '<circle cx="86" cy="98" r="8.5" stroke="#48AFC7" stroke-width="4"/>' +
      '<circle cx="112" cy="34" r="20" stroke="#48AFC7" stroke-width="4"/>' +
      '<path d="M104 34h16M112 26v16" stroke="#48AFC7" stroke-width="4" stroke-linecap="round"/></svg>',
    inbox: '<svg viewBox="0 0 140 140" fill="none" xmlns="http://www.w3.org/2000/svg">' +
      '<rect x="16" y="40" width="86" height="62" rx="12" stroke="#27303A" stroke-width="4"/>' +
      '<rect x="30" y="26" width="86" height="62" rx="12" fill="#0B0F13" stroke="#48AFC7" stroke-width="4"/>' +
      '<path d="M46 48h52M46 64h34" stroke="#48AFC7" stroke-width="4" stroke-linecap="round"/>' +
      '<circle cx="112" cy="34" r="13" fill="#48AFC7"/>' +
      '<path d="M106 34h12M112 28v12" stroke="#0B0F13" stroke-width="3.2" stroke-linecap="round"/></svg>',
    price: '<svg viewBox="0 0 140 140" fill="none" xmlns="http://www.w3.org/2000/svg">' +
      '<path d="M18 92h58V52H18z" stroke="#48AFC7" stroke-width="4" stroke-linejoin="round"/>' +
      '<path d="M76 64h20l14 14v14H76z" stroke="#48AFC7" stroke-width="4" stroke-linejoin="round"/>' +
      '<circle cx="42" cy="104" r="8.5" stroke="#48AFC7" stroke-width="4"/>' +
      '<circle cx="94" cy="104" r="8.5" stroke="#48AFC7" stroke-width="4"/>' +
      '<path d="M100 12h26l14 14v26L112 80 74 42V12h26Z" stroke="#48AFC7" stroke-width="4" stroke-linejoin="round" transform="translate(-6,-4) scale(.62)"/>' +
      '<circle cx="112" cy="24" r="4" fill="#48AFC7"/></svg>',
    statement: '<svg viewBox="0 0 140 140" fill="none" xmlns="http://www.w3.org/2000/svg">' +
      '<path d="M30 12h60a8 8 0 0 1 8 8v104l-11-7-11 7-11-7-11 7-11-7-5 3V20a8 8 0 0 1 8-8Z" stroke="#48AFC7" stroke-width="4" stroke-linejoin="round"/>' +
      '<path d="M44 44h42M44 62h42M44 80h26" stroke="#27303A" stroke-width="4" stroke-linecap="round"/>' +
      '<circle cx="102" cy="96" r="21" fill="#0B0F13" stroke="#48AFC7" stroke-width="4"/>' +
      '<path d="M93 96l6.5 6.5L111 89" stroke="#48AFC7" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/></svg>'
  };

  var CFG = {
    agent: {
      key: 'dz_onb_agent_v1',
      cards: [
        { art: 'inbox', t: 'الطلبات بتوصلك في مكان واحد', s: 'كل طلب جديد بيستنى منك قرار، مفيش حاجة بتتوه.' },
        { art: 'price', t: 'كل نقلة ليها سعرها', s: 'السعر متحدد قبل ما تتحرك، مش بعد ما توصل.' }
      ]
    },
    driver: {
      key: 'dz_onb_driver_v1',
      cards: [
        { art: 'steps', t: 'رحلتك خطوة بخطوة', s: 'النظام بيقولك الخطوة الجاية إيه.' },
        { art: 'camera', t: 'صوّر وزن التحميل والتفريغ', s: 'الصورة دي بتثبت شغلك وتفتح فلوسك.' }
      ]
    },
    partner: {
      key: 'dz_onb_partner_v1',
      cards: [
        { art: 'truckmoney', t: 'عربياتك وفلوسك في مكان واحد.', s: '' },
        { art: 'statement', t: 'مستحقاتك واضحة', s: 'تعرف مستحقك واتصرف منه إيه.' }
      ]
    }
  };

  var c = CFG[APP]; if (!c) return;
  var root = null, idx = 0, dots = [], btn = null;

  function seen() { try { return !!localStorage.getItem(c.key); } catch (e) { return false; } }
  function mark() { try { localStorage.setItem(c.key, '1'); } catch (e) {} }

  function build() {
    root = document.createElement('div');
    root.className = 'onb hidden'; root.id = 'onb';
    root.setAttribute('role', 'dialog'); root.setAttribute('aria-modal', 'true');
    root.innerHTML = '<div class="onb-top"><button class="onb-skip" type="button">تخطي</button></div>' +
      '<div class="onb-stage"><div class="onb-art"></div><h2 class="onb-t"></h2><p class="onb-s"></p></div>' +
      '<div class="onb-bot"><div class="onb-dots"></div><button class="onb-next" type="button">التالي</button></div>';
    document.body.appendChild(root);
    dots = c.cards.map(function () { var i = document.createElement('i'); root.querySelector('.onb-dots').appendChild(i); return i; });
    btn = root.querySelector('.onb-next');
    root.querySelector('.onb-skip').addEventListener('click', function () { close(); });
    btn.addEventListener('click', function () { if (idx >= c.cards.length - 1) { close(); } else { paint(idx + 1); } });
  }

  function paint(i) {
    idx = i; var k = c.cards[i];
    root.querySelector('.onb-art').innerHTML = ART[k.art] || '';
    root.querySelector('.onb-t').textContent = k.t;
    var s = root.querySelector('.onb-s');
    s.textContent = k.s || ''; s.style.display = k.s ? '' : 'none';
    dots.forEach(function (d, n) { d.className = n === i ? 'on' : ''; });
    btn.textContent = i === c.cards.length - 1 ? 'يلا نبدأ' : 'التالي';
  }

  function open() { if (!root) build(); paint(0); root.classList.remove('hidden'); document.body.style.overflow = 'hidden'; }
  function close() { mark(); if (root) root.classList.add('hidden'); document.body.style.overflow = ''; }

  function ready() {
    if (APP === 'driver') { var m = document.getElementById('v-main'); return !!(m && !m.classList.contains('hidden')); }
    var a = document.getElementById('main');
    if (!a || !a.children.length) return false;
    if (a.querySelector('.note.bad')) return false;
    if (/محتاج دخول|سجّل الدخول/.test(a.textContent || '')) return false;
    return true;
  }

  function maybeShow() {
    if (seen()) return;
    var t = 0, iv = setInterval(function () {
      t += 350;
      if (seen()) { clearInterval(iv); return; }
      if (ready()) { clearInterval(iv); if (!seen()) open(); }
      else if (t > 180000) clearInterval(iv);
    }, 350);
  }

  /* إعدادات: ترجيع الكروت (الشريك والوكيل) */
  function settingsSheet() {
    var sh = document.getElementById('onb-sh');
    if (!sh) {
      sh = document.createElement('div'); sh.id = 'onb-sh'; sh.className = 'onb-sh hidden';
      sh.innerHTML = '<div class="onb-sh-card"><div class="onb-sh-h"><div class="onb-sh-t">الإعدادات</div>' +
        '<button class="onb-sh-x" type="button" aria-label="إغلاق">✕</button></div>' +
        '<div class="onb-sh-row"><div><b>كروت البداية</b><br><span>شوف شرح الشاشة من الأول تاني</span></div>' +
        '<button class="btn-mini" type="button" id="onb-again">افتح</button></div></div>';
      document.body.appendChild(sh);
      sh.querySelector('.onb-sh-x').addEventListener('click', function () { sh.classList.add('hidden'); });
      sh.addEventListener('click', function (e) { if (e.target === sh) sh.classList.add('hidden'); });
      sh.querySelector('#onb-again').addEventListener('click', function () { sh.classList.add('hidden'); open(); });
    }
    sh.classList.remove('hidden');
  }

  window.DZOnb = { open: open, maybeShow: maybeShow, settings: settingsSheet, reset: function () { try { localStorage.removeItem(c.key); } catch (e) {} } };

  var g = document.getElementById('btn-settings');
  if (g) g.addEventListener('click', function (e) { e.preventDefault(); settingsSheet(); });

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', maybeShow); else maybeShow();
})();
