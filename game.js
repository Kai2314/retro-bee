(() => {
'use strict';
const W = 360, H = 520;
const cv = document.getElementById('game');
const ctx = cv.getContext('2d');
ctx.imageSmoothingEnabled = false;
const $ = id => document.getElementById(id);

// ---------- storage ----------
let hi = +(localStorage.getItem('bee_hi') || 0);
let muted = localStorage.getItem('bee_mute') === '1';

// ---------- audio ----------
let AC = null;
function audioInit() {
  if (!AC) { try { AC = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) {} }
  if (AC && AC.state === 'suspended') AC.resume();
}
function tone(freq, dur, type = 'square', vol = 0.08, slide = 0, delay = 0) {
  if (muted || !AC) return;
  const t = AC.currentTime + delay;
  const o = AC.createOscillator(), g = AC.createGain();
  o.type = type; o.frequency.setValueAtTime(freq, t);
  if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(30, freq + slide), t + dur);
  g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
  o.connect(g); g.connect(AC.destination); o.start(t); o.stop(t + dur + 0.02);
}
function noise(dur, vol = 0.12) {
  if (muted || !AC) return;
  const n = Math.floor(AC.sampleRate * dur), b = AC.createBuffer(1, n, AC.sampleRate), d = b.getChannelData(0);
  for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / n);
  const s = AC.createBufferSource(), g = AC.createGain();
  s.buffer = b; g.gain.value = vol; s.connect(g); g.connect(AC.destination); s.start();
}
const sfx = {
  shoot: () => tone(880, 0.07, 'square', 0.04, -500),
  boom: () => { noise(0.25, 0.14); tone(160, 0.2, 'sawtooth', 0.06, -100); },
  hurt: () => { noise(0.5, 0.2); tone(300, 0.5, 'sawtooth', 0.1, -250); },
  power: () => [523, 659, 784, 1046].forEach((f, i) => tone(f, 0.09, 'square', 0.07, 0, i * 0.07)),
  clear: () => [523, 659, 784, 1046, 784, 1046, 1318].forEach((f, i) => tone(f, 0.14, 'square', 0.08, 0, i * 0.11)),
  over: () => [392, 330, 262, 196].forEach((f, i) => tone(f, 0.3, 'triangle', 0.12, 0, i * 0.25)),
  start: () => [262, 392, 523].forEach((f, i) => tone(f, 0.1, 'square', 0.07, 0, i * 0.08)),
};

// ---------- sprites (1 = pixel) ----------
const mk = rows => rows.map(r => r.split('').map(c => c === '#' ? 1 : 0));
const SPR = {
  a: [mk(['..#.....#..', '...#...#...', '..#######..', '.##.###.##.', '###########', '#.#######.#', '#.#.....#.#', '...##.##...']),
      mk(['..#.....#..', '#..#...#..#', '#.#######.#', '###.###.###', '###########', '.#########.', '..#.....#..', '.#.......#.'])],
  b: [mk(['...####...', '.########.', '##########', '###..##..#', '##########', '..##..##..', '.##.##.##.', '##......##']),
      mk(['...####...', '.########.', '##########', '###..##..#', '##########', '.###..###.', '##..##..##', '.#......#.'])],
  c: [mk(['.#.....#.', '..#...#..', '.#######.', '##.###.##', '#########', '#.#####.#', '#.#...#.#', '..##.##..']),
      mk(['.#.....#.', '#.#...#.#', '#########', '###.#.###', '#########', '.#######.', '..#...#..', '.#.....#.'])],
  ship: mk(['.......#.......', '......###......', '......###......', '.#....###....#.', '.#...#####...#.', '.##.#######.##.', '###############', '###############', '##.####.####.##', '#...##...##...#']),
  heart: mk(['.##.##.', '#######', '#######', '#######', '.#####.', '..###..', '...#...']),
};
const BOSS = mk(['..#..............#..','...#............#...','..################..','.##################.','####..########..####','####..########..####','####################','.##################.','..##.##########.##..','..#..#........#..#..','.##..##......##..##.']);
const MAXLEVEL = 30;
let boss = null;
const PAL = { a: '#ff5a5a', b: '#5aff7a', c: '#ffb43a' };
function drawSpr(s, x, y, px, color) {
  ctx.fillStyle = color;
  for (let j = 0; j < s.length; j++) for (let i = 0; i < s[j].length; i++)
    if (s[j][i]) ctx.fillRect(Math.round(x + i * px), Math.round(y + j * px), px, px);
}
const sw = s => s[0].length, sh = s => s.length;

