// all.json（サイトの表）と登録値から、判定つきの一覧ページを作る　使い方：node make.cjs all.json link.json master.json 出力.html
const fs = require('fs'), path = require('path'), H = require('../../src/hyou.js');
const [all, link, master, out] = process.argv.slice(2).map((f, i) => i < 3 ? JSON.parse(fs.readFileSync(f)) : f);
const UN = /暫定|想定|逆算|推定|仮|未公表|不明|と思われ|擬似|対応できない|上手く動かない|記載がない|納得できる/;
const KF = path.join(__dirname, 'known.json'), known = fs.existsSync(KF) ? JSON.parse(fs.readFileSync(KF, 'utf8')) : {}; // 別サイトや公式で確かめた結果
const used = new Map(); Object.entries(link).forEach(([n, [id, how]]) => { const m = master.find(x => x.name === n); if (m) (used.get(id) || used.set(id, []).get(id)).push({ name: n, t1: m.t1, ts: m.ts, n: m.n, how }); });
const r3 = v => Number.isFinite(v) ? +v.toFixed(3) : null;
const rows = all.map(m => {
  const c = m.sum.conds[0], site = c.ts / c.avgR, ball = m.sum.oneR[0] || 140; let r = null, err = '';
  try { r = H.calculate(m.tables); if (!(r.total1R > 0) || !Number.isFinite(r.total1R)) r = null; } catch (e) { err = e.message; }
  const diff = r ? (r.total1R / site - 1) * 100 : null, note = m.note.filter(n => n !== 'なし'), unsure = note.filter(n => UN.test(n));
  const j = r && Math.abs(diff) <= 1 ? (unsure.length || /未公表|なら/.test(known[m.id] || '') ? '幅あり' : '一致') : '要確認';
  const t = j === '要確認' ? null : r.total1R, base = t || site;
  return { id: m.id, d: m.detail, name: m.sum.name, type: m.type, maker: m.maker, intro: /^20\d\d/.test(m.intro) ? m.intro : '', recent: m.recent ? 1 : 0, j, mine: r ? r3(r.total1R) : null, site: r3(site), diff: r3(diff), ts: c.ts, ren: c.heiren, ball, border: +(250 * base / ball).toFixed(1), yu: m.tables.some(([k]) => k.startsWith('b時短')) ? 1 : 0, note, known: known[m.id] || '', why: j === '要確認' ? [...(r ? r.notes : []), ...(err ? [err] : [])] : [], used: used.get(m.id) || [] };
});
const count = {}; rows.forEach(x => { count[x.j] = (count[x.j] || 0) + 1; });
fs.writeFileSync(out, fs.readFileSync(path.join(__dirname, 'page.html'), 'utf8').replace('/*DATA*/', JSON.stringify(rows).replace(/</g, '\\u003c')).replace('/*DATE*/', new Date().toLocaleDateString('ja-JP')));
console.log('全', rows.length, count, '使用中', rows.filter(x => x.used.length).length, '最近', rows.filter(x => x.recent).length);
const u = rows.filter(x => x.used.length), cu = {}; u.forEach(x => { cu[x.j] = (cu[x.j] || 0) + 1; }); console.log('使用中の内訳', cu);
u.flatMap(x => x.used.map(k => ({ k, x, d: ((x.j === '要確認' ? x.site : x.mine) / k.t1 - 1) * 100 }))).sort((a, b) => Math.abs(b.d) - Math.abs(a.d)).slice(0, 14).forEach(({ k, x, d }) => console.log(`${k.name}(${k.n}回) 登録${k.t1} → ${x.j} 計算${x.mine} サイト${x.site} 差${d.toFixed(1)}% ${k.how} ${x.name.slice(0, 24)}`));
