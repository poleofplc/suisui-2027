/* ============================================================
   《岁岁与你》 · 交互脚本
   倒计时 / 雪 / 烟花 / 情书 / 音乐 / 减少动态效果 / 时间模拟
   ============================================================ */
(function () {
  'use strict';

  var C = window.SS_CONFIG;
  if (!C) { console.error('缺少 config.js'); return; }

  /* ---------------------------------------------------------- 工具 */
  var $ = function (id) { return document.getElementById(id); };
  var clamp = function (v, a, b) { return Math.min(b, Math.max(a, v)); };

  var reduceMotion = window.matchMedia
    ? window.matchMedia('(prefers-reduced-motion: reduce)')
    : { matches: false };

  function fill(str) {
    return String(str)
      .replace(/\{nickname\}/g, C.nickname)
      .replace(/\{signature\}/g, C.signature);
  }

  /* ---------------------------------------------------------- 时间 */
  var TARGET = Date.parse(C.targetISO);

  // 仅本地调试：?sim=23:59:49 或 ?sim=2027-01-01T00:00:03%2B08:00
  var SIM_OFFSET = 0;
  (function parseSim() {
    try {
      var q = new URLSearchParams(window.location.search);
      var sim = q.get('sim');
      if (!sim) return;
      var t = null;
      var m = /^(\d{1,2}):(\d{2}):(\d{2})$/.exec(sim);
      if (m) {
        t = Date.parse('2026-12-31T' +
          ('0' + m[1]).slice(-2) + ':' + m[2] + ':' + m[3] + '+08:00');
      } else {
        var iso = sim;
        if (!/[zZ]|[+-]\d{2}:?\d{2}$/.test(iso)) iso += '+08:00';
        t = Date.parse(iso);
      }
      if (!isNaN(t)) {
        SIM_OFFSET = t - Date.now();
        console.info('[调试] 时间模拟已启用，偏移 ' + (SIM_OFFSET / 1000) + ' 秒');
      }
    } catch (e) { /* 忽略 */ }
  })();

  function now() { return Date.now() + SIM_OFFSET; }

  // 剩余秒数：向上取整，最低为零
  function remainSec() {
    return Math.max(0, Math.ceil((TARGET - now()) / 1000));
  }

  /* ---------------------------------------------------------- DOM */
  var el = {
    scene: $('scene'),
    dateLabel: $('dateLabel'),
    countdown: $('countdown'),
    cdLabel: $('cdLabel'),
    cdD: $('cdD'), cdH: $('cdH'), cdM: $('cdM'), cdS: $('cdS'),
    unitD: document.querySelector('[data-unit="d"]'),
    final10: $('final10'),
    f10Num: $('f10Num'),
    greeting: $('greeting'),
    gTitle: $('gTitle'),
    gLine: $('gLine'),
    titleText: $('titleText'),
    epigraph: $('epigraph'),
    openBtn: $('openBtn'),
    hint: $('hint'),
    musicBtn: $('musicBtn'),
    letter: $('letter'),
    paper: $('paper'),
    letterBody: $('letterBody'),
    letterText: $('letterText'),
    closeBtn: $('closeBtn'),
    fwBtn: $('fwBtn'),
    toast: $('toast'),
    toastText: $('toastText'),
    snowCanvas: $('snowCanvas'),
    fireCanvas: $('fireCanvas')
  };

  /* ---------------------------------------------------------- 文案初始化 */
  el.titleText.textContent = C.title;
  el.epigraph.textContent = C.epigraph;
  el.cdLabel.textContent = C.countdownLabel;
  el.gTitle.textContent = fill(C.newYearTitle);
  el.gLine.textContent = fill(C.newYearLine);
  el.toastText.textContent = fill(C.fireworkLine);
  el.openBtn.querySelector('.envelope__text').textContent = C.openButton;
  el.fwBtn.textContent = C.fireworkButton;
  el.hint.textContent = C.fireworkHint;
  document.title = C.title;

  var units = document.querySelectorAll('.unit i');
  if (units.length === 4) {
    units[0].textContent = C.countdownUnits[0];
    units[1].textContent = C.countdownUnits[1];
    units[2].textContent = C.countdownUnits[2];
    units[3].textContent = C.countdownUnits[3];
  }

  // 情书正文
  el.letterText.innerHTML = '';
  C.letter.forEach(function (line) {
    var p = document.createElement('p');
    p.textContent = fill(line);
    el.letterText.appendChild(p);
  });

  // 屏幕阅读器状态播报
  var sr = document.createElement('div');
  sr.setAttribute('aria-live', 'polite');
  sr.style.cssText = 'position:absolute;width:1px;height:1px;margin:-1px;padding:0;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap;border:0';
  document.body.appendChild(sr);

  /* ---------------------------------------------------------- 画布 */
  var DPR = Math.min(window.devicePixelRatio || 1, 2);
  var VW = window.innerWidth;
  var VH = window.innerHeight;

  function sizeCanvas(cv) {
    cv.width = Math.round(VW * DPR);
    cv.height = Math.round(VH * DPR);
    var ctx = cv.getContext('2d');
    ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
    return ctx;
  }

  var snowCtx = sizeCanvas(el.snowCanvas);
  var fireCtx = sizeCanvas(el.fireCanvas);

  /* ---------------------------------------------------------- 状态机 */
  var ST = { PRE: 'pre', FINAL: 'final', ZERO: 'zero' };
  var state = remainSec() > 10 ? ST.PRE : (remainSec() > 0 ? ST.FINAL : ST.ZERO);
  var celebrated = false;      // 整场跨年庆祝只触发一次
  var welcomeDone = false;
  var lastSec = -1;

  /* ---------------------------------------------------------- 雪 */
  var snow = {
    items: [],
    paused: false,
    init: function () {
      var area = VW * VH;
      var n = clamp(Math.round(area / 7600), 46, 150);
      this.items = [];
      for (var i = 0; i < n; i++) this.items.push(this.make(true));
      this.textRects = [];
    },
    make: function (spread) {
      var depth = Math.random();                      // 0 远 → 1 近
      return {
        x: Math.random() * VW,
        y: spread ? Math.random() * VH : -12,
        r: (0.55 + depth * 1.75) * (0.85 + Math.random() * 0.5),
        vy: (0.10 + depth * 0.42) * (0.8 + Math.random() * 0.5),
        drift: (0.10 + Math.random() * 0.34) * (depth > 0.55 ? 1 : 0.52),
        phase: Math.random() * Math.PI * 2,
        amp: 0.16 + Math.random() * 0.42,
        a: (0.22 + depth * 0.62) * (0.75 + Math.random() * 0.35),
        depth: depth
      };
    },
    collectText: function () {
      var nodes = document.querySelectorAll('.title, .epigraph, .countdown, .envelope, .greeting');
      var rects = [];
      for (var i = 0; i < nodes.length; i++) {
        var n = nodes[i];
        if (n.hidden || n.offsetParent === null) continue;
        var r = n.getBoundingClientRect();
        if (r.width < 1) continue;
        rects.push({
          x: r.left - 8, y: r.top - 8,
          w: r.width + 16, h: r.height + 16
        });
      }
      this.textRects = rects;
    },
    inText: function (x, y) {
      var rs = this.textRects;
      for (var i = 0; i < rs.length; i++) {
        var r = rs[i];
        if (x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h) return true;
      }
      return false;
    },
    step: function (t) {
      var ctx = snowCtx;
      ctx.clearRect(0, 0, VW, VH);
      var items = this.items;
      for (var i = 0; i < items.length; i++) {
        var p = items[i];
        if (!this.paused) {
          p.y += p.vy;
          p.x += Math.sin(p.phase + t * 0.00042 * (0.6 + p.depth)) * p.amp + p.drift * 0.18;
          if (p.y > VH + 8) { items[i] = this.make(false); continue; }
          if (p.x > VW + 12) p.x = -12;
          if (p.x < -12) p.x = VW + 12;
        }
        var a = p.a;
        if (this.inText(p.x, p.y)) a *= 0.22;
        ctx.beginPath();
        ctx.fillStyle = 'rgba(255, 250, 240, ' + a.toFixed(3) + ')';
        ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
        ctx.fill();
      }
    },
    drawStatic: function () {
      // 减少动态效果：一帧静态雪景
      this.collectText();
      this.step(0);
    }
  };
  snow.init();

  /* ---------------------------------------------------------- 烟花 */
  var fire = {
    shells: [],
    parts: [],
    glows: [],
    lastTap: 0,
    MAX_SHELLS: 3,
    MAX_PARTS: 620,
    palette: ['#F2CF91', '#FFE9C4', '#E8A0A8', '#D9737E', '#F6DCA8'],
    paused: false,

    rocket: function (tx, ty) {
      if (this.shells.length >= this.MAX_SHELLS) return;
      var t = performance.now();
      if (t - this.lastTap < 130) return;
      this.lastTap = t;

      var horizon = VH * 0.615;
      var sx = clamp(tx + (Math.random() - 0.5) * 40, VW * 0.06, VW * 0.94);
      var sy = horizon;
      var dist = Math.hypot(tx - sx, ty - sy);
      var dur = clamp(360 + dist * 0.55, 420, 900);
      this.shells.push({
        sx: sx, sy: sy, x: sx, y: sy, tx: tx, ty: ty,
        t0: t, dur: dur,
        hue: Math.random()
      });
    },

    burst: function (x, y, n, strength, hue) {
      var count = Math.min(n, this.MAX_PARTS - this.parts.length);
      for (var i = 0; i < count; i++) {
        var ang = Math.random() * Math.PI * 2;
        var sp = (0.6 + Math.random() * 1.5) * strength;
        var col = this.palette[(Math.random() * this.palette.length) | 0];
        this.parts.push({
          x: x, y: y,
          vx: Math.cos(ang) * sp,
          vy: Math.sin(ang) * sp * 0.92,
          life: 0,
          max: 46 + Math.random() * 52,
          size: 0.9 + Math.random() * 1.5,
          col: col,
          px: x, py: y
        });
      }
    },

    glow: function (x, y) {
      this.glows.push({ x: x, y: y, t: performance.now(), dur: 1500 });
    },

    step: function (t) {
      var ctx = fireCtx;
      // 拖尾：整体轻微擦除
      ctx.globalCompositeOperation = 'destination-out';
      ctx.fillStyle = 'rgba(0,0,0,0.17)';
      ctx.fillRect(0, 0, VW, VH);
      ctx.globalCompositeOperation = 'lighter';

      // 上升的弹
      for (var i = this.shells.length - 1; i >= 0; i--) {
        var s = this.shells[i];
        var k = clamp((t - s.t0) / s.dur, 0, 1);
        var e = 1 - Math.pow(1 - k, 2.2);
        var x = s.sx + (s.tx - s.sx) * e;
        var y = s.sy + (s.ty - s.sy) * e - Math.sin(k * Math.PI) * 18;
        // 尾迹
        ctx.beginPath();
        var g = ctx.createLinearGradient(s.x, s.y, x, y);
        g.addColorStop(0, 'rgba(242,207,145,0)');
        g.addColorStop(1, 'rgba(255,232,190,0.85)');
        ctx.strokeStyle = g;
        ctx.lineWidth = 1.6;
        ctx.moveTo(s.x, s.y);
        ctx.lineTo(x, y);
        ctx.stroke();
        s.x = x; s.y = y;
        if (k >= 1) {
          this.shells.splice(i, 1);
          if (reduceMotion.matches) this.glow(x, y);
          else this.burst(x, y, 86, 3.1, s.hue);
        }
      }

      // 柔和光晕（减少动态效果时用）
      for (var gi = this.glows.length - 1; gi >= 0; gi--) {
        var gl = this.glows[gi];
        var kk = (t - gl.t) / gl.dur;
        if (kk >= 1) { this.glows.splice(gi, 1); continue; }
        var alpha = Math.sin(kk * Math.PI) * 0.55;
        var rad = 40 + kk * 70;
        var rg = ctx.createRadialGradient(gl.x, gl.y, 0, gl.x, gl.y, rad);
        rg.addColorStop(0, 'rgba(255,235,200,' + alpha + ')');
        rg.addColorStop(0.45, 'rgba(232,160,168,' + (alpha * 0.5) + ')');
        rg.addColorStop(1, 'rgba(232,160,168,0)');
        ctx.fillStyle = rg;
        ctx.beginPath();
        ctx.arc(gl.x, gl.y, rad, 0, Math.PI * 2);
        ctx.fill();
      }

      // 光点
      for (var pi = this.parts.length - 1; pi >= 0; pi--) {
        var p = this.parts[pi];
        p.life++;
        if (p.life >= p.max) { this.parts.splice(pi, 1); continue; }
        p.vx *= 0.982;
        p.vy = p.vy * 0.982 + 0.052;
        p.px = p.x; p.py = p.y;
        p.x += p.vx;
        p.y += p.vy;
        var lk = 1 - p.life / p.max;
        ctx.globalAlpha = lk * lk * 0.95;
        ctx.strokeStyle = p.col;
        ctx.lineWidth = p.size * (0.55 + lk * 0.6);
        ctx.beginPath();
        ctx.moveTo(p.px, p.py);
        ctx.lineTo(p.x, p.y);
        ctx.stroke();
      }
      ctx.globalAlpha = 1;
      ctx.globalCompositeOperation = 'source-over';
    },

    // 跨年：三轮，约 8 秒
    celebrate: function () {
      var cx = VW * 0.5;
      var cy = VH * 0.30;
      var spots = [
        [cx - VW * 0.20, cy - VH * 0.02],
        [cx + VW * 0.20, cy - VH * 0.06],
        [cx, cy - VH * 0.10]
      ];
      var rdel = reduceMotion.matches;
      spots.forEach(function (p, i) {
        setTimeout(function () {
          if (rdel) { fire.glow(p[0], p[1]); return; }
          fire.burst(p[0], p[1], 92, 3.4);
        }, 900 + i * 620);
      });
      setTimeout(function () {
        if (rdel) { fire.glow(cx - 60, cy); fire.glow(cx + 60, cy); return; }
        fire.burst(cx - VW * 0.12, cy - VH * 0.04, 80, 3.0);
        fire.burst(cx + VW * 0.12, cy - VH * 0.01, 80, 3.0);
      }, 3600);
      setTimeout(function () {
        if (rdel) { fire.glow(cx, cy - VH * 0.05); return; }
        fire.burst(cx, cy - VH * 0.08, 110, 3.9);
      }, 5900);
    },

    // 信中「一起看烟花」：红伞上方两束交叠
    twoShells: function () {
      var cx = VW * 0.5;
      var cy = VH * 0.34;
      if (reduceMotion.matches) {
        this.glow(cx - VW * 0.05, cy);
        this.glow(cx + VW * 0.05, cy);
        return;
      }
      this.burst(cx - VW * 0.055, cy, 78, 3.0);
      this.burst(cx + VW * 0.055, cy + 8, 78, 3.0);
    }
  };

  /* ---------------------------------------------------------- 主循环 */
  var snowOn = !reduceMotion.matches;

  // 页面不可见时暂停绘制
  function loop(t) {
    if (!document.hidden) {
      if (snowOn) snow.step(t);
      fire.step(t);
    }
    requestAnimationFrame(loop);
  }

  if (!snowOn) snow.drawStatic();   // 减少动态效果：一帧静态雪景
  requestAnimationFrame(loop);

  document.addEventListener('visibilitychange', function () {
    if (!document.hidden) {
      tick(true);                   // 回到前台立刻同步时间
      snow.collectText();
      if (!snowOn) snow.drawStatic();
    }
  });

  /* ---------------------------------------------------------- 倒计时渲染 */
  function pad2(n) { return (n < 10 ? '0' : '') + n; }

  function renderTime() {
    var rem = remainSec();

    if (rem <= 0) {
      if (state !== ST.ZERO) {
        state = ST.ZERO;
        el.countdown.hidden = true;
        el.final10.hidden = true;
        el.greeting.hidden = false;
        el.dateLabel.textContent = C.dateLabelAfter;
        sr.textContent = fill(C.nickname + '，新年快乐！');
        // 若信件开着，信纸外侧点亮烟花，不强制关信
        if (!celebrated) {
          celebrated = true;
          fire.celebrate();
        }
      }
      return;
    }

    if (rem <= 10) {
      if (state !== ST.FINAL) {
        state = ST.FINAL;
        el.countdown.hidden = true;
        el.greeting.hidden = true;
        el.final10.hidden = false;
        sr.textContent = C.lastTenLabel;
      }
      el.f10Num.textContent = String(rem);
      return;
    }

    if (state !== ST.PRE) {
      if (state === ST.ZERO) return;   // 不往回退
      state = ST.PRE;
      el.countdown.hidden = false;
      el.final10.hidden = true;
      el.greeting.hidden = true;
    }
    if (state === ST.ZERO) return;

    var d = Math.floor(rem / 86400);
    var h = Math.floor((rem % 86400) / 3600);
    var m = Math.floor((rem % 3600) / 60);
    var s = rem % 60;

    el.cdD.textContent = String(d);
    el.cdH.textContent = pad2(h);
    el.cdM.textContent = pad2(m);
    el.cdS.textContent = pad2(s);
    if (el.unitD) el.unitD.classList.toggle('is-hidden', d === 0);
  }

  var tickTimer = null;
  function tick(force) {
    clearTimeout(tickTimer);
    if (document.hidden) return;          // 后台不空转
    var rem = remainSec();
    if (force || rem !== lastSec) {
      lastSec = rem;
      renderTime();
    }
    // 靠近零点时加密刷新，保证「10→1」不错秒
    var interval = rem <= 12 ? 120 : 250;
    tickTimer = setTimeout(function () { tick(false); }, interval);
  }

  /* ---------------------------------------------------------- 首次进入 */
  function boot() {
    var rem = remainSec();
    el.dateLabel.textContent = rem > 0 ? C.dateLabelBefore : C.dateLabelAfter;

    if (rem <= 0) {
      // 零点后首次打开 / 刷新：直接祝福 + 简短欢迎烟花
      state = ST.ZERO;
      celebrated = true;
      el.countdown.hidden = true;
      el.final10.hidden = true;
      el.greeting.hidden = false;
      setTimeout(function () {
        if (reduceMotion.matches) { fire.glow(VW * 0.5, VH * 0.28); return; }
        fire.burst(VW * 0.44, VH * 0.27, 74, 2.9);
        fire.burst(VW * 0.58, VH * 0.22, 66, 2.6);
      }, 1200);
    } else if (rem <= 10) {
      state = ST.FINAL;
      el.countdown.hidden = true;
      el.final10.hidden = false;
    } else {
      state = ST.PRE;
    }

    renderTime();
    tick(false);
    snow.collectText();

    // 轻提示：3 秒后出现
    setTimeout(function () {
      if (!el.hint.dataset.done) el.hint.hidden = false;
    }, 2600);
  }

  /* ---------------------------------------------------------- 烟花触发 */
  var INTERACTIVE = 'button,a,input,textarea,select,.letter,.paper,.toast,.music';

  function isInteractive(node) {
    while (node && node !== document.body) {
      if (node.nodeType === 1 && node.matches && node.matches(INTERACTIVE)) return true;
      node = node.parentNode;
    }
    return false;
  }

  function letterOpen() {
    return !el.letter.hidden;
  }

  document.addEventListener('pointerdown', function (ev) {
    if (letterOpen()) return;                 // 读信时不放烟花
    if (isInteractive(ev.target)) return;     // 点按钮不放烟花
    if (ev.button !== undefined && ev.button !== 0) return;

    var x = ev.clientX;
    var y = ev.clientY;
    if (y > VH * 0.78) return;                // 避免在底部按钮区误触

    fire.shooting(ev);
  }, { passive: true });

  // 记录触摸位置（兼容只读 passive）
  fire.shooting = function (ev) {
    var x = ev.clientX, y = ev.clientY;
    if (reduceMotion.matches) { this.glow(x, y); }
    else { this.rocket(x, y); }
    if (!el.hint.dataset.done) {
      el.hint.dataset.done = '1';
      el.hint.hidden = true;
    }
  };

  /* ---------------------------------------------------------- 情书 */
  var lastFocus = null;
  var paperScrollTop = 0;

  function openLetter() {
    if (letterOpen()) return;
    lastFocus = document.activeElement;
    el.letter.hidden = false;
    el.scene.classList.add('is-dim');
    // 强制回流后加类，保证过渡生效
    void el.paper.offsetWidth;
    el.letter.classList.add('is-open');
    el.paper.focus({ preventScroll: true });
    el.paper.querySelector('.paper__body').scrollTop = paperScrollTop;
    document.addEventListener('keydown', onLetterKey, true);
  }

  function closeLetter() {
    if (!letterOpen()) return;
    paperScrollTop = el.paper.querySelector('.paper__body').scrollTop;
    el.letter.classList.remove('is-open');
    document.removeEventListener('keydown', onLetterKey, true);
    setTimeout(function () {
      el.letter.hidden = true;
      el.scene.classList.remove('is-dim');
      var back = lastFocus && document.contains(lastFocus) ? lastFocus : el.openBtn;
      try { back.focus({ preventScroll: true }); } catch (e) { back.focus(); }
    }, reduceMotion.matches ? 60 : 380);
  }

  function onLetterKey(ev) {
    if (ev.key === 'Escape') { ev.preventDefault(); closeLetter(); return; }
    if (ev.key === 'Tab') {
      var nodes = el.paper.querySelectorAll('button, [href], input, [tabindex]:not([tabindex="-1"])');
      if (!nodes.length) return;
      var first = nodes[0], last = nodes[nodes.length - 1];
      if (ev.shiftKey && document.activeElement === first) { ev.preventDefault(); last.focus(); }
      else if (!ev.shiftKey && document.activeElement === last) { ev.preventDefault(); first.focus(); }
    }
  }

  el.openBtn.addEventListener('click', function (e) {
    e.preventDefault();
    openLetter();
  });
  el.closeBtn.addEventListener('click', closeLetter);
  el.letter.querySelector('.letter__scrim').addEventListener('click', closeLetter);

  // 「一起看烟花」
  el.fwBtn.addEventListener('click', function (e) {
    e.preventDefault();
    closeLetter();
    setTimeout(function () {
      fire.twoShells();
      showToast();
    }, reduceMotion.matches ? 120 : 420);
  });

  var toastTimer = null;
  function showToast() {
    el.toast.hidden = false;
    clearTimeout(toastTimer);
    requestAnimationFrame(function () { el.toast.classList.add('is-show'); });
    toastTimer = setTimeout(function () {
      el.toast.classList.remove('is-show');
      setTimeout(function () { el.toast.hidden = true; }, 900);
    }, 4200);
  }

  /* ---------------------------------------------------------- 音乐 */
  (function initMusic() {
    var audio = null;
    var playing = false;
    var failed = false;

    function setState(on) {
      playing = on;
      el.musicBtn.setAttribute('aria-pressed', on ? 'true' : 'false');
      var label = on ? C.musicOnLabel : C.musicOffLabel;
      el.musicBtn.setAttribute('aria-label', label);
      el.musicBtn.setAttribute('title', label);
    }

    function ensure() {
      if (audio) return audio;
      audio = new Audio();
      audio.src = C.music;
      audio.loop = true;
      audio.volume = 0.34;
      audio.preload = 'none';
      audio.addEventListener('error', function () {
        if (failed) return;
        failed = true;
        el.musicBtn.hidden = true;     // 缺少音频时隐藏开关
      });
      return audio;
    }

    el.musicBtn.addEventListener('click', function () {
      var a = ensure();
      if (!a) return;
      if (playing) {
        a.pause();
        setState(false);
        return;
      }
      var pr = a.play();
      if (pr && pr.catch) {
        pr.then(function () { setState(true); }).catch(function () {
          setState(false);
        });
      } else {
        setState(true);
      }
    });

    setState(false);

    // 探测音频是否存在（file:// 下不做 HEAD，避免误判为缺失）
    if (location.protocol !== 'file:') {
      fetch(C.music, { method: 'HEAD' }).then(function (r) {
        if (!r.ok) { el.musicBtn.hidden = true; }
      }).catch(function () {
        el.musicBtn.hidden = true;
      });
    }
  })();

  /* ---------------------------------------------------------- 尺寸变化 */
  var resizeTimer = null;
  function onResize() {
    VW = window.innerWidth;
    VH = window.innerHeight;
    DPR = Math.min(window.devicePixelRatio || 1, 2);
    snowCtx = sizeCanvas(el.snowCanvas);
    fireCtx = sizeCanvas(el.fireCanvas);
    fire.parts.length = 0;
    fire.shells.length = 0;
    snow.init();
    snow.collectText();
    if (!snowOn) snow.drawStatic();
  }
  window.addEventListener('resize', function () {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(onResize, 180);
  });
  window.addEventListener('orientationchange', function () {
    setTimeout(onResize, 320);
  });

  /* ---------------------------------------------------------- 启动 */
  boot();

  // 仅本地调试：?panel=letter 直接展开信纸，便于截图核对
  (function debugPanel() {
    try {
      var q = new URLSearchParams(window.location.search);
      if (q.get('panel') === 'letter') setTimeout(openLetter, 60);
      if (q.get('fw') === '1') {
        setTimeout(function () { fire.twoShells(); }, 260);
        setTimeout(function () { fire.celebrate(); }, 900);
      }
      if (q.get('measure') === '1') {
        setTimeout(function () {
          var p = el.paper.getBoundingClientRect();
          var l = el.letter.getBoundingClientRect();
          var t = el.letterText.getBoundingClientRect();
          var wide = [];
          var all = document.querySelectorAll('.letter *');
          for (var i = 0; i < all.length; i++) {
            var r = all[i].getBoundingClientRect();
            if (r.right > window.innerWidth + 0.5) {
              wide.push(all[i].className + ':' + Math.round(r.right));
            }
          }
          var body = el.letter.querySelector('.paper__body');
          var closeR = el.closeBtn.getBoundingClientRect();
          var firstP = el.letterText.querySelector('p');
          var cs = getComputedStyle(firstP);
          sr.textContent = 'MEASURE vw=' + window.innerWidth +
            ' letter=' + Math.round(l.width) +
            ' paper=' + Math.round(p.width) + '@' + Math.round(p.left) +
            ' text=' + Math.round(t.width) +
            ' bodyScroll=' + body.scrollHeight + '/' + body.clientHeight +
            ' fontSize=' + cs.fontSize + ' lineHeight=' + cs.lineHeight +
            ' closeVisible=' + (closeR.top >= 0 && closeR.bottom <= window.innerHeight && closeR.width >= 44) +
            ' paras=' + el.letterText.children.length +
            ' scrollW=' + document.documentElement.scrollWidth +
            ' wide=[' + wide.join(' | ') + ']';
        }, 200);
      }
    } catch (e) { /* 忽略 */ }
  })();

  // 供本地调试查看状态
  window.__SS_DEBUG = {
    state: function () { return state; },
    remain: remainSec,
    target: TARGET,
    simOffset: function () { return SIM_OFFSET; }
  };
})();