// ---------- state ----------
let state = 'title'; // + win // title playing paused over
let score, level, lives, ship, bullets, ebullets, enemies, drops, parts, stars;
let fdir, fx, fy, ftimer, frame, shootCd, eShootCd, diveCd, bannerT, bannerText, dbl, shield, invul, t0 = 0;
let targetX = W / 2, shake = 0;

stars = Array.from({ length: 60 }, () => ({ x: Math.random() * W, y: Math.random() * H, s: 0.3 + Math.random() * 1.2, c: Math.random() < .2 ? '#8af' : '#fff' }));

function newGame() {
  score = 0; level = 1; lives = 4; dbl = 0; shield = 0; invul = 0;
  ship = { x: W / 2, y: H - 44 };
  bullets = []; ebullets = []; drops = []; parts = [];
  startLevel();
  state = 'playing'; sfx.start(); updateHud();
}
function startLevel() {
  boss = null;
  if (level % 5 === 0) {
    const hp = 25 + level * 3;
    boss = { x: W / 2 - 70, y: -90, w: 140, h: 77, hp, max: hp, dir: 1, cd: 2, t: 0, drops: 3, flash: 0 };
    enemies = []; fdir = 1; fx = 20; fy = 24; ebullets = []; drops = []; shootCd = 0; eShootCd = 99; diveCd = 99;
    bannerT = 2.2; bannerText = '第 ' + level + ' 關 大魔王!';
    return;
  }
  const rows = Math.min(3 + Math.ceil(level / 2), 5), cols = Math.min(5 + Math.floor(level / 3), 7);
  enemies = [];
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++)
    enemies.push({ r, c, type: ['a', 'b', 'c'][r % 3], dive: false, x: 0, y: 0, alive: true, hp: 1 });
  fdir = 1; fx = 20; fy = 24; ftimer = 0; frame = 0; ebullets = []; drops = [];
  shootCd = 0; eShootCd = 2.5; diveCd = Math.max(4 - level * .2, 2) + 3;
  bannerT = 1.8; bannerText = '第 ' + level + ' 關';
}
const GX = 38, GY = 32; // grid spacing
function slotPos(e) { return { x: fx + e.c * GX, y: fy + e.r * GY }; }

function updateHud() {
  $('score').textContent = score; $('hi').textContent = hi; $('level').textContent = level;
  $('hearts').textContent = '❤️'.repeat(Math.max(lives, 0)) + '🖤'.repeat(Math.max(4 - lives, 0));
  let b = ''; if (dbl > 0) b += '雙倍 ' + Math.ceil(dbl) + '秒\n'; if (shield > 0) b += '🛡️ ' + Math.ceil(shield) + '秒';
  $('buffs').textContent = b; $('buffs').style.whiteSpace = 'pre';
  $('muteBtn').textContent = muted ? '🔇' : '🔊';
}
function addScore(n) { score += n; if (score > hi) { hi = score; localStorage.setItem('bee_hi', hi); } }

function burst(x, y, color, n = 12) {
  for (let i = 0; i < n; i++) { const a = Math.random() * 6.28, v = 40 + Math.random() * 120;
    parts.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: .5 + Math.random() * .3, color }); }
}

function hitPlayer() {
  if (invul > 0) return;
  if (shield > 0) { shield = 0; invul = 1; sfx.boom(); burst(ship.x, ship.y, '#6cf', 16); return; }
  lives--; invul = 2; shake = .4; sfx.hurt(); burst(ship.x, ship.y, '#fff', 24);
  dbl = 0; ebullets = [];
  enemies.forEach(e => { if (e.dive) { e.dive = false; } });
  if (lives <= 0) { state = 'over'; sfx.over(); }
  updateHud();
}

