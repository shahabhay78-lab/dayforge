/* ============================================
   exercise-art.js — Animated exercise figures for every exercise.

   The figure is a man or a woman in sports kit, drawn as shaded vector
   shapes. setBody({ sex, age, bmi }) matches it to the person: build and
   belly follow BMI, hair goes grey with age, and a woman's figure has
   narrower shoulders, wider hips and a ponytail.

   Each exercise has two or more key poses. The figure moves between them
   in a loop so you can see the whole movement, with the loop band drawn
   in colour. Poses use a simple 2D body: a hip point, a torso angle and
   arms/legs given either as angles or as a target point for the hand or
   ankle (solved with two-joint inverse kinematics).

   Angles: 0 = straight up, 90 = forward (screen right), 180 = down,
   -90 = back (screen left). 'side' view faces right; in 'front' view
   limb 1 is on the screen's right and limb 2 on the left.

   Works in the browser (window.ExerciseArt) and in Node (module.exports)
   so tests can check every pose.
   ============================================ */

(function (root) {

  const LEN = { torso: 26, neck: 3, head: 6.5, ua: 14, fa: 13, th: 19, sh: 19, ft: 6 };
  const FLOOR = 92;
  let SHOULDER_W = 7, HIP_W = 4;   // half widths in front view (set by the body)

  // ---- Body: sex, build and age ----
  const BODY = { sex: 'm', size: 1, age: null };
  const PAL = {
    skin: '#C98E66', skinFar: '#A7714F', hair: '#2A211E',
    m: { top: '#3F6390', topFar: '#304C6E', pants: '#4A505E', pantsFar: '#383D48' },
    f: { top: '#2E9A8C', topFar: '#23766B', pants: '#5B4F78', pantsFar: '#463D5D' },
    shoe: '#E9EBEE', shoeFar: '#C9CDD3', sole: '#7B818C',
  };
  function setBody(o) {
    o = o || {};
    BODY.sex = o.sex === 'f' ? 'f' : 'm';
    const bmi = Number(o.bmi);
    BODY.size = bmi >= 14 && bmi <= 60 ? Math.max(0.88, Math.min(1.6, 1 + (bmi - 22) * 0.06)) : 1;
    const age = Number(o.age);
    BODY.age = age >= 13 && age <= 100 ? age : null;
    SHOULDER_W = BODY.sex === 'f' ? 6.3 : 7.4;
    HIP_W = (BODY.sex === 'f' ? 4.6 : 4) * (0.85 + 0.15 * BODY.size);
  }
  function hairColor() { const a = BODY.age; return a >= 62 ? '#C9C9C9' : a >= 50 ? '#7D7873' : PAL.hair; }
  const VIEWBOX = '0 -10 100 106';
  const BAND = '#ef4444';
  const CABLE = '#8a8f98';

  const rad = d => d * Math.PI / 180;
  const dir = a => [Math.sin(rad(a)), -Math.cos(rad(a))];
  const add = (p, v, k) => [p[0] + v[0] * k, p[1] + v[1] * k];
  const r1 = n => Math.round(n * 10) / 10;

  // Two-joint IK: from `start` reach `target` with segment lengths l1, l2.
  // bend = +1 or -1 picks which side the middle joint goes.
  function ik(start, target, l1, l2, bend) {
    const dx = target[0] - start[0], dy = target[1] - start[1];
    let d = Math.hypot(dx, dy);
    const max = l1 + l2 - 0.01, min = Math.abs(l1 - l2) + 0.01;
    d = Math.max(min, Math.min(max, d || min));
    const base = Math.atan2(dy, dx);
    const a = Math.acos(Math.max(-1, Math.min(1, (l1 * l1 + d * d - l2 * l2) / (2 * l1 * d))));
    const ang = base + (bend < 0 ? -1 : 1) * a;
    const mid = [start[0] + l1 * Math.cos(ang), start[1] + l1 * Math.sin(ang)];
    const ex = target[0] - mid[0], ey = target[1] - mid[1];
    const el = Math.hypot(ex, ey) || 1;
    const end = [mid[0] + ex / el * l2, mid[1] + ey / el * l2];
    return [mid, end];
  }

  // Solve one limb: {to:[x,y], bend} or {u, f} (absolute) or {ru, rf} (relative to torso).
  function limb(start, spec, l1, l2, torso, defBend) {
    spec = spec || {};
    if (spec.to) return ik(start, spec.to, l1, l2, spec.bend != null ? spec.bend : defBend);
    const u = spec.ru != null ? torso + spec.ru : (spec.u != null ? spec.u : 180);
    const f = spec.rf != null ? torso + spec.rf : (spec.f != null ? spec.f : u);
    const mid = add(start, dir(u), l1);
    return [mid, add(mid, dir(f), l2)];
  }

  // Pose spec -> joint positions.
  function joints(p) {
    const front = p.view === 'front';
    const H = p.hip || [50, 52];
    const t = p.t || 0;
    const S = add(H, dir(t), LEN.torso);
    const headDir = t + (p.headTilt || 0);
    const N = add(S, dir(headDir), LEN.neck);
    const C = add(N, dir(headDir), LEN.head);
    const perp = dir(t + 90);
    const S1 = front ? add(S, perp, SHOULDER_W) : S, S2 = front ? add(S, perp, -SHOULDER_W) : S;
    const H1 = front ? add(H, perp, HIP_W) : H,      H2 = front ? add(H, perp, -HIP_W) : H;
    // Default bends: knees forward / out, elbows back / out.
    const [E1, W1] = limb(S1, p.arm1, LEN.ua, LEN.fa, t, front ? -1 : 1);
    const [E2, W2] = limb(S2, p.arm2, LEN.ua, LEN.fa, t, front ? 1 : 1);
    const [K1, A1] = limb(H1, p.leg1, LEN.th, LEN.sh, t, front ? -1 : -1);
    const [K2, A2] = limb(H2, p.leg2, LEN.th, LEN.sh, t, front ? 1 : -1);
    const footDir = (spec, side) => spec && spec.foot != null ? spec.foot : (front ? (side === 1 ? 120 : -120) : 90);
    const F1 = add(A1, dir(footDir(p.leg1, 1)), front ? 3 : LEN.ft);
    const F2 = add(A2, dir(footDir(p.leg2, 2)), front ? 3 : LEN.ft);
    return { H, S, N, C, S1, S2, H1, H2, E1, W1, E2, W2, K1, A1, K2, A2, F1, F2, front };
  }

  // Named points a band can attach to.
  function point(J, name, p) {
    if (Array.isArray(name)) return name;
    const map = { w1: J.W1, w2: J.W2, e1: J.E1, e2: J.E2, k1: J.K1, k2: J.K2, a1: J.A1, a2: J.A2,
                  f1: J.F1, f2: J.F2, s: J.S, s1: J.S1, s2: J.S2, h: J.H, n: J.N, c: J.C };
    if (name === 'pole') return p.pole || [90, 30];
    return map[name] || J.H;
  }

  // ---- Pose helpers ----
  const STAND = { view: 'side', hip: [50, 52], t: 0, arm1: { u: 178, f: 178 }, arm2: { u: 182, f: 182 },
                  leg1: { to: [52, 90] }, leg2: { to: [48, 90] } };
  const FSTAND = { view: 'front', hip: [50, 52], t: 0, arm1: { u: 172, f: 176 }, arm2: { u: -172, f: -176 },
                   leg1: { to: [54, 90] }, leg2: { to: [46, 90] } };
  const P = (base, o) => Object.assign({}, base, o);

  // Push-up / plank geometry: toes at x≈8, hands under shoulders at x≈66.
  const PLANK_UP = { view: 'side', hip: [41.2, 74], t: 64.4, arm1: { to: [66, 90], bend: 1 }, arm2: { to: [64, 90], bend: 1 },
                     leg1: { ru: 180, rf: 180, foot: 160 }, leg2: { ru: 180, rf: 180, foot: 160 } };
  const PLANK_DOWN = P(PLANK_UP, { hip: [44.5, 85], t: 83, arm1: { to: [66, 90], bend: 1 }, arm2: { to: [64, 90], bend: 1 } });
  // Lying on the back, head to the left.
  const LIE = { view: 'side', hip: [56, 86], t: -90 };
  // All fours: hands at x≈65, knees at x≈40.
  const FOURS = { view: 'side', hip: [40, 73], t: 72, arm1: { u: 180, f: 180 }, arm2: { u: 180, f: 180 },
                  leg1: { to: [21, 91], bend: -1 }, leg2: { to: [21, 91], bend: -1 } };

  const SQUAT_DOWN_HIP = [41, 72];

  const ART = {
    // ---------- Legs & glutes ----------
    squat: { band: [['a1', 'w1']], frames: [
      P(STAND, { arm1: { ru: 160, rf: 15 }, arm2: { ru: 165, rf: 20 } }),
      P(STAND, { hip: SQUAT_DOWN_HIP, t: 35, arm1: { ru: 160, rf: 15 }, arm2: { ru: 165, rf: 20 } }) ] },
    rdl: { band: [['a1', 'w1']], frames: [
      STAND,
      P(STAND, { hip: [42, 54], t: 78, leg1: { to: [52, 90] }, leg2: { to: [48, 90] } }) ] },
    glute_bridge: { band: [{ ring: 'k1' }], frames: [
      P(LIE, { hip: [50, 86], t: -90, arm1: { u: 90, f: 90 }, arm2: { u: 92, f: 92 }, leg1: { to: [66, 90], bend: -1 }, leg2: { to: [64, 90], bend: -1 } }),
      P(LIE, { hip: [50, 70], t: -122, arm1: { u: 105, f: 92 }, arm2: { u: 107, f: 92 }, leg1: { to: [66, 90], bend: -1 }, leg2: { to: [64, 90], bend: -1 } }) ] },
    reverse_lunge: { band: [['a1', 'w1']], frames: [
      P(STAND, { arm1: { ru: 160, rf: 15 }, arm2: { ru: 165, rf: 20 }, leg1: { to: [56, 90] }, leg2: { to: [50, 90] } }),
      P(STAND, { hip: [46, 70], arm1: { ru: 160, rf: 15 }, arm2: { ru: 165, rf: 20 }, leg1: { to: [58, 90] }, leg2: { to: [26, 89], bend: -1, foot: 160 } }) ] },
    lateral_walk: { band: [['k1', 'k2']], frames: [
      P(FSTAND, { hip: [50, 60], arm1: { u: 150, f: 210 }, arm2: { u: -150, f: -210 }, leg1: { to: [55, 90] }, leg2: { to: [45, 90] } }),
      P(FSTAND, { hip: [50, 61], arm1: { u: 150, f: 210 }, arm2: { u: -150, f: -210 }, leg1: { to: [64, 90] }, leg2: { to: [37, 90] } }) ] },
    kickback: { band: [['a1', 'a2']], frames: [
      FOURS,
      P(FOURS, { leg1: { u: -72, f: -68, foot: 170 } }) ] },
    clamshell: { band: [['k1', 'k2']], prop: 'nofloor', frames: [
      { view: 'side', hip: [50, 76], t: -90, arm1: { u: 110, f: 80 }, arm2: { u: -60, f: -150 },
        leg1: { u: 116, f: 246, foot: 200 }, leg2: { u: 122, f: 250, foot: 200 } },
      { view: 'side', hip: [50, 76], t: -90, arm1: { u: 110, f: 80 }, arm2: { u: -60, f: -150 },
        leg1: { u: 78, f: 220, foot: 200 }, leg2: { u: 122, f: 250, foot: 200 } } ] },
    good_morning: { band: [['a1', 'w1']], frames: [
      P(STAND, { arm1: { ru: 200, rf: 20 }, arm2: { ru: 205, rf: 25 } }),
      P(STAND, { hip: [43, 53], t: 80, arm1: { ru: 200, rf: 20 }, arm2: { ru: 205, rf: 25 } }) ] },

    // ---------- Chest, shoulders & triceps ----------
    band_pushup: { band: [['w1', 's']], frames: [PLANK_UP, PLANK_DOWN] },
    chest_press: { band: [['w1', 's'], ['w2', 's']], frames: [
      P(STAND, { arm1: { to: [58, 36], bend: 1 }, arm2: { to: [56, 37], bend: 1 } }),
      P(STAND, { arm1: { to: [77, 31] }, arm2: { to: [75, 32] } }) ] },
    overhead_press: { band: [['a1', 'w1'], ['a2', 'w2']], frames: [
      P(FSTAND, { arm1: { to: [61, 21], bend: 1 }, arm2: { to: [39, 21], bend: -1 } }),
      P(FSTAND, { arm1: { to: [57, -2], bend: 1 }, arm2: { to: [43, -2], bend: -1 } }) ] },
    lateral_raise: { band: [['a1', 'w1'], ['a2', 'w2']], frames: [
      FSTAND,
      P(FSTAND, { arm1: { u: 92, f: 98 }, arm2: { u: -92, f: -98 } }) ] },
    triceps_ext: { band: [['w1', 'w2']], frames: [
      P(STAND, { arm1: { to: [58, 33], bend: 1 }, arm2: { to: [57, 30], bend: 1 } }),
      P(STAND, { arm1: { to: [54, 52], bend: 1 }, arm2: { to: [57, 30], bend: 1 } }) ] },

    // ---------- Back & biceps ----------
    bent_row: { band: [['a1', 'w1']], frames: [
      P(STAND, { hip: [45, 55], t: 62, arm1: { u: 180, f: 180 }, arm2: { u: 182, f: 182 } }),
      P(STAND, { hip: [45, 55], t: 62, arm1: { to: [60, 55], bend: 1 }, arm2: { to: [58, 56], bend: 1 } }) ] },
    seated_row: { band: [['f1', 'w1']], frames: [
      { view: 'side', hip: [32, 87], t: 8, arm1: { to: [66, 74] }, arm2: { to: [64, 75] },
        leg1: { u: 90, f: 90, foot: 0 }, leg2: { u: 92, f: 92, foot: 0 } },
      { view: 'side', hip: [32, 87], t: -8, arm1: { to: [37, 72], bend: 1 }, arm2: { to: [35, 73], bend: 1 },
        leg1: { u: 90, f: 90, foot: 0 }, leg2: { u: 92, f: 92, foot: 0 } } ] },
    pull_apart: { band: [['w1', 'w2']], frames: [
      P(FSTAND, { arm1: { u: 120, f: 70 }, arm2: { u: -120, f: -70 } }),
      P(FSTAND, { arm1: { u: 92, f: 90 }, arm2: { u: -92, f: -90 } }) ] },
    face_pull: { band: [['pole', 'w1']], pole: [90, 14], prop: 'pole', frames: [
      P(STAND, { arm1: { to: [76, 15] }, arm2: { to: [74, 16] } }),
      P(STAND, { arm1: { to: [57, 12], bend: -1 }, arm2: { to: [55, 13], bend: -1 } }) ] },
    lat_pulldown: { band: [['w1', 'w2']], frames: [
      P(FSTAND, { arm1: { u: 25, f: 15 }, arm2: { u: -25, f: -15 } }),
      P(FSTAND, { arm1: { u: 125, f: 15 }, arm2: { u: -125, f: -15 } }) ] },
    biceps_curl: { band: [['a1', 'w1']], frames: [
      STAND,
      P(STAND, { arm1: { u: 178, f: 25 }, arm2: { u: 182, f: 30 } }) ] },

    // ---------- Core ----------
    pallof_press: { band: [['pole', 'w1']], pole: [12, 34], prop: 'pole', frames: [
      P(STAND, { arm1: { to: [57, 36], bend: 1 }, arm2: { to: [55, 37], bend: 1 } }),
      P(STAND, { arm1: { to: [76, 34] }, arm2: { to: [74, 35] } }) ] },
    dead_bug: { band: [['a1', 'a2']], frames: [
      P(LIE, { arm1: { u: 0, f: 0 }, arm2: { u: 4, f: 4 }, leg1: { u: 0, f: 90 }, leg2: { u: 4, f: 94 } }),
      P(LIE, { arm1: { u: 0, f: 0 }, arm2: { u: -80, f: -82 }, leg1: { u: 80, f: 84 }, leg2: { u: 4, f: 94 } }) ] },
    mountain_climber: { band: [['a1', 'a2']], frames: [
      PLANK_UP,
      P(PLANK_UP, { leg1: { to: [44, 86], bend: -1, foot: 160 } }),
      PLANK_UP,
      P(PLANK_UP, { leg2: { to: [42, 86], bend: -1, foot: 160 } }) ] },
    bicycle: { band: [['a1', 'a2']], frames: [
      P(LIE, { hip: [56, 86], t: -78, arm1: { to: [22, 74], bend: -1 }, arm2: { to: [21, 75], bend: -1 },
               leg1: { u: 25, f: 110 }, leg2: { u: 78, f: 84 } }),
      P(LIE, { hip: [56, 86], t: -78, arm1: { to: [22, 74], bend: -1 }, arm2: { to: [21, 75], bend: -1 },
               leg1: { u: 78, f: 84 }, leg2: { u: 25, f: 110 } }) ] },

    // ---------- Bodyweight / fat-loss circuit ----------
    jumping_jack: { speed: 700, frames: [
      P(FSTAND, { leg1: { to: [53, 90] }, leg2: { to: [47, 90] } }),
      P(FSTAND, { hip: [50, 50], arm1: { u: 30, f: 15 }, arm2: { u: -30, f: -15 }, leg1: { to: [64, 88] }, leg2: { to: [36, 88] } }) ] },
    high_knees: { speed: 500, frames: [
      P(STAND, { hip: [50, 51], arm1: { u: 215, f: 160 }, arm2: { u: 150, f: 30 }, leg1: { u: 95, f: 180, foot: 100 }, leg2: { to: [48, 89] } }),
      P(STAND, { hip: [50, 51], arm1: { u: 150, f: 30 }, arm2: { u: 215, f: 160 }, leg1: { to: [52, 89] }, leg2: { u: 95, f: 180, foot: 100 } }) ] },
    step_jack: { speed: 650, frames: [
      P(FSTAND, { leg1: { to: [53, 90] }, leg2: { to: [47, 90] } }),
      P(FSTAND, { arm1: { u: 30, f: 15 }, arm2: { u: -30, f: -15 }, leg1: { to: [64, 89] }, leg2: { to: [47, 90] } }),
      P(FSTAND, { leg1: { to: [53, 90] }, leg2: { to: [47, 90] } }),
      P(FSTAND, { arm1: { u: 30, f: 15 }, arm2: { u: -30, f: -15 }, leg1: { to: [53, 90] }, leg2: { to: [36, 89] } }) ] },
    pushup: { frames: [PLANK_UP, PLANK_DOWN] },
    bw_squat: { frames: [
      STAND,
      P(STAND, { hip: SQUAT_DOWN_HIP, t: 32, arm1: { u: 90, f: 90 }, arm2: { u: 92, f: 92 } }) ] },
    jump_squat: { frames: [
      P(STAND, { hip: SQUAT_DOWN_HIP, t: 35, arm1: { u: 200, f: 200 }, arm2: { u: 205, f: 205 } }),
      P(STAND, { hip: [50, 42], arm1: { u: 10, f: 5 }, arm2: { u: 15, f: 10 }, leg1: { to: [52, 80], foot: 140 }, leg2: { to: [48, 80], foot: 140 } }) ] },
    mountain_climber_bw: { speed: 550, frames: [
      PLANK_UP,
      P(PLANK_UP, { leg1: { to: [44, 86], bend: -1, foot: 160 } }),
      PLANK_UP,
      P(PLANK_UP, { leg2: { to: [42, 86], bend: -1, foot: 160 } }) ] },
    side_plank: { frames: [
      { view: 'front', hip: [40, 76], t: 76, arm1: { u: 180, f: 90 }, arm2: { u: 150, f: 240 },
        leg1: { ru: 180, rf: 180, foot: 180 }, leg2: { ru: 180, rf: 180, foot: 180 } },
      { view: 'front', hip: [40, 76], t: 76, arm1: { u: 180, f: 90 }, arm2: { u: 5, f: 5 },
        leg1: { ru: 180, rf: 180, foot: 180 }, leg2: { ru: 180, rf: 180, foot: 180 } } ] },
    plank: { frames: [
      { view: 'side', hip: [40, 80], t: 79, arm1: { u: 180, f: 90 }, arm2: { u: 182, f: 92 },
        leg1: { to: [3, 90], foot: 160 }, leg2: { to: [3, 90], foot: 160 } },
      { view: 'side', hip: [40, 78.5], t: 77, arm1: { u: 180, f: 90 }, arm2: { u: 182, f: 92 },
        leg1: { to: [3, 90], foot: 160 }, leg2: { to: [3, 90], foot: 160 } } ] },
    burpee: { frames: [
      P(STAND, { arm1: { to: [52, 79] }, arm2: { to: [50, 79] } }),
      P(STAND, { hip: [42, 74], t: 62, arm1: { to: [66, 90] }, arm2: { to: [64, 90] }, leg1: { to: [52, 90] }, leg2: { to: [48, 90] } }),
      P(PLANK_UP, { arm1: { to: [66, 90] }, arm2: { to: [64, 90] } }),
      P(STAND, { hip: [42, 74], t: 62, arm1: { to: [66, 90] }, arm2: { to: [64, 90] }, leg1: { to: [52, 90] }, leg2: { to: [48, 90] } }),
      P(STAND, { hip: [50, 44], arm1: { to: [54, -6] }, arm2: { to: [52, -6] }, leg1: { to: [52, 82], foot: 140 }, leg2: { to: [48, 82], foot: 140 } }) ] },
    skater: { frames: [
      P(FSTAND, { hip: [60, 60], t: 8, arm1: { u: 210, f: 190 }, arm2: { u: 260, f: 280 }, leg1: { to: [62, 90] }, leg2: { to: [40, 84], bend: 1 } }),
      P(FSTAND, { hip: [40, 60], t: -8, arm1: { u: 100, f: 80 }, arm2: { u: 150, f: 170 }, leg1: { to: [60, 84], bend: -1 }, leg2: { to: [38, 90] } }) ] },
    bw_lunge: { frames: [
      P(STAND, { leg1: { to: [56, 90] }, leg2: { to: [50, 90] } }),
      P(STAND, { hip: [46, 70], leg1: { to: [58, 90] }, leg2: { to: [26, 89], bend: -1, foot: 160 } }) ] },
    // ---------- More band variations ----------
    sumo_squat: { band: [['a1', 'w1'], ['a2', 'w2']], frames: [
      P(FSTAND, { arm1: { u: 150, f: 15 }, arm2: { u: -150, f: -15 }, leg1: { to: [63, 90] }, leg2: { to: [37, 90] } }),
      P(FSTAND, { hip: [50, 68], arm1: { u: 150, f: 15 }, arm2: { u: -150, f: -15 }, leg1: { to: [63, 90] }, leg2: { to: [37, 90] } }) ] },
    split_squat: { band: [['a1', 'w1']], frames: [
      P(STAND, { hip: [48, 53], leg1: { to: [60, 90] }, leg2: { to: [33, 89], bend: -1, foot: 160 } }),
      P(STAND, { hip: [47, 69], leg1: { to: [60, 90] }, leg2: { to: [33, 89], bend: -1, foot: 160 } }) ] },
    side_leg_raise: { band: [['a1', 'a2']], frames: [
      P(FSTAND, { arm1: { u: 150, f: 220 }, arm2: { u: -150, f: -220 }, leg1: { to: [54, 90] }, leg2: { to: [46, 90] } }),
      P(FSTAND, { t: -5, arm1: { u: 150, f: 220 }, arm2: { u: -150, f: -220 }, leg1: { u: 140, f: 140, foot: 120 }, leg2: { to: [46, 90] } }) ] },
    donkey_kick: { band: [{ ring: 'k1' }], frames: [
      FOURS,
      P(FOURS, { leg1: { u: -80, f: 5, foot: -80 } }) ] },
    front_raise: { band: [['a1', 'w1']], frames: [
      STAND,
      P(STAND, { arm1: { u: 90, f: 88 }, arm2: { u: 92, f: 90 } }) ] },
    upright_row: { band: [['a1', 'w1']], frames: [
      P(STAND, { arm1: { to: [53, 60] }, arm2: { to: [51, 60] } }),
      P(STAND, { arm1: { to: [54, 31], bend: -1 }, arm2: { to: [52, 32], bend: -1 } }) ] },
    overhead_triceps: { band: [['a1', 'w1']], frames: [
      P(STAND, { arm1: { u: 10, f: 190 }, arm2: { u: 14, f: 194 } }),
      P(STAND, { arm1: { u: 8, f: 5 }, arm2: { u: 12, f: 9 } }) ] },
    hammer_curl: { band: [['a1', 'w1']], frames: [
      STAND,
      P(STAND, { arm1: { u: 178, f: 35 }, arm2: { u: 182, f: 40 } }) ] },
    single_arm_row: { band: [['a1', 'w1']], frames: [
      { view: 'side', hip: [44, 55], t: 55, arm1: { u: 175, f: 178 }, arm2: { to: [60, 66], bend: 1 },
        leg1: { to: [62, 90] }, leg2: { to: [33, 90] } },
      { view: 'side', hip: [44, 55], t: 55, arm1: { to: [55, 52], bend: 1 }, arm2: { to: [60, 66], bend: 1 },
        leg1: { to: [62, 90] }, leg2: { to: [33, 90] } } ] },
    woodchop: { band: [['pole', 'w1']], pole: [90, 4], prop: 'pole', frames: [
      P(STAND, { t: 6, arm1: { to: [74, 8] }, arm2: { to: [72, 9] } }),
      P(STAND, { hip: [50, 56], t: -8, arm1: { to: [40, 58] }, arm2: { to: [38, 59] } }) ] },

    // ---------- More no-band moves ----------
    butt_kicks: { speed: 500, frames: [
      P(STAND, { arm1: { u: 215, f: 160 }, arm2: { u: 150, f: 30 }, leg1: { u: 185, f: -25, foot: -60 }, leg2: { to: [48, 90] } }),
      P(STAND, { arm1: { u: 150, f: 30 }, arm2: { u: 215, f: 160 }, leg1: { to: [52, 90] }, leg2: { u: 185, f: -25, foot: -60 } }) ] },
    star_jump: { speed: 800, frames: [
      P(FSTAND, { hip: [50, 64], arm1: { u: 175, f: 190 }, arm2: { u: -175, f: -190 }, leg1: { to: [56, 90] }, leg2: { to: [44, 90] } }),
      P(FSTAND, { hip: [50, 42], arm1: { u: 40, f: 40 }, arm2: { u: -40, f: -40 }, leg1: { u: 160, f: 160, foot: 140 }, leg2: { u: -160, f: -160, foot: -140 } }) ] },
    wall_sit: { prop: 'wall', wall: 25, frames: [
      { view: 'side', hip: [32, 67], t: 0, arm1: { u: 150, f: 40 }, arm2: { u: 154, f: 44 },
        leg1: { to: [52, 90], bend: -1 }, leg2: { to: [50, 90], bend: -1 } },
      { view: 'side', hip: [32, 68], t: 0, arm1: { u: 150, f: 40 }, arm2: { u: 154, f: 44 },
        leg1: { to: [52, 90], bend: -1 }, leg2: { to: [50, 90], bend: -1 } } ] },
    incline_pushup: { prop: 'box', box: [58, 70, 84], frames: [
      { view: 'side', hip: [47.9, 61.7], t: 44, arm1: { to: [67, 70], bend: 1 }, arm2: { to: [65, 70], bend: 1 },
        leg1: { ru: 180, rf: 180, foot: 150 }, leg2: { ru: 180, rf: 180, foot: 150 } },
      { view: 'side', hip: [48.5, 69.5], t: 58, arm1: { to: [67, 70], bend: 1 }, arm2: { to: [65, 70], bend: 1 },
        leg1: { ru: 180, rf: 180, foot: 150 }, leg2: { ru: 180, rf: 180, foot: 150 } } ] },
    wide_pushup: { frames: [
      P(PLANK_UP, { arm1: { to: [70, 90], bend: 1 }, arm2: { to: [68, 90], bend: 1 } }),
      P(PLANK_DOWN, { arm1: { to: [70, 90], bend: 1 }, arm2: { to: [68, 90], bend: 1 } }) ] },
    diamond_pushup: { frames: [
      P(PLANK_UP, { arm1: { to: [59, 90], bend: 1 }, arm2: { to: [58, 90], bend: 1 } }),
      P(PLANK_DOWN, { arm1: { to: [60, 90], bend: 1 }, arm2: { to: [59, 90], bend: 1 } }) ] },
    shoulder_tap: { frames: [
      PLANK_UP,
      P(PLANK_UP, { arm1: { to: [62, 66], bend: -1 } }),
      PLANK_UP,
      P(PLANK_UP, { arm2: { to: [61, 66], bend: -1 } }) ] },
    bw_sumo_squat: { frames: [
      P(FSTAND, { arm1: { to: [51, 38] }, arm2: { to: [49, 38] }, leg1: { to: [63, 90] }, leg2: { to: [37, 90] } }),
      P(FSTAND, { hip: [50, 68], arm1: { to: [51, 54] }, arm2: { to: [49, 54] }, leg1: { to: [63, 90] }, leg2: { to: [37, 90] } }) ] },
    lateral_lunge: { frames: [
      P(FSTAND, { arm1: { to: [51, 40] }, arm2: { to: [49, 40] }, leg1: { to: [62, 90] }, leg2: { to: [38, 90] } }),
      P(FSTAND, { hip: [56, 67], t: 8, arm1: { to: [57, 54] }, arm2: { to: [55, 54] }, leg1: { to: [66, 90] }, leg2: { to: [30, 90] } }) ] },
    calf_raise: { frames: [
      STAND,
      P(STAND, { hip: [50, 48.5], leg1: { to: [52, 86.5], foot: 140 }, leg2: { to: [48, 86.5], foot: 140 } }) ] },
    bw_glute_bridge: { frames: [
      P(LIE, { hip: [50, 86], t: -90, arm1: { u: 90, f: 90 }, arm2: { u: 92, f: 92 }, leg1: { to: [66, 90], bend: -1 }, leg2: { to: [64, 90], bend: -1 } }),
      P(LIE, { hip: [50, 70], t: -122, arm1: { u: 105, f: 92 }, arm2: { u: 107, f: 92 }, leg1: { to: [66, 90], bend: -1 }, leg2: { to: [64, 90], bend: -1 } }) ] },
    russian_twist: { frames: [
      { view: 'side', hip: [44, 87], t: -28, arm1: { to: [56, 66] }, arm2: { to: [55, 67] },
        leg1: { to: [70, 86], bend: -1, foot: 100 }, leg2: { to: [68, 86], bend: -1, foot: 100 } },
      { view: 'side', hip: [44, 87], t: -28, arm1: { to: [46, 89] }, arm2: { to: [47, 88] },
        leg1: { to: [70, 86], bend: -1, foot: 100 }, leg2: { to: [68, 86], bend: -1, foot: 100 } } ] },
    bicycle_crunch: { frames: [
      P(LIE, { hip: [56, 86], t: -72, arm1: { u: -40, f: 120 }, arm2: { u: -44, f: 116 },
               leg1: { u: 25, f: 110 }, leg2: { u: 78, f: 84 } }),
      P(LIE, { hip: [56, 86], t: -72, arm1: { u: -40, f: 120 }, arm2: { u: -44, f: 116 },
               leg1: { u: 78, f: 84 }, leg2: { u: 25, f: 110 } }) ] },
    superman: { frames: [
      { view: 'side', hip: [42, 88], t: 90, headTilt: 0, arm1: { u: 90, f: 90 }, arm2: { u: 92, f: 92 },
        leg1: { u: -90, f: -90, foot: 180 }, leg2: { u: -88, f: -88, foot: 180 } },
      { view: 'side', hip: [42, 88], t: 74, headTilt: 0, arm1: { u: 68, f: 68 }, arm2: { u: 70, f: 70 },
        leg1: { u: -76, f: -76, foot: 180 }, leg2: { u: -78, f: -78, foot: 180 } } ] },

    // ---------- More no-equipment moves ----------
    crunch: { frames: [
      P(LIE, { hip: [56, 86], t: -90, arm1: { u: -58, f: 102 }, arm2: { u: -62, f: 98 }, leg1: { to: [72, 90], bend: -1 }, leg2: { to: [70, 90], bend: -1 } }),
      P(LIE, { hip: [56, 86], t: -66, arm1: { u: -34, f: 126 }, arm2: { u: -38, f: 122 }, leg1: { to: [72, 90], bend: -1 }, leg2: { to: [70, 90], bend: -1 } }) ] },
    leg_raise: { frames: [
      P(LIE, { arm1: { u: 90, f: 90 }, arm2: { u: 92, f: 92 }, leg1: { u: 84, f: 84, foot: 0 }, leg2: { u: 86, f: 86, foot: 0 } }),
      P(LIE, { arm1: { u: 90, f: 90 }, arm2: { u: 92, f: 92 }, leg1: { u: 8, f: 8, foot: 90 }, leg2: { u: 10, f: 10, foot: 90 } }) ] },
    reverse_crunch: { frames: [
      P(LIE, { arm1: { u: 90, f: 90 }, arm2: { u: 92, f: 92 }, leg1: { u: 40, f: 120 }, leg2: { u: 42, f: 122 } }),
      P(LIE, { hip: [58, 82], t: -100, arm1: { u: 90, f: 90 }, arm2: { u: 92, f: 92 }, leg1: { u: -10, f: 70 }, leg2: { u: -8, f: 72 } }) ] },
    heel_tap: { speed: 700, frames: [
      P(LIE, { t: -74, arm1: { u: 96, f: 96 }, arm2: { u: 86, f: 86 }, leg1: { to: [72, 90], bend: -1 }, leg2: { to: [70, 90], bend: -1 } }),
      P(LIE, { t: -74, arm1: { u: 86, f: 86 }, arm2: { u: 96, f: 96 }, leg1: { to: [72, 90], bend: -1 }, leg2: { to: [70, 90], bend: -1 } }) ] },
    flutter_kick: { speed: 450, frames: [
      P(LIE, { arm1: { u: 90, f: 90 }, arm2: { u: 92, f: 92 }, leg1: { u: 76, f: 76, foot: 0 }, leg2: { u: 88, f: 88, foot: 0 } }),
      P(LIE, { arm1: { u: 90, f: 90 }, arm2: { u: 92, f: 92 }, leg1: { u: 88, f: 88, foot: 0 }, leg2: { u: 76, f: 76, foot: 0 } }) ] },
    hollow_hold: { frames: [
      P(LIE, { hip: [56, 87], t: -80, arm1: { u: -102, f: -102 }, arm2: { u: -104, f: -104 }, leg1: { u: 80, f: 80, foot: 0 }, leg2: { u: 82, f: 82, foot: 0 } }),
      P(LIE, { hip: [56, 87], t: -78, arm1: { u: -100, f: -100 }, arm2: { u: -102, f: -102 }, leg1: { u: 78, f: 78, foot: 0 }, leg2: { u: 80, f: 80, foot: 0 } }) ] },
    plank_jack: { speed: 550, frames: [
      PLANK_UP,
      P(PLANK_UP, { hip: [41.2, 72], leg1: { to: [10, 89], foot: 160 }, leg2: { to: [4, 89], foot: 160 } }) ] },
    pike_pushup: { frames: [
      { view: 'side', hip: [44, 56], t: 150, arm1: { to: [66, 90], bend: 1 }, arm2: { to: [64, 90], bend: 1 },
        leg1: { to: [30, 90], foot: 160 }, leg2: { to: [28, 90], foot: 160 } },
      { view: 'side', hip: [46, 58], t: 165, arm1: { to: [66, 90], bend: 1 }, arm2: { to: [64, 90], bend: 1 },
        leg1: { to: [30, 90], foot: 160 }, leg2: { to: [28, 90], foot: 160 } } ] },
    chair_dip: { prop: 'box', box: [20, 66, 38], frames: [
      { view: 'side', hip: [40, 68], t: 0, arm1: { to: [35, 66], bend: -1 }, arm2: { to: [33, 66], bend: -1 },
        leg1: { to: [70, 90] }, leg2: { to: [68, 90] } },
      { view: 'side', hip: [40, 78], t: 0, arm1: { to: [35, 66], bend: -1 }, arm2: { to: [33, 66], bend: -1 },
        leg1: { to: [70, 90] }, leg2: { to: [68, 90] } } ] },

    // ---------- More band variations ----------
    band_fly: { band: [['pole', 'w1']], pole: [14, 34], prop: 'pole', frames: [
      P(STAND, { arm1: { u: -112, f: -98 }, arm2: { u: -116, f: -102 } }),
      P(STAND, { arm1: { u: 88, f: 92 }, arm2: { u: 90, f: 94 } }) ] },
    band_incline_press: { band: [['w1', 's'], ['w2', 's']], frames: [
      P(STAND, { arm1: { to: [58, 34], bend: 1 }, arm2: { to: [56, 35], bend: 1 } }),
      P(STAND, { arm1: { to: [70, 6] }, arm2: { to: [68, 7] } }) ] },
    band_kickback: { band: [['a1', 'w1']], frames: [
      P(STAND, { hip: [45, 55], t: 62, arm1: { u: 236, f: 175 }, arm2: { u: 182, f: 182 } }),
      P(STAND, { hip: [45, 55], t: 62, arm1: { u: 236, f: 236 }, arm2: { u: 182, f: 182 } }) ] },
    band_conc_curl: { band: [['a1', 'w1']], prop: 'box', box: [24, 72, 42], frames: [
      { view: 'side', hip: [36, 70], t: 30, arm1: { u: 172, f: 172 }, arm2: { u: 150, f: 160 }, leg1: { u: 90, f: 180 }, leg2: { u: 92, f: 182 } },
      { view: 'side', hip: [36, 70], t: 30, arm1: { u: 172, f: 30 }, arm2: { u: 150, f: 160 }, leg1: { u: 90, f: 180 }, leg2: { u: 92, f: 182 } } ] },
  };

  // ---------- Gym moves: same bodies, with dumbbells, a barbell or a machine ----------
  // Lying on a flat bench, head to the left, feet on the floor.
  const BENCH = [20, 66, 74];
  const BLIE = { view: 'side', hip: [58, 70], t: -90, leg1: { to: [76, 90], bend: -1 }, leg2: { to: [74, 90], bend: -1 } };
  // Sitting back on an incline bench.
  const SLOPE = [62, 74, 28, 48, 54, 74];
  const INC = { view: 'side', hip: [58, 72], t: -55, leg1: { to: [76, 90], bend: -1 }, leg2: { to: [74, 90], bend: -1 } };
  // Sitting upright on a box or machine seat.
  const SEAT = { view: 'side', hip: [40, 70], t: 0, leg1: { u: 90, f: 180 }, leg2: { u: 92, f: 182 } };
  const DB2 = [{ db: 'w1' }, { db: 'w2' }];
  const DB1 = [{ db: 'w1' }];
  const BAR = [{ bar: 'w1' }];
  const withKit = (id, kit, extra) => Object.assign({}, ART[id], { band: [], kit }, extra || {});
  const HANG = { arm1: { u: 180, f: 180 }, arm2: { u: 182, f: 182 } };

  Object.assign(ART, {
    // Chest
    db_bench_press: { bench: BENCH, kit: DB2, frames: [
      P(BLIE, { arm1: { u: 112, f: 2 }, arm2: { u: 116, f: 6 } }),
      P(BLIE, { arm1: { u: 18, f: 18 }, arm2: { u: 20, f: 20 } }) ] },
    db_incline_press: { slope: SLOPE, kit: DB2, frames: [
      P(INC, { arm1: { u: 140, f: 20 }, arm2: { u: 144, f: 24 } }),
      P(INC, { arm1: { u: 22, f: 22 }, arm2: { u: 24, f: 24 } }) ] },
    db_fly: { bench: BENCH, kit: DB2, frames: [
      P(BLIE, { arm1: { u: 18, f: 18 }, arm2: { u: 20, f: 20 } }),
      P(BLIE, { arm1: { u: 112, f: 96 }, arm2: { u: 116, f: 100 } }) ] },
    bb_bench_press: { bench: BENCH, kit: BAR, frames: [
      P(BLIE, { arm1: { u: 112, f: 2 }, arm2: { u: 116, f: 6 } }),
      P(BLIE, { arm1: { u: 18, f: 18 }, arm2: { u: 20, f: 20 } }) ] },
    cable_fly: { cable: true, poles: [6, 94], band: [[[6, 2], 'w2'], [[94, 2], 'w1']], frames: [
      P(FSTAND, { arm1: { u: 62, f: 72 }, arm2: { u: -62, f: -72 } }),
      P(FSTAND, { arm1: { to: [53, 60] }, arm2: { to: [47, 60] } }) ] },
    machine_chest_press: { prop: 'box', box: [30, 72, 48], kit: [{ grip: 'w1' }], frames: [
      P(SEAT, { arm1: { to: [50, 46], bend: 1 }, arm2: { to: [48, 47], bend: 1 } }),
      P(SEAT, { arm1: { to: [66, 45] }, arm2: { to: [64, 46] } }) ] },
    // Shoulders
    db_shoulder_press: withKit('overhead_press', DB2),
    arnold_press: { kit: DB2, frames: [
      P(STAND, { arm1: { to: [55, 27], bend: 1 }, arm2: { to: [53, 28], bend: 1 } }),
      P(STAND, { arm1: { to: [53, -1], bend: -1 }, arm2: { to: [51, -1], bend: -1 } }) ] },
    db_lateral_raise: withKit('lateral_raise', DB2),
    db_front_raise: withKit('front_raise', DB2),
    db_rear_fly: { kit: DB2, frames: [
      P(STAND, { hip: [45, 55], t: 62, arm1: { u: 180, f: 180 }, arm2: { u: 182, f: 182 } }),
      P(STAND, { hip: [45, 55], t: 62, arm1: { u: 214, f: 220 }, arm2: { u: 216, f: 222 } }) ] },
    // Triceps
    db_overhead_ext: withKit('overhead_triceps', DB1),
    db_kickback: withKit('band_kickback', DB1),
    skull_crusher: { bench: BENCH, kit: DB2, frames: [
      P(BLIE, { arm1: { u: 14, f: 14 }, arm2: { u: 16, f: 16 } }),
      P(BLIE, { arm1: { u: 14, f: -118 }, arm2: { u: 16, f: -116 } }) ] },
    close_grip_press: { bench: BENCH, kit: DB1, frames: [
      P(BLIE, { arm1: { u: 132, f: 8 }, arm2: { u: 134, f: 10 } }),
      P(BLIE, { arm1: { u: 10, f: 10 }, arm2: { u: 12, f: 12 } }) ] },
    cable_pushdown: { cable: true, prop: 'pole', pole: [82, 2], band: [['pole', 'w1']], frames: [
      P(STAND, { arm1: { u: 176, f: 40 }, arm2: { u: 178, f: 42 } }),
      P(STAND, { arm1: { u: 176, f: 172 }, arm2: { u: 178, f: 174 } }) ] },
    // Back
    db_row: Object.assign(withKit('single_arm_row', DB1), { prop: 'box', box: [56, 67, 86] }),
    bb_row: withKit('bent_row', BAR),
    lat_pulldown_m: { cable: true, prop: 'box', box: [30, 72, 48], band: [[[48, -6], 'w1']], kit: [{ grip: 'w1' }], frames: [
      P(SEAT, { t: -6, arm1: { to: [48, 18] }, arm2: { to: [46, 19] } }),
      P(SEAT, { t: -10, arm1: { to: [44, 40], bend: -1 }, arm2: { to: [42, 41], bend: -1 } }) ] },
    cable_row: Object.assign(withKit('seated_row', [{ grip: 'w1' }]), { cable: true, prop: 'pole', pole: [90, 78], band: [['pole', 'w1']] }),
    db_pullover: { bench: BENCH, kit: DB1, frames: [
      P(BLIE, { arm1: { u: 8, f: 8 }, arm2: { u: 10, f: 10 } }),
      P(BLIE, { arm1: { u: -76, f: -82 }, arm2: { u: -74, f: -80 } }) ] },
    // Biceps
    db_curl: withKit('biceps_curl', DB2),
    db_hammer_curl: withKit('hammer_curl', DB2),
    concentration_curl: withKit('band_conc_curl', DB1),
    incline_curl: { slope: SLOPE, kit: DB2, frames: [
      P(INC, { arm1: { u: 186, f: 186 }, arm2: { u: 188, f: 188 } }),
      P(INC, { arm1: { u: 186, f: 40 }, arm2: { u: 188, f: 42 } }) ] },
    bb_curl: withKit('biceps_curl', BAR),
    // Legs & glutes
    goblet_squat: { kit: DB1, frames: [
      P(STAND, { arm1: { ru: 150, rf: 8 }, arm2: { ru: 154, rf: 12 } }),
      P(STAND, { hip: SQUAT_DOWN_HIP, t: 32, arm1: { ru: 150, rf: 8 }, arm2: { ru: 154, rf: 12 } }) ] },
    bb_squat: { kit: [{ bar: 's' }], frames: [
      P(STAND, { arm1: { ru: 200, rf: -20 }, arm2: { ru: 204, rf: -16 } }),
      P(STAND, { hip: SQUAT_DOWN_HIP, t: 35, arm1: { ru: 200, rf: -20 }, arm2: { ru: 204, rf: -16 } }) ] },
    db_lunge: { kit: DB2, frames: [
      P(STAND, Object.assign({ leg1: { to: [56, 90] }, leg2: { to: [50, 90] } }, HANG)),
      P(STAND, Object.assign({ hip: [46, 70], leg1: { to: [58, 90] }, leg2: { to: [26, 89], bend: -1, foot: 160 } }, HANG)) ] },
    bulgarian_split: { kit: DB2, prop: 'box', box: [14, 72, 32], frames: [
      P(STAND, Object.assign({ hip: [50, 54], leg1: { to: [62, 90] }, leg2: { to: [30, 72], bend: -1, foot: 160 } }, HANG)),
      P(STAND, Object.assign({ hip: [48, 66], leg1: { to: [62, 90] }, leg2: { to: [30, 72], bend: -1, foot: 160 } }, HANG)) ] },
    db_rdl: withKit('rdl', DB2),
    leg_press: { slope: [54, 80, 24, 60, 40, 74], frames: [
      { view: 'side', hip: [50, 78], t: -58, arm1: { u: 150, f: 150 }, arm2: { u: 152, f: 152 },
        leg1: { to: [60, 54], bend: -1, foot: 30 }, leg2: { to: [58, 55], bend: -1, foot: 30 } },
      { view: 'side', hip: [50, 78], t: -58, arm1: { u: 150, f: 150 }, arm2: { u: 152, f: 152 },
        leg1: { to: [74, 50], bend: -1, foot: 30 }, leg2: { to: [72, 51], bend: -1, foot: 30 } } ] },
    db_step_up: { kit: DB2, prop: 'box', box: [56, 74, 80], frames: [
      P(STAND, Object.assign({ hip: [48, 54], leg1: { to: [62, 74], bend: -1 }, leg2: { to: [46, 90] } }, HANG)),
      P(STAND, Object.assign({ hip: [60, 38], leg1: { to: [64, 74] }, leg2: { to: [56, 70], bend: -1 } }, HANG)) ] },
    db_calf_raise: withKit('calf_raise', DB2, { frames: [P(STAND, HANG), P(STAND, Object.assign({ hip: [50, 48.5], leg1: { to: [52, 86.5], foot: 140 }, leg2: { to: [48, 86.5], foot: 140 } }, HANG))] }),
    leg_extension: { prop: 'box', box: [28, 72, 50], frames: [
      P(SEAT, { arm1: { to: [44, 71] }, arm2: { to: [42, 71] }, leg1: { u: 90, f: 180 }, leg2: { u: 92, f: 182 } }),
      P(SEAT, { arm1: { to: [44, 71] }, arm2: { to: [42, 71] }, leg1: { u: 90, f: 98 }, leg2: { u: 92, f: 100 } }) ] },
    seated_leg_curl: { prop: 'box', box: [28, 72, 50], frames: [
      P(SEAT, { arm1: { to: [44, 71] }, arm2: { to: [42, 71] }, leg1: { u: 90, f: 96 }, leg2: { u: 92, f: 98 } }),
      P(SEAT, { arm1: { to: [44, 71] }, arm2: { to: [42, 71] }, leg1: { u: 90, f: 196 }, leg2: { u: 92, f: 198 } }) ] },
    hip_thrust: { prop: 'box', box: [6, 76, 24], kit: [{ bar: 'h' }], frames: [
      { view: 'side', hip: [44, 86], t: -70, arm1: { u: 120, f: 100 }, arm2: { u: 122, f: 102 }, leg1: { to: [66, 90], bend: -1 }, leg2: { to: [64, 90], bend: -1 } },
      { view: 'side', hip: [46, 72], t: -88, arm1: { u: 120, f: 100 }, arm2: { u: 122, f: 102 }, leg1: { to: [66, 90], bend: -1 }, leg2: { to: [64, 90], bend: -1 } } ] },
  });

  // ---------- Gym library: moves that share a figure with a close move ----------
  const LIKE = {
    incline_bb_press: 'db_incline_press', decline_bench_press: 'bb_bench_press', smith_bench_press: 'bb_bench_press',
    smith_incline_press: 'db_incline_press', incline_machine_press: 'machine_chest_press', pec_deck: 'cable_fly',
    incline_db_fly: 'db_fly', low_cable_fly: 'cable_fly', high_cable_fly: 'cable_fly', assisted_dip: 'chair_dip',
    bb_overhead_press: 'db_shoulder_press', seated_db_press: 'db_shoulder_press', machine_shoulder_press: 'db_shoulder_press',
    smith_shoulder_press: 'db_shoulder_press', cable_lateral_raise: 'db_lateral_raise', machine_lateral_raise: 'db_lateral_raise',
    cable_face_pull: 'face_pull', reverse_pec_deck: 'db_rear_fly', db_upright_row: 'upright_row',
    rope_pushdown: 'cable_pushdown', overhead_cable_ext: 'db_overhead_ext', single_arm_pushdown: 'cable_pushdown',
    ez_skull_crusher: 'skull_crusher', machine_dip: 'cable_pushdown',
    rope_pulldown: 'lat_pulldown_m', cable_row_rope: 'cable_row', wide_grip_pulldown: 'lat_pulldown_m',
    close_grip_pulldown: 'lat_pulldown_m', reverse_grip_pulldown: 'lat_pulldown_m', straight_arm_pulldown: 'cable_pushdown',
    assisted_pullup: 'lat_pulldown_m', machine_row: 'cable_row', tbar_row: 'bb_row', chest_supported_row: 'bb_row',
    single_arm_cable_row: 'cable_row', deadlift: 'db_rdl', back_extension: 'good_morning',
    ez_curl: 'bb_curl', cable_curl: 'db_curl', rope_hammer_curl: 'db_hammer_curl', preacher_curl: 'concentration_curl',
    machine_curl: 'concentration_curl',
    hack_squat: 'goblet_squat', smith_squat: 'bb_squat', front_squat: 'bb_squat', lying_leg_curl: 'seated_leg_curl',
    walking_lunge: 'db_lunge', bb_rdl: 'db_rdl', seated_calf_raise: 'db_calf_raise', standing_calf_machine: 'db_calf_raise',
    hip_abduction: 'lateral_walk', cable_kickback: 'kickback', bb_glute_bridge: 'hip_thrust',
    cable_crunch: 'crunch', hanging_knee_raise: 'reverse_crunch', ab_machine: 'crunch', cable_woodchop: 'woodchop',
  };
  Object.keys(LIKE).forEach(id => { if (!ART[id] && ART[LIKE[id]]) ART[id] = ART[LIKE[id]]; });

  // ---------- Warm-up and cool-down (no equipment) ----------
  Object.assign(ART, {
    march: { speed: 700, frames: [
      P(STAND, { arm1: { u: 205, f: 185 }, arm2: { u: 150, f: 100 }, leg1: { u: 128, f: 180 }, leg2: { to: [48, 90] } }),
      P(STAND, { arm1: { u: 150, f: 100 }, arm2: { u: 205, f: 185 }, leg1: { to: [52, 90] }, leg2: { u: 128, f: 180 } }) ] },
    arm_circles: { speed: 380, frames: [
      P(FSTAND, { arm1: { u: 78, f: 78 }, arm2: { u: -78, f: -78 } }),
      P(FSTAND, { arm1: { u: 90, f: 96 }, arm2: { u: -90, f: -96 } }),
      P(FSTAND, { arm1: { u: 102, f: 102 }, arm2: { u: -102, f: -102 } }),
      P(FSTAND, { arm1: { u: 90, f: 84 }, arm2: { u: -90, f: -84 } }) ] },
    arm_swings: { speed: 800, frames: [
      P(FSTAND, { arm1: { u: 82, f: 82 }, arm2: { u: -82, f: -82 } }),
      P(FSTAND, { arm1: { u: -70, f: -100 }, arm2: { u: 70, f: 100 } }) ] },
    cat_cow: { speed: 1800, frames: [
      P(FOURS, { hip: [40, 71], t: 80, headTilt: 55, arm1: { to: [66, 90], bend: 1 }, arm2: { to: [64, 90], bend: 1 } }),
      P(FOURS, { hip: [40, 73], t: 66, headTilt: -45, arm1: { to: [66, 90], bend: 1 }, arm2: { to: [64, 90], bend: 1 } }) ] },
    torso_twist: { speed: 800, frames: [
      P(FSTAND, { t: -6, arm1: { u: 96, f: 96 }, arm2: { u: 70, f: 100 }, leg1: { to: [57, 90] }, leg2: { to: [43, 90] } }),
      P(FSTAND, { t: 6, arm1: { u: -70, f: -100 }, arm2: { u: -96, f: -96 }, leg1: { to: [57, 90] }, leg2: { to: [43, 90] } }) ] },
    hip_circles: { speed: 600, frames: [
      P(FSTAND, { hip: [46, 53], arm1: { to: [55, 52] }, arm2: { to: [37, 52] }, leg1: { to: [56, 90] }, leg2: { to: [44, 90] } }),
      P(FSTAND, { hip: [50, 51], arm1: { to: [59, 50] }, arm2: { to: [41, 50] }, leg1: { to: [56, 90] }, leg2: { to: [44, 90] } }),
      P(FSTAND, { hip: [54, 53], arm1: { to: [63, 52] }, arm2: { to: [45, 52] }, leg1: { to: [56, 90] }, leg2: { to: [44, 90] } }),
      P(FSTAND, { hip: [50, 55], arm1: { to: [59, 54] }, arm2: { to: [41, 54] }, leg1: { to: [56, 90] }, leg2: { to: [44, 90] } }) ] },
    leg_swings: { prop: 'pole', pole: [74, 30], speed: 900, frames: [
      P(STAND, { arm1: { to: [73, 42] }, arm2: { u: 190, f: 190 }, leg1: { u: 140, f: 140 }, leg2: { to: [48, 90] } }),
      P(STAND, { arm1: { to: [73, 42] }, arm2: { u: 190, f: 190 }, leg1: { u: 215, f: 215 }, leg2: { to: [48, 90] } }) ] },
    inchworm: { speed: 1100, frames: [
      STAND,
      P(STAND, { hip: [46, 54], t: 158, arm1: { to: [60, 90] }, arm2: { to: [58, 90] }, leg1: { to: [52, 90] }, leg2: { to: [48, 90] } }),
      PLANK_UP,
      P(STAND, { hip: [46, 54], t: 158, arm1: { to: [60, 90] }, arm2: { to: [58, 90] }, leg1: { to: [52, 90] }, leg2: { to: [48, 90] } }) ] },
    chest_opener: { speed: 2000, frames: [
      P(STAND, { t: -3, headTilt: -8, arm1: { u: 196, f: 196 }, arm2: { u: 198, f: 198 } }),
      P(STAND, { t: -6, headTilt: -16, arm1: { u: 214, f: 214 }, arm2: { u: 216, f: 216 } }) ] },
    cross_arm: { speed: 2000, frames: [
      P(FSTAND, { arm1: { u: -82, f: -82 }, arm2: { to: [47, 32], bend: -1 } }),
      P(FSTAND, { arm1: { u: -86, f: -86 }, arm2: { to: [49, 31], bend: -1 } }) ] },
    triceps_stretch: { speed: 2000, frames: [
      P(FSTAND, { arm1: { u: -8, f: 176 }, arm2: { to: [54, 13], bend: 1 } }),
      P(FSTAND, { arm1: { u: -12, f: 172 }, arm2: { to: [53, 12], bend: 1 } }) ] },
    biceps_stretch: { prop: 'wall', wall: 22, speed: 2000, frames: [
      P(STAND, { t: 3, arm1: { u: -88, f: -88 }, arm2: { u: 182, f: 182 } }),
      P(STAND, { t: 8, arm1: { u: -84, f: -84 }, arm2: { u: 182, f: 182 } }) ] },
    childs_pose: { speed: 2400, frames: [
      { view: 'side', hip: [35, 76], t: 106, arm1: { to: [92, 87] }, arm2: { to: [91, 88] },
        leg1: { to: [34, 90], bend: -1, foot: 270 }, leg2: { to: [33, 90], bend: -1, foot: 270 } },
      { view: 'side', hip: [35, 75], t: 102, arm1: { to: [92, 87] }, arm2: { to: [91, 88] },
        leg1: { to: [34, 90], bend: -1, foot: 270 }, leg2: { to: [33, 90], bend: -1, foot: 270 } } ] },
    cobra: { speed: 2200, frames: [
      { view: 'side', hip: [40, 88], t: 66, arm1: { to: [62, 90], bend: 1 }, arm2: { to: [60, 90], bend: 1 },
        leg1: { u: -90, f: -90, foot: 180 }, leg2: { u: -88, f: -88, foot: 180 } },
      { view: 'side', hip: [40, 88], t: 48, arm1: { to: [62, 90], bend: 1 }, arm2: { to: [60, 90], bend: 1 },
        leg1: { u: -90, f: -90, foot: 180 }, leg2: { u: -88, f: -88, foot: 180 } } ] },
    quad_stretch: { prop: 'pole', pole: [74, 30], speed: 2000, frames: [
      P(STAND, { arm1: { to: [48, 55], bend: 1 }, arm2: { to: [73, 42] }, leg1: { u: 182, f: -8, foot: 0 }, leg2: { to: [50, 90] } }),
      P(STAND, { arm1: { to: [47, 54], bend: 1 }, arm2: { to: [73, 42] }, leg1: { u: 186, f: -12, foot: 0 }, leg2: { to: [50, 90] } }) ] },
    hamstring_stretch: { speed: 2200, frames: [
      { view: 'side', hip: [30, 87], t: 50, arm1: { to: [64, 84] }, arm2: { to: [63, 85] },
        leg1: { u: 90, f: 90, foot: 0 }, leg2: { u: 92, f: 92, foot: 0 } },
      { view: 'side', hip: [30, 87], t: 64, arm1: { to: [68, 86] }, arm2: { to: [67, 87] },
        leg1: { u: 90, f: 90, foot: 0 }, leg2: { u: 92, f: 92, foot: 0 } } ] },
    hip_flexor: { speed: 2200, frames: [
      { view: 'side', hip: [48, 72], t: 0, arm1: { u: 4, f: 4 }, arm2: { u: 8, f: 8 },
        leg1: { to: [70, 90], bend: -1 }, leg2: { to: [17, 89], bend: -1, foot: 270 } },
      { view: 'side', hip: [52, 74], t: -6, arm1: { u: 0, f: 0 }, arm2: { u: 4, f: 4 },
        leg1: { to: [70, 90], bend: -1 }, leg2: { to: [21, 89], bend: -1, foot: 270 } } ] },
    figure_four: { speed: 2200, frames: [
      P(LIE, { hip: [56, 86], arm1: { to: [65, 70] }, arm2: { to: [66, 72] }, leg2: { u: 28, f: 100 }, leg1: { to: [64, 70], bend: 1 } }),
      P(LIE, { hip: [56, 86], arm1: { to: [62, 68] }, arm2: { to: [63, 70] }, leg2: { u: 14, f: 96 }, leg1: { to: [61, 67], bend: 1 } }) ] },
    calf_stretch: { prop: 'wall', wall: 80, speed: 2200, frames: [
      P(STAND, { hip: [52, 56], t: 22, arm1: { to: [79, 36] }, arm2: { to: [79, 38] }, leg1: { to: [64, 90], bend: -1 }, leg2: { to: [28, 90] } }),
      P(STAND, { hip: [55, 57], t: 26, arm1: { to: [79, 36] }, arm2: { to: [79, 38] }, leg1: { to: [64, 90], bend: -1 }, leg2: { to: [28, 90] } }) ] },
  });
  // Power march uses the march picture, a little quicker.
  ART.power_march = Object.assign({}, ART.march, { speed: 520 });
  ART.warm_squat = Object.assign({}, ART.bw_squat, { speed: 1500 });
  ART.easy_jacks = Object.assign({}, ART.jumping_jack, { speed: 950 });
  // Cardio: walks and machines reuse the march, runs the high knees,
  // stairs the step-up without dumbbells, the rower the seated row without a band.
  ART.brisk_walk = Object.assign({}, ART.march, { speed: 650 });
  ART.treadmill_walk = Object.assign({}, ART.march, { speed: 750 });
  ART.home_march = Object.assign({}, ART.march, { speed: 600 });
  ART.cross_trainer = Object.assign({}, ART.march, { speed: 800 });
  ART.jog = Object.assign({}, ART.high_knees, { speed: 450 });
  ART.treadmill_run = Object.assign({}, ART.high_knees, { speed: 450 });
  ART.skipping = Object.assign({}, ART.high_knees, { speed: 320 });
  ART.stair_climb = Object.assign({}, ART.db_step_up, { kit: undefined });
  ART.stair_climber = Object.assign({}, ART.db_step_up, { kit: undefined });
  ART.rower = Object.assign({}, ART.seated_row, { band: [] });
  // Seated cycling: hips on a saddle, hands on the bars, pedals turning.
  const BIKE = { view: 'side', hip: [44, 60], t: 18, arm1: { to: [68, 50] }, arm2: { to: [67, 51] } };
  ART.bike = { speed: 900, frames: [
    P(BIKE, { leg1: { to: [58, 86], bend: -1 }, leg2: { to: [46, 74], bend: -1 } }),
    P(BIKE, { leg1: { to: [62, 78], bend: -1 }, leg2: { to: [44, 84], bend: -1 } }),
    P(BIKE, { leg1: { to: [52, 72], bend: -1 }, leg2: { to: [56, 86], bend: -1 } }) ] };
  ART.cycling = Object.assign({}, ART.bike, { speed: 800 });

  (function fixGymCurl() {
    // The concentration curl uses the band version's body without the band.
    ART.concentration_curl.band = [];
  })();

  // Static frame used when motion is reduced, and for thumbnails in tests.
  function frameCount(id) { return ART[id] ? ART[id].frames.length : 0; }

  // Interpolate two pose specs (numbers only; structure follows `a`).
  function lerp(a, b, k) {
    if (typeof a === 'number' && typeof b === 'number') return a + (b - a) * k;
    if (Array.isArray(a) && Array.isArray(b)) return a.map((v, i) => lerp(v, b[i], k));
    if (a && typeof a === 'object' && b && typeof b === 'object') {
      const out = {};
      Object.keys(a).forEach(key => { out[key] = key in b ? lerp(a[key], b[key], k) : a[key]; });
      Object.keys(b).forEach(key => { if (!(key in out)) out[key] = b[key]; });
      return out;
    }
    return k < 0.5 ? a : b;
  }

  // Normalise a limb spec so two frames with different spec types can blend:
  // convert {u,f}/{ru,rf} limbs to IK targets when the other frame uses `to`.
  function alignLimbs(pa, pb) {
    const A = Object.assign({}, pa), B = Object.assign({}, pb);
    const J = { a: null, b: null };
    ['arm1', 'arm2', 'leg1', 'leg2'].forEach(key => {
      const la = A[key] || {}, lb = B[key] || {};
      if (!!la.to === !!lb.to) return;
      const idx = key === 'arm1' ? 'W1' : key === 'arm2' ? 'W2' : key === 'leg1' ? 'A1' : 'A2';
      if (!la.to) { J.a = J.a || joints(A); A[key] = Object.assign({}, la, { to: J.a[idx], bend: lb.bend }); }
      else        { J.b = J.b || joints(B); B[key] = Object.assign({}, lb, { to: J.b[idx], bend: la.bend }); }
    });
    return [A, B];
  }

  const ease = x => x < 0.5 ? 2 * x * x : 1 - Math.pow(-2 * x + 2, 2) / 2;

  // Pose at time `ms` for an exercise. Each move takes ~1s, with a short hold.
  function poseAt(id, ms, speed) {
    const art = ART[id];
    if (!art) return null;
    const n = art.frames.length;
    const step = (speed || art.speed || 1000);
    const pos = (ms / step) % n;
    const i = Math.floor(pos);
    let k = pos - i;
    k = k < 0.2 ? 0 : (k - 0.2) / 0.8;     // hold each pose briefly
    const [a, b] = alignLimbs(art.frames[i], art.frames[(i + 1) % n]);
    return Object.assign(lerp(a, b, ease(k)), { view: art.frames[i].view });
  }

  // ---- SVG output ----
  function lineAttrs(p, q) { return `x1="${r1(p[0])}" y1="${r1(p[1])}" x2="${r1(q[0])}" y2="${r1(q[1])}"`; }

  function figureParts(J, art, pose, bandColor) {
    const far = J.front ? 1 : 0.38;
    const parts = [];
    // Props
    if (art.prop !== 'nofloor') parts.push(`<line class="fl" x1="2" y1="${FLOOR + 1.5}" x2="98" y2="${FLOOR + 1.5}" />`);
    if (art.prop === 'pole') { const pl = art.pole || [90, 30]; parts.push(`<line class="pole" x1="${pl[0]}" y1="-6" x2="${pl[0]}" y2="${FLOOR + 1}" />`); }
    if (art.prop === 'wall') parts.push(`<line class="pole" x1="${art.wall}" y1="-6" x2="${art.wall}" y2="${FLOOR + 1}" />`);
    if (art.prop === 'box') { const b = art.box; parts.push(`<polyline class="pole" fill="none" points="${b[0]},${FLOOR + 1} ${b[0]},${b[1]} ${b[2]},${b[1]} ${b[2]},${FLOOR + 1}" />`); }
    // Gym kit: a flat bench, a sloped bench or platform, and machine columns.
    if (art.bench) { const b = art.bench; parts.push(`<polyline class="bench" fill="none" points="${b[0] + 3},${FLOOR + 1} ${b[0] + 3},${b[2]} ${b[0]},${b[2]} ${b[1]},${b[2]} ${b[1] - 3},${b[2]} ${b[1] - 3},${FLOOR + 1}" />`); }
    if (art.slope) { const b = art.slope; parts.push(`<line class="bench" x1="${b[0]}" y1="${b[1]}" x2="${b[2]}" y2="${b[3]}" />`, `<line class="bench" x1="${b[4]}" y1="${FLOOR + 1}" x2="${b[4]}" y2="${b[5]}" />`); }
    (art.poles || []).forEach(x => parts.push(`<line class="pole" x1="${x}" y1="-6" x2="${x}" y2="${FLOOR + 1}" />`));
    parts.push(bodyParts(J));
    // Band (or cable) on top
    if (art.cable) bandColor = CABLE;
    (art.band || []).forEach(b => {
      if (b.ring) { const q = point(J, b.ring, art); parts.push(`<circle class="bd" stroke="${bandColor}" cx="${r1(q[0])}" cy="${r1(q[1])}" r="3.4" />`); return; }
      const pts = b.map(n => point(J, n, art));
      parts.push(`<polyline class="bd" stroke="${bandColor}" points="${pts.map(q => r1(q[0]) + ',' + r1(q[1])).join(' ')}" />`);
    });
    // Weights in the hands (or on the back / hips)
    (art.kit || []).forEach(k => {
      if (k.db) { const q = point(J, k.db, art); const x = r1(q[0]), y = r1(q[1]);
        parts.push(`<g class="kit"><line x1="${r1(x - 3.4)}" y1="${y}" x2="${r1(x + 3.4)}" y2="${y}" stroke-width="1.6" />` +
                   `<line x1="${r1(x - 3.4)}" y1="${r1(y - 2.6)}" x2="${r1(x - 3.4)}" y2="${r1(y + 2.6)}" stroke-width="2.6" />` +
                   `<line x1="${r1(x + 3.4)}" y1="${r1(y - 2.6)}" x2="${r1(x + 3.4)}" y2="${r1(y + 2.6)}" stroke-width="2.6" /></g>`); }
      if (k.bar) { const q = point(J, k.bar, art);
        parts.push(`<g class="kit"><circle cx="${r1(q[0])}" cy="${r1(q[1])}" r="6.5" fill="none" stroke-width="2.4" /><circle cx="${r1(q[0])}" cy="${r1(q[1])}" r="1.4" /></g>`); }
      if (k.grip) { const q = point(J, k.grip, art);
        parts.push(`<g class="kit"><circle cx="${r1(q[0])}" cy="${r1(q[1])}" r="2.2" /></g>`); }
    });
    return parts.join('');
  }

  // ---- The figure ----
  const pt = q => r1(q[0]) + ',' + r1(q[1]);
  const seg = (p, q, w, c) => `<line x1="${r1(p[0])}" y1="${r1(p[1])}" x2="${r1(q[0])}" y2="${r1(q[1])}" stroke="${c}" stroke-width="${r1(w)}" stroke-linecap="round" />`;
  const part = (p, q, k) => [p[0] + (q[0] - p[0]) * k, p[1] + (q[1] - p[1]) * k];
  // Smooth closed shape through points (Catmull-Rom as cubic curves).
  function blob(pts, fill) {
    const n = pts.length;
    let d = `M${pt(pts[0])}`;
    for (let i = 0; i < n; i++) {
      const p0 = pts[(i - 1 + n) % n], p1 = pts[i], p2 = pts[(i + 1) % n], p3 = pts[(i + 2) % n];
      const c1 = [p1[0] + (p2[0] - p0[0]) / 6, p1[1] + (p2[1] - p0[1]) / 6];
      const c2 = [p2[0] - (p3[0] - p1[0]) / 6, p2[1] - (p3[1] - p1[1]) / 6];
      d += ` C${pt(c1)} ${pt(c2)} ${pt(p2)}`;
    }
    return `<path d="${d}Z" fill="${fill}" />`;
  }
  function ellipse(c, rx, ry, angle, fill) {
    return `<ellipse cx="${r1(c[0])}" cy="${r1(c[1])}" rx="${r1(rx)}" ry="${r1(ry)}" transform="rotate(${r1(angle)} ${r1(c[0])} ${r1(c[1])})" fill="${fill}" />`;
  }
  // A limb or neck as a tapered shape: `prof` lists [t along P->Q, half width].
  function taperPts(P, Q, prof) {
    const d = [Q[0] - P[0], Q[1] - P[1]], L = Math.hypot(d[0], d[1]) || 1;
    const u = [d[0] / L, d[1] / L], n = [-u[1], u[0]];
    const left = [], right = [];
    prof.forEach(([t, h, hb]) => {
      const c = [P[0] + d[0] * t, P[1] + d[1] * t];
      left.push([c[0] + n[0] * h, c[1] + n[1] * h]);
      right.unshift([c[0] - n[0] * (hb != null ? hb : h), c[1] - n[1] * (hb != null ? hb : h)]);
    });
    const h0 = prof[0][1], h1 = prof[prof.length - 1][1];
    return [[P[0] - u[0] * h0 * 0.85, P[1] - u[1] * h0 * 0.85]].concat(left, [[Q[0] + u[0] * h1 * 0.85, Q[1] + u[1] * h1 * 0.85]], right);
  }
  const scalePts = (pts, k, off) => {
    const cx = pts.reduce((a, p) => a + p[0], 0) / pts.length, cy = pts.reduce((a, p) => a + p[1], 0) / pts.length;
    return pts.map(p => [cx + (p[0] - cx) * k + off[0], cy + (p[1] - cy) * k + off[1]]);
  };
  // Shaded shape: a darker rim with the lit colour inside, offset toward the
  // light (top left), so each part reads as rounded.
  // Soft painted shading: each part is filled with a radial gradient lit
  // from the top left, light to base to shadow, so it reads as rounded.
  let DEFS = null;
  function grad(base, dark, light) {
    const id = 'dfg' + (base + dark + light).replace(/#/g, '');
    if (DEFS && !DEFS[id]) DEFS[id] = `<radialGradient id="${id}" cx="0.36" cy="0.3" r="0.82"><stop offset="0" stop-color="${light}" /><stop offset="0.55" stop-color="${base}" /><stop offset="1" stop-color="${dark}" /></radialGradient>`;
    return `url(#${id})`;
  }
  function shaded(pts, base, dark, light) {
    return blob(pts, grad(base, dark, light || mix(base, '#ffffff', 0.16)));
  }
  const curve = (a, c, b, col, w, op) => `<path d="M${pt(a)} Q${pt(c)} ${pt(b)}" fill="none" stroke="${col}" stroke-width="${w}" stroke-linecap="round" opacity="${op == null ? 0.55 : op}" filter="url(#dfsoft)" />`;
  const sharp = (a, c, b, col, w, op) => `<path d="M${pt(a)} Q${pt(c)} ${pt(b)}" fill="none" stroke="${col}" stroke-width="${w}" stroke-linecap="round" opacity="${op == null ? 0.9 : op}" />`;
  const mix = (a, b, k) => {
    const h = s => [1, 3, 5].map(i => parseInt(s.slice(i, i + 2), 16));
    const A = h(a), B = h(b);
    return '#' + A.map((v, i) => Math.round(v + (B[i] - v) * k).toString(16).padStart(2, '0')).join('');
  };
  function bodyParts(J) {
    DEFS = {};
    const parts = bodyShapes(J);
    const defs = `<defs>${Object.values(DEFS).join('')}<filter id="dfsoft" x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation="0.28" /></filter><filter id="dfshadow" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="1.6" /></filter></defs>`;
    DEFS = null;
    return defs + parts;
  }
  function bodyShapes(J) {
    const f = BODY.sex === 'f', z = BODY.size, K = f ? PAL.f : PAL.m;
    const lean = Math.max(0, Math.min(1, (1.08 - z) / 0.18));        // muscle lines show more when lean
    const soft = Math.max(0, z - 1);                                    // extra body fat
    const skin = PAL.skin, skinD = mix(PAL.skin, '#3a2416', 0.3), skinL = mix(PAL.skin, '#ffe2c8', 0.3);
    const farSkin = PAL.skinFar, farSkinD = mix(PAL.skinFar, '#2a170c', 0.4);
    const out = [];
    const angleOf = (p, q) => Math.atan2(q[0] - p[0], -(q[1] - p[1])) * 180 / Math.PI;
    const t = angleOf(J.H, J.S), up = dir(t), fwd = dir(t + 90);
    // Soft contact shadow on the floor.
    const xs = [J.A1[0], J.A2[0], J.H[0], J.S[0], J.W1[0], J.W2[0]];
    const x0 = Math.min(...xs), x1 = Math.max(...xs);
    out.push(`<ellipse cx="${r1((x0 + x1) / 2)}" cy="${FLOOR + 0.6}" rx="${r1(Math.max(9, (x1 - x0) / 2 + 3))}" ry="1.8" fill="#000" opacity="0.38" filter="url(#dfshadow)" />`);
    const A = (f ? 0.88 : 1.12) * (1 + soft * 0.85);                     // arm thickness
    const Lg = (f ? 1.06 : 1.1) * (1 + soft * 0.95);                     // leg thickness
    // Arms: deltoid cap, biceps and triceps, forearm, wrist, hand.
    const arm = (S, E, W, far) => {
      const s = far ? farSkin : skin, d = far ? farSkinD : skinD, l = far ? null : skinL;
      out.push(shaded(taperPts(E, W, [[0, 1.55 * A], [0.28, 1.95 * A, 1.75 * A], [0.75, 1.3 * A], [1, 1.05 * A]]), s, d, l));
      out.push(shaded(taperPts(S, E, [[0, 2.55 * A], [0.18, 2.35 * A], [0.5, 2.25 * A, 2.05 * A], [0.85, 1.75 * A], [1, 1.6 * A]]), s, d, l));
      if (!far) {
        const m = part(S, E, 0.3), m2 = part(S, E, 0.72);
        out.push(curve(part(S, E, 0.05), m, part(S, E, 0.32), d, 0.4, 0.35 + lean * 0.3));   // deltoid edge
        out.push(curve(part(S, E, 0.42), m2, part(S, E, 0.9), d, 0.35, 0.25 + lean * 0.35)); // biceps line
      }
      out.push(ellipse(W, 1.55 * A, 1.25 * A, angleOf(E, W), s));       // hand
      out.push(ellipse(add(W, dir(angleOf(E, W)), 1.1 * A), 1.1 * A, 0.9 * A, angleOf(E, W), d)); // fingers
    };
    // Legs: quads and hamstrings, knee, calf, ankle, trainer.
    const leg = (H, Kn, An, F, far) => {
      const s = far ? farSkin : skin, d = far ? farSkinD : skinD, l = far ? null : skinL;
      const pants = far ? K.pantsFar : K.pants, pantsD = mix(pants, '#000000', 0.35), pantsL = far ? null : mix(pants, '#ffffff', 0.12);
      const shin = taperPts(Kn, An, [[0, 2.15 * Lg], [0.3, 2.6 * Lg, 2.3 * Lg], [0.7, 1.6 * Lg], [1, 1.2 * Lg]]);
      out.push(shaded(shin, s, d, l));
      if (f) out.push(shaded(taperPts(Kn, part(Kn, An, 0.62), [[0, 2.3 * Lg], [0.5, 2.75 * Lg, 2.45 * Lg], [1, 2.2 * Lg]]), pants, pantsD, pantsL)); // capri leggings
      else if (!far) out.push(curve(part(Kn, An, 0.12), part(Kn, An, 0.35), part(Kn, An, 0.62), d, 0.35, 0.25 + lean * 0.3)); // calf line
      // Trainer
      const fd = angleOf(An, F), fu = dir(fd), fn = dir(fd - 90);
      const sole = [add(add(An, fu, -1.4), fn, -0.2), add(add(An, fu, -1.3), fn, 1.9), add(add(F, fu, 1.4), fn, 1.2), add(add(F, fu, 1.6), fn, -0.6), add(add(An, fu, 0.6), fn, -1.6)];
      out.push(blob(sole, far ? PAL.shoeFar : PAL.shoe));
      out.push(seg(add(add(An, fu, -1.2), fn, -0.6), add(add(F, fu, 1.5), fn, -0.6), 0.9, PAL.sole));
      const thigh = taperPts(H, Kn, [[0, 3.6 * Lg], [0.35, 3.5 * Lg, 3.3 * Lg], [0.75, 2.75 * Lg], [1, 2.25 * Lg]]);
      if (f) out.push(shaded(thigh, pants, pantsD, pantsL));
      else {
        out.push(shaded(taperPts(H, Kn, [[0, 3.6 * Lg], [0.35, 3.5 * Lg, 3.3 * Lg], [0.75, 2.75 * Lg], [1, 2.3 * Lg]]), s, d, l));
        out.push(shaded(taperPts(H, part(H, Kn, 0.62), [[0, 3.9 * Lg], [0.6, 3.75 * Lg], [1, 3.45 * Lg]]), pants, pantsD, pantsL)); // shorts
        if (!far) out.push(curve(part(H, Kn, 0.66), part(H, Kn, 0.83), part(H, Kn, 0.97), d, 0.35, 0.3 + lean * 0.3)); // quad line
      }
    };
    // Head: skull, jaw, hair, and a face that looks where the body faces.
    function head() {
      const hd = angleOf(J.N, J.C), hu = dir(hd), hf = dir(hd + 90);
      const hair = hairColor(), hairD = mix(hair, '#000000', 0.3);
      const fat = 1 + soft * 0.2;
      const at = (fx, uy) => add(add(J.C, hf, fx * (uy < 2 ? fat : 1)), hu, uy);
      if (J.front) {
        if (f) out.push(blob([at(-5.9, 1), at(-5.9, -4.2), at(-4.4, -6.2), at(4.4, -6.2), at(5.9, -4.2), at(5.9, 1), at(0, 7.2)], hairD)); // hair behind
        out.push(shaded([at(-4.9, 1.5), at(-4.6, -2.6), at(-2.6, -5.4), at(0, -6.2), at(2.6, -5.4), at(4.6, -2.6), at(4.9, 1.5), at(3.8, 5.2), at(0, 6.4), at(-3.8, 5.2)], skin, skinD, skinL));
        out.push(ellipse(at(-5.1, 0.2), 0.9, 1.5, hd, skinD), ellipse(at(5.1, 0.2), 0.9, 1.5, hd, skinD)); // ears
        out.push(blob(f ? [at(-5.2, 1.5), at(-5.0, 5.0), at(-2.5, 6.9), at(2.5, 6.9), at(5.0, 5.0), at(5.2, 1.5), at(2.2, 3.4), at(-2.2, 3.6)]
                        : [at(-5.0, 2.2), at(-4.6, 5.0), at(-2.2, 6.6), at(2.2, 6.6), at(4.6, 5.0), at(5.0, 2.2), at(2.4, 4.2), at(-2.4, 4.4)], hair));
        if (f) out.push(ellipse(at(0, 7.8), 2.3, 2.0, hd, hair));                              // bun
        // Face
        out.push(ellipse(at(-1.9, 0.6), 0.75, 0.55, hd, '#ffffff'), ellipse(at(1.9, 0.6), 0.75, 0.55, hd, '#ffffff'));
        out.push(`<circle cx="${r1(at(-1.9, 0.6)[0])}" cy="${r1(at(-1.9, 0.6)[1])}" r="0.42" fill="#2b1d16" />`, `<circle cx="${r1(at(1.9, 0.6)[0])}" cy="${r1(at(1.9, 0.6)[1])}" r="0.42" fill="#2b1d16" />`);
        out.push(curve(at(-2.9, 1.7), at(-1.9, 2.3), at(-0.9, 1.8), hairD, 0.45, 0.9), curve(at(0.9, 1.8), at(1.9, 2.3), at(2.9, 1.7), hairD, 0.45, 0.9));
        out.push(curve(at(0.1, 0.4), at(0.6, -1.3), at(-0.3, -1.6), skinD, 0.4, 0.7));       // nose
        out.push(curve(at(-1.2, -3.2), at(0, -3.7), at(1.2, -3.2), '#8a4b3a', 0.5, 0.85));   // mouth
        if (!f && BODY.age >= 35) out.push(curve(at(-2.4, -3.0), at(0, -5.4), at(2.4, -3.0), hairD, 0.5, 0.25)); // stubble line
      } else {
        if (f) out.push(blob([at(-3.4, 3.6), at(-8.6, 1.4), at(-10.4, -3.8), at(-8.4, -5.6), at(-6.6, -1.2), at(-4.2, 1.2)], hairD)); // ponytail
        out.push(blob([at(-5.2, 0.6), at(-5.0, 3.8), at(-2.6, 6.4), at(1.8, 6.6), at(4.4, 4.6), at(4.8, 2.6), at(1.0, 3.0), at(-1.6, 1.6), at(-3.0, -2.2)], hairD));
        // Skull, face profile with brow, nose, lips and chin.
        out.push(shaded([at(-4.8, 1.8), at(-3.6, 5.4), at(0, 6.5), at(3.4, 5.2), at(4.6, 2.6), at(4.7, 1.0), at(5.6, -0.4), at(4.7, -1.4),
          at(4.7, -2.6), at(4.2, -3.4), at(4.4, -4.2), at(3.0, -5.6), at(0.4, -6.0), at(-1.8, -4.4), at(-4.2, -2.6)], skin, skinD, skinL));
        out.push(blob([at(-5.1, 0.8), at(-4.8, 4.0), at(-2.4, 6.6), at(2.0, 6.8), at(4.6, 4.6), at(4.9, 3.2), at(1.4, 3.6), at(-1.0, 2.6), at(-2.6, -0.8)], hair));
        [[-3.8, 4.6, -1.2, 6.4, 2.6, 5.8], [-4.6, 2.6, -2.8, 5.4, 0.6, 6.2], [-3.2, 0.6, -4.4, 3.4, -2.4, 5.6]].forEach(c =>
          out.push(sharp(at(c[0], c[1]), at(c[2], c[3]), at(c[4], c[5]), hairD, 0.35, 0.55)));      // hair strands
        out.push(ellipse(at(-1.6, 0.2), 1.1, 1.6, hd, skinD));                                  // ear
        out.push(ellipse(at(2.9, 1.1), 0.62, 0.48, hd, '#ffffff'));
        out.push(`<circle cx="${r1(at(3.15, 1.1)[0])}" cy="${r1(at(3.15, 1.1)[1])}" r="0.36" fill="#2b1d16" />`);
        out.push(curve(at(2.0, 2.2), at(3.0, 2.6), at(4.2, 2.2), hairD, 0.45, 0.9));           // brow
        out.push(curve(at(3.6, -3.4), at(4.1, -3.3), at(4.4, -3.1), '#8a4b3a', 0.45, 0.85));    // lips
        out.push(curve(at(1.6, -4.0), at(0.4, -2.0), at(-1.6, -1.6), skinD, 0.35, 0.35));       // jaw line
      }
    }
    // Torso: chest, waist and belly follow build; tank top on top.
    const tw = (0.76 + 0.3 * z), belly = soft * (f ? 9 : 14);
    const top = K.top, topD = mix(K.top, '#000000', 0.35), topL = mix(K.top, '#ffffff', 0.18);
    function torsoSide() {
      const at = (k, off) => add(add(J.H, up, LEN.torso * k), fwd, off);
      const shape = [[-0.06, 3.9], [0.18, 3.8 + belly * 0.4], [0.4, 3.8 + belly], [0.62, (f ? 4.6 : 4.3) + belly * 0.35], [0.8, f ? 5.4 : 4.8], [0.95, 3.4],
        [1.03, 0.8], [1.0, -2.6], [0.82, -3.9], [0.55, -3.4 - belly * 0.12], [0.3, -3.6], [0.08, -4.8], [-0.1, -4.4]];
      return shape.map(([k, o]) => at(k, o * (o > 0 ? tw : 0.8 + 0.2 * z)));
    }
    function torsoFront() {
      const side = dir(t + 90);
      const at = (k, x) => add(add(J.H, up, LEN.torso * k), side, x);
      const sw = SHOULDER_W + 1.4, ww = (f ? 4.2 : 5.2) * tw + belly * 0.95, hw = (f ? 6.2 : 5.4) * tw + belly * 0.45, cw = (f ? 5.6 : 6.6) * tw;
      return [at(1.04, sw - 2.4), at(0.96, sw), at(0.75, cw), at(0.45, ww), at(0.12, hw), at(-0.06, hw - 1.4),
              at(-0.06, -hw + 1.4), at(-0.12 + 0.24, -hw), at(0.45, -ww), at(0.75, -cw), at(0.96, -sw), at(1.04, -sw + 2.4)];
    }
    const neck = () => out.push(shaded(taperPts(J.S, J.N, [[0, f ? 1.9 : 2.5], [0.6, f ? 1.6 : 2.1], [1, f ? 1.6 : 2.0]]), skin, skinD, null));
    if (J.front) {
      leg(J.H2, J.K2, J.A2, J.F2, false); leg(J.H1, J.K1, J.A1, J.F1, false);
      out.push(shaded(taperPts(J.H2, J.H1, [[0, 3.2 * Lg], [1, 3.2 * Lg]]), K.pants, mix(K.pants, '#000000', 0.35), null));
      neck();
      // Shoulders and arms show around a tank top.
      out.push(shaded(torsoFront(), skin, skinD, skinL));
      const side = dir(t + 90), at = (k, x) => add(add(J.H, up, LEN.torso * k), side, x);
      const tank = [at(0.98, 3.2), at(0.8, 4.6 * tw + 0.6), at(0.45, (f ? 4.2 : 5.2) * tw + belly * 0.95), at(0.12, (f ? 6.2 : 5.4) * tw + belly * 0.45), at(-0.06, 4.4 * tw),
                    at(-0.06, -4.4 * tw), at(0.12, -(f ? 6.2 : 5.4) * tw - belly * 0.45), at(0.45, -(f ? 4.2 : 5.2) * tw - belly * 0.95), at(0.8, -4.6 * tw - 0.6), at(0.98, -3.2), at(0.86, 0)];
      out.push(shaded(tank, top, topD, topL));
      if (!f) {
        out.push(curve(at(0.78, -4.2 * tw), at(0.68, 0), at(0.78, 4.2 * tw), topD, 0.4, 0.4));            // pec line
        if (lean > 0.2) [0.5, 0.38, 0.26].forEach(k => out.push(curve(at(k, -1.6), at(k - 0.02, 0), at(k, 1.6), topD, 0.3, 0.2 + lean * 0.3)));
      } else out.push(curve(at(0.7, -3.6 * tw), at(0.62, 0), at(0.7, 3.6 * tw), topD, 0.4, 0.4));
      head();
      arm(J.S2, J.E2, J.W2, false); arm(J.S1, J.E1, J.W1, false);
    } else {
      arm(J.S2, J.E2, J.W2, true);
      leg(J.H2, J.K2, J.A2, J.F2, true);
      neck();
      head();
      const tp = torsoSide();
      out.push(shaded(tp, top, topD, topL));
      const at = (k, off) => add(add(J.H, up, LEN.torso * k), fwd, off);
      out.push(curve(at(0.56, (f ? 4.4 : 4.1) * tw), at(0.68, 2.0), at(0.86, 0.6), topD, 0.4, 0.45));     // chest under-line
      // Glutes and shorts at the hip.
      const gl = [at(0.12, -4.6), at(-0.12, -4.9 - soft * 1.5), at(-0.32, -3.2), at(-0.3, 2.4), at(-0.05, 4.0 * tw), at(0.14, 3.6 * tw)];
      out.push(shaded(gl, K.pants, mix(K.pants, '#000000', 0.35), mix(K.pants, '#ffffff', 0.12)));
      leg(J.H1, J.K1, J.A1, J.F1, false);
      arm(J.S1, J.E1, J.W1, false);
    }
    return out.join('');
  }

  // A standing figure at a given build, for the Progress screen.
  function bodySvg(body, label) {
    const keep = Object.assign({}, BODY), keepS = SHOULDER_W, keepH = HIP_W;
    setBody(body);
    const pose = Object.assign({}, FSTAND, { arm1: { u: 168, f: 172 }, arm2: { u: -168, f: -172 } });
    const html = `<svg class="ex-art body-fig" viewBox="${VIEWBOX}" role="img" aria-label="${label || 'Body'}">${bodyParts(joints(pose))}</svg>`;
    Object.assign(BODY, keep); SHOULDER_W = keepS; HIP_W = keepH;
    return html;
  }
  function svgFor(id, ms, opts) {
    const art = ART[id];
    if (!art) return '';
    opts = opts || {};
    const pose = poseAt(id, ms || 0, opts.speed);
    const J = joints(pose);
    return figureParts(J, art, pose, opts.bandColor || BAND);
  }

  function svg(id, opts) {
    opts = opts || {};
    const frame = opts.frame != null ? opts.frame : 1;
    const art = ART[id];
    if (!art) return '';
    const pose = art.frames[Math.min(frame, art.frames.length - 1)];
    return `<svg class="ex-art" viewBox="${VIEWBOX}" role="img" aria-label="${opts.label || id}">${figureParts(joints(pose), art, pose, opts.bandColor || BAND)}</svg>`;
  }

  // ---- Browser animation: one loop drives every [data-art] on screen ----
  const live = new Set();
  let raf = null, last = 0;
  const reduced = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;

  function loop(now) {
    raf = null;
    if (now - last >= 33) {       // ~30 fps is plenty
      last = now;
      live.forEach(el => {
        if (!el.isConnected) { live.delete(el); return; }
        const g = el.querySelector('g.fig');
        if (g) g.innerHTML = svgFor(el.dataset.art, now + (Number(el.dataset.offset) || 0), { bandColor: el.dataset.artBand || BAND });
      });
    }
    if (live.size) raf = requestAnimationFrame(loop);
  }

  // Render every [data-art] element under `rootEl` and start animating it.
  function mount(rootEl) {
    if (typeof document === 'undefined') return;
    (rootEl || document).querySelectorAll('[data-art]').forEach((el, i) => {
      const id = el.dataset.art;
      if (!ART[id]) { el.remove(); return; }
      if (!el.querySelector('svg')) {
        el.innerHTML = `<svg class="ex-art" viewBox="${VIEWBOX}" role="img" aria-label="How to do it"><g class="fig"></g></svg>`;
        el.dataset.offset = String(i * 370);
      }
      const g = el.querySelector('g.fig');
      if (reduced()) { g.innerHTML = svgFor(id, 1000 * 1.25, { bandColor: el.dataset.artBand || BAND }); return; }
      g.innerHTML = svgFor(id, performance.now() + Number(el.dataset.offset), { bandColor: el.dataset.artBand || BAND });
      live.add(el);
    });
    if (live.size && !raf && typeof requestAnimationFrame === 'function') raf = requestAnimationFrame(loop);
  }

  function has(id) { return !!ART[id]; }

  const ExerciseArt = { ART, joints, poseAt, svg, svgFor, mount, has, frameCount, setBody, bodySvg, BODY, FLOOR, VIEWBOX };
  if (typeof module !== 'undefined' && module.exports) module.exports = ExerciseArt;
  else root.ExerciseArt = ExerciseArt;
})(typeof window !== 'undefined' ? window : globalThis);
