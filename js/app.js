/* ============================================================
   《岁岁与你》 · 交互脚本
   倒计时 / 雪 / 烟花 / 情书 / 音乐 / 减少动态效果 / 时间模拟
   ============================================================ */
(function () {
  'use strict';

  var C = window.SS_CONFIG;
  if (!C) { console.error('缺少 config.js'); return; }
  window.addEventListener('error', function (ev) { try { document.title = 'ERR ' + ev.message + ' L' + ev.lineno + ':' + ev.colno; window.__SS_ERR = ev.message; } catch (e) {} });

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
    flashes: [],
    rings: [],
    lastTap: 0,
    MAX_SHELLS: 6,
    MAX_PARTS: 3000,
    paused: false,
    P: {
      gold: ['#FFF1C4', '#FFD98A', '#F7C36A', '#F0A94E', '#FFE4A6'],
      rose: ['#FFE1E6', '#FFB3C1', '#F78AA3', '#EC6E8C', '#E15C7A'],
      white: ['#FFFFFF', '#FFF3D6', '#FFE9BC'],
      amber: ['#FFD08A', '#FFB25C', '#F79A44', '#FFDFA6'],
      goldrose: ['#FFF1C4', '#FFD98A', '#FFB3C1', '#F78AA3', '#F7C36A', '#EC6E8C']
    },

    pick: function (arr) { return arr[(Math.random() * arr.length) | 0]; },

    add: function (pt) {
      if (this.parts.length < this.MAX_PARTS) this.parts.push(pt);
    },

    makePart: function (x, y, ang, sp, cfg) {
      return {
        x: x, y: y, px: x, py: y,
        vx: Math.cos(ang) * sp,
        vy: Math.sin(ang) * sp,
        life: 0, max: cfg.life, size: cfg.size, col: cfg.col,
        grav: cfg.grav, drag: cfg.drag,
        tw: cfg.tw || 0, ph: Math.random() * 6.283,
        split: cfg.split || 0, trail: cfg.trail || 4.2
      };
    },

    /* ---- 花型：牡丹 ---- */
    peony: function (x, y, scale, theme) {
      scale = scale || 1;
      var pal = this.P[theme] || this.P.goldrose;
      var s = 4.3 * scale;
      var n = Math.round(128 * Math.min(1.25, scale));
      for (var i = 0; i < n; i++) {
        var a = (i / n) * 6.283 + (Math.random() - 0.5) * 0.09;
        var sp = s * (0.86 + Math.random() * 0.26);
        this.add(this.makePart(x, y, a, sp, { life: 72 + Math.random() * 34, size: 1.5 + Math.random() * 1.25, col: this.pick(pal), grav: 0.05, drag: 0.974, tw: Math.random() < 0.22 ? 1 : 0 }));
      }
      var m = Math.round(62 * Math.min(1.25, scale));
      for (var j = 0; j < m; j++) {
        var b = (j / m) * 6.283 + Math.random() * 0.2;
        this.add(this.makePart(x, y, b, s * (0.42 + Math.random() * 0.2), { life: 58 + Math.random() * 26, size: 1.2 + Math.random() * 0.8, col: this.pick(this.P.white), grav: 0.042, drag: 0.972, tw: 1 }));
      }
    },

    /* ---- 花型：金菊（三层长尾） ---- */
    chrys: function (x, y, scale, theme) {
      scale = scale || 1;
      var pal = this.P[theme] || this.P.gold;
      var s = 5.1 * scale;
      var layers = [[128, 0.92, 0.24, 104, 38, 1.7, 1.2], [82, 0.64, 0.18, 86, 30, 1.45, 1.0], [46, 0.36, 0.14, 68, 22, 1.15, 0.8]];
      for (var L = 0; L < layers.length; L++) {
        var ln = layers[L];
        for (var i = 0; i < ln[0]; i++) {
          var a = (i / ln[0]) * 6.283 + Math.random() * 0.12;
          var sp = s * (ln[1] + Math.random() * ln[2]);
          this.add(this.makePart(x, y, a, sp, { life: ln[3] + Math.random() * ln[4], size: ln[5] + Math.random() * ln[6], col: this.pick(pal), grav: 0.034 + L * 0.004, drag: 0.970, tw: Math.random() < 0.3 ? 1 : 0 }));
        }
      }
      for (var k = 0; k < 42; k++) {
        var ak = Math.random() * 6.283;
        this.add(this.makePart(x, y, ak, s * (0.1 + Math.random() * 0.30), { life: 44 + Math.random() * 44, size: 1.0 + Math.random() * 0.8, col: '#FFFFFF', grav: 0.02, drag: 0.96, tw: 1 }));
      }
    },

    /* ---- 花型：垂柳 ---- */
    willow: function (x, y, scale) {
      scale = scale || 1;
      var pal = this.P.amber.concat(this.P.gold);
      var s = 3.7 * scale;
      var n = 148;
      for (var i = 0; i < n; i++) {
        var a = (i / n) * 6.283 + (Math.random() - 0.5) * 0.06;
        var sp = s * (0.62 + Math.random() * 0.45);
        this.add(this.makePart(x, y, a, sp, { life: 130 + Math.random() * 60, size: 1.55 + Math.random() * 1.1, col: this.pick(pal), grav: 0.066, drag: 0.989, tw: Math.random() < 0.25 ? 1 : 0, trail: 8 }));
      }
      for (var k = 0; k < 36; k++) {
        this.add(this.makePart(x, y, Math.random() * 6.283, s * (0.2 + Math.random() * 0.45), { life: 66 + Math.random() * 55, size: 1.2, col: '#FFF8E6', grav: 0.05, drag: 0.98, tw: 1, trail: 6.5 }));
      }
    },

    /* ---- 花型：圆环 ---- */
    ring: function (x, y, scale, theme) {
      scale = scale || 1;
      var pal = this.P[theme] || this.P.gold;
      var s = 4.5 * scale;
      var n = 88;
      for (var i = 0; i < n; i++) {
        var a = (i / n) * 6.283;
        this.add(this.makePart(x, y, a, s * (0.985 + Math.random() * 0.03), { life: 80 + Math.random() * 18, size: 1.55 + Math.random() * 0.85, col: this.pick(pal), grav: 0.012, drag: 0.990, tw: 0, trail: 2.8 }));
      }
      var n2 = 58;
      for (var j = 0; j < n2; j++) {
        var b = (j / n2) * 6.283;
        this.add(this.makePart(x, y, b, s * (0.55 + Math.random() * 0.05), { life: 66 + Math.random() * 22, size: 1.25 + Math.random() * 0.7, col: this.pick(this.P.rose), grav: 0.02, drag: 0.985, tw: 1, trail: 3 }));
      }
      for (var k = 0; k < 48; k++) {
        this.add(this.makePart(x, y, Math.random() * 6.283, s * (0.08 + Math.random() * 0.32), { life: 44 + Math.random() * 24, size: 1.2, col: '#FFF6DC', grav: 0.03, drag: 0.97, tw: 1 }));
      }
    },

    /* ---- 花型：碎金 ---- */
    crackle: function (x, y, scale, theme) {
      scale = scale || 1;
      var pal = (this.P[theme] || this.P.white).concat(this.P.gold);
      var s = 4.1 * scale;
      var n = 190;
      for (var i = 0; i < n; i++) {
        var a = Math.random() * 6.283;
        var sp = s * (0.25 + Math.random() * 0.95);
        this.add(this.makePart(x, y, a, sp, { life: 50 + Math.random() * 62, size: 1.05 + Math.random() * 1.25, col: this.pick(pal), grav: 0.058, drag: 0.962, tw: 1, trail: 1.9 }));
      }
    },

    mixBurst: function (x, y, scale, theme) {
      this.peony(x, y, scale, theme || 'goldrose');
      this.crackle(x, y, scale * 0.8, 'white');
    },

    flash: function (x, y, scale) {
      this.flashes.push({ x: x, y: y, t: performance.now(), dur: 240, r: 22 + 30 * (scale || 1) });
      this.rings.push({ x: x, y: y, t: performance.now(), dur: 520, r: 10, r2: 112 * (scale || 1) });
    },

    explode: function (x, y, type, scale, theme) {
      scale = scale || 1;
      var start = this.parts.length;
      if (type === 'peony') this.peony(x, y, scale, theme);
      else if (type === 'chrys') this.chrys(x, y, scale, theme);
      else if (type === 'willow') this.willow(x, y, scale);
      else if (type === 'ring') this.ring(x, y, scale, theme);
      else if (type === 'crackle') this.crackle(x, y, scale, theme);
      else this.mixBurst(x, y, scale, theme);
      // 仅本地调试（?age=N）：把新生成的光点预先推进 N 帧，便于截图核对绽开形态
      var age = (window.__FW_AGE | 0);
      if (age > 0) {
        for (var di = start; di < this.parts.length; di++) {
          var dp = this.parts[di];
          dp.life = Math.min(age, dp.max - 1);
          for (var dk = 0; dk < age; dk++) {
            dp.vx *= dp.drag; dp.vy = dp.vy * dp.drag + dp.grav;
            dp.x += dp.vx; dp.y += dp.vy;
          }
          dp.px = dp.x - dp.vx; dp.py = dp.y - dp.vy;
        }
      } else {
        this.flash(x, y, scale);
      }
    },

    /* ---- 从水岸升起的礼花弹 ---- */
    rocket: function (tx, ty) {
      if (this.shells.length >= this.MAX_SHELLS) return;
      var t = performance.now();
      if (t - this.lastTap < 100) return;
      this.lastTap = t;
      var horizon = VH * 0.618;
      tx = clamp(tx, VW * 0.10, VW * 0.90);
      ty = clamp(ty, VH * 0.08, VH * 0.56);
      var sx = clamp(tx + (Math.random() - 0.5) * 100, VW * 0.08, VW * 0.92);
      var dist = Math.hypot(tx - sx, ty - horizon);
      var dur = clamp(380 + dist * 0.60, 440, 880);
      var r = Math.random(), type, theme;
      if (r < 0.22) { type = 'peony'; theme = Math.random() < 0.5 ? 'gold' : 'rose'; }
      else if (r < 0.46) { type = 'chrys'; theme = Math.random() < 0.55 ? 'gold' : 'amber'; }
      else if (r < 0.62) { type = 'willow'; theme = 'gold'; }
      else if (r < 0.78) { type = 'ring'; theme = Math.random() < 0.5 ? 'gold' : 'rose'; }
      else if (r < 0.91) { type = 'crackle'; theme = 'white'; }
      else { type = 'mix'; theme = Math.random() < 0.5 ? 'rose' : 'goldrose'; }
      this.shells.push({ sx: sx, sy: horizon, x: sx, y: horizon, tx: tx, ty: ty, t0: t, dur: dur, type: type, theme: theme, scale: 1.0 + Math.random() * 0.24 });
    },

    /* ---- 每帧绘制 ---- */
    step: function (t) {
      var ctx = fireCtx;
      var nowT = performance.now();
      ctx.globalCompositeOperation = 'destination-out';
      ctx.fillStyle = 'rgba(0,0,0,0.14)';
      ctx.fillRect(0, 0, VW, VH);
      ctx.globalCompositeOperation = 'lighter';

      // 上升的弹 + 尾焰
      for (var i = this.shells.length - 1; i >= 0; i--) {
        var s = this.shells[i];
        var k = clamp((nowT - s.t0) / s.dur, 0, 1);
        var e = 1 - Math.pow(1 - k, 2.4);
        var x = s.sx + (s.tx - s.sx) * e + Math.sin(k * 9 + s.sx) * 3 * (1 - k);
        var y = s.sy + (s.ty - s.sy) * e - Math.sin(k * Math.PI) * 14;
        ctx.beginPath();
        ctx.fillStyle = 'rgba(255,200,120,0.22)';
        ctx.arc(x, y, 4.2, 0, 6.283);
        ctx.fill();
        ctx.beginPath();
        ctx.fillStyle = 'rgba(255,246,220,0.95)';
        ctx.arc(x, y, 1.6, 0, 6.283);
        ctx.fill();
        ctx.beginPath();
        var g = ctx.createLinearGradient(s.x, s.y, x, y);
        g.addColorStop(0, 'rgba(242,207,145,0)');
        g.addColorStop(1, 'rgba(255,232,190,0.9)');
        ctx.strokeStyle = g;
        ctx.lineWidth = 1.8;
        ctx.moveTo(s.x, s.y);
        ctx.lineTo(x, y);
        ctx.stroke();
        if (!reduceMotion.matches) {
          for (var q = 0; q < 2; q++) {
            this.add({ x: x + (Math.random() - 0.5) * 4, y: y + (Math.random() - 0.5) * 4,
              px: x, py: y, vx: (Math.random() - 0.5) * 0.7, vy: 0.25 + Math.random() * 0.6,
              life: 0, max: 16 + Math.random() * 16, size: 0.8 + Math.random() * 0.8,
              col: Math.random() < 0.5 ? '#FFE2A0' : '#F2B96A', grav: 0.02, drag: 0.97, tw: 1, ph: 0, split: 0, trail: 1.4 });
          }
        }
        s.x = x; s.y = y;
        if (k >= 1) {
          this.shells.splice(i, 1);
          if (reduceMotion.matches) { this.glow(x, y); }
          else { this.explode(s.tx, s.ty, s.type, s.scale, s.theme); }
        }
      }

      // 柔和光晕（减少动态效果时用）
      for (var gi = this.glows.length - 1; gi >= 0; gi--) {
        var gl = this.glows[gi];
        var kk = clamp((nowT - gl.t) / gl.dur, 0, 1);
        if (kk >= 1) { this.glows.splice(gi, 1); continue; }
        var alpha = Math.sin(kk * Math.PI) * 0.55;
        var rad = 40 + kk * 70;
        var rg = ctx.createRadialGradient(gl.x, gl.y, 0, gl.x, gl.y, rad);
        rg.addColorStop(0, 'rgba(255,235,200,' + alpha + ')');
        rg.addColorStop(0.45, 'rgba(232,160,168,' + (alpha * 0.5) + ')');
        rg.addColorStop(1, 'rgba(232,160,168,0)');
        ctx.fillStyle = rg;
        ctx.beginPath();
        ctx.arc(gl.x, gl.y, rad, 0, 6.283);
        ctx.fill();
      }

      // 爆闪光斑
      for (var fi = this.flashes.length - 1; fi >= 0; fi--) {
        var fl = this.flashes[fi];
        var fk = clamp((nowT - fl.t) / fl.dur, 0, 1);
        if (fk >= 1) { this.flashes.splice(fi, 1); continue; }
        var fa = Math.pow(1 - fk, 2.2);
        var fr = fl.r * (0.6 + fk * 2.3);
        var fg = ctx.createRadialGradient(fl.x, fl.y, 0, fl.x, fl.y, fr);
        fg.addColorStop(0, 'rgba(255,248,228,' + (0.72 * fa) + ')');
        fg.addColorStop(0.35, 'rgba(255,214,150,' + (0.36 * fa) + ')');
        fg.addColorStop(1, 'rgba(255,190,130,0)');
        ctx.fillStyle = fg;
        ctx.beginPath();
        ctx.arc(fl.x, fl.y, fr, 0, 6.283);
        ctx.fill();
      }
      // 冲击光环
      for (var ri = this.rings.length - 1; ri >= 0; ri--) {
        var rn = this.rings[ri];
        var rk = clamp((nowT - rn.t) / rn.dur, 0, 1);
        if (rk >= 1) { this.rings.splice(ri, 1); continue; }
        ctx.beginPath();
        ctx.strokeStyle = 'rgba(255,224,170,' + (0.14 * (1 - rk)) + ')';
        ctx.lineWidth = 1.2;
        ctx.arc(rn.x, rn.y, rn.r + (rn.r2 - rn.r) * rk, 0, 6.283);
        ctx.stroke();
      }

      // 光点
      var ps = this.parts;
      for (var pi = ps.length - 1; pi >= 0; pi--) {
        var p = ps[pi];
        p.life++;
        if (p.life >= p.max) { ps.splice(pi, 1); continue; }
        p.vx *= p.drag;
        p.vy = p.vy * p.drag + p.grav;
        p.px = p.x; p.py = p.y;
        p.x += p.vx; p.y += p.vy;
        var lk = 1 - p.life / p.max;
        var aa = Math.pow(lk, 1.32) * 0.96;
        if (p.tw) aa *= 0.55 + 0.45 * Math.sin(p.ph + p.life * 0.55);
        var tl = p.trail || 4.2;
        ctx.globalAlpha = aa;
        ctx.strokeStyle = p.col;
        ctx.lineWidth = p.size * (0.62 + lk * 0.92);
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(p.x - p.vx * tl, p.y - p.vy * tl);
        ctx.lineTo(p.x, p.y);
        ctx.stroke();
      }
      ctx.globalAlpha = 1;
      ctx.globalCompositeOperation = 'source-over';
    },

    /* 零点后首次打开：简短欢迎烟花 */
    welcome: function () {
      var cx = VW * 0.5;
      if (reduceMotion.matches) { this.glow(cx, VH * 0.28); return; }
      this.explode(cx - VW * 0.14, VH * 0.26, 'chrys', 0.98, 'gold');
      this.explode(cx + VW * 0.15, VH * 0.21, 'peony', 1.02, 'rose');
      var self = this;
      setTimeout(function () { self.explode(cx + VW * 0.02, VH * 0.31, 'mix', 0.9, 'rose'); }, 520);
    },

    /* 跨年：三轮齐放，约 8 秒 */
    celebrate: function () {
      var self = this;
      var cx = VW * 0.5;
      if (reduceMotion.matches) {
        this.glow(cx - VW * 0.12, VH * 0.28); this.glow(cx + VW * 0.12, VH * 0.26);
        setTimeout(function () { self.glow(cx, VH * 0.22); }, 1500);
        return;
      }
      var y = function (k) { return VH * k; };
      var x = function (k) { return VW * k; };
      // 第一轮：左右金菊 + 中央圆环 + 两朵碎金
      setTimeout(function () {
        self.explode(x(0.26), y(0.25), 'chrys', 1.12, 'gold');
        self.explode(x(0.74), y(0.23), 'chrys', 1.12, 'amber');
      }, 250);
      setTimeout(function () { self.explode(cx, y(0.18), 'ring', 1.08, 'gold'); }, 700);
      setTimeout(function () { self.explode(x(0.42), y(0.30), 'crackle', 0.9, 'white'); self.explode(x(0.60), y(0.30), 'crackle', 0.9, 'rose'); }, 1050);
      // 第二轮：垂柳 + 双牡丹
      setTimeout(function () { self.explode(x(0.20), y(0.30), 'willow', 1.05); }, 2500);
      setTimeout(function () { self.explode(x(0.80), y(0.28), 'willow', 1.05); }, 2750);
      setTimeout(function () { self.explode(x(0.40), y(0.22), 'peony', 1.05, 'gold'); self.explode(x(0.62), y(0.24), 'peony', 1.08, 'rose'); }, 3000);
      // 第三轮：高空大菊 + 双环 + 碎金齐鸣
      setTimeout(function () { self.explode(cx, y(0.16), 'chrys', 1.35, 'gold'); }, 5000);
      setTimeout(function () { self.explode(x(0.30), y(0.26), 'ring', 1.0, 'rose'); self.explode(x(0.70), y(0.27), 'ring', 1.0, 'gold'); }, 5300);
      setTimeout(function () { self.explode(x(0.14), y(0.22), 'mix', 0.95, 'gold'); self.explode(x(0.86), y(0.22), 'mix', 0.95, 'rose'); }, 5750);
      setTimeout(function () { self.explode(x(0.50), y(0.30), 'crackle', 1.15, 'white'); }, 6100);
      setTimeout(function () { self.explode(x(0.36), y(0.34), 'willow', 0.95); self.explode(x(0.64), y(0.34), 'willow', 0.95); }, 6900);
    },

    /* 信中「一起看烟花」：红伞上方两束交叠 */
    twoShells: function () {
      var cx = VW * 0.5;
      if (reduceMotion.matches) {
        this.glow(cx - VW * 0.05, VH * 0.32);
        this.glow(cx + VW * 0.05, VH * 0.32);
        return;
      }
      this.explode(cx - VW * 0.075, VH * 0.285, 'chrys', 1.08, 'gold');
      this.explode(cx + VW * 0.075, VH * 0.305, 'peony', 1.08, 'rose');
      var self = this;
      setTimeout(function () { self.explode(cx, VH * 0.235, 'ring', 0.86, 'gold'); }, 180);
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
        fire.welcome();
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
    var autoStartedAt = 0;      // “首次交互自动起播”的时间，用来吞掉那一次对按钮的点击
    var gestureWanted = false;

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
      audio.preload = 'auto';
      audio.addEventListener('error', function () {
        if (failed) return;
        failed = true;
        el.musicBtn.hidden = true;     // 缺少音频时隐藏开关
      });
      audio.addEventListener('play', function () { setState(true); });
      audio.addEventListener('pause', function () { setState(false); });
      return audio;
    }

    function startPlayback() {
      var a = ensure();
      if (!a) return;
      var pr = a.play();
      if (pr && pr.then) {
        pr.then(function () { setState(true); }).catch(function () { setState(false); });
      } else {
        setState(true);
      }
    }

    // 浏览器拦截自动播放时：用户第一次触屏 / 按键 / 点击任意处时起播
    function armGestureStart() {
      if (gestureWanted) return;
      gestureWanted = true;
      var evs = ['pointerdown', 'touchstart', 'keydown', 'click'];
      function disarm() {
        evs.forEach(function (n) { document.removeEventListener(n, once, true); });
        gestureWanted = false;
      }
      function once(ev) {
        // 若这一下点的就是音乐按钮本身，交给按钮自己的 click 处理
        if (ev.target && ev.target.closest && ev.target.closest('#musicBtn')) { disarm(); return; }
        disarm();
        autoStartedAt = Date.now();
        startPlayback();
      }
      evs.forEach(function (n) { document.addEventListener(n, once, true); });
    }

    el.musicBtn.addEventListener('click', function () {
      var a = ensure();
      if (!a) return;
      if (Date.now() - autoStartedAt < 600) return;   // 这次点击只是唤起自动播放
      if (playing) {
        a.pause();
        setState(false);
        return;
      }
      startPlayback();
    });

    setState(false);

    // 默认打开：加载后立即尝试播放；被浏览器策略拦截则挂起首次交互起播
    (function attemptAutoplay() {
      var a = ensure();
      var pr = a.play();
      if (pr && pr.then) {
        pr.then(function () { setState(true); }).catch(function () {
          setState(false);
          armGestureStart();
        });
      } else {
        setState(true);
      }
    })();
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
    fire.flashes.length = 0;
    fire.rings.length = 0;
    fire.glows.length = 0;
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
        window.__FW_AGE = parseInt(q.get('age') || '0', 10) || 0;
        setTimeout(function () { fire.twoShells(); }, 260);
        if (!window.__FW_AGE) setTimeout(function () { fire.celebrate(); }, 900);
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