function update(dt) {
  if (state !== 'playing') return;
  // ship follows finger smoothly
  const sp = 520 * dt, dx = targetX - ship.x;
  ship.x += Math.abs(dx) < sp ? dx : Math.sign(dx) * sp;
  ship.x = Math.max(16, Math.min(W - 16, ship.x));
  if (invul > 0) invul -= dt;
  if (dbl > 0) { dbl -= dt; if (dbl <= 0) updateHud(); }
  if (shield > 0) { shield -= dt; if (shield <= 0) updateHud(); }
  if (bannerT > 0) bannerT -= dt;

  // auto fire
  shootCd -= dt;
  if (shootCd <= 0 && bannerT < 1.2) {
    shootCd = 0.32;
    if (dbl > 0) { bullets.push({ x: ship.x - 9, y: ship.y - 8 }, { x: ship.x + 9, y: ship.y - 8 }); }
    else bullets.push({ x: ship.x, y: ship.y - 10 });
    sfx.shoot();
  }
  bullets.forEach(b => b.y -= 460 * dt);
  bullets = bullets.filter(b => b.y > -10);

  // boss
  if (boss) {
    boss.t += dt; if (boss.flash > 0) boss.flash -= dt;
    if (boss.y < 34) boss.y += 60 * dt;
    else if (bannerT <= 0.8) {
      const sp = 45 + level * 2 + (boss.hp < boss.max / 2 ? 30 : 0);
      boss.x += boss.dir * sp * dt;
      if (boss.x < 8) { boss.x = 8; boss.dir = 1; } if (boss.x + boss.w > W - 8) { boss.x = W - 8 - boss.w; boss.dir = -1; }
      boss.cd -= dt;
      if (boss.cd <= 0 && bannerT <= 0) {
        const rage = boss.hp < boss.max / 2;
        boss.cd = Math.max((rage ? 1.5 : 2.2) - level * .02, 1.0);
        const cx = boss.x + boss.w / 2, cy = boss.y + boss.h;
        const n = rage ? 5 : 3;
        for (let i = 0; i < n; i++) ebullets.push({ x: cx, y: cy, vx: (i - (n - 1) / 2) * 35 });
      }
    }
    for (const b of bullets) {
      if (b.dead || boss.y < 0) continue;
      if (b.x > boss.x && b.x < boss.x + boss.w && b.y > boss.y && b.y < boss.y + boss.h) {
        b.dead = true; boss.hp--; boss.flash = .08; addScore(5); sfx.shoot();
        burst(b.x, b.y, '#fff', 2);
        if (boss.drops > 0 && boss.hp < boss.max * boss.drops / 4) { boss.drops--; drops.push({ x: boss.x + boss.w / 2, y: boss.y + boss.h, kind: Math.random() < .5 ? 'D' : 'S' }); }
        if (boss.hp <= 0) { sfx.boom(); shake = .6; for (let i = 0; i < 8; i++) burst(boss.x + Math.random() * boss.w, boss.y + Math.random() * boss.h, ['#f55', '#ff6', '#fff'][i % 3], 14); addScore(500 + level * 20); boss.dead = true; boss.hp = 0; updateHud(); break; }
      }
    }
    bullets = bullets.filter(b => !b.dead);
  }
  // formation
  const alive = enemies.filter(e => e.alive);
  const inForm = alive.filter(e => !e.dive);
  const speed = (22 + level * 3 + (1 - alive.length / (enemies.length)) * 30);
  if (bannerT <= 0.8) fx += fdir * speed * dt;
  if (inForm.length) {
    const minC = Math.min(...inForm.map(e => e.c)), maxC = Math.max(...inForm.map(e => e.c));
    if (fx + minC * GX < 10 && fdir < 0) { fdir = 1; fy += 10 + Math.min(level, 6); }
    if (fx + maxC * GX + 32 > W - 10 && fdir > 0) { fdir = -1; fy += 10 + Math.min(level, 6); }
  }
  frame = Math.floor(performance.now() / 500) % 2;
  const bottomRow = inForm.length ? Math.max(...inForm.map(e => e.r)) : 0;
  if (fy + bottomRow * GY + 26 > ship.y - 30) { // reached bottom: lose a life, push back
    fy = 24; hitPlayer(); if (state !== 'playing') return;
  }

  // dives
  diveCd -= dt;
  if (diveCd <= 0 && bannerT <= 0 && inForm.length > 2) {
    diveCd = Math.max(5.5 - level * .35, 2.2) + Math.random() * 2;
    const e = inForm[Math.floor(Math.random() * inForm.length)];
    const p = slotPos(e); e.dive = true; e.x = p.x; e.y = p.y; e.t = 0; e.x0 = p.x; e.ph = Math.random() * 6;
    e.dir = e.x0 < W / 2 ? 1 : -1;
  }
  alive.forEach(e => {
    if (e.dive) {
      e.t += dt; e.y += (80 + level * 6) * dt;
      e.x = e.x0 + Math.sin(e.t * 2.5 + e.ph) * 50 * e.dir + (ship.x - e.x0) * Math.min(e.t / 6, .5);
      if (e.y > H + 20) { e.dive = false; }
    } else { const p = slotPos(e); e.x = p.x; e.y = p.y; }
  });

  // enemy shooting
  eShootCd -= dt;
  if (eShootCd <= 0 && bannerT <= 0 && alive.length) {
    eShootCd = Math.max(2.6 - level * .15, 1.1) + Math.random() * 1.2;
    const bys = {}; inForm.forEach(e => { if (!bys[e.c] || e.r > bys[e.c].r) bys[e.c] = e; });
    const arr = Object.values(bys); const s = arr[Math.floor(Math.random() * arr.length)];
    if (s) ebullets.push({ x: s.x + 16, y: s.y + 24 });
  }
  ebullets.forEach(b => { b.y += (120 + level * 8) * dt; if (b.vx) b.x += b.vx * dt; });
  ebullets = ebullets.filter(b => b.y < H + 10 && b.x > -10 && b.x < W + 10);

  // bullets vs enemies
  for (const b of bullets) for (const e of alive) {
    if (!e.alive || b.dead) continue;
    if (b.x > e.x - 2 && b.x < e.x + 34 && b.y > e.y && b.y < e.y + 26) {
      b.dead = true; e.alive = false; sfx.boom();
      burst(e.x + 16, e.y + 12, PAL[e.type]); addScore(e.dive ? 30 : 10 * (e.r < 1 ? 3 : 1)); 
      if (Math.random() < (level < 3 ? .16 : .12)) drops.push({ x: e.x + 16, y: e.y + 10, kind: Math.random() < .5 ? 'D' : 'S' });
      updateHud();
    }
  }
  bullets = bullets.filter(b => !b.dead);

  // hits on player
  for (const b of ebullets) if (Math.abs(b.x - ship.x) < 11 && Math.abs(b.y - ship.y) < 14) { b.y = H + 99; hitPlayer(); }
  for (const e of alive) if (e.alive && e.dive && Math.abs(e.x + 16 - ship.x) < 22 && Math.abs(e.y + 12 - ship.y) < 20) {
    e.alive = false; burst(e.x + 16, e.y + 12, PAL[e.type]); hitPlayer();
  }
  if (state !== 'playing') return;

  // drops
  drops.forEach(d => d.y += 90 * dt);
  for (const d of drops) if (Math.abs(d.x - ship.x) < 22 && Math.abs(d.y - ship.y) < 22) {
    d.dead = true; sfx.power(); addScore(50);
    if (d.kind === 'D') dbl = 15; else shield = 15;
    updateHud();
  }
  drops = drops.filter(d => !d.dead && d.y < H + 20);

  parts.forEach(p => { p.x += p.vx * dt; p.y += p.vy * dt; p.life -= dt; });
  parts = parts.filter(p => p.life > 0);

  // level clear
  if (boss ? boss.dead : !enemies.some(e => e.alive)) {
    if (level >= MAXLEVEL) { state = 'win'; sfx.clear(); updateHud(); return; }
    level++; addScore(100); sfx.clear(); if (lives < 4 && level % 3 === 1) lives++;
    startLevel(); updateHud();
  }
}

