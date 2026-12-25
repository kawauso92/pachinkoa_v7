// スペック詳細の表（名前と行の配列）から、台のタイプを決めずに1Rトータルを計算する
// 考え方：時短条件の1行＝1つのモード。各モードを「当たる・c時短で移る・使い切る」で抜け、次のモードへ移る。
// 長い目で各モードに入る割合を出し、1Rトータル＝低ベースで回した回転数÷取れたR数 とする
// Nodeでは module.exports、Google Apps Script ではグローバル HYOU だけを公開する
(function (root) {
'use strict';
const num = t => { const m = /[\d,]+(?:\.\d+)?/.exec(t || ''); return m ? +m[0].replace(/,/g, '') : null; };
const den = t => { const m = /1\/([\d.,]+)/.exec(t || ''); return m ? +m[1].replace(/,/g, '') : null; };
const blank = t => !t || t === '–' || t === '-';

function readTables(tables) {
  const g = {};
  tables.forEach(([cap, rows]) => { const k = cap.split('\n')[0]; if (!(k in g)) g[k] = rows.slice(1); }); // 最初の算出条件だけ使う
  return g;
}

function build(g) {
  const notes = new Set(), rows = k => g[k] || [];
  const st = new Map(rows('各遊技状態').map(x => [x[0], { high: x[2] === '高', low: x[5] === '低' }]));
  if (!st.size) throw new Error('遊技状態の表がない');
  const p1 = new Map(rows('一種確率').map(x => [x[0], { d: den(x[2]), st: num(x[3]), fall: den(x[4]) }]));
  const w1 = new Map(), w2 = new Map(), push = (m, k, v) => m.has(k) ? m.get(k).push(v) : m.set(k, [v]);
  const win = x => { const r = /\(([\d.]+)R\)/.exec(x[1]); if (!r) notes.add('R数が読めない当たり'); return { share: num(x[2]) || 0, rounds: r ? +r[1] : 0, next: x[4], rest: num(x[5]) || 0 }; };
  rows('一種大当り振分').forEach(x => push(w1, x[0], win(x)));
  rows('二種大当り振分').forEach(x => push(w2, x[0], win(x)));
  const small = new Map(), fuzu = new Map(), cj = new Map(), cw = new Map();
  rows('二種確率').forEach(x => push(small, x[0], { name: x[1], d: den(x[2]), v: den(x[3]) }));
  rows('普図抽選').forEach(x => push(fuzu, x[0], { d: den(x[2]), next: x[3] }));
  rows('c時短発生確率').forEach(x => push(cj, x[0], { name: x[1], d: den(x[2]) }));
  rows('c時短振分').forEach(x => push(cw, x[0], { share: num(x[2]) || 0, rounds: 0, next: x[3] }));
  const modes = new Map();
  rows('時短条件').forEach(x => { // 当選時状態があれば、そのモード中の抽選は当選時状態の表を使う
    const hit = /当選時状態:([^\/]+)/.exec(x[5] || '');
    modes.set(x[0], { name: x[0], state: hit && st.has(hit[1]) ? hit[1] : x[1], end: x[3], zan: num(x[4]) || 0, other: blank(x[5]) ? '' : x[5], limit: blank(x[6]) ? '' : x[6], target: blank(x[7]) ? '' : x[7] });
  });
  if (rows('一種確率').some(x => !blank(x[4]))) notes.add('転落あり');
  const NORMAL = st.has('通常') ? '通常' : [...st.keys()][0];
  const rate = new Map(rows('実質大当り確率･継続率').map(x => [x[0], (num(x[2]) || 0) / 100])); // サイトが出した状態ごとの継続率
  const zanStates = [...st.keys()].filter(k => /^残?保留/.test(k));

  // 状態qで1回転した時の出来事。kind:hit=当たり、move=当たらずに別モードへ
  function events(q, unit, low1) {
    const ev = [], add = (kind, p, wins, src) => {
      const s = (wins || []).reduce((a, w) => a + w.share, 0);
      if (!s) { notes.add('振り分けが読めない：' + src); return; }
      ev.push({ kind, p, wins: wins.map(w => ({ ...w, share: w.share / s })) });
    };
    if (unit === '普図') { (fuzu.get(q) || []).forEach(f => {
      if (!f.d) return;
      const m = modes.get(f.next);
      if (!m || num(m.end) !== 1 || !/特図/.test(m.end)) { ev.push({ kind: 'move', p: 1 / f.d, wins: [{ share: 1, rounds: 0, next: f.next }] }); return; }
      // 当該1回＋残り保留を続けて抽選する。全部外れた分は普図の外れと同じ扱いになり、残り回数がそのまま続く
      const z = zanStates.length ? m.zan : 0; let on = 1 / f.d;
      for (let i = 0; i <= z; i++) {
        const x = events(i ? zanStates[0] : m.state, '特図').ev, hit = x.reduce((t, e) => t + e.p, 0);
        x.forEach(e => ev.push({ ...e, p: on * e.p, wins: e.wins.map(w => ({ ...w, hold: z - i })) }));
        on *= Math.max(0, 1 - hit);
      }
    }); if (ev.length) return { ev, lose: 0 }; }
    const a = p1.get(q);
    if (a && a.d) add('hit', 1 / (low1 || a.d), w1.get(q), q);
    let lose = 0;
    (small.get(q) || []).forEach(s => { if (!s.d) return; if (s.v) add('hit', 1 / s.d / s.v, w2.get(s.name), s.name); else lose += 1 / s.d; });
    (cj.get(q) || []).forEach(c => c.d && add('move', 1 / c.d, cw.get(c.name), c.name));
    if (unit !== '普図') (fuzu.get(q) || []).forEach(f => f.d && ev.push({ kind: 'move', p: 1 / f.d, wins: [{ share: 1, rounds: 0, next: f.next }] }));
    const sum = ev.reduce((t, e) => t + e.p, 0) + lose;
    if (sum > 1 || (sum > 0.985 && ev.length)) { ev.forEach(e => { e.p /= sum; }); lose /= sum; } // 表の丸めで100%からわずかにずれた分をそろえる
    if (sum > 1.02) notes.add('確率の合計が100%を超える：' + q);
    return { ev, lose };
  }
  const lowDen = () => { const a = p1.get(NORMAL); return a && a.d; };

  // モードを、状態と回数の並び（区間）に分ける
  function phases(m) {
    const q = m.state, unit = /普図/.test(m.end) ? '普図' : '特図', n0 = /回/.test(m.end) ? num(m.end) : Infinity;
    const k = /小当り(\d+)回/.exec(m.end), out = [], a = p1.get(q), last = /最終変動状態:(.+)/.exec(m.other), fall = /1\/([\d.]+)で終了/.exec(m.other);
    if (m.other && !last && !fall && !/当選時状態:/.test(m.other)) notes.add('読めない条件：' + m.other);
    let n = last ? n0 - 1 : n0;
    if (a && a.st && a.st < n && unit === '特図') {
      const alt = q.replace('ST', '時短'), used = new Set([...modes.values()].map(x => x.state));
      const free = [...st.keys()].filter(x => !used.has(x) && !st.get(x).low && !zanStates.includes(x)); // どの時短条件にも出てこない状態は、STの後半とみなす
      const to = alt !== q && st.has(alt) ? alt : free.length === 1 ? free[0] : q;
      out.push({ q, unit, n: a.st }, { q: to, unit, n: n - a.st, low1: to === q ? lowDen() : null });
    } else out.push({ q, unit, n, k: k ? +k[1] : 0, fall: fall ? 1 / +fall[1] : 0 });
    if (last) { if (st.has(last[1])) out.push({ q: last[1], unit, n: 1 }); else notes.add('最終変動の状態がない'); }
    if (m.zan) {
      const z = zanStates.find(s => s !== '残保留' && s.includes(q)) || zanStates.find(s => s === '残保留') || zanStates[0];
      const over = a && a.st && Number.isFinite(n0) && a.st > n0 ? Math.min(a.st - n0, m.zan) : 0;
      const hi = zanStates.find(s => (st.get(s) || {}).high), lo = zanStates.find(s => !(st.get(s) || {}).high);
      if (over && hi && lo) { out.push({ q: hi, unit: '特図', n: over }); if (m.zan > over) out.push({ q: lo, unit: '特図', n: m.zan - over }); }
      else if (z) out.push({ q: z, unit: '特図', n: m.zan }); else notes.add('残保留の振り分けがない');
    }
    return out;
  }

  // 1区間を抜けるまで：各出来事の確率、使い切る確率、平均回転数
  function run(ph) {
    const { ev, lose } = events(ph.q, ph.unit, ph.low1), p = ev.reduce((t, e) => t + e.p, 0);
    if (!p && !zanStates.includes(ph.q)) notes.add('抽選の内容が書かれていない状態：' + ph.q);
    if (!p) return { ev, hit: [], miss: 1, spins: Number.isFinite(ph.n) ? ph.n : 0 };
    let left = Number.isFinite(ph.n) ? Math.pow(1 - p, ph.n) : 0, spins = (1 - left) / p;
    if (ph.fall) { const g = p + ph.fall, x = Math.pow(1 - g, ph.n); left = 1 - (1 - x) * p / g; spins = (1 - x) / g; }
    if (ph.k && lose) { const g1 = p / (p + lose); left = Math.pow(1 - g1, ph.k); spins = (1 - left) / p; }
    return { ev, hit: ev.map(e => (1 - left) * e.p / p), miss: left, spins };
  }

  // 低ベースなのに継続率が100%でない状態は、回転数に限りがある。回転数が表に無いので継続率から逆算する
  const lowLimit = q => {
    const f = rate.get(q), s = st.get(q); if (yu || !s || !s.low || !f || f >= 0.995 || rescue === q) return Infinity;
    const { ev } = events(q, '特図'), p = ev.reduce((t, e) => t + e.p, 0), h = ev.filter(e => e.kind === 'hit').reduce((t, e) => t + e.p, 0);
    if (!h || f >= h / p) return Infinity;
    const n = Math.round(Math.log(1 - f * p / h) / Math.log(1 - p)); notes.add(`${q}は継続率から${n}回転と推定`); return n;
  };
  const rescue = [...st.keys()].find(k => /救済/.test(k)) || null;
  // 遊タイム：通常に入った時点で、すでに数えている回転数ごとにモードを分ける
  const yu = rows('b時短(遊タイム)詳細')[0], yuLimit = yu ? num(yu[1]) : 0, yuNext = yu ? yu[2] : null;
  if (yu && !modes.has(yuNext)) notes.add('遊タイムの行き先がない');
  const nodes = [], at = new Map();
  const node = (key, make) => { if (!at.has(key)) { at.set(key, nodes.length); nodes.push({ key, ...make() }); } return at.get(key); };
  const isNormal = id => { const m = modes.get(id); return !m || (blank(m.end) && !zanStates.includes(m.state)); };
  // 普図から当該に入る台の残り保留。1つずつ消化し、最後に当たった時の行き先（無ければnext）へ進む
  const hold = (k, next) => k <= 0 || !zanStates.length ? enter(next, 0) : node(`保留${k}|${next}`, () => ({ hold: k, next, list: [{ q: zanStates[0], unit: '特図', n: 1 }] }));
  // Vストック（V×N）の残保留は1個ずつ当たりと次のモードを持ち、次のモードが終わってから残りを消化する
  const isV = m => /V×\d+/.test(m.target);
  const holdV = (k, to) => k <= 0 || !zanStates.length ? enter(to || END, 0)
    : node(`V保留${k}|${to || END}`, () => ({ vhold: k, to: to || END, list: [{ q: zanStates[0], unit: '特図', n: 1 }] }));
  // 1回の抽選が必ず当たる時短条件だけ、当たった後も残保留を続けて消化する
  const hitRate = m => { const { ev } = events(m.state, '特図'); return ev.reduce((t, e) => t + e.p, 0); };
  const holdMode = m => m && m.zan && num(m.end) === 1 && /特図/.test(m.end) && hitRate(m) > 0.985;
  function enter(id, carry, cont) {
    if (isNormal(id)) {
      if (cont) return cont.k > 0 ? holdV(cont.k, cont.to) : enter(cont.to, 0); // 通常へ戻る前に残保留を消化する
      const q = modes.has(id) ? modes.get(id).state : NORMAL, c = yu && q === NORMAL ? carry : 0;
      return node(`通常|${q}|${c}`, () => ({ low: true, normal: true, carry: c, list: [{ q, unit: '特図', n: yu && q === NORMAL && Number.isFinite(c) ? Math.max(0, yuLimit - c) : lowLimit(q) }], after: yu ? yuNext : null, expire: q === NORMAL ? rescue : NORMAL }));
    }
    const m = modes.get(id), ck = cont ? `|後${cont.k}/${cont.to}` : '';
    return node(id + ck, () => { if (m.limit) notes.add('リミットあり'); return { mode: m, cont, list: holdMode(m) ? phases(m).slice(0, 1) : phases(m) }; });
  }
  const enterLow = q => node(`通常|${q}|0`, () => ({ low: true, normal: true, carry: 0, list: [{ q, unit: '特図', n: lowLimit(q) }], after: null, expire: q === NORMAL ? rescue : NORMAL }));
  // 右打ちが終わった後の行き先。自分以外から入る道が無い低ベースのCZがあれば、右打ちの後に入ると読む
  const isLowMode = m => !blank(m.end) && (st.get(m.state) || {}).low && !zanStates.includes(m.state);
  const enteredFrom = id => [...w1.entries(), ...rows('二種確率').map(x => [x[0], w2.get(x[1])]), ...rows('c時短発生確率').map(x => [x[0], cw.get(x[1])])].some(([q, ws]) => q !== modes.get(id).state && (ws || []).some(w => w.next === id));
  const nashi = [...modes.keys()].filter(k => k.startsWith('なし')), moved = new Set([...cw.values()].flat().map(w => w.next));
  let END = nashi.length > 1 ? nashi.find(k => !moved.has(k)) || nashi[0] : nashi[0] || NORMAL;
  for (const m of modes.values()) if (isLowMode(m) && m.name !== yuNext && !enteredFrom(m.name)) { END = m.name; notes.add(`右打ち後は${m.name}に入ると推定`); break; }
  const lowName = id => { const m = modes.get(id); return m && isLowMode(m); };
  enter(nashi[0] || NORMAL, 0);
  const T = [];
  for (let i = 0; i < nodes.length; i++) {
    if (nodes.length > 400) throw new Error('モードが多すぎる');
    const nd = nodes[i], to = new Map(); let reach = 1, R = 0, hits = 0, spins = 0, lowHits = 0, counted = 0;
    const go = (j, p) => to.set(j, (to.get(j) || 0) + p);
    nd.list.forEach(ph => {
      const r = run(ph), s = st.get(ph.q) || {}, isLow = s.low && !zanStates.includes(ph.q);
      if (isLow) spins += reach * r.spins;
      if (!s.high && Number.isFinite(ph.n)) counted += ph.n;
      r.ev.forEach((e, k) => {
        const p = reach * (r.hit[k] || 0); if (!p) return;
        if (e.kind === 'hit') { hits += p; if (isLow) lowHits += p; }
        e.wins.forEach(w => { const wn = w.next; R += p * w.share * w.rounds; const outer = nd.cont;
          if (w.hold != null) { go(hold(w.hold, wn), p * w.share); return; }
          if (nd.vhold) { const k = nd.vhold - 1; go(isNormal(wn) ? holdV(k, nd.to) : enter(wn, 0, { k, to: nd.to }), p * w.share); return; }
          if (nd.hold) { go(hold(nd.hold - 1, wn), p * w.share); return; }
          if (holdMode(nd.mode) && isV(nd.mode)) { const k = (nd.mode.zan || 0) + (outer ? outer.k : 0), to = outer ? outer.to : END;
            go(isNormal(wn) ? holdV(k, to) : enter(wn, 0, k > 0 || outer ? { k, to } : null), p * w.share); return; }
          if (outer) { go(isNormal(wn) ? holdV(outer.k, outer.to) : enter(wn, 0, outer), p * w.share); return; }
          if (holdMode(nd.mode)) { go(hold(nd.mode.zan, wn), p * w.share); return; }
          const z = nd.mode && nd.mode.zan;
          go(z && w.rest > 0 && isNormal(wn) && zanStates.length ? node(`残保留だけ|${nd.mode.name}`, () => ({ mode: { ...nd.mode, zan: 0 }, list: phases(nd.mode).filter(x => zanStates.includes(x.q)) })) : enter(wn, 0), p * w.share); });
      });
      reach *= r.miss;
    });
    if (reach > 1e-15) {
      if (nd.vhold) go(holdV(nd.vhold - 1, nd.to), reach);
      else if (nd.hold) go(hold(nd.hold - 1, nd.next), reach);
      else if (nd.cont) go(holdV(nd.cont.k, nd.cont.to), reach);
      else if (holdMode(nd.mode) && isV(nd.mode)) go(holdV(nd.mode.zan, END), reach);
      else if (holdMode(nd.mode)) go(hold(nd.mode.zan, END), reach);
      else if (nd.normal && nd.after) go(enter(nd.after, 0), reach);
      else if (nd.normal && nd.expire) go(enterLow(nd.expire), reach);
      else go(enter(nd.mode && lowName(nd.mode.name) ? (nashi.find(k => modes.get(k).state === NORMAL) || NORMAL) : END, nd.mode && nd.mode.name === yuNext ? Infinity : counted), reach);
    }
    T[i] = to; Object.assign(nd, { R, hits, spins, lowHits, miss: reach });
  }
  return { nodes, T, notes: [...notes] };
}

// 長い目での各モードの割合（定常分布）。πP=π、合計1 を掃き出し法で解く
function stationary(T) {
  const n = T.length, M = Array.from({ length: n }, (_, j) => Array.from({ length: n + 1 }, (_, i) => i === n ? 0 : (T[i].get(j) || 0) - (i === j ? 1 : 0)));
  M[n - 1] = [...Array(n).fill(1), 1];
  for (let c = 0; c < n; c++) {
    let p = c; for (let r = c + 1; r < n; r++) if (Math.abs(M[r][c]) > Math.abs(M[p][c])) p = r;
    if (Math.abs(M[p][c]) < 1e-14) throw new Error('当たりが終わらない組み合わせ');
    [M[c], M[p]] = [M[p], M[c]];
    for (let r = 0; r < n; r++) if (r !== c && M[r][c]) { const f = M[r][c] / M[c][c]; for (let k = c; k <= n; k++) M[r][k] -= f * M[c][k]; }
  }
  return M.map((r, i) => r[n] / r[i]);
}

function calculate(tables) {
  const { nodes, T, notes } = build(readTables(tables)), pi = stationary(T), sum = k => pi.reduce((a, v, i) => a + v * nodes[i][k], 0);
  const R = sum('R'), spins = sum('spins'), lowHits = sum('lowHits');
  return { total1R: spins / R, avgRounds: R / lowHits, hatsua: spins / lowHits, renchan: sum('hits') / lowHits, notes, modes: nodes.map((x, i) => ({ key: x.key, share: pi[i], miss: x.miss, R: x.R })) };
}
const api = { readTables, build, stationary, calculate, num, den };
if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.HYOU = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
