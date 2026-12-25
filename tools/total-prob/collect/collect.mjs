// 公開サイトの機種記事を集め、GASへ送る。計算とシートへの書き込みはGASがする。
// 使い方：node collect.mjs --set-token（最初の1回） / node collect.mjs --dry（送らない） / node collect.mjs
// 何を送るかは毎回シートと比べて決めるので、動かすPCを替えても続きから動く。
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import readline from 'node:readline';
import { pathToFileURL } from 'node:url';

const SITE = process.env.KISHU_SITE || 'https://pachinko-spec.info/wp-json/wp/v2/posts';
const GAS = process.env.KISHU_GAS || 'https://script.google.com/macros/s/AKfycbzFtMJ354oeVAeNVTGLckNVXX9I1URLJTrlMTafDNO6UPOf7yo3bnaac_yPKYV8hVv8/exec';
const TOKEN_FILE = process.env.KISHU_TOKEN_FILE || path.join(os.homedir(), '.config/pachinko-kishu/token');
const PAUSE = Number(process.env.KISHU_PAUSE ?? 1000); // サイトに負担をかけないよう、1回ごとに空ける
const UA = 'Mozilla/5.0 (compatible; kishu-candidates)';
const SPEC = 1, DETAIL = 205, PER_SEND = 10, MAX_BYTES = 5e6;
const sleep = ms => new Promise(r => setTimeout(r, ms));

async function site(params) {
  await sleep(PAUSE);
  const response = await fetch(SITE + '?' + new URLSearchParams(params), { headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(60000) });
  if (response.status === 403) throw Error('サイトがこの場所からの通信を断りました（HTTP 403）。別の場所で動かしてください');
  if (!response.ok) throw Error('記事の取得に失敗しました（HTTP ' + response.status + '）');
  const list = await response.json();
  if (!Array.isArray(list)) throw Error('記事の応答が一覧ではありません');
  return { list, pages: Number(response.headers.get('x-wp-totalpages')) || 1 };
}

// 全記事の番号と更新日時だけを集める
async function listAll(category) {
  const out = new Map();
  for (let page = 1, pages = 1; page <= pages; page++) {
    const r = await site({ categories: category, per_page: 100, page, orderby: 'id', order: 'asc', _fields: 'id,date,modified_gmt' });
    pages = r.pages;
    r.list.forEach(p => out.set(String(p.id), p));
  }
  if (!out.size) throw Error('記事の一覧が空です');
  return out;
}

async function posts(category, ids) {
  const out = new Map();
  for (let i = 0; i < ids.length; i += 20) {
    const { list } = await site({ categories: category, per_page: 20, include: ids.slice(i, i + 20).join(','), _fields: 'id,date,modified_gmt,title,content' });
    list.forEach(p => out.set(String(p.id), p));
  }
  return out;
}

// 応答や通信エラーの文に合言葉を残さない
async function gas(token, action, body) {
  const url = body ? GAS : GAS + '?' + new URLSearchParams({ action, token });
  let data;
  try {
    const response = await fetch(url, body ? { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify({ action, token, ...body }), signal: AbortSignal.timeout(300000) }
      : { signal: AbortSignal.timeout(120000) });
    data = JSON.parse(await response.text());
  } catch (error) { throw Error('GASと通信できませんでした（' + (error.name === 'SyntaxError' ? '応答が読めません' : error.name) + '）'); }
  if (data.success) return data;
  if (data.error === 'unauthorized') throw Error('合言葉が違います。--set-token で入れ直してください');
  if (data.error === '不明なアクション') throw Error('GASが古い版です。機種の追加分.gs を貼り直して、新バージョンにしてください');
  throw Error('GASの返事：' + data.error);
}

// 2年前の日付（日本時間）
export function cutoff(now = new Date()) {
  const d = new Date(now.getTime() + 9 * 36e5);
  d.setUTCFullYear(d.getUTCFullYear() - 2);
  return d.toISOString().slice(0, 10);
}