// ---------- drawing ----------
function text(s, x, y, size, color, align = 'center') {
  ctx.font = 'bold ' + size + 'px "Courier New",monospace'; ctx.textAlign = align;
  ctx.fillStyle = '#000'; ctx.fillText(s, x + 2, y + 2); ctx.fillStyle = color; ctx.fillText(s, x, y);
}
function draw(now) {
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.fillStyle = '#000'; ctx.fillRect(0, 0, W, H);
  if (shake > 0) ctx.translate((Math.random() - .5) * 8, (Math.random() - .5) * 8);
  stars.forEach(s => { if (state === 'playing') { s.y += s.s * .5; if (s.y > H) { s.y = 0; s.x = Math.random() * W; } }
    ctx.fillStyle = s.c; ctx.fillRect(s.x | 0, s.y | 0, s.s > 1 ? 2 : 1, s.s > 1 ? 2 : 1); });

  if (state === 'title') {
    text('復古小蜜蜂', W / 2, 150, 44, '#ffe04a');
    text('RETRO BEE', W / 2, 190, 26, '#5aff7a');
    drawSpr(SPR.a[Math.floor(now / 500) % 2], W / 2 - 55, 230, 5, PAL.a);
    drawSpr(SPR.ship, W / 2 - 37, 370, 5, '#fff');
    text('手指在螢幕左右拖曳移動', W / 2, 310, 20, '#9cf');
    text('子彈會自動發射', W / 2, 336, 20, '#9cf');
    if (Math.floor(now / 500) % 2) text('點一下螢幕開始', W / 2, 460, 28, '#fff');
    if (hi) text('最高分 ' + hi, W / 2, 495, 20, '#ffe04a');
    return;
  }

  if (boss && !boss.dead) {
    drawSpr(BOSS, boss.x, boss.y, 7, boss.flash > 0 ? '#fff' : (boss.hp < boss.max / 2 ? '#ff4a4a' : '#c050ff'));
    ctx.fillStyle = '#400'; ctx.fillRect(40, 6, W - 80, 8);
    ctx.fillStyle = '#f33'; ctx.fillRect(40, 6, (W - 80) * boss.hp / boss.max, 8);
  }
  // enemies
  enemies.forEach(e => { if (e.alive) drawSpr(SPR[e.type][frame], e.x, e.y, 3, PAL[e.type]); });
  // drops
  drops.forEach(d => {
    ctx.fillStyle = d.kind === 'D' ? '#f4f' : '#4cf'; ctx.fillRect(d.x - 14, d.y - 14, 28, 28);
    ctx.fillStyle = '#000'; ctx.fillRect(d.x - 11, d.y - 11, 22, 22);
    text(d.kind === 'D' ? '2X' : '盾', d.x, d.y + 7, 16, d.kind === 'D' ? '#f4f' : '#4cf');
  });
  // bullets
  ctx.fillStyle = '#fff'; bullets.forEach(b => ctx.fillRect(b.x - 2, b.y - 6, 4, 12));
  ctx.fillStyle = '#ff6'; ebullets.forEach(b => { ctx.fillRect(b.x - 3, b.y - 6, 6, 12); });
  // ship
  if (state !== 'over' && state !== 'win' && (invul <= 0 || Math.floor(now / 80) % 2)) {
    drawSpr(SPR.ship, ship.x - 22, ship.y - 15, 3, dbl > 0 ? '#f9f' : '#fff');
  }
  if (shield > 0 && state !== 'over') {
    ctx.strokeStyle = (shield < 3 && Math.floor(now / 150) % 2) ? '#235' : '#4cf'; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.arc(ship.x, ship.y, 28, 0, 6.3); ctx.stroke();
  }
  parts.forEach(p => { ctx.fillStyle = p.color; ctx.fillRect(p.x | 0, p.y | 0, 3, 3); });

  if (bannerT > 0 && state === 'playing') text(bannerText, W / 2, H / 2, 44, '#ffe04a');
  if (state === 'playing' && ship) { // finger hint line
    ctx.fillStyle = '#223'; ctx.fillRect(0, H - 8, W, 2);
  }
  if (state === 'paused') {
    ctx.fillStyle = 'rgba(0,0,0,.65)'; ctx.fillRect(0, 0, W, H);
    text('休息一下', W / 2, H / 2 - 20, 44, '#ffe04a');
    text('點一下螢幕繼續', W / 2, H / 2 + 30, 24, '#fff');
  }
  if (state === 'win') {
    ctx.fillStyle = 'rgba(0,0,0,.7)'; ctx.fillRect(0, 0, W, H);
    text('恭喜通關!', W / 2, H / 2 - 80, 48, '#ffe04a');
    text('30 關全部完成', W / 2, H / 2 - 30, 28, '#5aff7a');
    text('總分 ' + score, W / 2, H / 2 + 15, 28, '#fff');
    text('最高分 ' + hi, W / 2, H / 2 + 52, 24, '#ffe04a');
    if (Math.floor(now / 500) % 2) text('點一下再玩一次', W / 2, H / 2 + 110, 26, '#5aff7a');
  }
  if (state === 'over') {
    ctx.fillStyle = 'rgba(0,0,0,.7)'; ctx.fillRect(0, 0, W, H);
    text('遊戲結束', W / 2, H / 2 - 70, 44, '#f55');
    text('本次分數 ' + score, W / 2, H / 2 - 20, 28, '#fff');
    text('最高分 ' + hi, W / 2, H / 2 + 20, 28, '#ffe04a');
    if (Math.floor(now / 500) % 2) text('點一下再玩一次', W / 2, H / 2 + 90, 26, '#5aff7a');
  }
}

