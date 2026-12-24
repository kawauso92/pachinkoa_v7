// スペックから1Rトータル確率・平均R・平均連を求める計算部分（画面には触れない）
// 状態は { id, label, kind:'rate', rate } または { id, label, kind:'spins', spins, denom, endDenom?, endNext? }
// 共通で wins:[{ share(%), rounds, next }] と onMiss（外れて終わった時の行き先。null は通常へ戻る）を持つ
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.TotalProb = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  const NORMAL = '通常';
  const finite = v => typeof v === 'number' && Number.isFinite(v);

  // 状態を抜けるまでの「当たる・途中で終わる・回数を使い切る」の確率
  function exits(s) {
    if (s.kind === 'rate') return { hit: s.rate / 100, early: 0, miss: 1 - s.rate / 100 };
    const p = s.denom ? 1 / s.denom : 0, c = s.endDenom ? 1 / s.endDenom : 0;
    const leave = p + c;
    if (leave === 0) return { hit: 0, early: 0, miss: 1 };
    const left = leave >= 1 ? 1 : 1 - Math.pow(1 - leave, s.spins);
    return { hit: left * p / leave, early: left * c / leave, miss: 1 - left };
  }

  function checkWins(wins, where, ids, errors) {
    if (!Array.isArray(wins) || !wins.length) { errors.push(`${where}：振り分けがありません`); return; }
    let sum = 0;
    wins.forEach((w, i) => {
      if (!finite(w.share) || w.share < 0) errors.push(`${where} ${i + 1}行目：割合が正しくありません`);
      if (!finite(w.rounds) || w.rounds < 0) errors.push(`${where} ${i + 1}行目：ラウンド数が正しくありません`);
      if (w.next != null && !ids.has(w.next)) errors.push(`${where} ${i + 1}行目：行き先の状態がありません`);
      sum += Number(w.share) || 0;
    });
    if (Math.abs(sum - 100) > 0.05) errors.push(`${where}：割合の合計が${+sum.toFixed(2)}%です（100%にしてください）`);
  }

  function validate(spec) {
    const errors = [];
    if (!finite(spec.hatsua) || spec.hatsua < 1) errors.push('初当たり確率の分母が正しくありません');
    if (!finite(spec.ballsPerRound) || spec.ballsPerRound <= 0) errors.push('1R出玉が正しくありません');
    const states = spec.states || [], ids = new Set(states.map(s => s.id));
    if (ids.size !== states.length) errors.push('同じ状態が2つあります');
    checkWins(spec.first, '初当たり', ids, errors);
    states.forEach(s => {
      const n = s.label || s.id;
      if (s.kind === 'rate') {
        if (!finite(s.rate) || s.rate < 0 || s.rate > 100) errors.push(`${n}：継続率が正しくありません`);
      } else {
        if (!finite(s.spins) || s.spins < 1) errors.push(`${n}：回転数が正しくありません`);
        if (s.denom != null && (!finite(s.denom) || s.denom < 1)) errors.push(`${n}：確率の分母が正しくありません`);
        if (s.endDenom != null && (!finite(s.endDenom) || s.endDenom < 1)) errors.push(`${n}：途中終了の分母が正しくありません`);
        if ((s.denom ? 1 / s.denom : 0) + (s.endDenom ? 1 / s.endDenom : 0) > 1 + 1e-9) errors.push(`${n}：確率の合計が100%を超えています`);
        if (s.endNext != null && !ids.has(s.endNext)) errors.push(`${n}：途中終了の行き先がありません`);
      }
      if (s.onMiss != null && !ids.has(s.onMiss)) errors.push(`${n}：外れた時の行き先がありません`);
      if (exits(s).hit > 0) checkWins(s.wins, n, ids, errors);
    });
    return errors;
  }

  // 連立一次方程式（部分ピボット付きの掃き出し法）。解けない時は null
  function solve(A, b) {
    const n = b.length, M = A.map((r, i) => [...r, b[i]]);
    for (let c = 0; c < n; c++) {
      let p = c;
      for (let r = c + 1; r < n; r++) if (Math.abs(M[r][c]) > Math.abs(M[p][c])) p = r;
      if (Math.abs(M[p][c]) < 1e-12) return null;
      [M[c], M[p]] = [M[p], M[c]];
      for (let r = 0; r < n; r++) if (r !== c) {
        const f = M[r][c] / M[c][c];
        if (f) for (let k = c; k <= n; k++) M[r][k] -= f * M[c][k];
      }
    }
    return M.map((r, i) => r[n] / r[i]);
  }

  // 通常時から始まる1回分：startの割合で状態に入った時の、平均R・当たり回数・終わり方
  function chain(S, T, ex, avgR, start) {
    const n = S.length;
    const V = n ? solve(S.map((_, j) => S.map((_, i) => (i === j ? 1 : 0) - T[i][j])), start) : [];
    if (!V) return null;
    let rounds = 0, hits = 0; const ends = [];
    S.forEach((s, i) => {
      if (ex[i].hit) { rounds += V[i] * ex[i].hit * avgR(s.wins); hits += V[i] * ex[i].hit; }
      if (s.onMiss == null && ex[i].miss > 0) ends.push({ id: s.id, p: V[i] * ex[i].miss });
    });
    return { rounds, hits, ends };
  }

  // 遊タイムつきの計算。yutime = { limit:発動までの低確率回転, spins, denom?, wins }
  // countLow:true の状態（低確率の時短）で外れて通常へ戻ると、その回転数も発動までの回転に数える
  function calculateYutime(spec) {
    const y = spec.yutime, Y = '__yu';
    if (!finite(y.limit) || y.limit < 1 || !finite(y.spins) || y.spins < 1) return { ok: false, errors: ['遊タイムの回転数が正しくありません'] };
    if (!(y.wins || []).length || Math.abs(y.wins.reduce((a, w) => a + w.share, 0) - 100) > 0.05) return { ok: false, errors: ['遊タイムの当たりの振り分けを合計100%にしてください'] };
    const yState = { id: Y, label: '遊タイム', kind: 'spins', spins: y.spins, denom: y.denom || spec.hatsua, onMiss: null, wins: y.wins };
    const S = [...(spec.states || []), yState], base = { ...spec, yutime: null, states: S };
    const plain = calculate({ ...base, first: spec.first });
    if (!plain.ok) return plain;
    const all = calculate({ ...base, first: [{ share: 100, rounds: 0, next: Y }] });
    if (!all.ok) return all;
    const at = new Map(S.map((s, i) => [s.id, i])), ex = S.map(exits), avgR = w => w.reduce((a, x) => a + x.share / 100 * x.rounds, 0);
    const T = S.map(() => Array(S.length).fill(0)), go = (row, id, p) => { if (id != null) row[at.get(id)] += p; };
    S.forEach((s, i) => { if (ex[i].hit) s.wins.forEach(w => go(T[i], w.next, ex[i].hit * w.share / 100)); go(T[i], s.endNext, ex[i].early); go(T[i], s.onMiss, ex[i].miss); });
    const a0 = Array(S.length).fill(0), b0 = Array(S.length).fill(0);
    spec.first.forEach(w => go(a0, w.next, w.share / 100)); b0[at.get(Y)] = 1;
    const A = chain(S, T, ex, avgR, a0), B = chain(S, T, ex, avgR, b0);
    if (!A || !B) return { ok: false, errors: ['計算できない組み合わせです'] };
    A.rounds += avgR(spec.first); A.hits += 1;
    const p = 1 / spec.hatsua;
    // 残りr回転で遊タイムに入る台を、当たるか遊タイムが終わるまで打つ
    const from = left => { const q = left === Infinity ? 0 : Math.pow(1 - p, Math.max(0, left)); return { q, spins: (1 - q) / p, rounds: (1 - q) * A.rounds + q * B.rounds, hits: (1 - q) * A.hits + q * B.hits }; };
    // 長い目の平均：前回の終わり方ごとに残り回転を引き継ぐ。遊タイムを使い切った後は次の当たりまで発動しない
    const kinds = [{ left: y.limit }, { left: Infinity }], idx = new Map();
    S.forEach(s => { if (s.countLow && s.id !== Y) { idx.set(s.id, kinds.length); kinds.push({ left: y.limit - s.spins }); } });
    const f = kinds.map(k => from(k.left)), to = (C, w, row) => { let rest = 1; C.ends.forEach(e => { const k = e.id === Y ? 1 : idx.get(e.id); if (k != null) { row[k] += w * e.p; rest -= e.p; } }); row[0] += w * rest; };
    const P = f.map(v => { const row = Array(kinds.length).fill(0); to(A, 1 - v.q, row); to(B, v.q, row); return row; });
    let pi = Array(kinds.length).fill(1 / kinds.length);
    for (let k = 0; k < 2000; k++) { const n = pi.map((_, j) => pi.reduce((a, v, i) => a + v * P[i][j], 0)); const d = n.reduce((a, v, i) => a + Math.abs(v - pi[i]), 0); pi = n.map((v, i) => (v + pi[i]) / 2); if (d < 1e-13) break; }
    const mix = key => pi.reduce((a, v, i) => a + v * f[i][key], 0), pack = v => { const t = v.spins / v.rounds; return { spins: v.spins, avgRounds: v.rounds, avgHits: v.hits, avgBalls: v.rounds * spec.ballsPerRound, total1R: t, border: 250 * t / spec.ballsPerRound, reach: v.q }; };
    // 遊タイムを使い切って外れた回は、次に当たるまでを同じ1周と数える
    const lap = 1 - mix('q') * (1 - ex[at.get(Y)].hit);
    const long = { ...pack({ spins: mix('spins') / lap, rounds: mix('rounds') / lap, hits: mix('hits') / lap }), reach: mix('q') };
    // 今の回転数から打つ場合。発動直前は通常回転が0に近づくので、ボーダーも0に近づく
    const startFrom = x => pack(from(y.limit - x));
    return { ok: true, errors: [], ...long, steps: plain.steps, checkDiff: Math.max(plain.checkDiff, all.checkDiff), yutime: { hitRate: ex[at.get(Y)].hit, roundsIfReached: B.rounds, startFrom }, without: plain };
  }

  function calculate(spec) {
    if (spec.yutime) { const e = validate({ ...spec, yutime: null }); return e.length ? { ok: false, errors: e } : calculateYutime(spec); }
    const errors = validate(spec);
    if (errors.length) return { ok: false, errors };
    const S = spec.states || [], n = S.length, at = new Map(S.map((s, i) => [s.id, i]));
    const ex = S.map(exits), avgR = w => w.reduce((a, x) => a + x.share / 100 * x.rounds, 0);
    // T[i][j]：状態iを抜けて次に状態jへ行く確率
    const T = S.map(() => Array(n).fill(0)), start = Array(n).fill(0);
    const add = (row, id, p) => { if (id != null) row[at.get(id)] += p; };
    spec.first.forEach(w => add(start, w.next, w.share / 100));
    S.forEach((s, i) => {
      if (ex[i].hit) s.wins.forEach(w => add(T[i], w.next, ex[i].hit * w.share / 100));
      add(T[i], s.endNext, ex[i].early); add(T[i], s.onMiss, ex[i].miss);
    });
    // 終わりへ行けない状態が、初当たりから届く範囲にあると平均が無限になる
    const reach = new Set(start.flatMap((p, i) => p > 0 ? [i] : []));
    for (const i of reach) T[i].forEach((p, j) => p > 0 && reach.add(j));
    const ends = new Set(S.flatMap((_, i) => T[i].reduce((a, p) => a + p, 0) < 1 - 1e-12 ? [i] : []));
    for (let grew = true; grew;) { grew = false; S.forEach((_, i) => { if (!ends.has(i) && T[i].some((p, j) => p > 0 && ends.has(j))) { ends.add(i); grew = true; } }); }
    if ([...reach].some(i => !ends.has(i))) return { ok: false, errors: ['当たりが終わらない組み合わせになっています（行き先を確認してください）'] };
    const idx = [...reach], m = idx.length;
    // 方法1：各状態に平均何回入るか（V = start + V・T）
    const V = m ? solve(idx.map((j, r) => idx.map((i, c) => (r === c ? 1 : 0) - T[i][j])), idx.map(i => start[i])) : [];
    // 方法2：各状態に入ってから平均何R取れるか（X = 当たり分 + T・X）
    const X = m ? solve(idx.map((i, r) => idx.map((j, c) => (r === c ? 1 : 0) - T[i][j])), idx.map(i => ex[i].hit ? ex[i].hit * avgR(S[i].wins) : 0)) : [];
    if (!V || !X) return { ok: false, errors: ['計算できない組み合わせです'] };
    const steps = [{ label: '初当たり', entries: 1, hitRate: 1, hits: 1, avgRounds: avgR(spec.first), rounds: avgR(spec.first) }];
    idx.forEach((i, k) => {
      const hits = V[k] * ex[i].hit, a = ex[i].hit ? avgR(S[i].wins) : 0;
      steps.push({ id: S[i].id, label: S[i].label || S[i].id, entries: V[k], hitRate: ex[i].hit, hits, avgRounds: a, rounds: hits * a });
    });
    const avgRounds = steps.reduce((a, s) => a + s.rounds, 0), avgHits = steps.reduce((a, s) => a + s.hits, 0);
    const other = steps[0].rounds + idx.reduce((a, i, k) => a + start[i] * X[k], 0);
    if (!(avgRounds > 0)) return { ok: false, errors: ['平均ラウンドが0です'] };
    const total1R = spec.hatsua / avgRounds;
    return { ok: true, errors: [], avgRounds, avgHits, avgBalls: avgRounds * spec.ballsPerRound, total1R,
      border: 250 * total1R / spec.ballsPerRound, steps, checkDiff: Math.abs(avgRounds - other) };
  }

  // App Aに入れる値（10Rを1回とそろえる）
  function toAppA(spec, r) {
    const total = r.total1R * 10, spins = r.yutime ? r.spins : spec.hatsua; // 遊タイムつきは、当たり1周あたりの通常回転を使う
    return { heikin: spec.ballsPerRound * 10, total, total1R: r.total1R, hatsua: spins, heiren: spins / total };
  }
  // 他サイトの等価ボーダーとの差（%）と判定
  function compareBorder(mine, theirs) {
    const diff = (theirs / mine - 1) * 100, a = Math.abs(diff);
    return { diff, level: a <= 1.5 ? 'ok' : a <= 3 ? 'warn' : 'bad' };
  }
  return { NORMAL, exits, validate, calculate, toAppA, compareBorder };
});
