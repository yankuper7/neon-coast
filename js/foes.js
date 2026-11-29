/* חוף ניאון – אויבים ובוסים, חפצים על הכביש, מפגעים (שמן ומוקשים), שדרוגים וניטרו */
'use strict';
(() => {
  const NC = window.NC, G = NC.G, M = NC.map, W = NC.world, Fx = NC.fx, T = M.T, N = M.N;
  const { clamp, rand, pick, angDiff, TAU } = NC;
  const DIRS = W.DIRS;

  // ---------------- שדרוגים (נקנים במוסך של מיקי, וחלים על כל רכב שהשחקן נוהג בו) ----------------
  const UPS = NC.UPS = [
    { id: 'nitro', icon: '⚡', name: 'Nitro', price: [2000, 4500, 8000], desc: ['Hold Shift (or tap ⚡) for a burst of speed. The tank refills by itself.', 'A bigger tank: 3.5 seconds of boost.', 'The biggest tank: 4.5 seconds, and it refills faster.'] },
    { id: 'ram', icon: '🐏', name: 'Ram Bar', price: [1800, 4500], desc: ['Steel on the nose: your hits do 50% more damage and hurt you 25% less.', 'Double damage to whatever you ram, and you take almost half.'] },
    { id: 'armor', icon: '🛡', name: 'Armor Plating', price: [2000, 5000], desc: ['Every car you drive takes 22% less damage.', 'Heavy plating: 40% less damage from everything.'] },
    { id: 'tires', icon: '🛞', name: 'All-Weather Tires', price: [1500], desc: ['Full grip on wet roads, and sand and grass barely slow you down.'] },
    { id: 'scanner', icon: '📡', name: 'Police Scanner', price: [3000], desc: ['Patrol cars always show on the radar, the police lose you 25% faster, and spray shops cost half.'] },
  ];
  const NITRO_CAP = [0, 2.5, 3.5, 4.5], NITRO_FILL = [0, 10, 9, 7];
  const price = (v) => Math.round(v * (G.mode === 'legend' ? 1.25 : 1) / 50) * 50;
  function shopList() {
    return UPS.map((u) => { const lv = G.ups[u.id] || 0, max = u.price.length; return { id: u.id, icon: u.icon, name: u.name, lv, max, cost: lv < max ? price(u.price[lv]) : 0, desc: u.desc[Math.min(lv, max - 1)], owned: lv >= max }; });
  }
  function buy(id) {
    const u = UPS.find((q) => q.id === id); if (!u) return false;
    const lv = G.ups[id] || 0; if (lv >= u.price.length) return false;
    const cost = price(u.price[lv]); if (G.money < cost) return false;
    G.money -= cost; G.stats.spent = (G.stats.spent || 0) + cost; G.ups[id] = lv + 1;
    if (id === 'nitro') G.nitro = 1;
    NC.saveGame();
    return true;
  }
  const upsOwned = () => UPS.reduce((n, u) => n + (G.ups[u.id] || 0), 0);
  const upsTotal = UPS.reduce((n, u) => n + u.price.length, 0);

  // ---------------- ניטרו ----------------
  let nosCar = null, nosSnd = 0;
  function nitro(dt) {
    const P = G.player, c = P.car, lv = G.ups.nitro, I = NC.input;
    let on = false;
    if (c && !G.dead && !G.attract && I.nitro && c.thr > 0.2 && !(c.burnT > 0)) {
      if (G.nitroBonus > 0) { G.nitroBonus = Math.max(0, G.nitroBonus - dt); on = true; }
      else if (lv && G.nitro > 0 && (G.nitroOn || G.nitro > 0.15)) { G.nitro = Math.max(0, G.nitro - dt / NITRO_CAP[lv]); on = true; } // לא מתחילים על מכל כמעט ריק
    }
    if (!on && lv && !(c && I.nitro)) G.nitro = Math.min(1, G.nitro + dt / NITRO_FILL[lv]);
    if (on !== G.nitroOn) { G.nitroOn = on; if (on) { NC.Sound.play('nitro'); G.kick = Math.max(G.kick, 0.7); NC.ui.buzz(40); } else NC.Sound.play('nitroOff'); }
    if (nosCar && nosCar !== c) nosCar.nos = false;
    nosCar = c; if (c) c.nos = on;
    if (!on) return;
    G.stats.nitro = (G.stats.nitro || 0) + dt; G.shake = Math.max(G.shake, 1.8);
    nosSnd -= dt; if (nosSnd <= 0) { nosSnd = 0.22; NC.Sound.play('nitroLoop'); }
    // להבות כחולות מהאגזוז
    const fx = Math.cos(c.ang), fy = Math.sin(c.ang), bx = c.x - fx * c.d.len * 0.52, by = c.y - fy * c.d.len * 0.52;
    for (const s of [-1, 1]) {
      const p = Fx.add(bx - fy * s * 6, by + fx * s * 6, -fx * rand(120, 220) + c.vx * 0.5, -fy * rand(120, 220) + c.vy * 0.5, rand(0.14, 0.26), rand(3, 5.5), Math.random() < 0.5 ? '#6ad8ff' : '#b8f0ff', 10, 1, true, 0);
      p.drag = 3;
    }
  }

  // ---------------- חפצים על הכביש ----------------
  // 🔧 תיקון · ⚡ ניטרו · 💵 מזומן · 🛡 מגן · 🍩 שוחד (מוריד כוכב). המקומות קבועים, והחפץ חוזר אחרי כדקה
  const ITEM = NC.ITEM = {
    repair: { icon: '🔧', col: '#7cfc9a', w: 26 }, nitro: { icon: '⚡', col: '#19e3ff', w: 22 }, cash: { icon: '💵', col: '#ffe14d', w: 24 },
    shield: { icon: '🛡', col: '#9d5cff', w: 14 }, bribe: { icon: '🍩', col: '#ff9d3d', w: 14 },
  };
  const SPOTS = [];
  {
    const r = NC.rng(4242), tiles = M.straightTiles.slice();
    for (let n = tiles.length - 1; n > 0; n--) { const q = Math.floor(r() * (n + 1)), t = tiles[n]; tiles[n] = tiles[q]; tiles[q] = t; }
    const home = M.special.home;
    for (const [i, j] of tiles) {
      const x = (i + 0.5) * T, y = (j + 0.5) * T;
      if (SPOTS.length >= 30) break;
      if (Math.hypot(x - home.x, y - home.y) < 500 || SPOTS.some((s) => Math.hypot(s.x - x, s.y - y) < 6.5 * T)) continue;
      SPOTS.push({ x, y });
    }
  }
  function rollType() {
    let tot = 0; for (const k in ITEM) tot += ITEM[k].w;
    let v = Math.random() * tot;
    for (const k in ITEM) { v -= ITEM[k].w; if (v <= 0) return k; }
    return 'cash';
  }
  function drop(x, y, type, life) { const it = { x, y, type, cd: 0, temp: true, life: life || 40, born: G.time }; G.items.push(it); return it; }
  function take(it, P, c) {
    const type = it.type, pp = W.playerPos();
    let msg = '';
    if (type === 'repair') {
      if (c) { if (c.hp >= c.d.hp && !(c.burnT > 0)) return false; const fire = c.burnT > 0; c.burnT = 0; c.hp = Math.min(c.d.hp, Math.max(c.hp, 0) + c.d.hp * 0.45); msg = fire ? '🔧 Fire out! Car patched up' : '🔧 Car patched up'; NC.Sound.play('repair'); }
      else { if (P.hp >= 99) return false; P.hp = Math.min(100, P.hp + 40); msg = '🔧 First-aid kit: +40 health'; NC.Sound.play('heal'); }
    } else if (type === 'nitro') {
      if (!c) return false;
      G.nitro = 1; if (!G.ups.nitro) G.nitroBonus = 3;
      msg = G.ups.nitro ? '⚡ Nitro tank filled' : `⚡ Nitro canister – hold ${NC.ui.nitroKey()} to burn it!`;
    } else if (type === 'cash') {
      const v = 50 * Math.round(rand(2, 5)); G.money += v; G.stats.earned += v; W.addFloater(pp.x, pp.y - 30, '+$' + v, '#ffe14d'); NC.Sound.play('cash');
    } else if (type === 'shield') {
      if (!c) return false;
      c.shieldT = 8; msg = '🛡 Shield: nothing can scratch you for 8 seconds';
    } else if (type === 'bribe') {
      if (G.wanted > 0) { const n = G.wanted - 1; if (n <= 0) { W.clearWanted(false); msg = '🍩 Donuts for the whole precinct – the police forget you'; } else { G.wanted = n; G.starFlash = 1; msg = '🍩 A box of donuts: one star less'; } NC.Sound.play('clear'); }
      else { G.money += 75; G.stats.earned += 75; W.addFloater(pp.x, pp.y - 30, '+$75', '#ffe14d'); NC.Sound.play('cash'); }
    }
    G.stats.items = (G.stats.items || 0) + 1;
    NC.Sound.play('pickup'); Fx.sparkle(it.x, it.y, ITEM[type].col, 12);
    if (msg) NC.ui.toast(msg, 'good');
    return true;
  }
  let itemT = 0;
  function items(dt) {
    const P = G.player, c = P.car, pp = W.playerPos(), reach = c ? 42 : 30;
    for (let n = G.items.length - 1; n >= 0; n--) {
      const it = G.items[n];
      if (it.temp) { it.life -= dt; if (it.life <= 0) { G.items.splice(n, 1); continue; } }
      if (!it.type || G.attract || G.dead) continue;
      if (Math.abs(it.x - pp.x) < reach && Math.abs(it.y - pp.y) < reach && take(it, P, c)) { if (it.temp) G.items.splice(n, 1); else { it.type = null; it.cd = rand(55, 85); } }
    }
    itemT -= dt; if (itemT > 0) return;
    itemT = 1;
    for (const it of G.items) { if (it.temp || it.type) continue; it.cd -= 1; if (it.cd <= 0 && Math.hypot(it.x - pp.x, it.y - pp.y) > 700) { it.type = rollType(); it.born = G.time; } }
  }

  // ---------------- מפגעים: כתמי שמן ומוקשים ----------------
  let slipTip = false;
  function hazard(x, y, kind, owner) {
    if (M.tileAt(x, y) === M.WATER) return;
    G.hazards.push({ x, y, kind, r: kind === 'oil' ? 34 : 15, life: kind === 'oil' ? 16 : 22, max: kind === 'oil' ? 16 : 22, arm: kind === 'mine' ? 0.8 : 0, owner: owner || null });
    if (G.hazards.length > 36) G.hazards.shift();
  }
  function boom(h) { // מוקש מתפוצץ
    Fx.explosion(h.x, h.y, 0.6); G.skids.push({ scorch: true, x1: h.x, y1: h.y, r: 34, life: 40 });
    if (W.nearPlayer(h.x, h.y)) { NC.Sound.play('boom', 0.7, h.x); G.shake = Math.max(G.shake, 11); G.flash = Math.max(G.flash, 0.3); G.hitStop = Math.max(G.hitStop, 0.05); }
    for (const p of G.peds) { const d = Math.hypot(p.x - h.x, p.y - h.y); if (d < 90 && d > 0.1) W.knockPed(p, (p.x - h.x) / d * 200, (p.y - h.y) / d * 200); }
    const P = G.player; if (!P.car && Math.hypot(P.x - h.x, P.y - h.y) < 70) W.hurtPlayer(28);
  }
  function hazards(dt) {
    const H = G.hazards, P = G.player;
    for (let n = H.length - 1; n >= 0; n--) {
      const h = H[n]; h.life -= dt; if (h.arm > 0) h.arm -= dt;
      if (h.life <= 0) { H.splice(n, 1); continue; }
      for (const c of G.active) {
        if (c.dead || c === h.owner || (c.ai && c.ai.foe) || Math.abs(c.x - h.x) > 70 || Math.abs(c.y - h.y) > 70) continue;
        const d = Math.hypot(c.x - h.x, c.y - h.y);
        if (d > h.r + c.d.wid * 0.6) continue;
        const mine = P.car === c;
        if (h.kind === 'oil') {
          if (c.oilT > 0 || G.time - (c.oilAt || -9) < 3 || Math.hypot(c.vx, c.vy) < 70) continue;
          c.oilT = 1.2; c.oilAt = G.time; const s = c.steer > 0.1 ? 1 : c.steer < -0.1 ? -1 : (Math.random() < 0.5 ? 1 : -1); c.ang += s * 0.3;
          if (mine) { G.stats.slips = (G.stats.slips || 0) + 1; NC.Sound.play('slip'); NC.ui.buzz(60); if (!slipTip) { slipTip = true; NC.ui.toast('🛢 Oil! Steer around the dark puddles', 'warn'); } }
        } else if (h.arm <= 0) {
          boom(h);
          const k = d > 1 ? 1 / d : 0; c.vx += (c.x - h.x) * k * 220; c.vy += (c.y - h.y) * k * 220; c.parked = false;
          W.damageCar(c, 30 * (mine ? NC.diff().dmg : 1)); if (mine) W.hurtPlayer(6);
          H.splice(n, 1); break;
        }
      }
    }
  }

  // ---------------- אויבים ----------------
  // runner: בורח מהשחקן דרך הכבישים · slicker: בורח ושופך שמן · bruiser: רודף ונוגח
  // bull (בוס): מכוון, מסתער בקו ישר, ונשאר המום כשהוא נתקע בקיר · viper (בוס): בורח, מפזר שמן ומוקשים, ומדי פעם מסתובב לנגוח
  const pf = new Int16Array(N * N);
  let pfT = 0, foeN = 0, tips = {};
  const foeMul = () => NC.diff().foe;
  const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
  function make(c, kind, o) {
    o = o || {};
    const boss = kind === 'bull' || kind === 'viper', hp = (o.hp || c.d.hp) * (boss ? 0.75 + 0.25 * foeMul() : foeMul());
    c.driver = 'ai'; c.parked = false; c.tag = 'enemy';
    c.ai = W.newAI(o.dir != null ? o.dir : W.headingDir(c.ang), false);
    c.ai.cruise = 185;
    c.ai.foe = { kind, st: kind === 'bull' ? 'stalk' : kind === 'viper' ? 'flee' : kind === 'bruiser' ? 'hunt' : 'calm', t: 0, stT: 0, modeT: kind === 'viper' ? 9 : 0, armor: kind === 'bull' ? 0.5 : kind === 'viper' ? 0.6 : 1, boss, name: o.name || '', maxHp: hp, phase: 1, dropT: 1, tele: 0, hx: 0, top: o.top || 0.9, alert: false, hits: 0, charges: 0, escorts: 0, escort: !!o.escort };
    c.hp = hp; c.maxHp = hp;
    return c;
  }
  function calm(c) { // סוף המשימה: האויב חוזר להיות נהג רגיל
    if (!c.ai) return;
    const a = c.ai; a.foe = null; a.flee = null; a.rush = 0; a.tileKey = -1; a.dir = W.headingDir(c.ang); a.switched = true; a.plan = -1; a.cruise = rand(150, 200); c.boost = 1;
  }
  const toRoad = (c) => { const a = c.ai; a.tileKey = -1; a.dir = W.headingDir(c.ang); a.switched = true; a.plan = -1; a.revT = 0; a.passT = 0; };
  // רדיפה אחרי השחקן: רחוק – לאורך הכבישים, קרוב – ישר אליו
  function chase(c, dt, top, ram) {
    const a = c.ai, pp = W.playerPos(), P = G.player;
    const pvx = P.car ? P.car.vx : 0, pvy = P.car ? P.car.vy : 0, d = dist(c, pp);
    let tx = pp.x + pvx * 0.3, ty = pp.y + pvy * 0.3;
    const ti = Math.floor(c.x / T), tj = Math.floor(c.y / T);
    if (d > 300) {
      if (M.isRoad(ti, tj)) {
        let bi = ti, bj = tj, bd = pf[M.idx(ti, tj)];
        for (let s = 0; s < 2; s++) {
          let ni = bi, nj = bj;
          for (let k = 0; k < 4; k++) { const qi = bi + DIRS[k][0], qj = bj + DIRS[k][1]; if (M.isRoad(qi, qj)) { const fd = pf[M.idx(qi, qj)]; if (fd >= 0 && fd < bd) { bd = fd; ni = qi; nj = qj; } } }
          bi = ni; bj = nj;
        }
        tx = (bi + 0.5) * T; ty = (bj + 0.5) * T;
      } else { const [ri, rj] = M.nearestRoad(c.x, c.y); tx = (ri + 0.5) * T; ty = (rj + 0.5) * T; }
    }
    const diff = angDiff(Math.atan2(ty - c.y, tx - c.x), c.ang);
    c.hb = false; c.blink = 0;
    if (a.revT > 0) { a.revT -= dt; c.thr = -1; c.steer = diff > 0 ? -1 : 1; return d; }
    c.steer = clamp(diff * 2.6, -1, 1);
    if (!ram && d < 190) c.thr = c.speed > 30 ? -1 : 0;
    else if (Math.abs(diff) > 1.0 && c.speed > 170) { c.thr = -0.6; c.hb = Math.abs(diff) > 1.7; }
    else c.thr = c.speed > c.d.max * top ? 0 : 1;
    if (Math.abs(c.speed) < 22 && (ram || d > 210)) { a.stuckT += dt; if (a.stuckT > 1.2) { a.revT = 1; a.stuckT = 0; } } else a.stuckT = 0;
    return d;
  }
  const behind = (c, pp) => (pp.x - c.x) * Math.cos(c.ang) + (pp.y - c.y) * Math.sin(c.ang) < 0;
  function tip(key, text, kind) { if (tips[key]) return; tips[key] = 1; NC.ui.toast(text, kind || 'warn'); }

  function runner(c, f, dt) {
    const a = c.ai, pp = W.playerPos(), d = dist(c, pp);
    if (!f.alert && d < (G.player.car ? 640 : 230)) { // הבחין בשחקן (גם ברגל, מקרוב): מזנק מהמקום, כדי שלא ייתפס בעמידה
      f.alert = true; c.hb = false; c.vx = Math.cos(c.ang) * 150; c.vy = Math.sin(c.ang) * 150;
      W.addFloater(c.x, c.y - 34, '!', '#ff5252'); NC.Sound.play('alert', 1, c.x);
    }
    if (!f.alert) { c.thr = 0; c.steer = 0; c.hb = true; c.blink = 0; return; } // עד שהוא מבחין בשחקן – עומד בצד וממתין
    // מי שברח רחוק מאט, כדי שלא ייעלם; ואף פעם לא מהיר יותר מהרכב של השחקן
    const pc = G.player.car, top = Math.min(c.d.max * f.top, pc ? pc.d.max * 0.88 : 999);
    a.flee = pf; a.rush = d > 800 ? 210 : d > 500 ? top * 0.75 : top;
    W.aiDrive(c, dt);
    if (f.kind === 'slicker' && f.alert) {
      f.dropT -= dt;
      if (f.dropT <= 0 && d < 460 && behind(c, pp) && Math.abs(c.speed) > 90) { f.dropT = rand(1.3, 2); hazard(c.x - Math.cos(c.ang) * 46, c.y - Math.sin(c.ang) * 46, 'oil', c); if (W.nearPlayer(c.x, c.y)) NC.Sound.play('drop', 1, c.x); }
    }
  }
  function bruiser(c, f, dt) {
    if (f.st === 'back') { f.stT -= dt; c.thr = -1; c.steer = f.side || 1; c.hb = false; if (f.stT <= 0) f.st = 'hunt'; return; }
    c.boost = f.escort ? 1.05 : 1;
    chase(c, dt, f.top, !!G.player.car); // לא דורסים שחקן שהולך ברגל – מחכים שיחזור לרכב
  }
  // עד n מקומות פנויים על כביש ישר, במרחק נתון מנקודה – לאויבים שמגיעים ולערכות תיקון
  function spotsNear(p, min, max, n) {
    const all = [];
    for (const [i, j] of M.straightTiles) { const x = (i + 0.5) * T, y = (j + 0.5) * T, d = Math.hypot(x - p.x, y - p.y); if (d >= min && d <= max) all.push({ x, y }); }
    const out = [];
    while (all.length && out.length < n) {
      const s = all.splice(Math.floor(Math.random() * all.length), 1)[0];
      if (!G.cars.some((o) => Math.abs(o.x - s.x) < 100 && Math.abs(o.y - s.y) < 100) && !out.some((o) => Math.abs(o.x - s.x) < 130 && Math.abs(o.y - s.y) < 130)) out.push(s);
    }
    return out;
  }
  // תגבורת: רכבי נגיחה שמגיעים מרחוק. נרשמים במשימה כדי שיסומנו וינוקו בסופה
  function escorts(n, col) {
    const pp = W.playerPos(); let made = 0;
    for (const { x, y } of spotsNear(pp, 650, 1100, n)) {
      const c = W.makeCar(made % 2 ? 'muscle' : 'pickup', x, y, Math.atan2(pp.y - y, pp.x - x), { color: col || '#3a3f4a', driver: 'ai' });
      make(c, 'bruiser', { hp: 85, top: 0.86, escort: true });
      if (G.mission) (G.mission.extra || (G.mission.extra = [])).push(c);
      made++;
    }
    return made;
  }
  function phase(c, f, cuts) { // מעבר שלב לפי החיים שנשארו
    const hf = c.hp / f.maxHp; let ph = 1;
    for (const v of cuts) if (hf < v) ph++;
    if (ph > f.phase) { f.phase = ph; return true; }
    return false;
  }

  // --- הבוס הראשון: "שור הברזל" ---
  function bull(c, f, dt) {
    const a = c.ai, P = G.player, pp = W.playerPos(), d = dist(c, pp), k = foeMul();
    f.stT += dt; c.boost = 1; f.tele = 0;
    if (phase(c, f, [0.6, 0.28])) {
      NC.ui.toast(f.phase === 2 ? '🐂 The Bull is furious – it is calling for backup!' : '🐂 Last stand! The Bull charges twice in a row', 'warn'); NC.Sound.play('alert');
      if (f.phase === 2) escorts(2, '#59636e');
    }
    if (f.st === 'stun') { // נתקע בקיר: המום, חשוף, ומעלה עשן
      c.thr = 0; c.steer = 0; c.hb = true; f.armor = 2.6;
      if (Math.random() < dt * 9) Fx.smoke(c.x + rand(-20, 20), c.y + rand(-14, 14), '#d8d8d8', 0, 0, 7);
      if (f.stT > 3.8 / (0.6 + 0.4 * k)) { f.st = 'stalk'; f.stT = 0; f.armor = 0.5; a.revT = 0.9; }
      return;
    }
    f.armor = 0.5;
    if (f.st === 'recover') { c.thr = c.speed > 20 ? -1 : 0; c.steer = 0; c.hb = c.speed > 20; if (f.stT > 0.9) { f.st = f.again ? 'aim' : 'stalk'; f.stT = 0; } return; }
    if (f.st === 'retreat') { // קרוב מדי לשחקן: נסוג לאחור עם הפנים אליו, כדי שיהיה מרחק להסתערות (ולא נדחקים זה בזה ליד קיר)
      c.thr = -1; c.steer = 0; c.hb = false;
      c.ang += clamp(angDiff(Math.atan2(pp.y - c.y, pp.x - c.x), c.ang), -2 * dt, 2 * dt);
      if (f.stT > 1.2 || d > 340 || !P.car) { f.st = P.car ? 'aim' : 'stalk'; f.stT = 0; }
      return;
    }
    if (f.st === 'aim') { // עומד, מסתובב אל השחקן ומאיץ מנוע – זה הזמן לזוז הצידה
      const dur = (f.again ? 0.55 : [1.15, 0.95, 0.8][f.phase - 1]) / (0.7 + 0.3 * k);
      c.thr = 0; c.steer = 0; c.hb = true;
      if (!P.car) { f.st = 'stalk'; f.stT = 0; return; } // השחקן יצא מהרכב – לא מסתערים על הולך רגל
      const want = Math.atan2(pp.y + (P.car ? P.car.vy * 0.25 : 0) - c.y, pp.x + (P.car ? P.car.vx * 0.25 : 0) - c.x);
      c.ang += clamp(angDiff(want, c.ang), -2.6 * dt, 2.6 * dt);
      f.tele = clamp(f.stT / dur, 0, 1);
      if (Math.random() < dt * 14) Fx.smoke(c.x - Math.cos(c.ang) * 44, c.y - Math.sin(c.ang) * 44, '#5a5a5a', -Math.cos(c.ang) * 60, -Math.sin(c.ang) * 60, 6);
      NC.Sound.play('rev', 0.5 + f.tele * 0.5, c.x);
      if (f.stT >= dur) { f.st = 'charge'; f.stT = 0; f.hx = c.ang; f.again = false; f.charges++; NC.Sound.play('charge', 1, c.x); c.hb = false; }
      return;
    }
    if (f.st === 'charge') { // הסתערות בקו ישר – כמעט בלי היגוי
      c.boost = 1.75; c.thr = 1; c.hb = false; c.steer = clamp(angDiff(f.hx, c.ang) * 3, -0.3, 0.3);
      if (Math.random() < dt * 30) Fx.dust(c.x - Math.cos(c.ang) * 40, c.y - Math.sin(c.ang) * 40, '#8a8a8a', -c.vx * 0.1, -c.vy * 0.1);
      const past = (pp.x - c.x) * Math.cos(f.hx) + (pp.y - c.y) * Math.sin(f.hx) < -260;
      const sea = M.tileAt(c.x + Math.cos(c.ang) * 170, c.y + Math.sin(c.ang) * 170) === M.WATER; // לא קופצים לים
      if (sea) { c.thr = -1; c.hb = true; }
      const jammed = f.stT > 0.8 && Math.abs(c.speed) < 70; // משהו חוסם אותו – לא ממשיכים לדחוף
      if (jammed) a.revT = 0.8;
      if (f.stT > 2.3 || (past && f.stT > 0.7) || sea || jammed) { f.st = 'recover'; f.stT = 0; f.again = f.phase >= 3 && f.charges % 2 === 1; }
      return;
    }
    // stalk: מתקרב לשחקן, ובשלבים המתקדמים מפזר מוקשים
    chase(c, dt, 0.72, false);
    if (f.phase >= 2) { f.dropT -= dt; if (f.dropT <= 0 && Math.abs(c.speed) > 80) { f.dropT = rand(2.2, 3.4); hazard(c.x - Math.cos(c.ang) * 52, c.y - Math.sin(c.ang) * 52, 'mine', c); } }
    // מסתער כשיש קו ראייה – ואם הוא מסתובב יותר מדי זמן בלי למצוא דרך, מסתער בכל מקרה (ונתקע בקיר)
    if (P.car && d < 165 && f.stT > 0.4) { f.st = 'retreat'; f.stT = 0; return; }
    if (P.car && d < 520 && f.stT > 1.3 && (d < 200 || f.stT > 7 || M.los(c.x, c.y, pp.x, pp.y))) { f.st = 'aim'; f.stT = 0; tip('bull', '🐂 It is revving up – dodge, and let it hit a wall. Then ram it!'); }
  }

  // --- הבוס השני: "הצפע" ---
  function viper(c, f, dt) {
    const a = c.ai, P = G.player, pp = W.playerPos(), d = dist(c, pp);
    if (phase(c, f, [0.66, 0.33])) {
      NC.ui.toast(f.phase === 2 ? '🐍 Viper is hurt – his crew is coming, and now he drops mines' : '🐍 Viper is cornered – he fights dirty now!', 'warn'); NC.Sound.play('alert');
      escorts(f.phase === 2 ? 2 : 1, '#2f5f1f');
    }
    f.modeT -= dt;
    if (f.st === 'back') { f.stT -= dt; c.thr = -1; c.steer = f.side || 1; c.hb = false; c.boost = 1; if (f.stT <= 0) { f.st = 'flee'; f.modeT = [10, 8, 6][f.phase - 1]; toRoad(c); } return; }
    if (f.st === 'strike') { // מסתובב ונוגח חזיתית – כאן אפשר להכאיב לו באמת
      c.boost = 1.12; a.flee = null; a.rush = 0;
      chase(c, dt, 1, true);
      if (f.modeT <= 0 || !P.car) { f.st = 'flee'; f.modeT = [10, 8, 6][f.phase - 1]; toRoad(c); }
      return;
    }
    c.boost = 1; a.flee = pf;
    const pc = P.car, top = Math.min(c.d.max * 0.84, pc ? pc.d.max * 0.9 : 999);
    a.rush = d > 800 ? 220 : d > 480 ? top * 0.75 : top;
    W.aiDrive(c, dt);
    f.dropT -= dt;
    if (f.dropT <= 0 && d < 480 && behind(c, pp) && Math.abs(c.speed) > 90) {
      const mine = f.phase >= 2 && Math.random() < (f.phase === 3 ? 0.6 : 0.4);
      f.dropT = rand(1.2, 1.9) - (f.phase - 1) * 0.15; hazard(c.x - Math.cos(c.ang) * 46, c.y - Math.sin(c.ang) * 46, mine ? 'mine' : 'oil', c);
      if (W.nearPlayer(c.x, c.y)) NC.Sound.play('drop', 1, c.x);
    }
    if (f.modeT <= 0 && P.car && d < 900) { f.st = 'strike'; f.modeT = [5, 6, 7.5][f.phase - 1]; NC.Sound.play('charge', 1, c.x); W.addFloater(c.x, c.y - 34, '!', '#ff5252'); tip('viper', '🐍 He is turning around – meet him head-on!'); }
  }

  function drive(c, dt) {
    const f = c.ai.foe; f.t += dt;
    if (f.boss && M.tileAt(c.x, c.y) === M.WATER) { // בוס לא טובע: המים הרדודים בולמים אותו ודוחפים אותו חזרה ליבשה
      const [ri, rj] = M.nearestRoad(c.x, c.y), dx = (ri + 0.5) * T - c.x, dy = (rj + 0.5) * T - c.y, d = Math.hypot(dx, dy) || 1, k = Math.exp(-5 * dt);
      c.vx *= k; c.vy *= k; c.x += dx / d * 150 * dt; c.y += dy / d * 150 * dt;
      if (f.st === 'charge') { f.st = 'recover'; f.stT = 0; }
    }
    if (f.kind === 'bruiser') bruiser(c, f, dt);
    else if (f.kind === 'bull') bull(c, f, dt);
    else if (f.kind === 'viper') viper(c, f, dt);
    else runner(c, f, dt);
  }
  // אויב שנתקע בקיר. מחזיר true אם הנזק טופל כאן
  function onWall(c, imp, x, y) {
    const f = c.ai.foe;
    if (f.kind !== 'bull' || f.st !== 'charge' || imp < 170) return false;
    f.st = 'stun'; f.stT = 0; f.hits++; f.armor = 1;
    c.hp -= f.maxHp * 0.055; c.hitT = 0.2; if (c.hp <= 0) { c.hp = 1; f.armor = 2.6; W.damageCar(c, 5); }
    Fx.debris(x, y, 14, '#8d9297', 420); Fx.sparks(x, y, 18, 480); Fx.ring(x, y, 20, '#ffffff', 420, 0.35);
    if (W.nearPlayer(c.x, c.y)) { NC.Sound.play('crash', 1, c.x); NC.Sound.play('stun', 1, c.x); G.shake = Math.max(G.shake, 18); G.hitStop = Math.max(G.hitStop, 0.09); }
    W.addFloater(c.x, c.y - 40, 'DAZED!', '#ffe14d');
    tip('stun', '💥 It is dazed – ram it now!', 'good');
    return true;
  }
  function onHit(a, b, imp) {
    const P = G.player;
    for (const c of [a, b]) {
      const f = c.ai && c.ai.foe; if (!f) continue;
      const o = c === a ? b : a, mine = o === P.car;
      if (f.kind === 'bruiser' && mine && imp > 150) { f.st = 'back'; f.stT = 0.85; f.side = Math.random() < 0.5 ? -1 : 1; }
      else if (f.kind === 'bull' && f.st === 'charge' && imp > 150 && f.stT > 0.15) { f.st = 'recover'; f.stT = 0; f.again = false; if (mine) { G.shake = Math.max(G.shake, 20); G.hitStop = Math.max(G.hitStop, 0.1); } }
      else if (f.kind === 'viper' && f.st === 'strike' && mine && imp > 170) { f.st = 'back'; f.stT = 0.9; f.side = Math.random() < 0.5 ? -1 : 1; }
      if (mine && (f.kind === 'runner' || f.kind === 'slicker') && imp > 130) { c.oilT = Math.max(c.oilT, 0.7); f.alert = true; } // נגיחה מסחררת את הבורח
      if (mine && f.boss && imp > 200) { G.hitStop = Math.max(G.hitStop, 0.05); }
      if (mine && f.boss && imp > 150 && (f.st === 'recover' || f.st === 'back' || f.st === 'charge' || f.st === 'strike')) o.graceT = 0.7; // אחרי נגיחת בוס: הרכב של השחקן לא סופג עוד נזק לרגע
    }
  }
  function onDown(c) { // האויב הוכרע (הרכב בוער)
    const f = c.ai.foe;
    if (f.boss) {
      G.slowmo = 1.4; G.flash = Math.max(G.flash, 0.5); G.shake = Math.max(G.shake, 20);
      for (let q = 0; q < 5; q++) Fx.explosion(c.x + rand(-40, 40), c.y + rand(-30, 30), 0.5);
      NC.Sound.play('boom', 0.8, c.x); NC.Sound.play('bossDown');
    }
  }

  function update(dt) {
    if (G.attract) { for (const it of G.items) if (it.temp) it.life -= dt; return; }
    nitro(dt); items(dt); hazards(dt);
    foeN = 0; for (const c of G.active) if (c.ai && c.ai.foe) foeN++;
    pfT -= dt;
    if (foeN && pfT <= 0) { pfT = 0.4; const pp = W.playerPos(); M.fieldFrom(pp.x, pp.y, pf); }
  }
  function reset() {
    G.items = SPOTS.map((s) => ({ x: s.x, y: s.y, type: Math.random() < 0.65 ? rollType() : null, cd: rand(15, 70), temp: false, born: -9 }));
    G.hazards = []; nosCar = null; tips = {}; slipTip = false; pfT = 0;
    for (const u of UPS) G.ups[u.id] = clamp(G.ups[u.id] | 0, 0, u.price.length); // גם שמירה פגומה לא תיתן רמה שלא קיימת
  }
  function bossInfo() {
    const ms = G.mission, c = ms && ms.boss;
    if (!c || !c.ai || !c.ai.foe || c.dead) return null;
    const f = c.ai.foe;
    return { name: f.name, hp: clamp(c.hp / f.maxHp, 0, 1), phase: f.phase, state: f.st, weak: f.st === 'stun' };
  }

  NC.foes = { spotsNear, UPS, ITEM, SPOTS, shopList, buy, upsOwned, upsTotal, make, calm, drive, onWall, onHit, onDown, update, reset, drop, hazard, escorts, bossInfo, nitroCap: () => NITRO_CAP[G.ups.nitro] };
})();
