/* חוף ניאון – קלט (מקלדת, מגע, שלט), ממשק, שמירה ולולאת המשחק */
'use strict';
(() => {
  const NC = window.NC;
  const { $, clamp } = NC;
  const G = NC.G, W = NC.world, Sound = NC.Sound, M = NC.map, S = NC.settings, Wx = NC.weather;
  const SAVE_KEY = 'neonCoast.save', SAVE_BAK = 'neonCoast.save.bak', SAVE_V = 3;
  let state = 'menu'; // menu | play | pause | brief | shop | ending
  let last = 0, timeScale = 1, briefDef = null, bot = null, saveT = 0, endT = 0;
  let redraw = true, saveBase = null, wiping = false; // redraw: לצייר פריים אחד גם כשהמשחק עומד (אחרי שינוי גודל)
  let touchUI = NC.isTouch, playUI = false, tapped = false; // tapped: הדפדפן מרשה רטט רק אחרי נגיעה אמיתית

  // ---------------- קלט ----------------
  const I = NC.input = { mx: 0, my: 0, thr: 0, steer: 0, hb: false, sprint: false, analog: false, nitro: false };
  const keys = new Set();
  const joy = NC.joy = { active: false, id: null, ox: 0, oy: 0, x: 0, y: 0 };
  const tb = { hb: false, gas: false, rev: false, nitro: false }; // כפתורי מגע מוחזקים
  const padPrev = [];
  let padUsed = false;

  window.addEventListener('keydown', (e) => {
    if (e.target && e.target.tagName === 'INPUT' && e.target.type === 'range' && e.code.startsWith('Arrow')) return;
    if (screen === 'splash') { if (!e.repeat && !e.metaKey && !e.ctrlKey && !e.altKey) leaveSplash(); return; }
    keys.add(e.code);
    if (state === 'play') {
      if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Tab'].includes(e.code)) e.preventDefault();
      if (!e.repeat) {
        if (e.code === 'KeyE' || e.code === 'KeyF' || e.code === 'Enter') W.enterExit();
        else if (e.code === 'KeyH') W.horn();
        else if (e.code === 'KeyR') cycleRadio();
        else if (e.code === 'KeyT') NC.mission.action();
      }
    } else if (screen) menuKeys(e);
    if ((e.code === 'KeyP' || e.code === 'Escape') && !e.repeat) {
      if (state === 'play') pause();
      else if (screen === 'pause') resume();
      else if (screen === 'brief') { if (e.code === 'Escape') $('btnDecline').click(); }
      else if (screen === 'confirm') { if (e.code === 'Escape') $('btnConfirmNo').click(); }
      else if (screen === 'settings' || screen === 'howto' || screen === 'trophies') { if (e.code === 'Escape') back(); }
      else if (screen === 'shop') { if (e.code === 'Escape') $('btnShopClose').click(); }
      else if (screen === 'ending') { if (e.code === 'Escape') $('btnEndPlay').click(); }
    }
    if (e.code === 'KeyM' && !e.repeat) toggleMute();
  });
  window.addEventListener('keyup', (e) => keys.delete(e.code));
  const releaseAll = () => { keys.clear(); joy.active = false; tb.hb = tb.gas = tb.rev = tb.nitro = false; for (const id of ['btnBrake', 'btnGas', 'btnRev', 'btnNitro']) $(id).classList.remove('on'); };
  window.addEventListener('blur', () => { releaseAll(); if (state === 'play') pause(); });
  document.addEventListener('visibilitychange', () => { if (document.hidden) { if (state === 'play') pause(); else NC.saveGame(); Sound.suspend(true); } else Sound.suspend(false); });
  window.addEventListener('pagehide', () => NC.saveGame());

  // חיצים במסכי התפריט: מעבר בין כפתורים
  function menuKeys(e) {
    if (e.code !== 'ArrowDown' && e.code !== 'ArrowUp') return;
    const el = $(screen); if (!el) return;
    const items = [...el.querySelectorAll('button, input')].filter((b) => b.offsetParent !== null);
    if (!items.length) return;
    e.preventDefault();
    const i = items.indexOf(document.activeElement);
    items[(i + (e.code === 'ArrowDown' ? 1 : items.length - 1) + (i < 0 && e.code === 'ArrowUp' ? 1 : 0)) % items.length].focus();
    Sound.play('hover');
  }

  const cv = NC.render.canvas;
  function setTouch(on) {
    if (touchUI === on) return;
    touchUI = on; applyTouchUI();
  }
  cv.addEventListener('pointerdown', (e) => {
    Sound.init();
    if (e.pointerType !== 'mouse') setTouch(true);
    if (state !== 'play' || e.pointerType === 'mouse' || joy.active) return;
    e.preventDefault();
    joy.active = true; joy.id = e.pointerId; joy.ox = joy.x = e.clientX; joy.oy = joy.y = e.clientY;
    try { cv.setPointerCapture(e.pointerId); } catch (err) { /* לא נתמך */ }
  });
  cv.addEventListener('pointermove', (e) => {
    if (!joy.active || e.pointerId !== joy.id) return;
    joy.x = e.clientX; joy.y = e.clientY;
    // הבסיס נגרר אחרי האצבע כשמתרחקים – נוח יותר באגודל
    const dx = joy.x - joy.ox, dy = joy.y - joy.oy, d = Math.hypot(dx, dy);
    if (d > 90) { joy.ox += dx / d * (d - 90); joy.oy += dy / d * (d - 90); }
  });
  const endJoy = (e) => { if (e.pointerId === joy.id) joy.active = false; };
  cv.addEventListener('pointerup', endJoy); cv.addEventListener('pointercancel', endJoy);
  cv.addEventListener('contextmenu', (e) => e.preventDefault());
  document.addEventListener('gesturestart', (e) => e.preventDefault());
  document.addEventListener('touchmove', (e) => { if (state === 'play') e.preventDefault(); }, { passive: false });
  document.addEventListener('dblclick', (e) => e.preventDefault());

  // שלט משחק (Gamepad API)
  function pollPad() {
    if (!navigator.getGamepads) return null;
    let gp = null;
    for (const g of navigator.getGamepads()) if (g && g.connected && g.buttons.length >= 10) { gp = g; break; }
    if (!gp) return null;
    const b = (i) => (gp.buttons[i] ? gp.buttons[i].value : 0), ax = (i) => (Math.abs(gp.axes[i] || 0) > 0.18 ? gp.axes[i] : 0);
    const hit = (i) => { const v = b(i) > 0.5, was = padPrev[i]; padPrev[i] = v; return v && !was; };
    const st = { x: ax(0), y: ax(1), gas: b(7), brake: b(6), hb: b(1) > 0.5 || b(5) > 0.5, run: b(10) > 0.5 || b(4) > 0.5 };
    if (screen === 'splash') { if (hit(0) || hit(9)) leaveSplash(); return null; }
    if (hit(9)) { if (state === 'play') pause(); else if (screen === 'pause') resume(); }
    if (state === 'play') { if (hit(0)) W.enterExit(); if (hit(2)) W.horn(); if (hit(3)) NC.mission.action(); if (hit(14) || hit(15)) cycleRadio(); }
    else if (screen) { if (hit(0) && document.activeElement && document.activeElement.click) document.activeElement.click(); if (hit(1)) { if (screen === 'pause') resume(); else if (screen !== 'menu') { const bk = $(screen).querySelector('#btnHowtoBack, #btnSettingsBack, #btnDecline, #btnConfirmNo, #btnShopClose, #btnTrophiesBack, #splashGo'); if (bk) bk.click(); } } }
    st.any = st.x || st.y || st.gas > 0.05 || st.brake > 0.05 || st.hb || st.run;
    return st;
  }

  function readInput() {
    const k = (c) => keys.has(c);
    const kx = (k('ArrowRight') || k('KeyD') ? 1 : 0) - (k('ArrowLeft') || k('KeyA') ? 1 : 0);
    const ky = (k('ArrowDown') || k('KeyS') ? 1 : 0) - (k('ArrowUp') || k('KeyW') ? 1 : 0);
    I.analog = false; I.mx = kx; I.my = ky; I.thr = -ky; I.steer = kx; I.hb = k('Space') || tb.hb; I.sprint = k('ShiftLeft') || k('ShiftRight');
    I.nitro = I.sprint || k('KeyN') || k('KeyX') || tb.nitro; // ברכב: Shift הוא הניטרו
    const inCar = !!G.player.car, pedals = touchUI && S.touchMode === 'pedals' && inCar;
    if (joy.active) {
      const dx = joy.x - joy.ox, dy = joy.y - joy.oy, d = Math.hypot(dx, dy), m = Math.min(1, d / 55);
      if (pedals) I.steer = clamp(dx / 50, -1, 1);
      else { I.analog = true; I.mx = d > 6 ? dx / d * m : 0; I.my = d > 6 ? dy / d * m : 0; }
    }
    if (pedals) I.thr = (tb.gas ? 1 : 0) - (tb.rev ? 1 : 0);
    const gp = pollPad();
    if (gp && gp.any) {
      padUsed = true; I.analog = false; I.hb = I.hb || gp.hb;
      if (inCar) { I.steer = gp.x; I.thr = gp.gas - gp.brake; I.nitro = I.nitro || gp.run; } else { I.mx = gp.x; I.my = gp.y; I.sprint = gp.run || Math.hypot(gp.x, gp.y) > 0.93; }
    }
  }

  // ---------------- מסכים ----------------
  const SCREENS = ['splash', 'menu', 'settings', 'howto', 'pause', 'brief', 'confirm', 'ending', 'shop', 'trophies'];
  const stack = [];
  let screen = 'splash';
  function show(id) {
    screen = id;
    for (const s of SCREENS) $(s).classList.toggle('hidden', s !== id);
    if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
    if (id && !touchUI) { const f = $(id).querySelector('.btn.primary:not(.hidden)') || $(id).querySelector('.btn:not(.hidden)'); if (f) f.focus({ preventScroll: true }); }
    if (id) $(id).scrollTop = 0;
  }
  function push(id) { stack.push(screen); show(id); }
  function back() { show(stack.length ? stack.pop() : state === 'menu' ? 'menu' : state === 'pause' ? 'pause' : null); }
  let confirmFn = null;
  function ask(title, text, okLabel, fn) { $('confirmTitle').textContent = title; $('confirmText').textContent = text; $('btnConfirmYes').textContent = okLabel; confirmFn = fn; push('confirm'); }

  function applyTouchUI() {
    document.body.classList.toggle('touch', touchUI);
    document.body.classList.toggle('pedals', touchUI && S.touchMode === 'pedals');
    $('touch').classList.toggle('hidden', !playUI || !touchUI);
    // במגע, המטרה עוברת לראש המסך – רחוק מהאגודלים
    const obj = $('objective'), home = touchUI ? $('hudCenter') : $('hudBottom');
    if (obj.parentNode !== home) home.insertBefore(obj, touchUI ? home.firstChild : null);
    cache.inCar = null; cache.act = null;
  }
  function setPlayUI(on) { playUI = on; $('hud').classList.toggle('hidden', !on); applyTouchUI(); if (on) NC.render.resize(); }

  // ---------------- ממשק ----------------
  let bannerT = 0, lastDistrict = '', districtT = 0, shownMoney = 0, moneyFx = 0;
  const cache = {};
  const setText = (id, v) => { if (cache[id] !== v) { cache[id] = v; $(id).textContent = v; } };
  NC.ui = {
    achievement(a) { this.toast(`🏆 Trophy: ${a.icon} ${a.name}`, 'ach'); Sound.play('ach'); },
    nitroKey() { return touchUI ? '⚡' : padUsed ? 'LB' : 'Shift'; },
    shop() { if (state !== 'play') return; state = 'shop'; releaseAll(); Sound.silence(); Sound.play('brief'); stack.length = 0; buildShop(); show('shop'); },
    toast(text, kind) {
      const box = $('toasts');
      for (const o of [...box.children]) if (o.textContent === text) o.remove(); // לא מציפים באותה הודעה
      while (box.children.length >= 3) box.firstChild.remove();
      const t = document.createElement('div'); t.className = 'toast' + (kind ? ' ' + kind : ''); t.textContent = text;
      box.appendChild(t);
      Sound.soft(kind === 'good' ? 'toastGood' : kind === 'warn' ? 'toastWarn' : 'toast');
      setTimeout(() => t.remove(), 3900);
    },
    objective(text) { const o = $('objective'); if (o.textContent !== text) { o.textContent = text; o.style.animation = 'none'; void o.offsetWidth; o.style.animation = ''; if (text) Sound.soft('objective'); } o.classList.toggle('hidden', !text); },
    banner(title, sub, kind, lines) {
      const b = $('banner'); $('bannerTitle').textContent = title; $('bannerSub').textContent = sub || '';
      const L = $('bannerLines'); L.textContent = '';
      for (const l of lines || []) { const s = document.createElement('span'); s.textContent = l; L.appendChild(s); }
      b.className = kind || 'info'; b.style.animation = 'none'; void b.offsetWidth; b.style.animation = ''; bannerT = lines && lines.length ? 5.5 : sub ? 4 : 1.1;
    },
    brief(def) {
      if (state !== 'play') return;
      briefDef = def;
      const info = NC.mission.briefInfo(def), av = $('briefAvatar');
      av.textContent = def.icon; av.style.background = def.col || '#ffe14d'; av.style.boxShadow = `0 0 18px ${def.col || '#ffe14d'}`;
      $('briefWho').textContent = def.who; $('briefTitle').textContent = def.title; $('briefText').textContent = info.text; $('briefReward').textContent = info.reward;
      $('briefNote').textContent = info.note || ''; $('briefNote').classList.toggle('hidden', !info.note);
      $('briefGoal').textContent = info.goal || ''; $('briefGoal').classList.toggle('hidden', !info.goal);
      state = 'brief'; releaseAll(); Sound.silence(); Sound.play('brief'); stack.length = 0; show('brief');
    },
    isPlaying() { return state === 'play'; },
    retryHint() { return touchUI ? 'Tap ↻ to try again right away' : padUsed ? 'Press Y to try again right away' : 'Press T to try again right away'; },
    fade() { fadeIn(); },
    ending(delay) { endT = Math.max(0.1, delay || 0.1); }, // מסך הסיום יופיע בעוד כמה שניות, אחרי כרזת הניצחון
    nearCar(v) { if (cache.near !== v) { cache.near = v; $('btnEnter').classList.toggle('dim', !v && !G.player.car); } },
    buzz(ms) { if (S.vibrate && touchUI && tapped && navigator.vibrate && state === 'play') { try { navigator.vibrate(Math.round(ms)); } catch (e) { /* לא נתמך */ } } },
  };

  function updateMuteUI() { $('btnMute').textContent = Sound.muted ? '🔇' : '🔊'; }
  function toggleMute() { Sound.init(); Sound.setMuted(!Sound.muted); updateMuteUI(); if (!Sound.muted) Sound.play('toggle'); }
  function cycleRadio() { Sound.init(); NC.ui.toast('📻 ' + Sound.nextStation()); }

  let fpsN = 0, fpsT = 0;
  function updateHud(dt) {
    const P = G.player;
    // כסף – הספירה "רצה" אל הסכום החדש
    if (shownMoney !== G.money) {
      const d = G.money - shownMoney, el = $('hudMoney');
      if (Math.abs(d) < 1) shownMoney = G.money; else shownMoney += d * Math.min(1, dt * 7) + Math.sign(d) * 0.6;
      if ((d > 0 && shownMoney > G.money) || (d < 0 && shownMoney < G.money)) shownMoney = G.money;
      if (moneyFx <= 0) { el.classList.add('bump'); el.classList.toggle('drop', d < 0); }
      moneyFx = 0.25;
    } else if (moneyFx > 0) { moneyFx -= dt; if (moneyFx <= 0) $('hudMoney').classList.remove('bump', 'drop'); }
    setText('hudMoney', NC.fmtMoney(shownMoney));
    const hh = Math.floor(G.clock), mn = Math.floor((G.clock - hh) * 60);
    setText('hudClock', String(hh).padStart(2, '0') + ':' + String(Math.floor(mn / 10) * 10).padStart(2, '0'));
    setText('hudWx', Wx.info().icon);
    const sk = G.wanted + (G.starFlash > 0 ? 'f' : '') + (G.wanted && G.hideT > 1.5 ? 'h' : '');
    if (cache.stars !== sk) {
      cache.stars = sk; const el = $('hudStars');
      [...el.children].forEach((s, i) => s.classList.toggle('on', i < G.wanted));
      el.classList.toggle('flash', G.starFlash > 0); el.classList.toggle('hiding', G.wanted > 0 && G.hideT > 1.5 && G.starFlash <= 0);
    }
    const hp = Math.round(P.hp) + '%';
    if (cache.hp !== hp) { cache.hp = hp; $('barHp').style.width = hp; $('barHp').classList.toggle('low', P.hp < 30); }
    const inCar = !!P.car;
    if (cache.inCar !== inCar) {
      cache.inCar = inCar; $('carBox').classList.toggle('hidden', !inCar);
      $('btnEnter').textContent = inCar ? '🚶' : '🚗'; $('btnEnter').classList.toggle('dim', !inCar && !cache.near);
      const ped = S.touchMode === 'pedals';
      $('btnBrake').classList.toggle('hidden', !inCar); $('btnHorn').classList.toggle('hidden', !inCar); cache.nos = null;
      $('btnGas').classList.toggle('hidden', !inCar || !ped); $('btnRev').classList.toggle('hidden', !inCar || !ped);
      if (!inCar) { tb.hb = tb.gas = tb.rev = tb.nitro = false; }
    }
    // ניטרו: מד המכל (או המכל החד-פעמי שנאסף מהכביש), והכפתור במגע
    const hasNos = inCar && (G.ups.nitro > 0 || G.nitroBonus > 0), nv = hasNos ? Math.round((G.nitroBonus > 0 ? G.nitroBonus / 3 : G.nitro) * 50) : -1, nk = nv + (G.nitroOn ? 'on' : '');
    if (cache.nos !== nk) {
      cache.nos = nk; $('nitroBox').classList.toggle('hidden', !hasNos); $('btnNitro').classList.toggle('hidden', !hasNos);
      if (hasNos) { $('barNitro').style.width = nv * 2 + '%'; $('nitroBox').classList.toggle('on', G.nitroOn); $('nitroBox').classList.toggle('empty', nv < 8 && !G.nitroOn); }
    }
    const shield = inCar && P.car.shieldT > 0;
    if (cache.shield !== shield) { cache.shield = shield; $('carBox').classList.toggle('shield', shield); }
    // מד החיים של הבוס
    const boss = NC.foes.bossInfo(), bk = boss ? boss.name + Math.round(boss.hp * 250) + boss.phase + (boss.weak ? 'w' : '') : '';
    if (cache.boss !== bk) {
      cache.boss = bk; const el = $('bossBar'); el.classList.toggle('hidden', !boss);
      if (boss) { setText('bossName', boss.name); setText('bossPhase', boss.weak ? 'DAZED – hit it!' : boss.phase > 1 ? 'Phase ' + boss.phase : ''); $('bossFill').style.width = (boss.hp * 100).toFixed(1) + '%'; el.classList.toggle('weak', boss.weak); el.classList.toggle('rage', boss.phase >= 3); }
    }
    const legend = G.mode === 'legend';
    if (cache.mode !== legend) { cache.mode = legend; $('hudMode').classList.toggle('hidden', !legend); }
    if (inCar) {
      const c = P.car, ch = Math.round(c.hp / c.d.hp * 100) + '%';
      setText('carName', c.d.name);
      if (cache.carHp !== ch) { cache.carHp = ch; $('barCar').style.width = ch; $('barCar').classList.toggle('low', c.hp / c.d.hp < 0.3); }
      setText('carSpeed', String(Math.round(Math.abs(c.speed) * 0.36)));
    }
    // שעון משימה ושורת מצב
    const ck = NC.mission.clock(), tm = ck ? (ck.up ? Math.floor(ck.v * 10) : Math.max(0, Math.ceil(ck.v))) : -1;
    if (cache.timer !== tm) {
      cache.timer = tm; const el = $('timer'); el.classList.toggle('hidden', tm < 0);
      if (tm >= 0) { el.textContent = ck.up ? NC.fmtTime(ck.v) : Math.floor(tm / 60) + ':' + String(tm % 60).padStart(2, '0'); el.classList.toggle('low', ck.low); el.classList.toggle('up', ck.up); if (ck.low && cache.tick !== tm) { cache.tick = tm; Sound.play('tick', 0.6); } }
    }
    const hud = NC.mission.hud();
    if (cache.prog !== hud) { cache.prog = hud; $('progress').textContent = hud; $('progress').classList.toggle('hidden', !hud); }
    // פעולה לפי הקשר: מקש במחשב, כפתור במגע
    const pr = NC.mission.prompt(), near = !inCar && cache.near;
    const key = pr ? pr.key + pr.label : near ? 'E' : '';
    if (cache.act !== key) {
      cache.act = key;
      $('btnAct').classList.toggle('hidden', !pr); if (pr) $('btnAct').textContent = pr.icon;
      const show = !!key && !touchUI && !padUsed;
      $('prompt').classList.toggle('hidden', !show);
      if (show) { $('promptKey').textContent = pr ? pr.key : 'E'; $('promptText').textContent = pr ? pr.label : 'Get in'; }
    }
    if (bannerT > 0) { bannerT -= dt; if (bannerT <= 0) $('banner').className = 'hidden'; }
    // שם השכונה כשנכנסים אליה
    const dk = M.districtAt(P.x, P.y);
    if (dk !== lastDistrict && dk !== 'sea') {
      lastDistrict = dk; const el = $('district'); el.textContent = M.DISTRICTS[dk].name;
      // שם השיר של השכונה, כשמתנגן פסקול העיר
      const tr = Sound.DISTRICT[dk];
      if (tr && Sound.radioSel === 'local' && !Sound.muted && S.music > 0) { const sm = document.createElement('small'); sm.textContent = '♪ ' + tr.name; el.appendChild(sm); }
      el.classList.add('show'); districtT = 3.6;
      if (G.playTime > 3) Sound.soft('zone');
    }
    if (districtT > 0) { districtT -= dt; if (districtT <= 0) $('district').classList.remove('show'); }
    // מסך "נעצרת" / "מחוק"
    const dk2 = G.dead ? G.dead.kind : '';
    if (cache.dead !== dk2) { cache.dead = dk2; const el = $('dead'); el.className = dk2 || 'hidden'; $('deadText').textContent = dk2 === 'busted' ? 'BUSTED' : dk2 === 'wasted' ? 'WASTED' : ''; }
  }

  // ---------------- הגדרות ----------------
  const QL = { lowest: 0, low: 1, medium: 2, high: 3 };
  let autoLevel = touchUI ? 2 : 3, slowT = 0, fastT = 0, holdUp = 0, avgMs = 16;
  function applyQuality() {
    const lv = S.quality === 'auto' ? autoLevel : QL[S.quality] != null ? QL[S.quality] : 3;
    if (NC.render.quality !== lv || !applyQuality.done) NC.render.setQuality(lv);
    applyQuality.done = true;
    NC.sim.cars = [12, 16, 22, 26][lv]; NC.sim.peds = [14, 20, 28, 36][lv];
  }
  function syncSettingsUI() {
    for (const el of document.querySelectorAll('.slider input')) { el.value = Math.round(S[el.dataset.key] * 100); el.parentNode.querySelector('b').textContent = el.value; }
    for (const g of document.querySelectorAll('.seg')) for (const b of g.children) b.classList.toggle('on', String(S[g.dataset.key]) === b.dataset.v);
    for (const el of document.querySelectorAll('.toggle input')) el.checked = !!S[el.dataset.key];
    const d = NC.diff();
    $('diffHint').textContent = state !== 'menu' && G.mode === 'legend' ? '👑 This game is in Legend mode, which replaces the difficulty setting.' : S.difficulty === 'easy' ? 'More time, softer crashes, calmer police. Rewards are 10% lower.' : S.difficulty === 'hard' ? 'Tighter clocks, harder hits, relentless police. Rewards are 25% higher.' : 'The way the city was meant to be played.';
    $('hudFps').classList.toggle('hidden', !S.showFps);
    void d;
  }
  function settingChanged(key) {
    NC.saveSettings();
    if (key === 'master' || key === 'music' || key === 'sfx') Sound.applyVolumes();
    if (key === 'quality') { if (S.quality === 'auto') { autoLevel = touchUI ? 2 : 3; holdUp = 0; } applyQuality(); redraw = true; }
    if (key === 'touchMode') applyTouchUI();
    syncSettingsUI();
  }
  for (const el of document.querySelectorAll('.slider input')) el.addEventListener('input', () => { Sound.init(); S[el.dataset.key] = el.value / 100; settingChanged(el.dataset.key); });
  for (const el of document.querySelectorAll('.slider input')) el.addEventListener('change', () => { if (el.dataset.key !== 'music') Sound.play('click'); });
  for (const g of document.querySelectorAll('.seg')) for (const b of g.children) b.addEventListener('click', () => { Sound.init(); Sound.play('click'); S[g.dataset.key] = b.dataset.v; settingChanged(g.dataset.key); });
  for (const el of document.querySelectorAll('.toggle input')) el.addEventListener('change', () => { Sound.init(); Sound.play('toggle'); S[el.dataset.key] = el.checked; settingChanged(el.dataset.key); });

  // ---------------- שמירה ----------------
  // כל גרסה מוסיפה שדות ואינה מוחקת: שמירה ישנה מומרת בטעינה, שדות לא מוכרים נשמרים כמו שהם,
  // ולפני שדורסים שמירה קיימת נשמר ממנה עותק גיבוי – כך עדכון גרסה לא מאבד התקדמות
  NC.saveGame = () => { if (state === 'menu' || G.attract || G.dead) return; NC.store.set(SAVE_KEY, Object.assign({}, saveBase, { v: SAVE_V, at: Date.now() }, W.serialize())); saveT = 0; };
  const obj = (v) => (v && typeof v === 'object' && !Array.isArray(v) ? v : {});
  function migrate(s) {
    if (!s || typeof s !== 'object' || Array.isArray(s)) return null;
    const from = s.v | 0;
    if (!Array.isArray(s.done)) { // גרסה 1: מספר המשימות שהושלמו, לפי הסדר הישן
      const OLD = ['welcome', 'shift', 'delivery', 'race', 'heat', 'cargo'];
      s.done = OLD.slice(0, clamp(s.story | 0, 0, OLD.length));
    }
    if (!Array.isArray(s.pkgs)) s.pkgs = [];
    if (!(s.money >= 0)) s.money = 0;
    const ids = NC.MISSIONS.map((m) => m.id);
    s.done = s.done.filter((id, q, arr) => ids.includes(id) && arr.indexOf(id) === q);
    s.pkgs = s.pkgs.filter((i, q, arr) => Number.isInteger(i) && i >= 0 && i < NC.PKGS.length && arr.indexOf(i) === q);
    for (const k of ['stats', 'best', 'fails', 'ups', 'stars', 'bestT']) s[k] = obj(s[k]);
    if (from < 3) s.mode = 'story'; // גרסה 3: מצב משחק, שדרוגים, כוכבים וזמני שיא
    for (const id of s.done) if (!(s.stars[id] >= 1)) s.stars[id] = 1; // משימה שהושלמה לפני שהיו כוכבים: כוכב אחד, ואפשר לשפר
    for (const k in s.ups) s.ups[k] = clamp(s.ups[k] | 0, 0, 3);
    s.v = Math.max(SAVE_V, from);
    return s;
  }
  function loadSave() { return migrate(NC.store.get(SAVE_KEY, null)) || migrate(NC.store.get(SAVE_BAK, null)); }
  function backupSave() { try { const raw = localStorage.getItem(SAVE_KEY); if (raw && migrate(JSON.parse(raw))) localStorage.setItem(SAVE_BAK, raw); } catch (e) { /* מצב פרטי או שמירה פגומה */ } }
  function refreshMenu() {
    const s = loadSave();
    $('btnContinue').classList.toggle('hidden', !s);
    if (s) { let st = 0; for (const id of s.done) st += clamp(s.stars[id] | 0, 1, 3); $('saveInfo').textContent = `${s.mode === 'legend' ? '👑 Legend · ' : ''}Day ${s.day || 1} · ${NC.fmtMoney(s.money)} · ${s.done.length}/${NC.MISSIONS.length} missions · ★ ${st} · 🦩 ${s.pkgs.length}`; }
    $('btnLegend').classList.toggle('hidden', !NC.meta.profile.legend);
    $('trophyInfo').textContent = `🏆 ${NC.meta.count()}/${NC.meta.total}`;
  }

  // ---------------- מעבר בין מסכים: שלושה פסי ניאון שחוצים את המסך ----------------
  function wipe(fn) {
    const w = $('wipe');
    if (wiping) { fn(); return; }
    wiping = true; w.className = 'in'; Sound.play('wipe');
    setTimeout(() => { try { fn(); } finally { void w.offsetWidth; w.className = 'out'; setTimeout(() => { w.className = ''; wiping = false; }, 520); } }, 330);
  }
  function leaveSplash() { if (screen !== 'splash' || wiping) return; Sound.init(); Sound.play('accept'); wipe(() => { show('menu'); Sound.music('menu'); }); }

  // ---------------- מוסך השדרוגים ----------------
  function buildShop() {
    const box = $('shopList'); box.textContent = '';
    $('shopMoney').textContent = NC.fmtMoney(G.money);
    for (const u of NC.foes.shopList()) {
      const row = document.createElement('div'), ic = document.createElement('i'), mid = document.createElement('div'), nm = document.createElement('b'), ds = document.createElement('span'), bt = document.createElement('button');
      row.className = 'shop-row' + (u.owned ? ' owned' : ''); ic.textContent = u.icon;
      nm.textContent = u.name + ' '; const pips = document.createElement('em'); pips.textContent = '●'.repeat(u.lv) + '○'.repeat(u.max - u.lv); nm.appendChild(pips);
      ds.textContent = u.desc; mid.appendChild(nm); mid.appendChild(ds);
      bt.className = 'btn buy'; bt.textContent = u.owned ? 'Maxed ✓' : NC.fmtMoney(u.cost); bt.disabled = u.owned || G.money < u.cost;
      if (!u.owned && G.money < u.cost) bt.title = 'Not enough cash yet';
      bt.addEventListener('click', () => { if (NC.foes.buy(u.id)) { Sound.play('buy'); if (u.id === 'nitro' && u.lv === 0) nitroTip = true; shownMoney = G.money; buildShop(); const f = box.querySelector('.buy:not(:disabled)') || $('btnShopClose'); if (!touchUI) f.focus({ preventScroll: true }); } else Sound.play('deny'); });
      row.appendChild(ic); row.appendChild(mid); row.appendChild(bt); box.appendChild(row);
    }
  }
  let nitroTip = false;
  function closeShop() {
    if (state !== 'shop') return;
    show(null); state = 'play'; last = performance.now(); NC.mission.shopClosed(); NC.saveGame();
    if (nitroTip) { nitroTip = false; NC.ui.toast(touchUI ? '⚡ Nitro fitted: hold the ⚡ button while you drive' : `⚡ Nitro fitted: hold ${NC.ui.nitroKey()} while you drive`, 'good'); }
  }

  // ---------------- גביעים ושיאים ----------------
  function buildTrophies() {
    const P = NC.meta.profile, grid = $('achGrid'); grid.textContent = '';
    $('trophySum').textContent = `🏆 ${NC.meta.count()} of ${NC.meta.total} trophies` + (P.finished ? ` · Story finished ${P.finished}×` : '') + (P.legendDone ? ' · 👑 Legend' : '');
    for (const a of NC.meta.ACH) {
      const d = document.createElement('div'), ic = document.createElement('i'), box = document.createElement('div'), b = document.createElement('b'), sp = document.createElement('span');
      d.className = 'ach' + (P.ach[a.id] ? ' got' : ''); ic.textContent = P.ach[a.id] ? a.icon : '🔒'; b.textContent = a.name; sp.textContent = a.desc;
      box.appendChild(b); box.appendChild(sp); d.appendChild(ic); d.appendChild(box); grid.appendChild(d);
    }
    const rg = $('recGrid'); rg.textContent = '';
    const cell = (label, val, sub) => { const d = document.createElement('div'), b = document.createElement('b'), sp = document.createElement('span'); d.className = 'rec' + (val ? '' : ' none'); sp.textContent = label; b.textContent = val || '—'; d.appendChild(sp); d.appendChild(b); if (sub) { const sm = document.createElement('small'); sm.textContent = sub; d.appendChild(sm); } rg.appendChild(d); };
    for (const m of NC.MISSIONS) { const r = P.rec.missions[m.id]; cell(m.title, r && r.t != null ? NC.fmtTime(r.t) : '', r ? NC.mission.starStr(clamp(r.stars | 0, 1, 3)) : ''); }
    const MED = { gold: '🥇', silver: '🥈', bronze: '🥉' };
    for (const t of NC.TRIALS) { const r = P.rec.trials[t.id]; cell('🏁 ' + t.title, r ? NC.fmtTime(r.t) : '', r && r.medal ? MED[r.medal] : ''); }
    cell('🚕 Best taxi streak', P.rec.taxi ? P.rec.taxi + ' fares' : ''); cell('⚡ Top speed', P.rec.topSpeed ? Math.round(P.rec.topSpeed * 0.36) + ' km/h' : '');
  }

  // ---------------- מצבים ----------------

  // ---------------- מצבים ----------------
  function fadeIn() { const f = $('fade'); f.classList.add('on'); void f.offsetWidth; requestAnimationFrame(() => requestAnimationFrame(() => f.classList.remove('on'))); }
  function startGame(save) {
    Sound.init();
    backupSave(); saveBase = save && save.v > SAVE_V ? save : null; // שמירה מגרסה חדשה יותר: לא מאבדים את השדות שלה
    W.resetWorld(save); NC.mission.reset(); Sound.quiet = false; G.attract = false;
    Sound.setZone(M.districtAt(G.player.x, G.player.y), true);
    lastDistrict = ''; cache.dead = null; shownMoney = G.money; stack.length = 0;
    NC.ui.objective(''); $('banner').className = 'hidden'; $('toasts').textContent = '';
    show(null); setPlayUI(true);
    state = 'play'; last = performance.now(); saveT = 0;
    Sound.music('game'); fadeIn(); Sound.play('start');
    endT = save && !G.ended && NC.mission.storyComplete() ? 2.5 : 0; // סיפור שהושלם בלי שמסך הסיום הוצג
    for (const k in cache) delete cache[k];
    if (save && save.fresh) NC.ui.toast('👑 Legend mode: tougher enemies, more police, tighter clocks – and 50% more pay', 'warn');
    else if (save) { NC.ui.toast('Welcome back to Neon Coast 🌴'); if (!G.ended && G.done.includes('cargo') && !G.done.includes('siege')) setTimeout(() => state === 'play' && NC.ui.toast('📍 Word is that a crew called Viper is asking about you. Rosa and Ziv want to talk', 'warn'), 4200); }
    else if (touchUI) setTimeout(() => state === 'play' && NC.ui.toast('Drag anywhere to move'), 2500);
    NC.saveGame();
  }
  function pause() {
    if (state !== 'play') return;
    state = 'pause'; releaseAll(); Sound.silence(); Sound.music('pause'); Sound.play('pauseIn');
    NC.saveGame();
    NC.render.drawBigMap($('bigmap'));
    const pr = NC.mission.progress(), st = G.stats, t = Math.floor(G.playTime / 60);
    const cell = (v, l, hl) => `<div class="stat${hl ? ' hl' : ''}"><b>${v}</b><span>${l}</span></div>`;
    $('pauseStats').innerHTML = cell(NC.fmtMoney(G.money), 'Money', 1) + cell(pr.done + '/' + pr.total, 'Story') + cell(pr.pct + '%', 'Complete')
      + cell('★ ' + pr.stars + '/' + pr.maxStars, 'Stars') + cell('🦩 ' + G.pkgs.length + '/' + NC.PKGS.length, 'Flamingos') + cell('🏁 ' + pr.medals + '/' + pr.trials, 'Medals')
      + cell((st.dist / 10000).toFixed(1) + ' km', 'Driven') + cell(Math.round(st.topSpeed * 0.36) + '', 'Top km/h') + cell(t < 60 ? t + ' min' : Math.floor(t / 60) + 'h ' + (t % 60) + 'm', 'Played')
      + cell('Day ' + G.day, (G.mode === 'legend' ? '👑 ' : '') + Wx.info().name) + cell(st.evaded, 'Escapes') + cell(st.busted + ' / ' + st.wasted, 'Busted / Wasted');
    const ml = $('pauseMissions'); ml.textContent = '';
    for (const m of NC.mission.list()) {
      // משימה שהושלמה היא כפתור: לחיצה משחקת אותה שוב, בשביל עוד כוכבים וזמן טוב יותר
      const s = document.createElement(m.state === 'done' ? 'button' : 'span'); s.className = m.state;
      s.textContent = m.state === 'done' ? `${m.title} ${NC.mission.starStr(m.stars || 1)}` : m.state === 'locked' ? '🔒 ???' : '● ' + m.title;
      if (m.state === 'done') { s.title = (m.best != null ? 'Best ' + NC.fmtTime(m.best) + ' · ' : '') + 'Play again'; s.addEventListener('click', () => { Sound.play('click'); askReplay(m); }); }
      ml.appendChild(s);
    }
    $('btnEnding').classList.toggle('hidden', !NC.mission.storyComplete());
    stack.length = 0; show('pause');
  }
  function askReplay(m) {
    if (G.mission) { Sound.play('deny'); ask('Busy right now', 'Finish (or fail) the job you are on first – then you can replay any finished mission from here.', 'OK', () => {}); return; }
    ask(`Replay “${m.title}”?`, `You will be taken to the start. Your best: ${NC.mission.starStr(m.stars || 1)}${m.best != null ? ' in ' + NC.fmtTime(m.best) : ''}. Replays pay a quarter of the reward, plus $200 for every new star.`, 'Replay', () => { resume(); if (state === 'play') NC.mission.replay(m.id); });
  }
  function resume() { if (state !== 'pause') return; stack.length = 0; show(null); state = 'play'; last = performance.now(); Sound.music('game'); Sound.play('pauseOut'); }
  function toMenu() {
    NC.saveGame();
    state = 'menu'; Sound.silence(); setPlayUI(false); $('banner').className = 'hidden'; $('dead').className = 'hidden';
    attract(); refreshMenu(); stack.length = 0; show('menu'); fadeIn();
  }
  // ---------------- מסך הסיום ----------------
  const QUOTES = [
    ['R', '#ffd23f', 'Aunt Rosa', 'I knew it the day you walked in. The taxi stand is yours whenever you want it, sweetheart.'],
    ['M', '#ff9d3d', 'Mickey Keys', 'Barely a scratch on the cargo. You are the best driver I ever had – do not tell the others.'],
    ['L', '#ff7ac8', 'Lola Neon', 'Everyone on the Strip knows your name now. Your table is waiting. Forever.'],
    ['Z', '#5fe9ff', 'Captain Ziv', 'The port never saw driving like that. Fair winds, kid.'],
  ];
  function streetName(st) { // כינוי לפי סגנון המשחק
    if (G.pkgs.length >= NC.PKGS.length) return 'The Flamingo King';
    if (st.busted + st.wasted === 0) return 'The Ghost of Neon Coast';
    if (st.evaded >= 12) return 'Untouchable';
    if (st.topSpeed * 0.36 >= 175) return 'Speed Demon';
    if (st.wrecked >= 12) return 'The Wrecking Ball';
    if (st.pedsHit === 0) return 'The Gentle Driver';
    if (st.stolen >= 25) return 'Sticky Fingers';
    return 'The Boardwalk Legend';
  }
  function buildSkyline() { // קו רקיע של העיר מול השמש: בניינים כהים עם חלונות מוארים
    const el = $('endSkyline'); if (el.firstChild) return;
    const r = NC.rng(77), W = 1200, H = 260; let x = 0, rects = '', wins = '';
    while (x < W) {
      const w = 26 + r() * 54, mid = 1 - Math.abs(x + w / 2 - W / 2) / (W / 2), h = 30 + r() * 70 + mid * mid * 120 * (0.5 + r());
      rects += `<rect x="${x.toFixed(0)}" y="${(H - h).toFixed(0)}" width="${(w + 1).toFixed(0)}" height="${h.toFixed(0)}"/>`;
      if (r() < 0.3) rects += `<rect x="${(x + w / 2 - 1.5).toFixed(0)}" y="${(H - h - 18).toFixed(0)}" width="3" height="18"/>`;
      for (let wy = H - h + 8; wy < H - 10; wy += 13) for (let wx = x + 6; wx < x + w - 8; wx += 10) if (r() < 0.34) wins += `<rect x="${wx.toFixed(0)}" y="${wy.toFixed(0)}" width="4" height="6" fill="${r() < 0.5 ? '#ffe9a8' : r() < 0.5 ? '#ff7ac8' : '#7fefff'}" opacity="${(0.5 + r() * 0.5).toFixed(2)}"/>`;
      x += w;
    }
    el.innerHTML = `<svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none"><g fill="#120726">${rects}</g>${wins}</svg>`;
  }
  // זיקוקים על קנבס נפרד מעל השמיים
  const endCv = $('endFx'), eg = endCv.getContext('2d'), FW = ['#ff3fa4', '#19e3ff', '#ffe14d', '#9d5cff', '#3dff9e', '#ff9d3d', '#ffffff'];
  let rockets = [], sparks = [], fwT = 0, fwLast = 0, fwN = 0, fwOn = false;
  function fireworks(now) {
    if (screen !== 'ending') { fwOn = false; return; }
    requestAnimationFrame(fireworks);
    const dt = Math.min(0.05, Math.max(0, (now - fwLast) / 1000)); fwLast = now;
    const w = endCv.clientWidth, h = endCv.clientHeight, d = Math.min(2, window.devicePixelRatio || 1);
    if (endCv.width !== Math.round(w * d) || endCv.height !== Math.round(h * d)) { endCv.width = Math.round(w * d); endCv.height = Math.round(h * d); }
    eg.setTransform(d, 0, 0, d, 0, 0);
    eg.globalCompositeOperation = 'destination-out'; eg.fillStyle = 'rgba(0,0,0,0.16)'; eg.fillRect(0, 0, w, h);
    eg.globalCompositeOperation = 'lighter';
    fwT -= dt;
    if (fwT <= 0 && !document.hidden) { // רקטה חדשה; אחרי הפתיחה הקצב נרגע
      fwT = fwN < 6 ? 0.3 + Math.random() * 0.4 : fwN < 24 ? 0.6 + Math.random() * 1.1 : 1.6 + Math.random() * 2.4;
      const ty = h * (0.08 + Math.random() * 0.3), y0 = h * 0.72;
      rockets.push({ x: w * (0.08 + Math.random() * 0.84), y: y0, vy: (ty - y0) / 0.5, ty, col: FW[Math.floor(Math.random() * FW.length)] });
      Sound.play('firework', fwN < 8 ? 0.8 : 0.4); fwN++;
    }
    for (const k of rockets) {
      k.y += k.vy * dt; eg.fillStyle = '#fff3c4'; eg.beginPath(); eg.arc(k.x, k.y, 2, 0, 6.283); eg.fill();
      if (k.y <= k.ty) {
        k.done = true; const n = 44 + Math.floor(Math.random() * 30), pw = 90 + Math.random() * 130, two = Math.random() < 0.35 ? FW[Math.floor(Math.random() * FW.length)] : k.col;
        for (let i = 0; i < n; i++) { const a = Math.random() * 6.283, sp = pw * (0.35 + Math.random() * 0.65); sparks.push({ x: k.x, y: k.y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, life: 1 + Math.random() * 0.8, max: 1.8, col: i % 2 ? k.col : two }); }
      }
    }
    rockets = rockets.filter((k) => !k.done);
    for (const q of sparks) {
      q.life -= dt; const f = Math.exp(-1.6 * dt); q.vx *= f; q.vy = q.vy * f + 70 * dt; q.x += q.vx * dt; q.y += q.vy * dt;
      eg.globalAlpha = Math.max(0, Math.min(1, q.life)); eg.fillStyle = q.col; eg.beginPath(); eg.arc(q.x, q.y, 1.8, 0, 6.283); eg.fill();
    }
    eg.globalAlpha = 1;
    sparks = sparks.filter((q) => q.life > 0); if (sparks.length > 900) sparks.splice(0, sparks.length - 900);
  }
  function countUp(el, to, fmt, delay) { // המספרים "רצים" אל הערך הסופי
    const t0 = performance.now() + delay; el.textContent = fmt(0);
    const step = (now) => { if (screen !== 'ending') { el.textContent = fmt(to); return; } const k = clamp((now - t0) / 1300, 0, 1), e = 1 - Math.pow(1 - k, 3); el.textContent = fmt(to * e); if (k < 1) requestAnimationFrame(step); else el.textContent = fmt(to); };
    requestAnimationFrame(step);
  }
  function showEnding() {
    if (state !== 'play' && state !== 'pause') return;
    endT = 0; state = 'ending'; releaseAll(); Sound.silence(); Sound.music('ending'); Sound.play('fanfare');
    G.ended = true; NC.saveGame();
    buildSkyline();
    const Q = $('endQuotes'); Q.textContent = '';
    for (const [ic, col, who, text] of QUOTES) {
      const d = document.createElement('div'), i = document.createElement('i'), box = document.createElement('div'), b = document.createElement('b'), sp = document.createElement('span');
      d.className = 'end-quote'; i.textContent = ic; i.style.background = col; i.style.boxShadow = `0 0 12px ${col}`; b.textContent = who; sp.textContent = '“' + text + '”';
      box.appendChild(b); box.appendChild(sp); d.appendChild(i); d.appendChild(box); Q.appendChild(d);
    }
    const st = G.stats, pr = NC.mission.progress(), mins = Math.floor(G.playTime / 60);
    $('endRank').textContent = streetName(st);
    const cells = [
      [mins, (v) => (v < 60 ? Math.round(v) + ' min' : Math.floor(v / 60) + 'h ' + Math.round(v % 60) + 'm'), 'Time played'], [st.earned, (v) => NC.fmtMoney(v), 'Money earned', 1],
      [st.dist / 10000, (v) => v.toFixed(1) + ' km', 'Distance driven'], [st.topSpeed * 0.36, (v) => Math.round(v) + ' km/h', 'Top speed'],
      [st.evaded, (v) => String(Math.round(v)), 'Police escapes'], [pr.stars, (v) => '★ ' + Math.round(v) + '/' + pr.maxStars, 'Mission stars'],
      [G.pkgs.length, (v) => '🦩 ' + Math.round(v) + '/' + NC.PKGS.length, 'Flamingos'], [pr.pct, (v) => Math.round(v) + '%', 'Completion', 1],
    ];
    const SG = $('endStats'); SG.textContent = '';
    cells.forEach(([to, fmt, label, hl], n) => { const c = document.createElement('div'), b = document.createElement('b'), sp = document.createElement('span'); c.className = 'stat' + (hl ? ' hl' : ''); sp.textContent = label; c.appendChild(b); c.appendChild(sp); SG.appendChild(c); countUp(b, to, fmt, 3100 + n * 110); });
    const left = [];
    if (G.pkgs.length < NC.PKGS.length) left.push(`🦩 ${NC.PKGS.length - G.pkgs.length} golden flamingos`);
    if (pr.medals < pr.trials) left.push(`🏁 ${pr.trials - pr.medals} time-trial medals`);
    if (pr.stars < pr.maxStars) left.push(`★ ${pr.maxStars - pr.stars} mission stars`);
    if (!NC.meta.profile.legendDone) left.push('👑 Legend mode'); else left.push('🚕 endless taxi fares');
    $('endText').textContent = G.mode === 'legend' ? 'You did it again – on a coast that fought back twice as hard. Viper, the Bull, every cop in the city: none of them could keep up. There is nothing left to prove.' : 'From a little pink compact outside Aunt Rosa\'s house to the night you ran Viper off the road – you drove every mile of it. Neon Coast has a new legend.';
    document.querySelector('#ending .end-kicker').textContent = G.mode === 'legend' ? '👑 Legend complete' : 'Story complete';
    $('endLeft').textContent = pr.pct >= 100 ? '💯 You found and won everything. Absolute legend.' : 'Still out there: ' + left.join(' · ');
    stack.length = 0; show('ending');
    rockets = []; sparks = []; fwT = 0.9; fwN = 0; eg.clearRect(0, 0, endCv.width, endCv.height);
    if (!fwOn) { fwOn = true; fwLast = performance.now(); requestAnimationFrame(fireworks); }
  }
  function closeEnding(menu) {
    if (state !== 'ending') return;
    if (menu) { state = 'play'; toMenu(); return; }
    show(null); state = 'play'; last = performance.now(); Sound.music('game'); fadeIn();
    NC.ui.toast(G.mode === 'legend' ? '🌴 The city is yours – twice over' : '👑 Legend mode is now in the main menu – and every mission can be replayed for three stars', 'good');
  }

  // העיר חיה מאחורי התפריט, בשעת השקיעה
  function attract() { W.resetWorld(null); NC.mission.reset(); Sound.quiet = true; G.attract = true; G.clock = 19.1; Sound.music('menu'); }

  // ---------------- לולאה ----------------
  function frame(now) {
    requestAnimationFrame(frame);
    let raw = (now - last) / 1000; last = now;
    if (!(raw > 0)) raw = 0;
    const dt = Math.min(0.1, raw);
    try {
      if (state === 'play') {
        readInput();
        // האטות: מוות, "עצירת פגיעה" של כמה אלפיות שנייה בהתנגשות או בפיצוץ גדול, והילוך איטי כשבוס נופל
        let slow = G.dead ? 0.35 : 1;
        if (G.hitStop > 0) { G.hitStop -= dt; slow = 0.05; } else if (G.slowmo > 0) { G.slowmo -= dt; slow = Math.min(slow, 0.3); }
        const n = Math.max(1, Math.min(3, Math.ceil(dt / 0.034))), sdt = dt / n * slow; // צעדים קטנים גם כשהפריימים איטיים
        for (let r = 0; r < timeScale; r++) for (let i = 0; i < n && state === 'play'; i++) { if (bot) bot(sdt); W.update(sdt); }
        if (G.dead) { G.dead.t += dt; if (G.dead.t > 3.4) W.respawn(); }
        const P = G.player, c = P.car;
        Sound.drive(!!c && !G.dead, c ? c.speed : 0, c ? c.d.max : 1, c ? c.slip : 0, G.copDist, G.wanted, c);
        Sound.radio(!!c && !G.dead);
        Sound.ambience(dt);
        updateHud(dt); NC.meta.tick(dt);
        saveT += dt; if (saveT > 15 && !G.dead) NC.saveGame();
        if (endT > 0 && !G.dead) { endT -= dt; if (endT <= 0 && state === 'play') showEnding(); }
      } else {
        pollPad();
        if (state === 'menu') { I.mx = I.my = I.thr = I.steer = 0; I.hb = false; W.update(Math.min(dt, 0.05)); }
        Sound.ambience(dt);
      }
      // כשהמשחק עומד (השהיה, תדריך, מוסך, סיום) התמונה לא משתנה – לא מציירים שוב, וחוסכים סוללה
      const live = state === 'play' || state === 'menu';
      if (live || redraw) { NC.render.draw(live ? dt : 0); redraw = false; }
      // ג׳ויסטיק
      if (joy.active && state === 'play') {
        const g = cv.getContext('2d'), d = cv.width / window.innerWidth;
        g.setTransform(d, 0, 0, d, 0, 0);
        let dx = joy.x - joy.ox, dy = joy.y - joy.oy; const l = Math.hypot(dx, dy); if (l > 55) { dx = dx / l * 55; dy = dy / l * 55; }
        g.fillStyle = 'rgba(255,255,255,0.12)'; g.strokeStyle = 'rgba(255,255,255,0.5)'; g.lineWidth = 2;
        g.beginPath(); g.arc(joy.ox, joy.oy, 55, 0, 6.283); g.fill(); g.stroke();
        g.fillStyle = 'rgba(255,63,164,0.8)'; g.strokeStyle = 'rgba(255,255,255,0.8)'; g.beginPath(); g.arc(joy.ox + dx, joy.oy + dy, 24, 0, 6.283); g.fill(); g.stroke();
      }
      // מדידת ביצועים והתאמת איכות אוטומטית
      if (raw > 0 && raw < 0.5) {
        avgMs += (raw * 1000 - avgMs) * 0.05;
        fpsN++; fpsT += raw; if (fpsT >= 0.5) { if (S.showFps) setText('hudFps', Math.round(fpsN / fpsT) + ' fps'); fpsN = 0; fpsT = 0; }
        if (S.quality === 'auto' && state === 'play' && timeScale === 1) {
          holdUp -= raw;
          if (avgMs > 23) { slowT += raw; fastT = 0; if (slowT > 3 && autoLevel > 0) { autoLevel--; slowT = 0; holdUp = 90; avgMs = 16; applyQuality(); } }
          else if (avgMs < 13.5) { fastT += raw; slowT = 0; if (fastT > 12 && holdUp <= 0 && autoLevel < 3) { autoLevel++; fastT = 0; holdUp = 30; applyQuality(); } }
          else { slowT = 0; fastT = 0; }
        }
      }
    } catch (err) { console.error(err); }
  }

  // ---------------- כפתורים ----------------
  const on = (id, fn, snd) => $(id).addEventListener('click', (e) => { Sound.init(); if (snd !== '') Sound.play(snd || 'click'); fn(e); });
  // מעבר עכבר על כפתור – תקתוק עדין
  for (const b of document.querySelectorAll('.btn, .icon-btn, .seg button')) b.addEventListener('pointerenter', (e) => { if (e.pointerType === 'mouse') Sound.play('hover'); });
  on('btnNew', () => { if (!loadSave()) wipe(() => startGame(null)); else ask('Start a new game?', 'Your saved progress will be replaced. Trophies and personal bests are kept.', 'New game', () => wipe(() => startGame(null))); });
  on('btnContinue', () => wipe(() => startGame(loadSave())));
  // משחק חדש+ במצב אגדה: סיפור חדש וקשה יותר, והשדרוגים שנקנו באים איתך
  on('btnLegend', () => { const old = loadSave(); ask('Start Legend mode?', 'A new story on a tougher coast: stronger enemies, more police, tighter clocks – and 50% more pay. Your upgrades come with you.' + (old ? ' Your saved game will be replaced.' : ''), 'Start', () => wipe(() => startGame({ v: SAVE_V, fresh: true, mode: 'legend', money: 500, done: [], pkgs: [], ups: old ? old.ups : {} }))); });
  on('btnTrophies', () => { buildTrophies(); push('trophies'); }); on('btnPauseTrophies', () => { buildTrophies(); push('trophies'); });
  on('btnTrophiesBack', back, 'back'); on('btnShopClose', closeShop, 'back');
  $('splash').addEventListener('pointerdown', () => leaveSplash());
  on('btnSettings', () => { syncSettingsUI(); push('settings'); });
  on('btnPauseSettings', () => { syncSettingsUI(); push('settings'); });
  on('btnHowto', () => push('howto')); on('btnPauseHowto', () => push('howto'));
  on('btnHowtoBack', back, 'back'); on('btnSettingsBack', back, 'back');
  on('btnMute', toggleMute, '');
  on('btnPause', pause, ''); on('btnResume', resume, ''); on('btnQuit', () => wipe(toMenu), 'back');
  on('btnRadio', cycleRadio, '');
  on('btnAccept', () => { show(null); state = 'play'; last = performance.now(); NC.mission.begin(briefDef); }, 'accept');
  on('btnDecline', () => { NC.mission.decline(briefDef); show(null); state = 'play'; last = performance.now(); }, 'decline');
  on('btnConfirmNo', back, 'back');
  on('btnEndPlay', () => closeEnding(false), 'accept'); on('btnEndMenu', () => closeEnding(true), 'back');
  on('btnEnding', () => showEnding());
  on('btnConfirmYes', () => { const fn = confirmFn; confirmFn = null; back(); if (fn) fn(); });
  on('btnErase', () => ask('Erase everything?', 'The saved game, trophies and personal bests will all be deleted. Settings are kept. (To just start over and keep your trophies, use New Game.)', 'Erase', () => {
    try { localStorage.removeItem(SAVE_KEY); localStorage.removeItem(SAVE_BAK); } catch (e) { /* מצב פרטי */ }
    NC.meta.erase(); saveBase = null;
    if (state !== 'menu') toMenu(); else refreshMenu();
    Sound.play('erase'); NC.ui.toast('Saved game erased');
  }));
  const fsEl = document.documentElement, canFs = !!(fsEl.requestFullscreen || fsEl.webkitRequestFullscreen);
  $('btnFullscreen').classList.toggle('hidden', !canFs);
  on('btnFullscreen', () => {
    const d = document, isFs = d.fullscreenElement || d.webkitFullscreenElement;
    try { if (isFs) (d.exitFullscreen || d.webkitExitFullscreen).call(d); else { const p = (fsEl.requestFullscreen || fsEl.webkitRequestFullscreen).call(fsEl); if (p && p.catch) p.catch(() => {}); } } catch (e) { /* לא נתמך */ }
  });

  // כפתורי מגע: מגיבים מיד בנגיעה, ותומכים בכמה אצבעות יחד
  const tap = (id, fn) => $(id).addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); Sound.init(); setTouch(true); if (state === 'play') fn(); });
  tap('btnEnter', () => W.enterExit());
  tap('btnHorn', () => W.horn());
  tap('btnAct', () => NC.mission.action());
  const hold = (id, key) => {
    const el = $(id);
    const down = (e) => { e.preventDefault(); e.stopPropagation(); setTouch(true); tb[key] = true; el.classList.add('on'); try { el.setPointerCapture(e.pointerId); } catch (err) { /* לא נתמך */ } };
    const up = () => { tb[key] = false; el.classList.remove('on'); };
    el.addEventListener('pointerdown', down); el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up); el.addEventListener('lostpointercapture', up);
    el.addEventListener('contextmenu', (e) => e.preventDefault());
  };
  hold('btnBrake', 'hb'); hold('btnGas', 'gas'); hold('btnRev', 'rev'); hold('btnNitro', 'nitro');

  // הדפדפן מרשה קול רק אחרי מגע או מקש ראשון
  const wake = (e) => { if (e && (e.type === 'touchend' || (e.pointerType && e.pointerType !== 'mouse'))) { tapped = true; if (screen === 'splash') $('splashGo').textContent = 'Tap to start'; } Sound.init(); if (state === 'menu') Sound.music('menu'); };
  window.addEventListener('pointerdown', wake, { passive: true }); window.addEventListener('keydown', wake); window.addEventListener('touchend', wake, { passive: true });
  window.addEventListener('gamepadconnected', () => NC.ui.toast('🎮 Gamepad connected'));

  let rsT = 0;
  const onResize = () => { clearTimeout(rsT); rsT = setTimeout(() => { NC.render.resize(); redraw = true; }, 60); };
  window.addEventListener('resize', onResize);
  window.addEventListener('orientationchange', () => setTimeout(() => { NC.render.resize(); redraw = true; }, 250));

  applyQuality(); applyTouchUI(); syncSettingsUI(); updateMuteUI();
  attract(); refreshMenu(); show('splash');
  // מסך הפתיחה: שורת מצב קטנה למי שחוזר, והנחיה לפי סוג המכשיר
  { const s = loadSave(), bits = ['v' + NC.VERSION]; if (s) bits.push(`${s.done.length}/${NC.MISSIONS.length} missions`); if (NC.meta.count()) bits.push(`🏆 ${NC.meta.count()}/${NC.meta.total}`); if (NC.meta.profile.legend) bits.push('👑 Legend unlocked'); $('splashFoot').textContent = bits.join(' · '); if (touchUI) $('splashGo').textContent = 'Tap to start'; }
  requestAnimationFrame((t) => { last = t; frame(t); });

  // גישה לבדיקות אוטומטיות בלבד
  window.__nc = {
    NC, get state() { return state; }, get screen() { return screen; }, set timeScale(v) { timeScale = clamp(v | 0, 1, 12); }, set bot(f) { bot = f; },
    startGame, pause, resume, toMenu, loadSave, migrate, showEnding, leaveSplash, perf: () => ({ avgMs, autoLevel, quality: NC.render.quality }),
  };
})();