// ---------- loop ----------
let last = performance.now();
function loop(now) {
  const dt = Math.min((now - last) / 1000, 0.05); last = now;
  if (shake > 0) shake -= dt;
  update(dt); draw(now);
  requestAnimationFrame(loop);
}

// ---------- input ----------
function toGameX(clientX) {
  const r = cv.getBoundingClientRect(), s = Math.min(r.width / W, r.height / H);
  return (clientX - (r.left + (r.width - W * s) / 2)) / s;
}
let overLock = 0;
cv.addEventListener('pointerdown', e => {
  e.preventDefault(); audioInit();
  if (state === 'title') { newGame(); }
  else if (state === 'over' || state === 'win') { if (performance.now() > overLock) newGame(); }
  else if (state === 'paused') { state = 'playing'; }
  targetX = toGameX(e.clientX);
  try { cv.setPointerCapture(e.pointerId); } catch (_) {}
});
cv.addEventListener('pointermove', e => { e.preventDefault(); targetX = toGameX(e.clientX); });
['touchstart', 'touchmove'].forEach(n => document.addEventListener(n, e => e.preventDefault(), { passive: false }));
document.addEventListener('contextmenu', e => e.preventDefault());
document.addEventListener('gesturestart', e => e.preventDefault());

function togglePause() {
  audioInit();
  if (state === 'playing') state = 'paused'; else if (state === 'paused') state = 'playing';
}
$('pauseBtn').addEventListener('click', togglePause);
$('muteBtn').addEventListener('click', () => {
  audioInit(); muted = !muted; localStorage.setItem('bee_mute', muted ? '1' : '0'); updateHud();
  if (!muted) tone(660, .1, 'square', .08);
});
document.addEventListener('visibilitychange', () => { if (document.hidden && state === 'playing') state = 'paused'; });
window.addEventListener('keydown', e => { if (e.key === 'ArrowLeft') targetX -= 30; if (e.key === 'ArrowRight') targetX += 30;
  if (e.key === ' ' || e.key === 'p') { if (state === 'title' || state === 'over' || state === 'win') { audioInit(); newGame(); } else togglePause(); } });

// stop accidental instant restart right after game over
const _origHit = hitPlayer;
setInterval(() => { if ((state === 'over' || state === 'win') && !overLock) overLock = performance.now() + 1200; if (state !== 'over' && state !== 'win') overLock = 0; }, 100);

score = 0; level = 1; lives = 4; ship = { x: W / 2, y: H - 44 }; bullets = []; ebullets = []; enemies = []; drops = []; parts = [];
frame = 0; invul = 0; dbl = 0; shield = 0; bannerT = 0;
updateHud();
requestAnimationFrame(loop);
if ('serviceWorker' in navigator) window.addEventListener('load', () => navigator.serviceWorker.register('service-worker.js').catch(() => {}));
})();