// 送る機種：新しい記事、使っている台、前より更新された台
export function choose({ specs, details, known, registered, since }) {
  const have = new Map(known.map(k => [String(k.id), k]));
  const want = [];
  for (const [id, post] of specs) {
    const k = have.get(id);
    if (!k) { if (post.date.slice(0, 10) >= since || registered.includes(id)) want.push(id); continue; }
    const newest = [post.modified_gmt || '', details.get(k.detail)?.modified_gmt || ''].sort().at(-1);
    if (newest > k.modified) want.push(id);
  }
  return want;
}

// 記事の「詳細」リンク先の番号。読み取り方はGASと同じ spec.js を使う
async function detailReader() {
  const { default: SPEC_READER } = await import('../src/spec.js');
  return post => { try { return String(SPEC_READER.detailId(post) || ''); } catch { return ''; } };
}

// 件数と大きさの両方で区切る
export function batches(items) {
  const out = []; let size = 0;
  for (const item of items) {
    const bytes = Buffer.byteLength(JSON.stringify(item));
    if (!out.length || out.at(-1).length >= PER_SEND || size + bytes > MAX_BYTES) { out.push([]); size = 0; }
    out.at(-1).push(item); size += bytes;
  }
  return out;
}

export function readToken() {
  let token = '';
  try { token = fs.readFileSync(TOKEN_FILE, 'utf8').trim(); } catch { /* 下で知らせる */ }
  if (!token) throw Error('合言葉がまだ入っていません。node collect.mjs --set-token を実行してください');
  return token;
}

async function setToken() {
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout, terminal: process.stdin.isTTY });
  process.stdout.write('アプリと同じ合言葉を入れてEnter（画面には出ません）：');
  rl._writeToOutput = () => {};
  const token = await new Promise(r => rl.once('line', r)); rl.close();
  if (!token.trim()) throw Error('空なので保存しませんでした');
  fs.mkdirSync(path.dirname(TOKEN_FILE), { recursive: true, mode: 0o700 });
  fs.writeFileSync(TOKEN_FILE, token.trim() + '\n', { mode: 0o600 });
  fs.chmodSync(TOKEN_FILE, 0o600);
  console.log('\n保存しました');
}

async function main(dry) {
  const token = dry && !fs.existsSync(TOKEN_FILE) ? '' : readToken();
  const state = token ? await gas(token, 'knownKishu') : { known: [], registered: [] };
  const specs = await listAll(SPEC), details = await listAll(DETAIL);
  const want = choose({ specs, details, known: state.known, registered: state.registered, since: cutoff() });
  console.log(`サイト ${specs.size}件、取り込み済み ${state.known.length}件、今回送る ${want.length}件`);
  if (dry) return;
  const detailId = await detailReader(), failed = []; let done = 0;
  for (let i = 0; i < want.length; i += 20) {
    const ids = want.slice(i, i + 20), got = await posts(SPEC, ids);
    const found = ids.filter(id => got.has(id)).map(id => got.get(id));
    const more = await posts(DETAIL, [...new Set(found.map(detailId).filter(Boolean))]);
    for (const items of batches(found.map(spec => ({ spec, detail: more.get(detailId(spec)) || null })))) {
      const r = await gas(token, 'receiveKishu', { items });
      done += r.processed; failed.push(...r.failed);
      console.log(`${done + failed.length}/${want.length}`);
    }
  }
  console.log(`終わりました：成功 ${done}件、読み取れなかった台 ${failed.length}件`);
  failed.forEach(f => console.log('  ' + f.id + '：' + f.reason));
}

if (import.meta.url === pathToFileURL(process.argv[1] || '').href) {
  const run = process.argv.includes('--set-token') ? setToken() : main(process.argv.includes('--dry'));
  run.catch(error => { console.error('止まりました：' + error.message); process.exitCode = 1; });
}
