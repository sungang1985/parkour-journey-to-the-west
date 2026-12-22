/* 大圣西行 —— 声音
 * 音效和配乐放在 assets/audio/。优先用 WebAudio（延迟低、可变调、可叠放）；
 * 取不到文件时（比如直接双击打开 index.html）退回 <audio> 元素。
 * 浏览器要求先有用户操作才能出声，所以一切都在 unlock() 之后才开始。
 */
window.GameAudio = (() => {
  'use strict';

  const DIR = 'assets/audio/';
  const SFX = ['jump', 'spin', 'land', 'slide', 'peach', 'hit', 'gong', 'cheer', 'drum', 'tap'];
  const VOL = { jump: 0.5, spin: 0.55, land: 0.55, slide: 0.36, peach: 0.5, hit: 0.9, gong: 0.75, cheer: 0.55, drum: 0.8, tap: 0.45 };
  const MUSIC_VOL = 0.32;
  // 配乐 150 拍/分：前 4.8 秒是引子，正段到 44.8 秒正好 25 小节。
  // 循环时新的一遍从正段起点切入，旧的一遍任它把尾音放完，接缝落在拍点上。
  const LOOP_START = 4.795, LOOP_END = 44.798;
  const STORE_KEY = 'dasheng-xixing:sound';

  const settings = { sfx: true, music: true };
  try {
    const saved = JSON.parse(localStorage.getItem(STORE_KEY) || '{}');
    if (saved.sfx === false) settings.sfx = false;
    if (saved.music === false) settings.music = false;
  } catch (e) { /* 读不到就用默认值 */ }
  function save() {
    try { localStorage.setItem(STORE_KEY, JSON.stringify(settings)); } catch (e) { /* 只在本次会话生效 */ }
  }

  // 页面一打开就取文件，解码要等 unlock() 建好 AudioContext
  const raw = {};
  for (const name of [...SFX, 'music']) {
    raw[name] = fetch(DIR + name + '.mp3')
      .then(r => (r.ok ? r.arrayBuffer() : null))
      .catch(() => null);
  }

  let ctx = null, sfxBus = null, musicBus = null, musicFilter = null;
  const buffers = {};              // name -> { buffer, offset }
  const elements = {};             // name -> HTMLAudioElement（退路）
  const ready = {};                // name -> Promise
  let held = false;                // 暂停或切到后台
  let bright = true;               // false：撞了之后压低、闷住配乐
  let musicWanted = false, musicPlaying = false, musicTimer = 0;
  let musicNodes = [];

  function useElement(name) {
    const a = new Audio(DIR + name + '.mp3');
    a.preload = 'auto';
    elements[name] = a;
  }

  // 跳过文件开头的静音，按下去立刻出声
  function leadIn(buffer) {
    const data = buffer.getChannelData(0);
    const limit = Math.min(data.length, buffer.sampleRate * 0.25);
    for (let i = 0; i < limit; i++) {
      if (Math.abs(data[i]) > 0.012) return Math.max(0, i / buffer.sampleRate - 0.002);
    }
    return 0;
  }

  function prepare(name) {
    ready[name] = raw[name].then(data => {
      if (!data || !ctx) { useElement(name); return; }
      return new Promise((resolve, reject) => ctx.decodeAudioData(data, resolve, reject))
        .then(buffer => { buffers[name] = { buffer, offset: name === 'music' ? 0 : leadIn(buffer) }; })
        .catch(() => useElement(name));
    });
    return ready[name];
  }

  function unlock() {
    if (ctx) {
      if (ctx.state === 'suspended' && !held) ctx.resume().catch(() => {});
      return;
    }
    if (ready.music) return;       // 没有 WebAudio 的浏览器：已经走了退路
    const AC = window.AudioContext || window.webkitAudioContext;
    if (AC) {
      try {
        ctx = new AC();
        sfxBus = ctx.createGain();
        sfxBus.connect(ctx.destination);
        musicFilter = ctx.createBiquadFilter();
        musicFilter.type = 'lowpass';
        musicFilter.frequency.value = 20000;
        musicBus = ctx.createGain();
        musicBus.gain.value = MUSIC_VOL;
        musicBus.connect(musicFilter);
        musicFilter.connect(ctx.destination);
        if (ctx.state === 'suspended') ctx.resume().catch(() => {});
      } catch (e) { ctx = null; }
    }
    for (const name of SFX) prepare(name);
    prepare('music').then(() => { if (musicWanted) startMusic(); });
  }

  function playNow(name, rate, gain) {
    const volume = (VOL[name] || 0.5) * gain;
    const b = buffers[name];
    if (b && ctx) {
      const src = ctx.createBufferSource();
      src.buffer = b.buffer;
      src.playbackRate.value = rate;
      const g = ctx.createGain();
      g.gain.value = volume;
      src.connect(g);
      g.connect(sfxBus);
      src.start(0, b.offset);
    } else if (elements[name]) {
      const a = elements[name].cloneNode();
      a.volume = Math.min(1, volume);
      a.preservesPitch = false;
      a.playbackRate = rate;
      a.play().catch(() => {});
    }
  }

  function play(name, opts) {
    if (!settings.sfx || held || !ready[name]) return;
    const rate = (opts && opts.rate) || 1, gain = (opts && opts.gain) || 1;
    if (buffers[name] || elements[name]) { playNow(name, rate, gain); return; }
    // 还在解码（多半是开局第一声）：解完马上补上，太迟就算了
    const asked = performance.now();
    ready[name].then(() => { if (performance.now() - asked < 500 && !held) playNow(name, rate, gain); });
  }

  // ---- 配乐
  function spawnLoop(at, offset, fadeIn) {
    const src = ctx.createBufferSource();
    src.buffer = buffers.music.buffer;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, at);
    g.gain.linearRampToValueAtTime(1, at + fadeIn);
    src.connect(g);
    g.connect(musicBus);
    src.start(at, offset);
    const node = { src, g };
    musicNodes.push(node);
    src.onended = () => { musicNodes = musicNodes.filter(n => n !== node); };
    const next = at + (LOOP_END - offset);
    musicTimer = setTimeout(() => { if (musicPlaying) spawnLoop(next, LOOP_START, 0.012); },
      Math.max(0, (next - ctx.currentTime - 1) * 1000));
  }

  function startMusic() {
    musicWanted = true;
    if (!settings.music || musicPlaying) return;
    if (buffers.music && ctx) {
      musicPlaying = true;
      spawnLoop(ctx.currentTime + 0.05, 0, 0.5);
    } else if (elements.music) {
      musicPlaying = true;
      const a = elements.music;
      a.loop = true;
      a.volume = MUSIC_VOL * (bright ? 1 : 0.4);
      if (!held) a.play().catch(() => {});
    }
  }

  function stopMusic() {
    if (!musicPlaying) return;
    musicPlaying = false;
    clearTimeout(musicTimer);
    if (ctx) {
      const now = ctx.currentTime;
      for (const n of musicNodes) {
        n.g.gain.cancelScheduledValues(now);
        n.g.gain.setTargetAtTime(0, now, 0.08);
        n.src.stop(now + 0.5);
      }
    }
    musicNodes = [];
    if (elements.music) elements.music.pause();
  }

  // 撞上之后把配乐压低闷住，重开再放开
  function mood(up) {
    bright = up;
    if (ctx && musicBus) {
      const now = ctx.currentTime;
      musicBus.gain.setTargetAtTime(MUSIC_VOL * (up ? 1 : 0.45), now, up ? 0.15 : 0.3);
      musicFilter.frequency.setTargetAtTime(up ? 20000 : 650, now, up ? 0.1 : 0.25);
    }
    if (elements.music) elements.music.volume = MUSIC_VOL * (up ? 1 : 0.4);
  }

  // 暂停或切到后台时整体静音
  function hold(on) {
    held = on;
    if (ctx) (on ? ctx.suspend() : ctx.resume()).catch(() => {});
    if (elements.music && musicPlaying) {
      if (on) elements.music.pause(); else elements.music.play().catch(() => {});
    }
  }

  function toggle(kind) {
    settings[kind] = !settings[kind];
    save();
    if (kind === 'music') { if (settings.music) { if (musicWanted) startMusic(); } else stopMusic(); }
    return settings[kind];
  }

  function setAll(on) {
    if (settings.sfx !== on) toggle('sfx');
    if (settings.music !== on) toggle('music');
  }

  return { unlock, play, startMusic, stopMusic, mood, hold, toggle, setAll, settings };
})();
