/* חוף ניאון – פרופיל השחקן: הישגים ושיאים. נשמר בנפרד מהמשחק השמור, ולכן נשאר גם אחרי "משחק חדש" */
'use strict';
(() => {
  const NC = window.NC, KEY = 'neonCoast.profile';
  const blank = () => ({ v: 1, ach: {}, legend: false, legendDone: false, finished: 0, rec: { missions: {}, trials: {}, taxi: 0, topSpeed: 0 } });
  function load() {
    const p = NC.store.get(KEY, null), b = blank();
    if (!p || typeof p !== 'object') return b;
    if (p.ach && typeof p.ach === 'object') b.ach = p.ach;
    b.legend = !!p.legend; b.legendDone = !!p.legendDone; b.finished = p.finished | 0;
    const r = p.rec && typeof p.rec === 'object' ? p.rec : {};
    if (r.missions && typeof r.missions === 'object') b.rec.missions = r.missions;
    if (r.trials && typeof r.trials === 'object') b.rec.trials = r.trials;
    b.rec.taxi = r.taxi | 0; b.rec.topSpeed = +r.topSpeed || 0;
    return b;
  }
  let P = load(), dirty = false, pollT = 0;
  const save = () => { NC.store.set(KEY, P); dirty = false; };
  const kmh = (v) => v * 0.36;

  // test(G, st) – נבדק פעם בשנייה מול המשחק הנוכחי. הישגים בלי test ניתנים מתוך אירוע
  const ACH = [
    { id: 'wheels', icon: '🚗', name: 'New in Town', desc: 'Finish your first job', test: (G) => G.done.length >= 1 },
    { id: 'act1', icon: '📦', name: 'Special Delivery', desc: 'Deliver the port cargo', test: (G) => G.done.includes('cargo') },
    { id: 'bull', icon: '🐂', name: 'Matador', desc: 'Beat the Iron Bull', test: (G) => G.done.includes('bull') },
    { id: 'viper', icon: '🐍', name: 'Snake Charmer', desc: 'Beat Viper and finish the story', test: (G) => G.done.includes('viper') },
    { id: 'ghost', icon: '👻', name: 'The Ghost', desc: 'Finish the story without being busted or wasted' },
    { id: 'legend', icon: '👑', name: 'Legend of the Coast', desc: 'Finish the story in Legend mode' },
    { id: 'stars15', icon: '⭐', name: 'Rising Star', desc: 'Earn 15 mission stars', test: () => NC.mission.totalStars() >= 15 },
    { id: 'stars30', icon: '🌟', name: 'Superstar', desc: 'Earn 30 mission stars', test: () => NC.mission.totalStars() >= 30 },
    { id: 'stars45', icon: '💫', name: 'Perfectionist', desc: 'Three stars on every mission', test: () => NC.mission.totalStars() >= NC.mission.maxStars },
    { id: 'gentle', icon: '🥚', name: 'Not a Scratch', desc: 'Deliver the port cargo at 85% or better' },
    { id: 'cabbie', icon: '🚕', name: 'Keep the Meter Running', desc: 'Deliver 5 fares in one taxi shift', test: (G) => (G.best.taxi || 0) >= 5 },
    { id: 'cab10', icon: '🚖', name: 'Taxi Legend', desc: 'Deliver 10 fares in one taxi shift', test: (G) => (G.best.taxi || 0) >= 10 },
    { id: 'medal', icon: '🥉', name: 'On the Clock', desc: 'Win a time-trial medal', test: (G) => NC.TRIALS.some((t) => G.best[t.id] && G.best[t.id].medal) },
    { id: 'gold', icon: '🥇', name: 'Golden Wheels', desc: 'Win gold in all three time trials', test: (G) => NC.TRIALS.every((t) => G.best[t.id] && G.best[t.id].medal === 'gold') },
    { id: 'flam5', icon: '🦩', name: 'Bird Watcher', desc: 'Find 5 golden flamingos', test: (G) => G.pkgs.length >= 5 },
    { id: 'flam15', icon: '🦩', name: 'The Flamingo King', desc: 'Find every golden flamingo', test: (G) => G.pkgs.length >= NC.PKGS.length },
    { id: 'escape', icon: '😎', name: 'Slippery', desc: 'Lose the police 10 times', test: (G, st) => st.evaded >= 10 },
    { id: 'houdini', icon: '🎩', name: 'Houdini', desc: 'Escape a chase of four stars or more', test: (G, st) => (st.evadeMax || 0) >= 4 },
    { id: 'speed', icon: '⚡', name: 'Sound Barrier', desc: 'Reach 200 km/h (you will need nitro)', test: (G, st) => kmh(st.topSpeed) >= 200 },
    { id: 'wreck', icon: '💥', name: 'Demolition Crew', desc: 'Wreck 25 cars', test: (G, st) => st.wrecked >= 25 },
    { id: 'tuned', icon: '🔧', name: 'Tuned', desc: 'Buy an upgrade at Mickey\'s garage', test: () => NC.foes.upsOwned() >= 1 },
    { id: 'loaded', icon: '🏎', name: 'Fully Loaded', desc: 'Own every upgrade', test: () => NC.foes.upsOwned() >= NC.foes.upsTotal },
    { id: 'rich', icon: '💰', name: 'High Roller', desc: 'Earn $30,000 in total', test: (G, st) => st.earned >= 30000 },
    { id: 'road', icon: '🛣', name: 'Road Trip', desc: 'Drive 50 km', test: (G, st) => st.dist / 10000 >= 50 },
    { id: 'items', icon: '🎁', name: 'Scavenger', desc: 'Pick up 25 items from the road', test: (G, st) => (st.items || 0) >= 25 },
    { id: 'oil', icon: '🛢', name: 'Banana Peel', desc: 'Slip on 5 oil slicks', test: (G, st) => (st.slips || 0) >= 5 },
  ];
  const byId = {}; for (const a of ACH) byId[a.id] = a;

  function grant(id) {
    const a = byId[id]; if (!a || P.ach[id]) return false;
    P.ach[id] = Date.now(); save();
    if (NC.ui && NC.ui.achievement) NC.ui.achievement(a);
    return true;
  }
  function tick(dt) {
    const G = NC.G; if (!G || G.attract || !G.stats) return;
    pollT -= dt; if (pollT > 0) return;
    pollT = 1;
    const st = G.stats;
    for (const a of ACH) if (a.test && !P.ach[a.id]) { let ok = false; try { ok = a.test(G, st); } catch (e) { ok = false; } if (ok) grant(a.id); }
    // שיאים של כל הזמנים
    const r = P.rec;
    if (st.topSpeed > r.topSpeed + 1) { r.topSpeed = Math.round(st.topSpeed); dirty = true; }
    if ((G.best.taxi || 0) > r.taxi) { r.taxi = G.best.taxi; dirty = true; }
    for (const t of NC.TRIALS) { const b = G.best[t.id]; if (b && (!r.trials[t.id] || b.t < r.trials[t.id].t)) { r.trials[t.id] = { t: b.t, medal: b.medal || null }; dirty = true; } }
    if (dirty) save();
  }
  function onMission(id, stars, secs, ms) {
    const G = NC.G, r = P.rec.missions[id] || (P.rec.missions[id] = { t: null, stars: 0 });
    if (r.t == null || secs < r.t) r.t = +secs.toFixed(1);
    if (stars > r.stars) r.stars = stars;
    if (id === 'cargo' && ms && ms.tag && ms.tag.hp / ms.tag.d.hp >= 0.85) grant('gentle');
    if (id === 'viper') {
      P.legend = true; P.finished++;
      if (G.stats.busted + G.stats.wasted === 0) grant('ghost');
      if (G.mode === 'legend') { P.legendDone = true; grant('legend'); }
    }
    save(); pollT = 0;
  }

  NC.meta = {
    ACH, tick, onMission, grant,
    get profile() { return P; },
    has: (id) => !!P.ach[id],
    count: () => ACH.filter((a) => P.ach[a.id]).length,
    total: ACH.length,
    erase() { try { localStorage.removeItem(KEY); } catch (e) { /* מצב פרטי */ } P = blank(); },
    reload() { P = load(); },
  };
})();
