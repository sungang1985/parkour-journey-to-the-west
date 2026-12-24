/* 大圣西行 —— 无尽跑酷
 * 全部画面用 Canvas 2D 程序绘制，无外部素材。
 * 坐标约定：逻辑画面高度至少 540；地面在 view.groundY；
 * 角色与障碍的“高度”一律指离地高度（向上为正）。
 */
(() => {
  'use strict';

  const $ = id => document.getElementById(id);
  const stage = $('stage');
  const canvas = $('game');
  let ctx = canvas.getContext('2d');   // 画图鉴小图时会临时换成别的画布
  const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const coarse = matchMedia('(hover: none) and (pointer: coarse)').matches;

  const PI = Math.PI, TAU = PI * 2;
  const lerp = (a, b, t) => a + (b - a) * t;
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const rand = (a = 1, b) => (b === undefined ? Math.random() * a : a + Math.random() * (b - a));
  const hash = n => { const s = Math.sin(n * 127.1 + 311.7) * 43758.5453; return s - Math.floor(s); };
  const ease = t => t * t * (3 - 2 * t);

  // ---------------------------------------------------------------- 手感参数
  const GRAVITY = 2600;
  const JUMP_V = 900;          // 起跳速度，顶点约 155
  const JUMP2_V = 780;         // 筋斗二段跳
  const JUMP_CUT = 320;        // 松手后保留的上升速度（短按跳得矮）
  const BUFFER = 0.13;         // 提前按键的容错时间
  const SPIN_TIME = 0.5;
  const SLIDE_MIN = 0.42;
  const SLIDE_MAX = 1.05;
  const SPEED_START = 380;
  const SPEED_GAIN = 540;      // 速度上限 = START + GAIN
  const SPEED_TAU = 90;        // 提速的时间常数（秒）
  const DENSITY_TAU = 75;      // 障碍加密的时间常数（秒）
  const LI = 12;               // 多少像素算一里
  const STAGE_LI = 1000;       // 每一难的里程
  const STAND_H = 76, SLIDE_H = 38;
  const FONT = '"Ma Shan Zheng","STKaiti","KaiTi","Kaiti SC",serif';
  const NUM_FONT = '"Noto Serif SC","Songti SC","SimSun",serif';
  const INK = '#1b1411';
  const SILK = '#efe0b9';
  const STORE_KEY = 'dasheng-xixing:best';

  // 声音在 audio.js；没加载到就静音运行
  const A = window.GameAudio || {
    unlock() {}, play() {}, startMusic() {}, stopMusic() {}, mood() {}, hold() {},
    toggle() { return false; }, setAll() {}, settings: { sfx: false, music: false },
  };

  // ---------------------------------------------------------------- 关卡与配色
  const hexRgb = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
  const PALETTES = {
    jade:   { skyTop: '#7fbcc0', skyBot: '#f2e6c0', sun: '#e8563f', far: '#7fb0ad', mid: '#3f867c', near: '#1f5a52', ground: '#16332f', edge: '#5fae8f' },
    dusk:   { skyTop: '#3b2a5c', skyBot: '#dcaab6', sun: '#f6e7c8', far: '#7d6396', mid: '#523e73', near: '#33264f', ground: '#1c1530', edge: '#8f6fb0' },
    sand:   { skyTop: '#d7935a', skyBot: '#f7e2b5', sun: '#fff3d6', far: '#c99a6b', mid: '#9a6540', near: '#623c28', ground: '#33211a', edge: '#c98f52' },
    fire:   { skyTop: '#4a0f1c', skyBot: '#f39a3d', sun: '#ffe08a', far: '#b5402c', mid: '#7c2220', near: '#4b1318', ground: '#22090d', edge: '#e2632e' },
    ice:    { skyTop: '#10244a', skyBot: '#9cc4d6', sun: '#f4f7fb', far: '#5d86ad', mid: '#345a86', near: '#1d3a62', ground: '#0e1d38', edge: '#7fb3d8' },
    gold:   { skyTop: '#e2a23a', skyBot: '#fff3cf', sun: '#ffffff', far: '#e3c078', mid: '#b48a3c', near: '#77592a', ground: '#3a2c14', edge: '#f0cf7a' },
  };
  for (const p of Object.values(PALETTES)) for (const k in p) p[k] = hexRgb(p[k]);
  const STAGES = [
    { name: '花果山', pal: 'jade' },
    { name: '黑风山', pal: 'dusk' },
    { name: '流沙河', pal: 'sand' },
    { name: '火焰山', pal: 'fire' },
    { name: '通天河', pal: 'ice' },
    { name: '灵山',   pal: 'gold' },
  ];
  const pal = {};
  for (const k in PALETTES.jade) pal[k] = PALETTES.jade[k].slice();
  const col = (c, a) => (a === undefined
    ? `rgb(${c[0] | 0},${c[1] | 0},${c[2] | 0})`
    : `rgba(${c[0] | 0},${c[1] | 0},${c[2] | 0},${a})`);
  const mixc = (a, b, t) => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
  const BLACK = [0, 0, 0], WHITE = [255, 255, 255];

  // 称号：悟空在原著里先后得到的名号，按得分授予
  const RANKS = [
    [0, '石猴'], [300, '美猴王'], [1000, '孙悟空'], [2500, '弼马温'],
    [6000, '齐天大圣'], [15000, '孙行者'], [40000, '斗战胜佛'],
  ];
  function rankIndex(score) {
    let i = 0;
    while (i + 1 < RANKS.length && score >= RANKS[i + 1][0]) i++;
    return i;
  }

  function cnNum(n) {
    const d = '零一二三四五六七八九';
    if (n < 10) return d[n];
    if (n < 20) return '十' + (n % 10 ? d[n % 10] : '');
    if (n < 100) return d[(n / 10) | 0] + '十' + (n % 10 ? d[n % 10] : '');
    return String(n);
  }

  // ---------------------------------------------------------------- 状态
  const view = { w: 960, h: 540, scale: 1, groundY: 432, px: 200 };

  const S = {
    mode: 'title',       // title | run | dead | over
    paused: false,
    time: 0,             // 动画时钟
    t: 0,                // 本局已跑时间
    scroll: 0,           // 世界卷动（不清零，背景连续）
    run: 0,              // 本局路程（像素）
    speed: 300,
    bonus: 0,            // 连击与过障得分
    score: 0,
    combo: 0,
    comboT: 0,
    comboWin: 1,
    maxCombo: 0,
    best: 0,
    stage: 0,
    nextX: 0,            // 下一组障碍的世界坐标
    freeze: 0,           // 撞击顿帧
    shake: 0,
    flash: 0,
    deadT: 0,
    overT: 0,
    slideHints: 2,       // 头几个需要滑铲的障碍带提示
    jumpHints: 0,        // 没有最高分的新玩家，头两个障碍提示怎么跳
    newRecord: false,
    bestAtStart: 0,
    recordCalled: false, // 本局已经喊过“破纪录”
    resume: 0,           // 继续游戏前的倒数
    rank: 0,             // 本局已达到的称号
  };

  const P = {
    y: 0, vy: 0, onGround: true, jumps: 0,
    buffer: 0,
    sliding: false, slideT: 0, slideLock: false,
    spinning: false, spinT: 0, spin: 0,
    sy: 1, syv: 0,               // 挤压拉伸弹簧
    runPhase: 0,
    airK: 0, slideK: 0, tuckK: 0, lag: 0,
    dead: false, dx: 0, vx: 0, rot: 0, vrot: 0, restK: 0,
    dustT: 0,
  };

  const input = { jump: false, down: false };
  let obstacles = [];
  let peaches = [];
  let particles = [];
  let texts = [];

  // ---------------------------------------------------------------- 存档
  function loadBest() {
    try { return Math.max(0, parseInt(localStorage.getItem(STORE_KEY), 10) || 0); } catch (e) { return 0; }
  }
  function saveBest(v) {
    try { localStorage.setItem(STORE_KEY, String(v)); } catch (e) { /* 存不了就只在本次会话里记着 */ }
  }

  // ---------------------------------------------------------------- 画布尺寸
  function resize() {
    const cw = stage.clientWidth, ch = stage.clientHeight;
    if (!cw || !ch) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(cw * dpr);
    canvas.height = Math.round(ch * dpr);
    const s = Math.min(ch / 540, cw / 700);
    view.scale = s * dpr;
    view.w = cw / s;
    view.h = ch / s;
    view.groundY = Math.round(view.h - Math.max(104, view.h * 0.2));
    view.px = Math.max(140, view.w * 0.2);
    fitScrolls();
  }

  // 兜底：窗口再小，挂轴也要整张留在画面里，并且不压右上角的按钮。
  // 样式已经照顾了常见尺寸，这里只在仍然放不下时把整张挂轴等比缩小。
  function fitScrolls() {
    const box = stage.getBoundingClientRect();
    const keep = document.querySelector('.controls').getBoundingClientRect();
    for (const el of document.querySelectorAll('.scroll')) {
      el.style.scale = '';
      if (!el.getClientRects().length) continue;
      el.style.setProperty('--half', el.offsetHeight / 2 + 'px');
      for (let k = 1; k > 0.5; k -= 0.03) {
        if (k < 1) el.style.scale = k.toFixed(2);
        const r = el.getBoundingClientRect();
        const inside = r.top >= box.top + 6 && r.bottom <= box.bottom - 6 && r.left >= box.left + 12 && r.right <= box.right - 12;
        const clear = r.right <= keep.left - 6 || r.top >= keep.bottom + 6;
        if (inside && clear) break;
      }
    }
  }

  // ---------------------------------------------------------------- 粒子与飘字
  function puff(x, h, n, opt = {}) {
    for (let i = 0; i < n; i++) {
      particles.push({
        type: opt.type || 'dust',
        x: x + rand(-8, 8), y: view.groundY - h + rand(-3, 3),
        vx: rand(opt.vx0 === undefined ? -90 : opt.vx0, opt.vx1 === undefined ? 40 : opt.vx1),
        vy: rand(opt.vy0 === undefined ? -90 : opt.vy0, opt.vy1 === undefined ? -10 : opt.vy1),
        g: opt.g || 0,
        size: rand(opt.s0 || 4, opt.s1 || 9),
        life: 0, max: rand(opt.l0 || 0.3, opt.l1 || 0.6),
        follow: opt.follow === undefined ? 1 : opt.follow,
        color: opt.color,
        rot: rand(TAU), vrot: rand(-8, 8),
      });
    }
  }

  function floatText(text, x, y, size = 26, color = SILK, num = false) {
    texts.push({ text, x, y, size, color, num, life: 0, max: 0.9 });
  }

  // ---------------------------------------------------------------- 计分与连击
  const multiplier = () => Math.min(8, 1 + Math.floor(S.combo / 10));
  const comboWindow = () => Math.max(1.2, 2.6 - 0.02 * S.combo);

  const MILESTONES = { 5: '好！', 10: '妙！', 20: '大圣神威！', 30: '所向披靡！' };

  function addCombo(points, x, y) {
    const before = multiplier();
    if (S.combo === 0) ui.combo.classList.remove('lost');   // 断连的灰色动画别盖住新的连击
    S.combo++;
    S.maxCombo = Math.max(S.maxCombo, S.combo);
    S.comboWin = comboWindow();
    S.comboT = S.comboWin;
    const mult = multiplier();
    const gain = points * mult;
    S.bonus += gain;
    floatText('+' + gain, x, y, 21, '#ffe9a8', true);
    // 蟠桃的音调随连击走高；过障是一声梆子
    if (points === 10) A.play('peach', { rate: 1 + Math.min(S.combo, 40) * 0.012 });
    else A.play('tap', { rate: 0.9 + mult * 0.05 });
    const word = MILESTONES[S.combo] || (S.combo > 30 && S.combo % 10 === 0 ? '万夫莫当！' : '');
    if (word) {
      floatText(word, view.px + 190, view.groundY - 230, 46, '#ffd75e');
      A.play('cheer');
    }
    popCombo(mult > before);
  }

  // ---------------------------------------------------------------- 程序生成
  const WIDTH = { rock: 46, demon: 40, fire: 104, bat: 46, gate: 56 };

  function makeObstacle(type, wx) {
    const o = { type, wx, w: WIDTH[type], seed: rand(100), passed: false, hint: false };
    if (type === 'rock') o.h = rand(34, 42);
    if (type === 'bat' || type === 'gate') {
      if (S.slideHints > 0) { o.hint = 'slide'; S.slideHints--; }
    } else if (S.jumpHints > 0) { o.hint = 'jump'; S.jumpHints--; }
    obstacles.push(o);
    return o;
  }

  function pick(options) {
    let total = 0;
    for (const o of options) total += o[1];
    let r = Math.random() * total;
    for (const o of options) { r -= o[1]; if (r <= 0) return o[0]; }
    return options[0][0];
  }

  // 返回这一组障碍占用的宽度
  function spawnPattern(x, d) {
    const t = S.t, v = S.speed;
    const options = [['rock', 5]];
    if (t > 4) options.push(['demon', 4]);
    if (t > 9) options.push(['bat', 4]);
    if (t > 17) options.push(['fire', 3]);
    if (t > 24) options.push(['gate', 3]);
    if (t > 30) options.push(['rock2', 1.5 + 3 * d], ['demon2', 1 + 2 * d]);
    if (t > 42) options.push(['jumpSlide', 1 + 3 * d], ['slideJump', 1 + 3 * d], ['bats', 1 + 2 * d]);
    const kind = pick(options);
    let width, arcAt = null;
    switch (kind) {
      case 'rock2':
        makeObstacle('rock', x); makeObstacle('rock', x + 50);
        width = 96; arcAt = x + 48; break;
      case 'demon2':
        makeObstacle('demon', x); makeObstacle('demon', x + 46);
        width = 86; arcAt = x + 43; break;
      case 'jumpSlide':
        makeObstacle('rock', x); makeObstacle('bat', x + 46 + v * 0.58);
        width = 92 + v * 0.58; break;
      case 'slideJump':
        makeObstacle('gate', x); makeObstacle('rock', x + 56 + v * 0.52);
        width = 102 + v * 0.52; break;
      case 'bats':
        makeObstacle('bat', x); makeObstacle('bat', x + 46 + v * 0.3);
        width = 92 + v * 0.3; break;
      default:
        makeObstacle(kind, x);
        width = WIDTH[kind];
        if (kind !== 'bat' && kind !== 'gate') arcAt = x + width / 2;
    }
    // 跳跃弧线上的蟠桃
    if (arcAt !== null && Math.random() < 0.55) {
      for (let k = -1; k <= 1; k++) {
        peaches.push({ wx: arcAt + k * v * 0.16, h: k === 0 ? 172 : 142, seed: rand(10) });
      }
    }
    return width;
  }

  function spawnAhead() {
    const horizon = S.scroll + view.w + 260;
    while (S.nextX < horizon) {
      const d = 1 - Math.exp(-S.t / DENSITY_TAU);
      const width = spawnPattern(S.nextX, d);
      const gapT = lerp(1.25, 0.56, d) + Math.random() * lerp(0.75, 0.34, d);
      const gap = S.speed * gapT;
      const gapStart = S.nextX + width;
      // 空档里的蟠桃：贴地一排，或要翻筋斗才够得着的高处一颗
      if (gap > 330 && Math.random() < 0.6) {
        if (gapT > 1.05 && Math.random() < 0.3) {
          peaches.push({ wx: gapStart + gap * 0.42, h: 268, seed: rand(10) });
        } else {
          const step = Math.max(42, S.speed * 0.09);
          for (let k = -1; k <= 1; k++) peaches.push({ wx: gapStart + gap * 0.5 + k * step, h: 36, seed: rand(10) });
        }
      }
      S.nextX = gapStart + gap;
    }
  }

  // 障碍的碰撞盒：l/r 是屏幕横坐标，b/t 是离地高度
  function obstacleBox(o) {
    const x = o.wx - S.scroll;
    switch (o.type) {
      case 'rock':  return { l: x + 5, r: x + o.w - 5, b: 0, t: o.h - 4 };
      case 'demon': return { l: x + 6, r: x + o.w - 6, b: 0, t: 64 };
      case 'fire':  return { l: x + 9, r: x + o.w - 9, b: 0, t: 26 };
      case 'bat': { const by = batHeight(o); return { l: x + 7, r: x + o.w - 7, b: by + 3, t: by + 26 }; }
      default:      return { l: x + 4, r: x + o.w - 4, b: 54, t: 340 };
    }
  }
  const batHeight = o => 52 + Math.sin(S.time * 3 + o.seed) * 4;

  function playerBox() {
    const x = view.px;
    if (P.sliding) return { l: x - 28, r: x + 24, b: P.y, t: P.y + SLIDE_H };
    if (!P.onGround) return { l: x - 12, r: x + 12, b: P.y + 4, t: P.y + STAND_H - 4 };
    return { l: x - 12, r: x + 12, b: P.y, t: P.y + STAND_H };
  }

  // 头顶有东西时不让自动起身，免得滑到一半站起来撞上
  function blockedAbove() {
    for (const o of obstacles) {
      if (o.type !== 'bat' && o.type !== 'gate') continue;
      const x = o.wx - S.scroll;
      if (x < view.px + 34 && x + o.w > view.px - 38) return true;
    }
    return false;
  }

  // ---------------------------------------------------------------- 主角更新
  function startJump() {
    P.vy = JUMP_V; P.onGround = false; P.jumps = 1;
    P.sliding = false; P.syv += 5.5;
    puff(view.px - 6, 2, 5, { vy0: -60, vy1: -5 });
    A.play('jump', { rate: rand(0.95, 1.07) });
  }

  function startSpin() {
    P.vy = JUMP2_V; P.jumps = 2;
    P.spinning = true; P.spinT = 0; P.syv += 3;
    A.play('spin', { rate: rand(0.97, 1.05) });
    // 筋斗云
    puff(view.px, P.y - 4, 9, { type: 'cloud', vx0: -120, vx1: 60, vy0: -20, vy1: 60, s0: 9, s1: 17, l0: 0.35, l1: 0.6, follow: 0.5 });
  }

  function land(impact) {
    P.y = 0; P.vy = 0; P.onGround = true; P.jumps = 0;
    P.spinning = false; P.spin = 0;
    P.syv -= clamp(impact / 150, 2.5, 8);
    puff(view.px, 2, 7, { vx0: -130, vx1: 90, vy0: -70, vy1: -8 });
    A.play('land', { gain: clamp(impact / 900, 0.4, 1.2), rate: rand(0.94, 1.06) });
    if (input.down && !P.slideLock) beginSlide();
  }

  function beginSlide() {
    P.sliding = true; P.slideT = 0;
    puff(view.px + 10, 2, 4, { vx0: -40, vx1: 60, vy0: -50, vy1: -5 });
    A.play('slide', { rate: rand(0.95, 1.08) });
  }

  function updatePlayer(dt) {
    if (P.buffer > 0) {
      P.buffer -= dt;
      if (P.onGround) {
        if (!(P.sliding && blockedAbove())) { startJump(); P.buffer = 0; }
      } else if (P.jumps < 2) { startSpin(); P.buffer = 0; }
    }

    if (!P.onGround) {
      const g = GRAVITY * (input.down ? 2.2 : 1);
      P.vy -= g * dt;
      P.y += P.vy * dt;
      if (P.spinning) {
        P.spinT += dt;
        P.spin = TAU * ease(clamp(P.spinT / SPIN_TIME, 0, 1));
        if (P.spinT >= SPIN_TIME) { P.spinning = false; P.spin = 0; }
      }
      if (P.y <= 0) land(-P.vy);
    } else {
      if (input.down && !P.sliding && !P.slideLock) beginSlide();
      if (P.sliding) {
        P.slideT += dt;
        const wantUp = (P.slideT >= SLIDE_MIN && !input.down) || P.slideT >= SLIDE_MAX;
        if (wantUp && !blockedAbove()) {
          P.sliding = false;
          if (input.down) P.slideLock = true;   // 按住不放也得重新按一次
        }
        P.dustT -= dt;
        if (P.dustT <= 0) {
          P.dustT = 0.035;
          puff(view.px - 22, 2, 1, { vx0: -60, vx1: -10, vy0: -60, vy1: -10, s0: 3, s1: 7 });
        }
      } else {
        P.dustT -= dt;
        if (P.dustT <= 0) {
          P.dustT = 0.16;
          puff(view.px - 10, 1, 1, { vx0: -40, vx1: -5, vy0: -40, vy1: -8, s0: 2, s1: 5, l0: 0.2, l1: 0.35 });
        }
      }
    }
    if (!input.down) P.slideLock = false;
  }

  function updatePlayerAnim(dt) {
    P.syv += (1 - P.sy) * 520 * dt - P.syv * 26 * dt;
    P.sy = clamp(P.sy + P.syv * dt, 0.6, 1.35);
    P.runPhase += S.speed * dt / 30;
    const k = r => 1 - Math.exp(-r * dt);
    P.airK = lerp(P.airK, P.onGround ? 0 : 1, k(16));
    P.slideK = lerp(P.slideK, P.sliding ? 1 : 0, k(20));
    P.tuckK = lerp(P.tuckK, P.spinning ? 1 : 0, k(22));
    P.lag = lerp(P.lag, clamp(P.vy / 900, -1, 1), k(9));
  }

  function updateDead(dt) {
    P.vy -= GRAVITY * dt;
    P.y += P.vy * dt;
    P.dx += P.vx * dt;
    P.rot += P.vrot * dt;
    if (P.y <= 0) {
      P.y = 0;
      if (P.vy < -260) {
        P.vy = -P.vy * 0.36; P.vrot *= 0.45; P.vx *= 0.55;
        puff(view.px + P.dx, 2, 8, { vx0: -120, vx1: 120, vy0: -80, vy1: -10 });
      } else {
        P.vy = 0; P.vrot = 0;
        P.vx *= Math.exp(-8 * dt);
        const target = Math.round((P.rot + PI / 2) / TAU) * TAU - PI / 2;   // 仰面躺倒
        P.rot = lerp(P.rot, target, 1 - Math.exp(-12 * dt));
        P.restK = lerp(P.restK, 1, 1 - Math.exp(-10 * dt));
      }
    }
  }

  // ---------------------------------------------------------------- 一局的开始与结束
  function startRun(force) {
    if (force !== true && S.mode !== 'title' && S.mode !== 'over') return;
    S.mode = 'run'; S.paused = false; S.resume = 0;
    S.bestAtStart = S.best; S.recordCalled = false; S.rank = 0;
    S.t = 0; S.run = 0; S.bonus = 0; S.score = 0;
    S.combo = 0; S.comboT = 0; S.maxCombo = 0;
    S.stage = 0; S.speed = SPEED_START;
    S.freeze = 0; S.shake = 0; S.flash = 0; S.deadT = 0; S.overT = 0;
    S.newRecord = false;
    S.nextX = S.scroll + view.w + 320;
    obstacles = []; peaches = []; particles = []; texts = [];
    Object.assign(P, {
      y: 0, vy: 0, onGround: true, jumps: 0, buffer: 0,
      sliding: false, slideT: 0, slideLock: false,
      spinning: false, spinT: 0, spin: 0, sy: 1, syv: 0,
      dead: false, dx: 0, vx: 0, rot: 0, vrot: 0, restK: 0,
    });
    input.jump = false; input.down = false;
    ui.title.hidden = true; ui.over.hidden = true; ui.paused.hidden = true;
    ui.paused.classList.remove('counting');
    ui.hud.hidden = false;
    ui.pauseBtn.hidden = false;
    ui.hudBest.classList.remove('beaten');
    ui.combo.classList.remove('lost');
    ui.touchHints.hidden = !coarse;
    A.unlock(); A.hold(false); A.mood(true); A.startMusic();
    A.play('drum');
    document.activeElement && document.activeElement.blur && document.activeElement.blur();
    showBanner();
    syncHud(true);
  }

  function die(o) {
    S.mode = 'dead'; S.deadT = 0;
    S.freeze = reduceMotion ? 0 : 0.09;
    S.shake = reduceMotion ? 0 : 16;
    S.flash = reduceMotion ? 0 : 1;
    S.combo = 0; S.comboT = 0;
    P.dead = true; P.sliding = false; P.spinning = false; P.spin = 0;
    P.vx = -S.speed * 0.3; P.vy = Math.max(520, P.vy * 0.3 + 520);
    P.onGround = false; P.rot = 0; P.vrot = -10; P.syv = -6;
    const hx = view.px + 14, hh = P.y + 40;
    // 撞击：墨点、星火，金箍棒脱手
    puff(hx, hh, 14, { type: 'ink', vx0: -260, vx1: 200, vy0: -420, vy1: 60, g: 1500, s0: 3, s1: 8, l0: 0.5, l1: 0.9, follow: 0.4 });
    puff(hx, hh, 10, { type: 'star', vx0: -220, vx1: 260, vy0: -380, vy1: -40, g: 900, s0: 6, s1: 12, l0: 0.4, l1: 0.8, follow: 0.4, color: '#ffd75e' });
    particles.push({ type: 'staff', x: view.px, y: view.groundY - P.y - 50, vx: 120, vy: -640, g: GRAVITY * 0.8, size: 1, life: 0, max: 6, follow: 1, rot: -0.5, vrot: 13 });
    particles.push({ type: 'burst', x: hx, y: view.groundY - hh, vx: 0, vy: 0, g: 0, size: 1, life: 0, max: 0.28, follow: 1, rot: rand(TAU), vrot: 0 });
    S.score = S.bonus + Math.floor(S.run / LI);
    if (S.score > S.best) { S.best = S.score; S.newRecord = true; saveBest(S.best); }
    ui.touchHints.hidden = true;
    ui.pauseBtn.hidden = true;
    A.play('hit');
    A.mood(false);
  }

  function showOver() {
    S.mode = 'over'; S.overT = 0;
    delete shown.overScore;
    ui.overScore.textContent = reduceMotion ? S.score : 0;
    ui.overBest.textContent = S.best;
    ui.overLi.textContent = Math.floor(S.run / LI);
    ui.overCombo.textContent = S.maxCombo;
    ui.overStage.textContent = STAGES[S.stage % STAGES.length].name;
    ui.newRecord.hidden = !S.newRecord;
    const num = document.createElement('b');
    if (!S.newRecord) {
      num.textContent = S.best - S.score;
      ui.overGap.replaceChildren('距最高分还差 ', num, ' 分');
    } else if (S.bestAtStart > 0) {
      num.textContent = S.score - S.bestAtStart;
      ui.overGap.replaceChildren('比旧纪录多出 ', num, ' 分');
    } else ui.overGap.replaceChildren('第一次留下纪录');
    const r = rankIndex(S.score);
    ui.overRank.textContent = RANKS[r][1];
    ui.rankBar.style.transform = 'scaleX(0)';
    if (r + 1 < RANKS.length) {
      const from = RANKS[r][0], to = RANKS[r + 1][0];
      const need = document.createElement('b');
      need.textContent = to - S.score;
      ui.rankNext.replaceChildren('再得 ', need, ` 分，晋封「${RANKS[r + 1][1]}」`);
      const fill = ((S.score - from) / (to - from)).toFixed(3);
      requestAnimationFrame(() => requestAnimationFrame(() => { ui.rankBar.style.transform = `scaleX(${fill})`; }));
    } else {
      ui.rankNext.replaceChildren('已是最高称号');
      requestAnimationFrame(() => requestAnimationFrame(() => { ui.rankBar.style.transform = 'scaleX(1)'; }));
    }
    syncTitleRecord();
    ui.over.hidden = false;
    fitScrolls();
    ui.hud.hidden = true;
    A.play('gong');
  }

  function setPaused(on) {
    if (S.mode !== 'run') on = false;
    S.paused = on; S.resume = 0;
    ui.paused.hidden = !on;
    fitScrolls();
    ui.paused.classList.remove('counting');
    ui.pausedCount.textContent = '';
    if (on) { input.jump = false; input.down = false; releasePads(); }
    A.hold(on || document.hidden);
  }

  // 继续之前倒数三下，给手一点准备时间
  function requestResume() {
    if (!S.paused || S.resume > 0) return;
    S.resume = 1.5;
    ui.paused.classList.add('counting');
    ui.pausedCount.textContent = '三';
  }

  // ---------------------------------------------------------------- 每帧更新
  function update(dt) {
    S.time += dt;
    stepPalette(dt);

    if (S.mode === 'title') {
      S.speed = 300;
      S.scroll += S.speed * dt;
      updatePlayerAnim(dt);
      updateParticles(dt);
      return;
    }

    if (S.mode === 'run') {
      S.t += dt;
      S.speed = SPEED_START + SPEED_GAIN * (1 - Math.exp(-S.t / SPEED_TAU));
      const dd = S.speed * dt;
      S.scroll += dd; S.run += dd;

      const li = S.run / LI;
      const st = Math.floor(li / STAGE_LI);
      if (st !== S.stage) { S.stage = st; showBanner(); A.play('drum'); }

      updatePlayer(dt);
      updatePlayerAnim(dt);
      spawnAhead();

      const pb = playerBox();
      for (const o of obstacles) {
        if (o.type === 'bat') o.wx -= 70 * dt;
        const b = obstacleBox(o);
        if (pb.r > b.l && pb.l < b.r && pb.t > b.b && pb.b < b.t) { die(o); break; }
        if (!o.passed && b.r < pb.l) {
          o.passed = true;
          addCombo(30, (b.l + b.r) / 2, view.groundY - Math.min(b.t, 200) - 26);
        }
      }
      if (S.mode === 'run') {
        for (const p of peaches) {
          if (p.got) continue;
          const x = p.wx - S.scroll;
          if (x > pb.l - 18 && x < pb.r + 18 && p.h > pb.b - 16 && p.h < pb.t + 16) {
            p.got = true;
            addCombo(10, x + 46, view.groundY - p.h - 10);   // 数字冒在身前，不挡住悟空
            puff(x, p.h, 7, { type: 'star', vx0: -120, vx1: 160, vy0: -200, vy1: 80, g: 300, s0: 4, s1: 8, l0: 0.3, l1: 0.55, follow: 0.6, color: '#ffc9d2' });
          }
        }
        if (S.combo > 0) {
          S.comboT -= dt;
          if (S.comboT <= 0) { if (S.combo >= 5) comboLost(); S.combo = 0; }
        }
        S.score = S.bonus + Math.floor(li);
        if (S.rank + 1 < RANKS.length && S.score >= RANKS[S.rank + 1][0]) {
          S.rank = rankIndex(S.score);
          showBanner('晋封', RANKS[S.rank][1]);
          A.play('cheer');
        }
        if (!S.recordCalled && S.bestAtStart > 0 && S.score > S.bestAtStart) {
          S.recordCalled = true;
          floatText('破纪录！', view.px + 190, view.groundY - 300, 44, '#ffd75e');
          A.play('cheer');
          ui.hudBest.classList.add('beaten');
        }
      }
      obstacles = obstacles.filter(o => o.wx - S.scroll + o.w > -140);
      peaches = peaches.filter(p => !p.got && p.wx - S.scroll > -60);
    } else {
      // dead / over：世界缓缓停下
      S.speed *= Math.exp(-4.5 * dt);
      S.scroll += S.speed * dt;
      updateDead(dt);
      updatePlayerAnim(dt);
      S.deadT += dt;
      if (S.mode === 'dead' && S.deadT > 1.0) showOver();
      if (S.mode === 'over') S.overT += dt;
    }

    S.shake *= Math.exp(-9 * dt);
    S.flash *= Math.exp(-11 * dt);
    updateParticles(dt);
  }

  function updateParticles(dt) {
    const shift = S.speed * dt;
    for (const p of particles) {
      p.life += dt;
      p.vy += p.g * dt;
      p.x += p.vx * dt - shift * p.follow;
      p.y += p.vy * dt;
      p.rot += p.vrot * dt;
      if (p.type === 'staff') {
        if (p.rest) p.rot = lerp(p.rot, Math.round(p.rot / PI) * PI, 1 - Math.exp(-14 * dt));
        else if (p.y > view.groundY - 5) {
          p.y = view.groundY - 5;
          if (p.vy > 200) { p.vy *= -0.4; p.vrot *= 0.5; p.vx *= 0.6; }
          else { p.vy = 0; p.g = 0; p.vx = 0; p.vrot = 0; p.rest = true; }
        }
      }
    }
    particles = particles.filter(p => p.life < p.max && p.x > -200);
    for (const t of texts) { t.life += dt; t.y -= 46 * dt; t.x -= shift * 0.5; }
    texts = texts.filter(t => t.life < t.max);
  }

  function stepPalette(dt, snap) {
    const target = PALETTES[STAGES[S.stage % STAGES.length].pal];
    const k = snap ? 1 : 1 - Math.exp(-dt * 1.3);
    for (const key in pal) for (let i = 0; i < 3; i++) pal[key][i] += (target[key][i] - pal[key][i]) * k;
  }

  // ================================================================ 绘制
  function ridge(x, seed) {
    const a = Math.sin(x * 0.0031 + seed) * 0.5 + Math.sin(x * 0.0073 + seed * 2.3) * 0.3 + Math.sin(x * 0.017 + seed * 4.1) * 0.12;
    const spire = Math.pow(Math.abs(Math.sin(x * 0.0046 + seed * 1.7)), 3);
    return 0.42 + 0.36 * a + 0.5 * spire;
  }

  const LAYERS = [
    { par: 0.05, seed: 1.3, amp: 250, base: 70, key: 'far' },
    { par: 0.12, seed: 4.1, amp: 185, base: 34, key: 'mid' },
    { par: 0.26, seed: 7.7, amp: 120, base: 8, key: 'near' },
  ];

  function drawBackdrop() {
    const gy = view.groundY, w = view.w;
    const sky = ctx.createLinearGradient(0, 0, 0, gy);
    sky.addColorStop(0, col(pal.skyTop));
    sky.addColorStop(1, col(pal.skyBot));
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, w, gy + 2);

    // 日轮
    const sx = w * 0.74, sy = gy - 300 * clamp(view.h / 540, 1, 1.5);
    const halo = ctx.createRadialGradient(sx, sy, 20, sx, sy, 150);
    halo.addColorStop(0, col(pal.sun, 0.35));
    halo.addColorStop(1, col(pal.sun, 0));
    ctx.fillStyle = halo;
    ctx.fillRect(sx - 150, sy - 150, 300, 300);
    ctx.fillStyle = col(pal.sun);
    ctx.beginPath(); ctx.arc(sx, sy, 44, 0, TAU); ctx.fill();

    const k = clamp(view.h / 540, 1, 1.5);
    drawClouds(0.03, gy - 330 * k, 0.55, 7);

    for (const L of LAYERS) {
      const off = S.scroll * L.par;
      ctx.beginPath();
      ctx.moveTo(-4, gy + 2);
      for (let x = -4; x <= w + 8; x += 6) {
        ctx.lineTo(x, gy - (L.base + L.amp * ridge(x + off, L.seed)) * k);
      }
      ctx.lineTo(w + 8, gy + 2);
      ctx.closePath();
      const top = gy - (L.base + L.amp) * k;
      const g = ctx.createLinearGradient(0, top, 0, gy);
      g.addColorStop(0, col(pal[L.key]));
      g.addColorStop(0.55, col(pal[L.key]));
      g.addColorStop(1, col(mixc(pal[L.key], pal.skyBot, 0.62)));   // 山脚化入云气
      ctx.fillStyle = g;
      ctx.fill();
      if (L.key === 'mid') drawClouds(0.08, gy - 150, 0.5, 5);
    }
    // 贴地的一层雾，让前景的人和妖障读得清
    const mist = ctx.createLinearGradient(0, gy - 120, 0, gy);
    mist.addColorStop(0, col(pal.skyBot, 0));
    mist.addColorStop(1, col(pal.skyBot, 0.5));
    ctx.fillStyle = mist;
    ctx.fillRect(0, gy - 120, w, 122);
  }

  function drawClouds(par, baseY, alpha, n) {
    const span = view.w + 400;
    const c = mixc(pal.skyBot, WHITE, 0.55);
    for (let i = 0; i < n; i++) {
      const h1 = hash(i * 3.1 + par * 100), h2 = hash(i * 7.7 + par * 50);
      const x = ((i * span / n + h1 * 200 - S.scroll * par - S.time * 6) % span + span) % span - 200;
      const y = baseY + h2 * 120, s = 0.7 + h1 * 0.7;
      ctx.fillStyle = col(c, alpha);
      ctx.beginPath();
      ctx.ellipse(x, y, 70 * s, 11 * s, 0, 0, TAU);
      ctx.ellipse(x - 26 * s, y - 9 * s, 24 * s, 14 * s, 0, 0, TAU);
      ctx.ellipse(x + 12 * s, y - 14 * s, 30 * s, 18 * s, 0, 0, TAU);
      ctx.ellipse(x + 44 * s, y - 6 * s, 20 * s, 11 * s, 0, 0, TAU);
      ctx.fill();
      // 祥云的卷纹
      ctx.strokeStyle = col(mixc(c, pal.mid, 0.25), alpha * 0.8);
      ctx.lineWidth = 2 * s;
      ctx.beginPath();
      ctx.arc(x + 12 * s, y - 12 * s, 9 * s, PI * 0.2, PI * 1.7);
      ctx.stroke();
    }
  }

  function drawGround() {
    const gy = view.groundY, w = view.w;
    const g = ctx.createLinearGradient(0, gy, 0, view.h);
    g.addColorStop(0, col(pal.ground));
    g.addColorStop(1, col(mixc(pal.ground, BLACK, 0.5)));
    ctx.fillStyle = g;
    ctx.fillRect(0, gy, w, view.h - gy);
    ctx.fillStyle = col(pal.edge);
    ctx.fillRect(0, gy, w, 4);
    ctx.fillStyle = col(mixc(pal.edge, pal.ground, 0.55));
    ctx.fillRect(0, gy + 4, w, 4);

    const cell = 64, first = Math.floor(S.scroll / cell) - 1;
    ctx.lineCap = 'round';
    for (let i = first; i * cell - S.scroll < w + cell; i++) {
      const x = i * cell - S.scroll, h1 = hash(i), h2 = hash(i + 0.37);
      if (h1 > 0.4) {            // 草丛
        const tx = x + h2 * cell;
        ctx.strokeStyle = col(pal.edge);
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(tx, gy + 1); ctx.lineTo(tx - 5, gy - 7 - h1 * 4);
        ctx.moveTo(tx, gy + 1); ctx.lineTo(tx + 1, gy - 10 - h2 * 4);
        ctx.moveTo(tx, gy + 1); ctx.lineTo(tx + 6, gy - 6 - h1 * 3);
        ctx.stroke();
      }
      ctx.fillStyle = col(mixc(pal.ground, pal.edge, 0.22));   // 土层的短笔
      ctx.fillRect(x + h1 * cell, gy + 22 + h2 * 46, 12 + h1 * 26, 2.5);
      ctx.fillRect(x + h2 * cell, gy + 16 + h1 * 70, 6 + h2 * 12, 2);
    }
  }

  function drawSpeedLines() {
    const a = clamp((S.speed - 520) / 380, 0, 1) * 0.2;
    if (a <= 0.01 || reduceMotion || S.mode !== 'run') return;
    ctx.strokeStyle = `rgba(255,255,255,${a})`;
    ctx.lineWidth = 2;
    const span = view.w + 360;
    ctx.beginPath();
    for (let i = 0; i < 7; i++) {
      const x = ((i * 397 - S.scroll * 1.9) % span + span) % span - 180;
      const y = view.groundY - 30 - hash(i * 5.3) * 300;
      ctx.moveTo(x, y); ctx.lineTo(x + 90 + hash(i) * 110, y);
    }
    ctx.stroke();
  }

  // ---------------------------------------------------------------- 障碍与蟠桃
  function drawObstacle(o) {
    const x = o.wx - S.scroll;
    if (x > view.w + 80) return;
    ctx.save();
    ctx.translate(x, view.groundY);
    ctx.lineJoin = 'round'; ctx.lineCap = 'round';
    if (o.type === 'rock') drawRock(o);
    else if (o.type === 'demon') drawDemon(o);
    else if (o.type === 'fire') drawFire(o);
    else if (o.type === 'bat') drawBat(o);
    else drawGate(o);
    ctx.restore();
    if (o.hint && x > view.px + 40 && S.mode === 'run') {
      const bob = Math.sin(S.time * 9) * 3;
      const text = o.hint === 'jump' ? (coarse ? '点按 跳跃' : '按 空格 跳跃') : (coarse ? '按住左侧 滑铲' : '按 ↓ 滑铲');
      tag(text, clamp(x - 34, 120, view.w - 110), view.groundY - (o.hint === 'jump' ? 124 : 104) + bob);
    }
  }

  function drawRock(o) {
    const h = o.h, s = h / 38;
    const stone = mixc(pal.ground, [70, 74, 84], 0.45);
    ctx.fillStyle = col(stone);
    ctx.strokeStyle = INK; ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(0, 0); ctx.lineTo(3, -18 * s); ctx.lineTo(13, -33 * s); ctx.lineTo(27, -38 * s);
    ctx.lineTo(39, -27 * s); ctx.lineTo(46, -9 * s); ctx.lineTo(46, 0);
    ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.fillStyle = col(mixc(stone, WHITE, 0.3));
    ctx.beginPath();
    ctx.moveTo(13, -33 * s); ctx.lineTo(27, -38 * s); ctx.lineTo(39, -27 * s); ctx.lineTo(24, -21 * s);
    ctx.closePath(); ctx.fill();
    ctx.strokeStyle = 'rgba(27,20,17,.55)'; ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.moveTo(24, -21 * s); ctx.lineTo(20, -4); ctx.moveTo(24, -21 * s); ctx.lineTo(3, -18 * s); ctx.stroke();
    ctx.fillStyle = col(pal.edge);     // 青苔
    ctx.beginPath(); ctx.ellipse(9, -1, 9, 3, 0, PI, TAU); ctx.fill();
  }

  function drawDemon(o) {
    const bob = Math.sin(S.time * 6 + o.seed) * 1.6;
    ctx.translate(0, bob);
    // 钢叉
    ctx.strokeStyle = INK; ctx.lineWidth = 4.5;
    ctx.beginPath(); ctx.moveTo(5, -4); ctx.lineTo(5, -52); ctx.stroke();
    ctx.strokeStyle = '#9a8a7a'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(5, -4); ctx.lineTo(5, -52); ctx.stroke();
    ctx.strokeStyle = INK; ctx.lineWidth = 4.5;
    ctx.beginPath(); ctx.moveTo(0, -66); ctx.lineTo(0, -54); ctx.lineTo(10, -54); ctx.lineTo(10, -66); ctx.moveTo(5, -54); ctx.lineTo(5, -68); ctx.stroke();
    ctx.strokeStyle = '#d8d2c4'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(0, -66); ctx.lineTo(0, -54); ctx.lineTo(10, -54); ctx.lineTo(10, -66); ctx.moveTo(5, -54); ctx.lineTo(5, -68); ctx.stroke();
    // 腿
    ctx.strokeStyle = INK; ctx.lineWidth = 7;
    ctx.beginPath(); ctx.moveTo(16, -12); ctx.lineTo(14, -2 - bob); ctx.moveTo(27, -12); ctx.lineTo(29, -2 - bob); ctx.stroke();
    // 身子
    ctx.fillStyle = '#2f2748'; ctx.strokeStyle = INK; ctx.lineWidth = 2.5;
    ctx.beginPath(); ctx.ellipse(22, -24, 13, 15, 0, 0, TAU); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#c3352b';
    ctx.beginPath(); ctx.ellipse(22, -17, 12.5, 5, 0, 0, PI); ctx.fill();   // 红肚兜
    // 头与角
    ctx.fillStyle = '#e9dcc0';
    ctx.beginPath(); ctx.moveTo(12, -52); ctx.lineTo(9, -66); ctx.lineTo(18, -57); ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(32, -52); ctx.lineTo(36, -66); ctx.lineTo(27, -57); ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#43386a';
    ctx.beginPath(); ctx.arc(22, -46, 12.5, 0, TAU); ctx.fill(); ctx.stroke();
    // 眼和獠牙
    const blink = Math.sin(S.time * 1.7 + o.seed * 3) > 0.96 ? 0.2 : 1;
    ctx.fillStyle = '#ffd75e';
    ctx.beginPath(); ctx.ellipse(16, -48, 3.2, 2.6 * blink, 0.35, 0, TAU); ctx.ellipse(26, -48, 3.2, 2.6 * blink, -0.35, 0, TAU); ctx.fill();
    ctx.fillStyle = INK;
    ctx.beginPath(); ctx.arc(15.4, -48, 1.1, 0, TAU); ctx.arc(25.4, -48, 1.1, 0, TAU); ctx.fill();
    ctx.fillStyle = '#fff';
    ctx.beginPath(); ctx.moveTo(15, -41); ctx.lineTo(17, -36.5); ctx.lineTo(19, -41); ctx.moveTo(24, -41); ctx.lineTo(26, -36.5); ctx.lineTo(28, -41); ctx.fill();
    ctx.strokeStyle = INK; ctx.lineWidth = 1.6;
    ctx.beginPath(); ctx.moveTo(13, -41); ctx.lineTo(30, -41); ctx.stroke();
  }

  function flame(x, w, h, color) {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(x - w, 0);
    ctx.quadraticCurveTo(x - w * 1.1, -h * 0.5, x - w * 0.1, -h);
    ctx.quadraticCurveTo(x + w * 1.2, -h * 0.45, x + w, 0);
    ctx.closePath(); ctx.fill();
  }

  function drawFire(o) {
    const t = S.time;
    for (let i = 0; i < 7; i++) {
      const x = 12 + i * 13.4;
      const h = 27 + 12 * Math.sin(t * 9 + i * 1.9 + o.seed) + 5 * Math.sin(t * 17 + i * 3.1);
      flame(x + Math.sin(t * 7 + i) * 2, 11, h + 4, '#d8371c');
      flame(x + Math.sin(t * 7 + i) * 1.5, 8, h * 0.74, '#f7a428');
      flame(x, 4.5, h * 0.42, '#fff1a8');
    }
    ctx.fillStyle = '#241512'; ctx.strokeStyle = INK; ctx.lineWidth = 2;
    for (let i = 0; i < 6; i++) {
      ctx.beginPath(); ctx.ellipse(10 + i * 17, -2, 10, 5, 0, PI, TAU); ctx.fill(); ctx.stroke();
    }
    // 火星
    for (let i = 0; i < 5; i++) {
      const p = (t * 0.9 + hash(i + o.seed)) % 1;
      ctx.fillStyle = `rgba(255,214,110,${1 - p})`;
      ctx.fillRect(14 + hash(i * 2.2 + o.seed) * 76 + Math.sin(t * 4 + i) * 4, -30 - p * 46, 2.5, 2.5);
    }
  }

  function drawBat(o) {
    const by = batHeight(o);
    ctx.translate(23, -(by + 14));
    const flap = Math.sin(S.time * 16 + o.seed);
    ctx.fillStyle = '#2f2748'; ctx.strokeStyle = INK; ctx.lineWidth = 2.2;
    for (const s of [-1, 1]) {
      const ty = -4 - flap * 11;
      ctx.beginPath();
      ctx.moveTo(s * 5, -3);
      ctx.quadraticCurveTo(s * 14, ty - 6, s * 25, ty);
      ctx.quadraticCurveTo(s * 20, ty + 7, s * 18, 6 - flap * 3);
      ctx.quadraticCurveTo(s * 14, 0, s * 11, 7);
      ctx.quadraticCurveTo(s * 8, 2, s * 5, 5);
      ctx.closePath(); ctx.fill(); ctx.stroke();
    }
    ctx.fillStyle = '#43386a';
    ctx.beginPath(); ctx.moveTo(-7, -6); ctx.lineTo(-8, -14); ctx.lineTo(-2, -9); ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(7, -6); ctx.lineTo(8, -14); ctx.lineTo(2, -9); ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.beginPath(); ctx.ellipse(0, 0, 9, 9.5, 0, 0, TAU); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#ff5a48';
    ctx.beginPath(); ctx.arc(-4.5, -1.5, 2.3, 0, TAU); ctx.arc(2, -1.5, 2.3, 0, TAU); ctx.fill();
    ctx.fillStyle = '#fff';
    ctx.beginPath(); ctx.moveTo(-4, 4); ctx.lineTo(-2.5, 8); ctx.lineTo(-1, 4); ctx.moveTo(1, 4); ctx.lineTo(2.5, 8); ctx.lineTo(4, 4); ctx.fill();
  }

  function drawGate(o) {
    const wood = '#3a2419', woodHi = '#5a3a26';
    ctx.strokeStyle = INK; ctx.lineWidth = 2.5;
    // 立柱
    for (const px of [-8, 56]) {
      ctx.fillStyle = wood; ctx.fillRect(px, -356, 8, 356); ctx.strokeRect(px, -356, 8, 356);
      ctx.fillStyle = woodHi; ctx.fillRect(px + 2, -354, 2, 352);
    }
    // 门楣，两端起翘
    ctx.fillStyle = wood;
    ctx.beginPath();
    ctx.moveTo(-22, -366); ctx.quadraticCurveTo(-14, -356, -8, -356); ctx.lineTo(64, -356);
    ctx.quadraticCurveTo(70, -356, 78, -366); ctx.lineTo(74, -344); ctx.lineTo(-18, -344);
    ctx.closePath(); ctx.fill(); ctx.stroke();
    // 铁链
    ctx.strokeStyle = '#8c8478'; ctx.lineWidth = 2; ctx.setLineDash([4, 3]);
    ctx.beginPath(); ctx.moveTo(10, -344); ctx.lineTo(10, -318); ctx.moveTo(46, -344); ctx.lineTo(46, -318); ctx.stroke();
    ctx.setLineDash([]);
    // 千斤闸
    ctx.strokeStyle = INK; ctx.lineWidth = 2.5;
    ctx.fillStyle = '#4a2f20';
    ctx.fillRect(3, -318, 50, 250); ctx.strokeRect(3, -318, 50, 250);
    ctx.strokeStyle = 'rgba(27,20,17,.5)'; ctx.lineWidth = 1.5;
    ctx.beginPath();
    for (const lx of [15.5, 28, 40.5]) { ctx.moveTo(lx, -316); ctx.lineTo(lx, -70); }
    ctx.stroke();
    ctx.fillStyle = '#2a2320';
    for (const by of [-300, -92]) ctx.fillRect(3, by, 50, 9);
    ctx.fillStyle = '#d8c9a0';
    for (const by of [-296, -88]) for (const bx of [10, 28, 46]) { ctx.beginPath(); ctx.arc(bx, by + 0.5, 1.8, 0, TAU); ctx.fill(); }
    // 铁刺
    ctx.fillStyle = '#b9b2a6'; ctx.strokeStyle = INK; ctx.lineWidth = 1.8;
    for (let i = 0; i < 5; i++) {
      ctx.beginPath(); ctx.moveTo(4 + i * 10, -68); ctx.lineTo(8.5 + i * 10, -55); ctx.lineTo(13 + i * 10, -68); ctx.closePath(); ctx.fill(); ctx.stroke();
    }
    // 妖旗
    const sway = Math.sin(S.time * 2.4 + o.seed) * 1.5;
    ctx.fillStyle = '#c3352b'; ctx.strokeStyle = INK; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(13, -276); ctx.lineTo(43, -276); ctx.lineTo(43 + sway, -214); ctx.lineTo(28 + sway, -224); ctx.lineTo(13 + sway, -214); ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.fillStyle = SILK; ctx.font = `26px ${FONT}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText('妖', 28 + sway * 0.4, -250);
  }

  function drawPeach(p) {
    const x = p.wx - S.scroll;
    if (x > view.w + 30) return;
    const y = view.groundY - p.h + Math.sin(S.time * 4 + p.seed) * 3;
    ctx.save();
    ctx.translate(x, y);
    ctx.fillStyle = 'rgba(255,240,200,.28)';
    ctx.beginPath(); ctx.arc(0, 0, 17, 0, TAU); ctx.fill();
    peachShape();
    ctx.restore();
  }

  function peachShape() {
    ctx.lineJoin = 'round';
    ctx.fillStyle = '#4f9a4a'; ctx.strokeStyle = INK; ctx.lineWidth = 1.8;
    ctx.beginPath(); ctx.moveTo(1, -8); ctx.quadraticCurveTo(12, -17, 15, -7); ctx.quadraticCurveTo(7, -4, 1, -8); ctx.fill(); ctx.stroke();
    const g = ctx.createLinearGradient(0, -10, 0, 11);
    g.addColorStop(0, '#ffe3c4'); g.addColorStop(1, '#f0627f');
    ctx.fillStyle = g; ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(0, 12);
    ctx.bezierCurveTo(-15, 5, -13, -11, -3, -9);
    ctx.bezierCurveTo(-1, -9, 0, -7, 0, -6);
    ctx.bezierCurveTo(1, -10, 13, -12, 12, 0);
    ctx.bezierCurveTo(11, 6, 5, 10, 0, 12);
    ctx.fill(); ctx.stroke();
    ctx.strokeStyle = 'rgba(160,40,60,.5)'; ctx.lineWidth = 1.4;
    ctx.beginPath(); ctx.moveTo(0, -6); ctx.quadraticCurveTo(-3, 3, 0, 11); ctx.stroke();
  }

  // ---------------------------------------------------------------- 悟空
  const TORSO = 30, THIGH = 20, SHIN = 20, UARM = 14, FARM = 14;
  // 角度：从竖直向下量起，向前为正；膝/肘是相对弯曲量
  const RISE  = { lean: 0.12, hip: 36, thA: 1.25, knA: 1.7, thB: -0.55, knB: 0.7, arF: 2.3, elF: 0.3, arB: -1.0, elB: 0.4, staff: -0.2 };
  const FALL  = { lean: 0.04, hip: 36, thA: 0.7, knA: 0.9, thB: -0.15, knB: 0.5, arF: 1.9, elF: 0.4, arB: -1.6, elB: 0.3, staff: -0.75 };
  const TUCK  = { lean: 0.5, hip: 36, thA: 1.9, knA: 2.3, thB: 1.7, knB: 2.3, arF: 1.2, elF: 1.6, arB: 0.9, elB: 1.4, staff: -1.2 };
  const SLIDE = { lean: -1.35, hip: 13.5, thA: 1.5, knA: 0.12, thB: 1.9, knB: 1.9, arF: 0.9, elF: 0.5, arB: -1.9, elB: 0.2, staff: -0.12 };
  const HURT  = { lean: -0.2, hip: 36, thA: 0.9, knA: 0.4, thB: -0.6, knB: 0.8, arF: 2.6, elF: 0.2, arB: -2.2, elB: 0.3, staff: 0 };
  const LAID  = { lean: 0, hip: 36, thA: 1.0, knA: 0.5, thB: 0.35, knB: 0.15, arF: 2.5, elF: 0.3, arB: 3.0, elB: 0.2, staff: 0 };
  const POSE_KEYS = Object.keys(RISE);
  function mixPose(a, b, t) {
    if (t <= 0.001) return a;
    const o = {};
    for (const k of POSE_KEYS) o[k] = lerp(a[k], b[k], t);
    return o;
  }

  const C = {
    fur: '#8b5524', furDark: '#6e431c', face: '#f3cfa6', gold: '#e9b44c', goldDark: '#c08e2f',
    red: '#c3352b', redDark: '#96261f', boot: '#231815', tiger: '#e8963a',
  };

  function limb(pts, w, colors) {
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    ctx.strokeStyle = INK; ctx.lineWidth = w + 4;
    ctx.beginPath(); ctx.moveTo(pts[0][0], pts[0][1]);
    for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]);
    ctx.stroke();
    ctx.lineWidth = w;
    for (let i = 1; i < pts.length; i++) {
      ctx.strokeStyle = colors[Math.min(i - 1, colors.length - 1)];
      ctx.beginPath(); ctx.moveTo(pts[i - 1][0], pts[i - 1][1]); ctx.lineTo(pts[i][0], pts[i][1]); ctx.stroke();
    }
  }

  function legPts(hx, hy, th, kn) {
    const kx = hx + THIGH * Math.sin(th), ky = hy + THIGH * Math.cos(th);
    const sa = th - kn;
    const ax = kx + SHIN * Math.sin(sa), ay = ky + SHIN * Math.cos(sa);
    return [[hx, hy], [kx, ky], [ax, ay], [ax + 8 * Math.cos(sa), ay - 8 * Math.sin(sa)]];
  }
  function armPts(sx, sy, a, el) {
    const ex = sx + UARM * Math.sin(a), ey = sy + UARM * Math.cos(a);
    const fa = a + el;
    return [[sx, sy], [ex, ey], [ex + FARM * Math.sin(fa), ey + FARM * Math.cos(fa)]];
  }

  function drawStaff(x, y, ang) {
    const dx = Math.cos(ang), dy = Math.sin(ang);
    const ax = x + dx * 32, ay = y + dy * 32, bx = x - dx * 58, by = y - dy * 58;
    ctx.lineCap = 'round';
    ctx.strokeStyle = INK; ctx.lineWidth = 9;
    ctx.beginPath(); ctx.moveTo(ax, ay); ctx.lineTo(bx, by); ctx.stroke();
    ctx.strokeStyle = '#a3231f'; ctx.lineWidth = 5;
    ctx.beginPath(); ctx.moveTo(ax, ay); ctx.lineTo(bx, by); ctx.stroke();
    ctx.strokeStyle = C.gold; ctx.lineWidth = 5.6;      // 两头的金箍
    ctx.beginPath();
    ctx.moveTo(ax, ay); ctx.lineTo(ax - dx * 11, ay - dy * 11);
    ctx.moveTo(bx, by); ctx.lineTo(bx + dx * 11, by + dy * 11);
    ctx.stroke();
  }

  function drawWukong() {
    const t = S.time, ph = P.runPhase;
    const run = {
      lean: 0.26, hip: 36,
      thA: Math.sin(ph) * 0.95, knA: 0.25 + 1.05 * Math.pow(0.5 + 0.5 * Math.cos(ph), 1.4),
      thB: -Math.sin(ph) * 0.95, knB: 0.25 + 1.05 * Math.pow(0.5 - 0.5 * Math.cos(ph), 1.4),
      arF: -Math.sin(ph) * 0.9, elF: 1.3,
      arB: -0.75 + Math.sin(ph) * 0.2, elB: 0.9,
      staff: -0.5 + Math.sin(ph) * 0.06,
    };
    let pose;
    if (P.dead) pose = mixPose(HURT, LAID, P.restK);
    else {
      const air = mixPose(FALL, RISE, clamp(P.vy / 700, -1, 1) * 0.5 + 0.5);
      pose = mixPose(run, air, P.airK);
      pose = mixPose(pose, TUCK, P.tuckK);
      pose = mixPose(pose, SLIDE, P.slideK);
    }

    // 落地时让较低的那只脚正好踩在地上
    const drop = (th, kn) => THIGH * Math.cos(th) + SHIN * Math.cos(th - kn);
    const lowest = Math.max(drop(pose.thA, pose.knA), drop(pose.thB, pose.knB));
    const hip = P.dead ? pose.hip : lerp(lowest, pose.hip, P.airK);

    const cx = view.px + P.dx, cy = view.groundY - P.y;

    // 影子
    const sh = clamp(1 - P.y / 260, 0.25, 1);
    ctx.fillStyle = `rgba(0,0,0,${0.28 * sh})`;
    ctx.beginPath(); ctx.ellipse(cx + (P.slideK * 4), view.groundY + 3, (24 + P.slideK * 16) * sh, 5 * sh, 0, 0, TAU); ctx.fill();

    ctx.save();
    ctx.translate(cx, cy);
    const rot = P.dead ? P.rot : P.spin;
    if (rot) {
      const lift = P.dead ? 21 * Math.abs(Math.sin(rot)) : 0;
      ctx.translate(0, -38 + lift); ctx.rotate(rot); ctx.translate(0, 38);
    }
    ctx.scale(1 + (1 - P.sy) * 0.7, P.sy);

    const hx = 0, hy = -hip;
    const lean = pose.lean;
    const shx = hx + TORSO * Math.sin(lean), shy = hy - TORSO * Math.cos(lean);
    const wind = clamp(S.speed / 600, 0.5, 1.4);
    const flut = Math.sin(t * 11), flut2 = Math.sin(t * 8.3 + 1);

    // 尾巴
    ctx.lineCap = 'round';
    const rest = P.restK;   // 躺倒后，尾巴、领巾、翎子顺着地面摊开
    const tx = lerp(hx - 28, hx - 9, rest), ty = lerp(hy - 20 + flut2 * 3 + P.lag * 10, hy + 26, rest);
    for (const [c, w] of [[INK, 8.5], [C.fur, 4.5]]) {
      ctx.strokeStyle = c; ctx.lineWidth = w;
      ctx.beginPath(); ctx.moveTo(hx - 5, hy - 1); ctx.quadraticCurveTo(lerp(hx - 26, hx - 13, rest), hy + 4, tx, ty); ctx.stroke();
    }

    // 后手与金箍棒
    const armB = armPts(shx - 1, shy + 3, pose.arB, pose.elB);
    if (!P.dead) drawStaff(armB[2][0], armB[2][1], pose.staff);
    limb(armB, 7.5, [C.redDark, C.furDark]);

    // 后腿
    limb(legPts(hx - 2, hy, pose.thB, pose.knB), 9, [C.redDark, C.boot, C.boot]);

    // 躯干：黄金甲
    limb([[hx, hy], [shx, shy]], 19, [C.gold]);
    ctx.strokeStyle = C.goldDark; ctx.lineWidth = 1.6;
    const nx = Math.cos(lean), ny = Math.sin(lean);
    ctx.beginPath();
    for (const f of [0.38, 0.62, 0.86]) {
      const mx = lerp(hx, shx, f), my = lerp(hy, shy, f);
      ctx.moveTo(mx - nx * 8, my - ny * 8); ctx.quadraticCurveTo(mx + ny * 3, my - nx * 3 + 3, mx + nx * 8, my + ny * 8);
    }
    ctx.stroke();

    // 虎皮裙
    ctx.save();
    ctx.translate(hx, hy); ctx.rotate(lean * 0.55);
    ctx.fillStyle = C.tiger; ctx.strokeStyle = INK; ctx.lineWidth = 2.2; ctx.lineJoin = 'round';
    ctx.beginPath(); ctx.moveTo(-11, -7); ctx.lineTo(11, -7); ctx.lineTo(14 + P.airK * 2, 11); ctx.lineTo(4, 8); ctx.lineTo(-5, 12); ctx.lineTo(-15 - P.airK * 3, 9); ctx.closePath();
    ctx.fill(); ctx.stroke();
    ctx.strokeStyle = '#3a2416'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(-7, -4); ctx.lineTo(-9, 5); ctx.moveTo(0, -5); ctx.lineTo(-1, 6); ctx.moveTo(7, -4); ctx.lineTo(9, 5); ctx.stroke();
    ctx.fillStyle = C.red; ctx.fillRect(-11.5, -9.5, 23, 4.5); ctx.strokeStyle = INK; ctx.lineWidth = 1.6; ctx.strokeRect(-11.5, -9.5, 23, 4.5);
    ctx.restore();

    // 前腿
    limb(legPts(hx + 2, hy, pose.thA, pose.knA), 9.5, [C.red, C.boot, C.boot]);

    // 头的位置
    const na = lean * 0.6;
    const hcx = shx + 13 * Math.sin(na), hcy = shy - 13 * Math.cos(na);

    // 红领巾
    const sx2 = lerp(shx - 30 * wind, shx - 9, rest), sy2 = lerp(shy - 4 + flut * 4 + P.lag * 16, shy - 30, rest);
    for (const [c, w] of [[INK, 8], [C.red, 4.5]]) {
      ctx.strokeStyle = c; ctx.lineWidth = w;
      ctx.beginPath(); ctx.moveTo(shx + 2, shy - 3); ctx.quadraticCurveTo(lerp(shx - 12, shx - 9, rest), shy - 8 - flut2 * 3 * (1 - rest), sx2, sy2); ctx.stroke();
    }

    // 头
    ctx.save();
    ctx.translate(hcx, hcy);
    ctx.rotate(na * 0.8);
    // 雉鸡翎
    ctx.save();
    ctx.rotate(-na * 0.5 + rest * 1.05);
    for (const f of [0, 1]) {
      const ex = -52 * wind - f * 6, ey = -30 + f * 13 + (flut * (3 + f) + P.lag * 26) * (1 - rest);
      const qx = -16 - f * 2, qy = -50 + f * 12;
      ctx.lineCap = 'round';
      ctx.strokeStyle = INK; ctx.lineWidth = 6.5;
      ctx.beginPath(); ctx.moveTo(-3, -10); ctx.quadraticCurveTo(qx, qy, ex, ey); ctx.stroke();
      ctx.strokeStyle = C.red; ctx.lineWidth = 3.4;
      ctx.beginPath(); ctx.moveTo(-3, -10); ctx.quadraticCurveTo(qx, qy, ex, ey); ctx.stroke();
      ctx.strokeStyle = C.gold; ctx.lineWidth = 3.4; ctx.lineCap = 'butt'; ctx.setLineDash([4, 9]);
      ctx.beginPath(); ctx.moveTo(-3, -10); ctx.quadraticCurveTo(qx, qy, ex, ey); ctx.stroke();
      ctx.setLineDash([]);
    }
    ctx.restore();
    ctx.strokeStyle = INK; ctx.lineWidth = 2.2;
    ctx.fillStyle = C.fur;
    ctx.beginPath(); ctx.arc(-8, 1, 4.8, 0, TAU); ctx.fill(); ctx.stroke();
    ctx.fillStyle = C.face;
    ctx.beginPath(); ctx.arc(-8, 1, 2.3, 0, TAU); ctx.fill();
    ctx.fillStyle = C.fur;
    ctx.beginPath(); ctx.arc(0, 0, 12.5, 0, TAU); ctx.fill(); ctx.stroke();
    ctx.fillStyle = C.face;
    ctx.beginPath(); ctx.ellipse(4.6, 1.6, 8, 8.8, 0, 0, TAU); ctx.fill();
    ctx.fillStyle = 'rgba(206,62,48,.85)';
    ctx.beginPath(); ctx.ellipse(5.2, -1.6, 5.6, 4, 0.1, 0, TAU); ctx.fill();
    ctx.fillStyle = '#f8dfbd'; ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.ellipse(10.6, 4.8, 4.6, 3.8, 0, 0, TAU); ctx.fill(); ctx.stroke();
    ctx.fillStyle = INK;
    ctx.beginPath(); ctx.arc(13.2, 3.4, 0.9, 0, TAU); ctx.fill();
    ctx.lineWidth = 1.3; ctx.lineCap = 'round';
    ctx.beginPath();
    if (P.dead) { ctx.arc(10.5, 7.6, 2, PI * 1.1, PI * 1.9); } else { ctx.moveTo(8, 6.2); ctx.quadraticCurveTo(11, 8, 14, 5.6); }
    ctx.stroke();
    if (P.dead) {
      ctx.lineWidth = 1.8;
      ctx.beginPath(); ctx.moveTo(4, -4); ctx.lineTo(9, 1); ctx.moveTo(9, -4); ctx.lineTo(4, 1); ctx.stroke();
    } else {
      ctx.fillStyle = '#ffd75e';      // 火眼金睛
      ctx.beginPath(); ctx.arc(6.4, -1.6, 2.7, 0, TAU); ctx.fill();
      ctx.fillStyle = INK;
      ctx.beginPath(); ctx.arc(7.2, -1.6, 1.25, 0, TAU); ctx.fill();
      ctx.lineWidth = 1.9;
      ctx.beginPath(); ctx.moveTo(2.4, -6.2); ctx.lineTo(10.4, -4.4); ctx.stroke();
    }
    // 紧箍
    for (const [c, w] of [[INK, 5.6], [C.gold, 3]]) {
      ctx.strokeStyle = c; ctx.lineWidth = w; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(-11.6, -5); ctx.quadraticCurveTo(0, -12.5, 11.4, -8); ctx.stroke();
    }
    ctx.strokeStyle = C.gold; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(10.6, -11.4, 2.4, PI * 0.4, PI * 2.1); ctx.stroke();
    ctx.restore();

    // 前手
    const armF = armPts(shx + 1, shy + 3, pose.arF, pose.elF);
    limb(armF, 7.5, [C.red, C.fur]);
    ctx.fillStyle = C.face; ctx.strokeStyle = INK; ctx.lineWidth = 1.6;
    ctx.beginPath(); ctx.arc(armF[2][0], armF[2][1], 3.6, 0, TAU); ctx.fill(); ctx.stroke();

    ctx.restore();
  }

  // ---------------------------------------------------------------- 粒子、飘字、标签
  function drawParticles() {
    for (const p of particles) {
      const k = p.life / p.max;
      if (p.type === 'dust') {
        ctx.fillStyle = col(mixc(pal.skyBot, WHITE, 0.3), 0.6 * (1 - k));
        ctx.beginPath(); ctx.arc(p.x, p.y, p.size * (0.6 + k), 0, TAU); ctx.fill();
      } else if (p.type === 'cloud') {
        ctx.fillStyle = `rgba(255,255,255,${0.85 * (1 - k)})`;
        ctx.beginPath(); ctx.arc(p.x, p.y, p.size * (0.7 + k * 0.8), 0, TAU); ctx.fill();
      } else if (p.type === 'ink') {
        ctx.fillStyle = `rgba(27,20,17,${1 - k * k})`;
        ctx.beginPath(); ctx.arc(p.x, p.y, p.size * (1 - k * 0.5), 0, TAU); ctx.fill();
      } else if (p.type === 'star') {
        const s = p.size * (1 - k);
        ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.rot);
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.moveTo(0, -s); ctx.lineTo(s * 0.28, -s * 0.28); ctx.lineTo(s, 0); ctx.lineTo(s * 0.28, s * 0.28);
        ctx.lineTo(0, s); ctx.lineTo(-s * 0.28, s * 0.28); ctx.lineTo(-s, 0); ctx.lineTo(-s * 0.28, -s * 0.28);
        ctx.closePath(); ctx.fill();
        ctx.restore();
      } else if (p.type === 'burst') {
        ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.rot);
        ctx.strokeStyle = `rgba(255,255,255,${1 - k})`; ctx.lineWidth = 5 * (1 - k) + 1; ctx.lineCap = 'round';
        ctx.beginPath();
        for (let i = 0; i < 8; i++) {
          const a = i * TAU / 8, r0 = 14 + k * 50, r1 = 30 + k * 80;
          ctx.moveTo(Math.cos(a) * r0, Math.sin(a) * r0); ctx.lineTo(Math.cos(a) * r1, Math.sin(a) * r1);
        }
        ctx.stroke(); ctx.restore();
      } else if (p.type === 'staff') {
        ctx.save(); ctx.translate(p.x, p.y);
        drawStaff(Math.cos(p.rot) * 13, Math.sin(p.rot) * 13, p.rot);
        ctx.restore();
      }
    }
  }

  function label(text, x, y, size, color, alpha = 1, num = false) {
    ctx.font = num ? `900 ${size}px ${NUM_FONT}` : `${size}px ${FONT}`;
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.lineJoin = 'round';
    ctx.globalAlpha = alpha;
    ctx.strokeStyle = INK; ctx.lineWidth = Math.max(4, size * 0.2);
    ctx.strokeText(text, x, y);
    ctx.fillStyle = color;
    ctx.fillText(text, x, y);
    ctx.globalAlpha = 1;
  }

  // 新手提示：一张纸签，尖角指向右下的障碍
  function tag(text, x, y) {
    ctx.font = `22px ${FONT}`;
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    const w = ctx.measureText(text).width + 26, h = 36, r = 5;
    const l = x - w / 2, t = y - h / 2;
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(l + r, t); ctx.lineTo(l + w - r, t); ctx.quadraticCurveTo(l + w, t, l + w, t + r);
    ctx.lineTo(l + w, t + h - r); ctx.quadraticCurveTo(l + w, t + h, l + w - r, t + h);
    ctx.lineTo(l + w - 14, t + h); ctx.lineTo(l + w - 8, t + h + 11); ctx.lineTo(l + w - 30, t + h);
    ctx.lineTo(l + r, t + h); ctx.quadraticCurveTo(l, t + h, l, t + h - r);
    ctx.lineTo(l, t + r); ctx.quadraticCurveTo(l, t, l + r, t);
    ctx.closePath();
    ctx.fillStyle = 'rgba(27,20,17,.35)';
    ctx.save(); ctx.translate(3, 3); ctx.fill(); ctx.restore();
    ctx.fillStyle = SILK; ctx.fill();
    ctx.strokeStyle = INK; ctx.lineWidth = 2.5; ctx.stroke();
    ctx.fillStyle = INK;
    ctx.fillText(text, x, y - 1);
  }

  function drawTexts() {
    for (const t of texts) {
      const k = t.life / t.max;
      const pop = 1 + 0.5 * Math.max(0, 1 - t.life / 0.12);
      label(t.text, t.x, t.y, t.size * pop, t.color, k < 0.7 ? 1 : 1 - (k - 0.7) / 0.3, t.num);
    }
  }

  // ---------------------------------------------------------------- 一帧
  function render() {
    ctx.setTransform(view.scale, 0, 0, view.scale, 0, 0);
    if (S.shake > 0.3) ctx.translate(rand(-1, 1) * S.shake, rand(-1, 1) * S.shake * 0.7);

    drawBackdrop();
    drawSpeedLines();
    drawGround();
    for (const o of obstacles) if (o.type === 'gate') drawObstacle(o);
    for (const p of peaches) drawPeach(p);
    for (const o of obstacles) if (o.type !== 'gate') drawObstacle(o);
    drawParticles();
    drawWukong();
    drawTexts();

    ctx.setTransform(view.scale, 0, 0, view.scale, 0, 0);
    // 四角压暗
    const vg = ctx.createRadialGradient(view.w / 2, view.h / 2, view.h * 0.45, view.w / 2, view.h / 2, Math.max(view.w, view.h) * 0.75);
    vg.addColorStop(0, 'rgba(27,20,17,0)');
    vg.addColorStop(1, 'rgba(27,20,17,.34)');
    ctx.fillStyle = vg;
    ctx.fillRect(0, 0, view.w, view.h);
    if (S.flash > 0.02) {
      ctx.fillStyle = `rgba(255,244,220,${S.flash * 0.55})`;
      ctx.fillRect(0, 0, view.w, view.h);
    }
  }

  // ---------------------------------------------------------------- 界面
  const ui = {
    hud: $('hud'), score: $('score'), li: $('li'), stageName: $('stageName'), best: $('best'),
    hudBest: $('hudBest'), stageBar: $('stageBar'), comboBarBox: $('comboBar').parentElement,
    pauseBtn: $('pauseBtn'), musicBtn: $('musicBtn'), sfxBtn: $('sfxBtn'),
    pausedCount: $('pausedCount'), overGap: $('overGap'),
    overRank: $('overRank'), rankBar: $('rankBar'), rankNext: $('rankNext'),
    titleRecord: $('titleRecord'), titleRank: $('titleRank'),
    padSlide: $('padSlide'), padJump: $('padJump'),
    combo: $('combo'), comboN: $('comboN'), comboMult: $('comboMult'), comboBar: $('comboBar'),
    banner: $('banner'), bannerNo: $('bannerNo'), bannerName: $('bannerName'),
    title: $('title'), titleBest: $('titleBest'), over: $('over'),
    overScore: $('overScore'), overBest: $('overBest'), overLi: $('overLi'), overCombo: $('overCombo'),
    overStage: $('overStage'), newRecord: $('newRecord'),
    paused: $('paused'), touchHints: $('touchHints'),
  };
  const shown = {};
  function setText(el, key, value) {
    if (shown[key] !== value) { shown[key] = value; el.textContent = value; }
  }

  function syncHud(force) {
    if (force) for (const k in shown) delete shown[k];
    const li = S.run / LI;
    setText(ui.score, 'score', S.score);
    setText(ui.li, 'li', Math.floor(li));
    setText(ui.best, 'best', Math.max(S.best, S.score));
    const st = STAGES[S.stage % STAGES.length];
    setText(ui.stageName, 'stage', `第${cnNum(S.stage + 1)}难 ${st.name}`);
    ui.stageBar.style.transform = `scaleX(${((li % STAGE_LI) / STAGE_LI).toFixed(3)})`;
    const on = S.combo >= 2;
    if (shown.comboOn !== on) { shown.comboOn = on; ui.combo.classList.toggle('on', on); }
    if (on) {
      setText(ui.comboN, 'combo', S.combo);
      setText(ui.comboMult, 'mult', '×' + multiplier());
      const left = clamp(S.comboT / S.comboWin, 0, 1);
      ui.comboBar.style.transform = `scaleX(${left.toFixed(3)})`;
      const low = left < 0.3;
      if (shown.comboLow !== low) { shown.comboLow = low; ui.comboBarBox.classList.toggle('low', low); }
    }
  }

  function popCombo(multUp) {
    if (reduceMotion || !ui.comboN.animate) return;
    ui.comboN.animate(
      [{ transform: 'scale(1.45) rotate(-6deg)' }, { transform: 'scale(1)' }],
      { duration: 220, easing: 'cubic-bezier(.2,.9,.3,1.4)' });
    if (multUp) {
      ui.comboMult.animate(
        [{ transform: 'rotate(-4deg) scale(2.2)', background: '#e9b44c' }, { transform: 'rotate(-4deg) scale(1)' }],
        { duration: 420, easing: 'cubic-bezier(.2,.9,.3,1.3)' });
    }
  }

  function syncSoundButtons() {
    ui.musicBtn.setAttribute('aria-pressed', String(A.settings.music));
    ui.sfxBtn.setAttribute('aria-pressed', String(A.settings.sfx));
  }

  function showBanner(small, big) {
    const st = STAGES[S.stage % STAGES.length];
    ui.bannerNo.textContent = small || `第${cnNum(S.stage + 1)}难`;
    ui.bannerName.textContent = big || st.name;
    ui.banner.classList.remove('show');
    void ui.banner.offsetWidth;
    ui.banner.classList.add('show');
  }

  let lostTimer = 0;
  function comboLost() {
    ui.combo.classList.add('lost');
    clearTimeout(lostTimer);
    lostTimer = setTimeout(() => ui.combo.classList.remove('lost'), 650);
    A.play('tap', { rate: 0.6 });
  }

  function syncTitleRecord() {
    ui.titleRecord.hidden = S.best === 0;
    ui.titleBest.textContent = S.best;
    ui.titleRank.textContent = RANKS[rankIndex(S.best)][1];
  }

  function releasePads() {
    ui.padSlide.classList.remove('on');
    ui.padJump.classList.remove('on');
  }

  // 标题挂轴上的图鉴：用游戏里同一套绘制函数画成小图
  function peachIcon() { ctx.translate(0, 1); peachShape(); }
  const ICONS = {
    rock:  { box: [-3, -43, 52, 46],   draw: () => drawRock({ h: 38, seed: 1 }) },
    demon: { box: [-4, -72, 48, 75],   draw: () => drawDemon({ seed: 1 }) },
    fire:  { box: [20, -52, 64, 55],   draw: () => drawFire({ seed: 1 }) },
    bat:   { box: [-5, -88, 56, 42],   draw: () => drawBat({ seed: 1 }) },
    gate:  { box: [-14, -108, 84, 111], draw: () => drawGate({ seed: 1 }) },
    peach: { box: [-16, -19, 34, 34],  draw: peachIcon },
  };
  function renderIcons() {
    const main = ctx, dpr = 2;
    for (const c of document.querySelectorAll('canvas[data-icon]')) {
      const icon = ICONS[c.dataset.icon];
      if (!icon) continue;
      const [bx, by, bw, bh] = icon.box;
      const h = +c.dataset.h || 36, k = h / bh, w = Math.round(bw * k);
      c.width = w * dpr; c.height = h * dpr;
      c.style.width = w + 'px'; c.style.height = h + 'px';
      ctx = c.getContext('2d');
      ctx.setTransform(k * dpr, 0, 0, k * dpr, -bx * k * dpr, -by * k * dpr);
      ctx.beginPath(); ctx.rect(bx, by, bw, bh); ctx.clip();
      ctx.lineJoin = 'round'; ctx.lineCap = 'round';
      icon.draw();
    }
    ctx = main;
  }

  // ---------------------------------------------------------------- 输入
  function jumpDown() {
    if (S.paused) { requestResume(); return; }
    if (S.mode === 'title') { startRun(); return; }
    if (S.mode === 'over') { if (S.overT > 0.45) startRun(); return; }
    if (S.mode !== 'run') return;
    input.jump = true;
    P.buffer = BUFFER;
  }
  function jumpUp() {
    input.jump = false;
    if (S.mode === 'run' && !P.onGround && P.vy > JUMP_CUT) P.vy = JUMP_CUT;
  }
  function slideDown() {
    if (S.mode !== 'run' || S.paused) return;
    input.down = true;
    if (!P.onGround && P.vy > -250) P.vy = -250;   // 空中按下：急坠
  }
  function slideUp() { input.down = false; }

  addEventListener('keydown', e => {
    const jump = e.code === 'Space' || e.code === 'ArrowUp' || e.code === 'KeyW';
    const down = e.code === 'ArrowDown' || e.code === 'KeyS';
    if (jump || down) e.preventDefault();
    if (e.repeat) return;
    if (jump) jumpDown();
    else if (down) slideDown();
    else if (e.code === 'Enter') { if (S.mode !== 'run') jumpDown(); }
    else if (e.code === 'KeyP' || e.code === 'Escape') {
      if (S.mode !== 'run') return;
      if (S.paused && S.resume <= 0) requestResume(); else setPaused(true);
    } else if (e.code === 'KeyM') {
      A.unlock();
      A.setAll(!(A.settings.sfx || A.settings.music));
      if (A.settings.music) A.startMusic();
      syncSoundButtons();
    }
  });
  addEventListener('keyup', e => {
    if (e.code === 'Space' || e.code === 'ArrowUp' || e.code === 'KeyW') { e.preventDefault(); jumpUp(); }
    else if (e.code === 'ArrowDown' || e.code === 'KeyS') slideUp();
  });

  const pointers = new Map();   // pointerId -> 'jump' | 'slide'
  stage.addEventListener('pointerdown', e => {
    if (e.target.closest('button')) return;
    e.preventDefault();
    const touchSlide = e.pointerType === 'touch' && S.mode === 'run' && !S.paused &&
      e.clientX - stage.getBoundingClientRect().left < stage.clientWidth * 0.36;
    if (e.button === 2 || touchSlide) { pointers.set(e.pointerId, 'slide'); slideDown(); }
    else if (e.button === 0) { pointers.set(e.pointerId, 'jump'); jumpDown(); }
    if (e.pointerType === 'touch' && S.mode === 'run') (touchSlide ? ui.padSlide : ui.padJump).classList.add('on');
  });
  function pointerEnd(e) {
    const kind = pointers.get(e.pointerId);
    if (!kind) return;
    pointers.delete(e.pointerId);
    if (kind === 'jump') { jumpUp(); ui.padJump.classList.remove('on'); }
    else { slideUp(); ui.padSlide.classList.remove('on'); }
  }
  addEventListener('pointerup', pointerEnd);
  addEventListener('pointercancel', pointerEnd);
  stage.addEventListener('contextmenu', e => e.preventDefault());

  // 浏览器要先有一次操作才放行声音；触屏的放行发生在抬手时
  for (const type of ['keydown', 'mousedown', 'pointerup', 'touchend']) {
    addEventListener(type, () => A.unlock(), { capture: true, passive: true });
  }

  $('startBtn').addEventListener('click', () => startRun());
  $('restartBtn').addEventListener('click', () => startRun());
  $('resumeBtn').addEventListener('click', () => requestResume());
  $('quitBtn').addEventListener('click', () => { A.hold(false); startRun(true); });
  ui.pauseBtn.addEventListener('click', e => {
    if (S.paused && S.resume <= 0) requestResume(); else setPaused(true);
    e.currentTarget.blur();
  });
  ui.musicBtn.addEventListener('click', e => {
    A.unlock();
    if (A.toggle('music')) A.startMusic();
    syncSoundButtons();
    e.currentTarget.blur();
  });
  ui.sfxBtn.addEventListener('click', e => {
    A.unlock();
    if (A.toggle('sfx')) A.play('tap');
    syncSoundButtons();
    e.currentTarget.blur();
  });
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) { if (S.mode === 'run') setPaused(true); A.hold(true); }
    else A.hold(S.paused);
  });
  addEventListener('blur', () => { input.jump = false; input.down = false; });
  addEventListener('resize', resize);

  // ---------------------------------------------------------------- 主循环
  let last = 0;
  function frame(now) {
    const real = Math.min(0.05, (now - last) / 1000 || 0);
    last = now;
    if (S.paused) {
      if (S.resume > 0) {
        S.resume -= real;
        if (S.resume <= 0) setPaused(false);
        else ui.pausedCount.textContent = '一二三'[Math.min(2, Math.floor(S.resume / 0.5))];
      }
    } else {
      if (S.freeze > 0) S.freeze -= real;
      else {
        // 高速时拆成小步，免得一帧穿过障碍
        let left = real;
        while (left > 0.0001 && S.freeze <= 0) { const dt = Math.min(left, 1 / 120); update(dt); left -= dt; }
      }
      if (S.mode === 'run') syncHud(false);
      else if (S.mode === 'over' && !reduceMotion) {
        const k = clamp(S.overT / 0.7, 0, 1);       // 结算分数滚动上来
        setText(ui.overScore, 'overScore', Math.round(S.score * (1 - Math.pow(1 - k, 3))));
      }
    }
    render();
    requestAnimationFrame(frame);
  }

  function boot(data) {
    S.best = Math.max(loadBest(), (data && +data.best) || 0);
    syncTitleRecord();
    S.jumpHints = S.best === 0 ? 2 : 0;
    syncSoundButtons();
    resize();
    // 挂轴等字体到了再展开，免得题字先用后备字体闪一下；最多等 1.5 秒
    const reveal = () => {
      if (ui.title.classList.contains('ready')) return;
      renderIcons();
      ui.title.classList.add('ready');
      fitScrolls();
    };
    if (document.fonts && document.fonts.load) {
      Promise.all([
        document.fonts.load('84px "Ma Shan Zheng"', '大圣西行启程无尽跑酷跳翻滑桃妖'),
        document.fonts.load('32px "Ma Shan Zheng"', '好妙大圣神威齐天万夫莫当所向披靡妖按住左侧滑铲点空格跳跃破纪录！↓晋封'),
        document.fonts.load('900 24px "Noto Serif SC"', '0123456789+'),
      ]).then(reveal, reveal);
      setTimeout(reveal, 1500);
    } else reveal();
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(fitScrolls);
    requestAnimationFrame(frame);
  }

  // 页面被热更新时带上最高分（仅在支持的宿主里生效）
  const hot = window.claude && window.claude.hot;
  if (hot && hot.snapshot) hot.snapshot(() => ({ best: S.best }));
  if (hot && hot.ready) hot.ready(boot); else boot((hot && hot.data) || {});

  // 调试与自动化测试用的只读句柄
  window.__dasheng = { state: S, player: P, view, obstacles: () => obstacles, peaches: () => peaches, box: obstacleBox };
})();
