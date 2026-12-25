// 送られてきた公開サイトの機種記事を読み取り、シート「機種候補」を更新する
// 記事を集めるのは PC 側の tools/total-prob/collect/collect.mjs（サイトがGASからの通信を断るため）
var KishuCandidates = (function () {
  'use strict';

  const SHEET_NAME = '機種候補';
  const LIST_SHEET_NAME = '機種一覧';
  const MAX_POSTS = 20; // 1回に受け取る機種の数
  const HEADERS = [
    '機種ID', '正式名', 'メーカー', '種別', '導入日', '初当たり', '平均連',
    '1Rトータル', '1R出玉', '総出玉(初当たり1回)', '等価ボーダー', '自前の1Rトータル',
    'サイトの1Rトータル', '判定', 'サイトの備考', '合わない手がかり',
    'ラウンド内訳(JSON)', '時間効率(仮)', '詳細記事ID', '記事の更新日時',
    '取り込み日時', '取り込みエラー', '小リスト', '登録名', '修正値(JSON)'
  ];
  const DATA_WIDTH = 22;
  const REMARK_RE = /暫定|想定|逆算|推定|仮|未公表|不明|と思われ|擬似|対応できない|上手く動かない|記載がない|納得できる/;

  // ---------- 計算（GASの機能に触れない純粋な関数） ----------

  // 指定桁に丸める（数値でなければ空文字）
  function roundTo(v, digits) {
    if (!Number.isFinite(v)) return '';
    const p = Math.pow(10, digits);
    return Math.round(v * p) / p;
  }

  // 全角数字を半角にそろえる
  function asciiDigits(s) {
    return String(s).replace(/[０-９]/g, function (ch) {
      return String.fromCharCode(ch.charCodeAt(0) - 0xFEE0);
    });
  }

  // 導入予定日を yyyy-MM-dd にする。日が無ければ空
  function parseIntroDate(text) {
    const s = asciiDigits(text || '').trim();
    const m = s.match(/(\d{4})\s*[\/\-.年]\s*(\d{1,2})\s*[\/\-.月]\s*(\d{1,2})\s*日?/);
    if (!m) return '';
    const y = Number(m[1]), mo = Number(m[2]), d = Number(m[3]);
    if (mo < 1 || mo > 12 || d < 1 || d > 31) return '';
    const dt = new Date(Date.UTC(y, mo - 1, d));
    if (dt.getUTCMonth() !== mo - 1 || dt.getUTCDate() !== d) return '';
    return y + '-' + String(mo).padStart(2, '0') + '-' + String(d).padStart(2, '0');
  }

  // 一種・二種大当り振分から [[出玉,R],...] を作る
  function extractRoundPairs(tables) {
    const map = new Map();
    let order = 0;
    for (const table of tables || []) {
      const cap = String((table && table[0]) || '').split('\n')[0];
      if (cap !== '一種大当り振分' && cap !== '二種大当り振分') continue;
      const rows = (table && table[1]) || [];
      for (const row of rows.slice(1)) {
        if (!row || row.length < 4) continue;
        const out = String(row[3]).trim();
        const om = out.match(/^([0-9,]+)玉/);
        const rm = String(row[1] || '').match(/\(([\d.]+)R\)/);
        if (!om || !rm) continue;
        const balls = Number(om[1].replace(/,/g, ''));
        const rounds = Number(rm[1]);
        if (!Number.isFinite(balls) || balls === 0 || !Number.isFinite(rounds)) continue;
        const sm = String(row[2] || '').replace(/,/g, '').match(/([\d.]+)\s*%/);
        const share = sm ? Number(sm[1]) : 0;
        const key = balls + ':' + rounds;
        if (map.has(key)) {
          map.get(key).share += Number.isFinite(share) ? share : 0;
        } else {
          map.set(key, { balls: balls, rounds: rounds, share: Number.isFinite(share) ? share : 0, order: order++ });
        }
      }
    }
    let pairs = Array.from(map.values());
    if (pairs.length > 10) {
      pairs = pairs.slice().sort(function (a, b) {
        return b.share - a.share || a.order - b.order;
      }).slice(0, 10);
    }
    pairs.sort(function (a, b) {
      return a.rounds - b.rounds || a.balls - b.balls;
    });
    return pairs.map(function (p) { return [p.balls, p.rounds]; });
  }

  // 文字列を数値にする（1/xxx は分母を読む）
  function parseSheetNumber(v) {
    if (typeof v === 'number') return Number.isFinite(v) ? v : NaN;
    if (v === null || v === undefined) return NaN;
    const s = asciiDigits(v).replace(/,/g, '').trim();
    if (!s) return NaN;
    const frac = s.match(/1\s*\/\s*([\d.]+)/);
    if (frac) return Number(frac[1]);
    const m = s.match(/-?\d+(?:\.\d+)?/);
    return m ? Number(m[0]) : NaN;
  }

  // 数値配列の中央値
  function median(values) {
    if (!values.length) return NaN;
    const a = values.slice().sort(function (x, y) { return x - y; });
    const mid = Math.floor(a.length / 2);
    return a.length % 2 ? a[mid] : (a[mid - 1] + a[mid]) / 2;
  }

  // 機種一覧から時間効率の中央値を求める
  function computeTimeEfficiency(listRows, ts) {
    const entries = [];
    for (const row of listRows || []) {
      if (!row) continue;
      const eff = parseSheetNumber(row[24]);
      if (!Number.isFinite(eff)) continue;
      entries.push({ eff: eff, h: parseSheetNumber(row[25]) });
    }
    if (!entries.length) return '';
    const overall = median(entries.map(function (e) { return e.eff; }));
    if (!Number.isFinite(ts) || ts <= 0) return overall;
    const matched = entries.filter(function (e) {
      return Number.isFinite(e.h) && Math.abs(e.h - ts) <= ts * 0.15;
    }).map(function (e) { return e.eff; });
    return matched.length >= 3 ? median(matched) : overall;
  }

  // エラーの文を取り出す
  function errorText(err) {
    if (err && err.message) return String(err.message);
    return String(err || '読み取りに失敗しました');
  }

  // 記事の更新日時（modified_gmt）を取り出す
  function modifiedOf(post) {
    return post && (post.modified_gmt || post.date) ? String(post.modified_gmt || post.date) : '';
  }

  // 2つの記事の新しい方の更新日時
  function maxModified(spec, detail) {
    const a = modifiedOf(spec), b = modifiedOf(detail);
    return a > b ? a : b;
  }

  // 判定と備考から結果を作る
  function judgeResult(lRaw, mRaw, remarkText, calcErr, notes, cond) {
    const lOk = Number.isFinite(lRaw) && lRaw > 0;
    const mOk = Number.isFinite(mRaw) && mRaw > 0;
    let judgement = '要確認';
    if (lOk && mOk && !calcErr && Math.abs(lRaw - mRaw) / mRaw <= 0.01) {
      judgement = REMARK_RE.test(remarkText) ? '幅あり' : '一致';
    }
    let hint = '';
    if (judgement === '要確認') {
      const list = Array.isArray(notes) ? notes : [];
      hint = calcErr || list.join('\n') || (cond ? '' : '算出条件がありません');
    }
    return { judgement: judgement, hint: hint, lOk: lOk, mOk: mOk };
  }

  // 読み取り成功時の行データを作る
  function buildSuccessResult(read, spec, detail, listRows, nowIso) {
    let calc = null, calcErr = '';
    try { calc = HYOU.calculate(read.tables); } catch (e) { calcErr = errorText(e); }
    const sum = read.sum || {};
    const cond = Array.isArray(sum.conds) && sum.conds.length ? sum.conds[0] : null;
    const ts = cond ? cond.ts : NaN, avgR = cond ? cond.avgR : NaN;
    const mRaw = ts / avgR;
    const lRaw = calc ? calc.total1R : NaN;
    const siteNotes = (Array.isArray(read.note) ? read.note : [])
      .map(function (s) { return String(s).trim(); })
      .filter(function (s) { return s && s !== 'なし'; });
    const jr = judgeResult(lRaw, mRaw, siteNotes.join('\n'), calcErr, calc && calc.notes, cond);
    const L = jr.lOk ? roundTo(lRaw, 3) : '';
    const M = jr.mOk ? roundTo(mRaw, 3) : '';
    const H = (jr.judgement === '一致' || jr.judgement === '幅あり') ? L : M;
    const oneR = Array.isArray(sum.oneR) && Number.isFinite(sum.oneR[0]) && sum.oneR[0] > 0
      ? sum.oneR[0] : 140;
    const K = typeof H === 'number' && oneR > 0 ? roundTo(250 * H / oneR, 1) : '';
    const pairs = extractRoundPairs(read.tables);
    const values = [
      String(read.id), NAMES.machine(sum.name || ''), NAMES.maker(read.maker || ''),
      read.type || '', parseIntroDate(read.intro), roundTo(ts, 2),
      roundTo(cond ? cond.heiren : NaN, 2), H, oneR,
      roundTo(cond ? cond.balls : NaN, 0), K, L, M, jr.judgement,
      siteNotes.join('\n'), jr.hint, JSON.stringify(pairs),
      computeTimeEfficiency(listRows, ts), String(read.detail),
      maxModified(spec, detail), nowIso, ''
    ];
    return { ok: true, id: values[0], values: values, detailId: values[18] };
  }

  // 記事タイトルから正式名の代わりを作る
  function fallbackName(spec) {
    const raw = spec && spec.title && typeof spec.title.rendered === 'string' ? spec.title.rendered : '';
    const text = raw.replace(/<[^>]+>/g, '').replace(/&amp;/g, '&').replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#0*39;/g, "'");
    const name = text.replace(/^【[^】]*】/, '').split('|')[0].trim();
    return NAMES.machine(name);
  }

  // 新規用の読み取り失敗行（A,B,N,S,T,U,V）
  function failureValues(id, name, detailId, modified, nowIso, reason) {
    const v = new Array(DATA_WIDTH).fill('');
    v[0] = String(id || '');
    v[1] = name || '';
    v[13] = '要確認';
    v[18] = String(detailId || '');
    v[19] = modified || '';
    v[20] = nowIso;
    v[21] = reason;
    return v;
  }

  // 読み取り失敗の結果を作る
  function buildReadFailure(spec, detail, err, detailHint, nowIso) {
    const id = spec && spec.id !== undefined && spec.id !== null
      ? String(spec.id) : (detail && detail.id !== undefined ? String(detail.id) : '');
    const detailId = detailHint || (detail && detail.id !== undefined ? String(detail.id) : '');
    const reason = errorText(err);
    const values = failureValues(id, fallbackName(spec), detailId, maxModified(spec, detail), nowIso, reason);
    return { ok: false, id: id, reason: reason, newValues: values, detailId: detailId };
  }

  // 機種1件を読み取って結果を返す（例外は失敗結果にする）
  function analyzeSpec(spec, detail, listRows, nowIso, detailHint) {
    let read;
    try { read = SPEC.readMachine(spec, detail); }
    catch (e) { return buildReadFailure(spec, detail, e, detailHint, nowIso); }
    return buildSuccessResult(read, spec, detail, listRows, nowIso);
  }

  // ---------- シート・ロック・通信 ----------

  // スクリプトプロパティ
  function props() {
    return PropertiesService.getScriptProperties();
  }

  // スクリプトロックの中で実行する（最大30秒待つ）
  function withScriptLock(fn) {
    const lock = LockService.getScriptLock();
    if (!lock.tryLock(30000)) throw new Error('シートのロックが取得できませんでした');
    try { return fn(); } finally { lock.releaseLock(); }
  }

  // 文字列が数式にならないようにする
  function safeCell(v) {
    if (typeof v === 'string' && /^[=+\-@]/.test(v)) return "'" + v;
    return v;
  }

  // 行の文字列を数式対策して返す
  function protectRow(row) {
    return row.map(safeCell);
  }

  // 機種候補シートを取得し、無ければ見出し付きで作る
  function getCandidateSheet() {
    const ss = SpreadsheetApp.openById(SPREADSHEET_ID);
    let sheet = ss.getSheetByName(SHEET_NAME);
    if (!sheet) {
      sheet = ss.insertSheet(SHEET_NAME);
      sheet.getRange(1, 1, 1, HEADERS.length).setValues([HEADERS]);
    } else if (sheet.getLastRow() === 0) {
      sheet.getRange(1, 1, 1, HEADERS.length).setValues([HEADERS]);
    }
    return sheet;
  }

  // 機種候補シートの A〜V を読む
  function readDataRows(sheet) {
    const last = sheet.getLastRow();
    if (last < 2) return [];
    return sheet.getRange(2, 1, last - 1, DATA_WIDTH).getValues();
  }

  // 機種一覧の値を読む（読み取り専用）
  function readListRows() {
    const ss = SpreadsheetApp.openById(SPREADSHEET_ID);
    const sheet = ss.getSheetByName(LIST_SHEET_NAME);
    if (!sheet) return [];
    const last = sheet.getLastRow();
    if (last < 1) return [];
    return sheet.getDataRange().getValues();
  }

  // 連続する行の更新をまとめて書く（列幅は同じ）
  function writeGrouped(sheet, updates, col, width) {
    if (!updates.length) return;
    updates.sort(function (a, b) { return a.row - b.row; });
    let start = 0;
    while (start < updates.length) {
      let end = start + 1;
      while (end < updates.length && updates[end].row === updates[end - 1].row + 1) end++;
      const block = updates.slice(start, end).map(function (u) { return u.values; });
      sheet.getRange(updates[start].row, col, block.length, width).setValues(block);
      start = end;
    }
  }

  // 計算結果をシートに反映する（ロックの中で呼ぶ）
  function writeResults(results) {
    if (!results.length) return;
    const sheet = getCandidateSheet();
    const rows = readDataRows(sheet);
    const rowById = new Map();
    rows.forEach(function (row, i) {
      const id = String(row[0] === null || row[0] === undefined ? '' : row[0]).trim();
      if (id && !rowById.has(id)) rowById.set(id, i + 2);
    });
    const updates = [], failUpdates = [], appends = [];
    const appendedIds = new Set();
    for (const res of results) {
      const row = rowById.get(String(res.id));
      if (res.ok) {
        if (row) updates.push({ row: row, values: protectRow(res.values) });
        else if (!appendedIds.has(String(res.id))) {
          appends.push(protectRow(res.values));
          appendedIds.add(String(res.id));
        }
      } else if (row) {
        failUpdates.push({ row: row, values: [[safeCell(res.reason)]] });
      } else if (!appendedIds.has(String(res.id))) {
        appends.push(protectRow(res.newValues));
        appendedIds.add(String(res.id));
      }
    }
    writeGrouped(sheet, updates, 1, DATA_WIDTH);
    writeGrouped(sheet, failUpdates, 22, 1);
    if (appends.length) {
      const startRow = Math.max(sheet.getLastRow() + 1, 2);
      const short = startRow + appends.length - 1 - sheet.getMaxRows();
      if (short > 0) sheet.insertRowsAfter(sheet.getMaxRows(), short);
      sheet.getRange(startRow, 1, appends.length, DATA_WIDTH).setValues(appends);
    }
  }

  // 詳細記事IDを調べ、失敗なら理由を返す
  function detailIdFor(spec) {
    try {
      const id = SPEC.detailId(spec);
      if (id === null || id === undefined || id === '') return { error: '詳細記事IDが見つかりません' };
      return { id: String(id) };
    } catch (e) {
      return { error: errorText(e) };
    }
  }

  // ---------- PCから届いた記事の取り込み ----------

  // 届いた1件の形を確かめる。形が違うものは1件も書かずに断る
  function checkPost(item) {
    const isPost = function (p) { return !!p && typeof p === 'object' && /^\d+$/.test(String(p.id)); };
    if (!item || !isPost(item.spec)) throw new Error('機種記事の形が正しくありません');
    if (item.detail && !isPost(item.detail)) throw new Error('詳細記事の形が正しくありません');
  }

  // 1件を計算する。詳細記事が違う・無いときは理由つきの失敗にする
  function analyzePost(item, listRows, nowIso) {
    const info = detailIdFor(item.spec);
    if (info.error) return buildReadFailure(item.spec, null, new Error(info.error), '', nowIso);
    if (!item.detail || String(item.detail.id) !== info.id) {
      return buildReadFailure(item.spec, null, new Error('詳細記事が見つかりません（ID: ' + info.id + '）'), info.id, nowIso);
    }
    return analyzeSpec(item.spec, item.detail, listRows, nowIso, info.id);
  }

  // 記事を計算してシートに書く。呼ぶ側（doPost）がロックを取っているので、ここでは取らない
  function receiveMain(items) {
    if (!Array.isArray(items) || !items.length) throw new Error('記事がありません');
    if (items.length > MAX_POSTS) throw new Error('一度に送れるのは' + MAX_POSTS + '機種までです');
    items.forEach(checkPost);
    const listRows = readListRows();
    const nowIso = new Date().toISOString();
    const results = items.map(function (item) { return analyzePost(item, listRows, nowIso); });
    writeResults(results);
    const failed = results.filter(function (r) { return !r.ok; });
    return {
      success: true, processed: results.length - failed.length,
      failed: failed.map(function (r) { return { id: r.id, reason: r.reason }; })
    };
  }

  // 何を送ればよいかをPCが決めるための、取り込み済みの一覧
  function knownMain() {
    return listMain().items.map(function (item) {
      return { id: String(item['機種ID']), detail: String(item['詳細記事ID']), modified: String(item['記事の更新日時']) };
    });
  }

  // JSONセルを解釈する
  function parseJsonCell(v, fallback) {
    if (v === '' || v === null || v === undefined) return fallback;
    if (typeof v !== 'string') return v;
    try { return JSON.parse(v); } catch (e) { return fallback; }
  }

  // シートの1行をキー付きにする
  function rowToItem(row) {
    const item = {};
    for (let i = 0; i < HEADERS.length; i++) {
      let v = row[i];
      if (v === undefined || v === null) v = '';
      if (Object.prototype.toString.call(v) === '[object Date]') {
        v = Utilities.formatDate(v, 'Asia/Tokyo', i === 4 ? 'yyyy-MM-dd' : "yyyy-MM-dd'T'HH:mm:ss");
      }
      if (i === 16) v = parseJsonCell(v, []);
      if (i === 24) v = parseJsonCell(v, {});
      item[HEADERS[i]] = v;
    }
    return item;
  }

  // 一覧を返す
  function listMain() {
    const nowIso = new Date().toISOString();
    const rows = withScriptLock(function () {
      const ss = SpreadsheetApp.openById(SPREADSHEET_ID);
      const sheet = ss.getSheetByName(SHEET_NAME);
      if (!sheet || sheet.getLastRow() < 2) return [];
      return sheet.getRange(2, 1, sheet.getLastRow() - 1, HEADERS.length).getValues();
    });
    let updatedAt = '';
    const items = [];
    for (const row of rows) {
      const item = rowToItem(row);
      if (!String(item[HEADERS[0]]).trim()) continue;
      if (String(item[HEADERS[20]]) > updatedAt) updatedAt = String(item[HEADERS[20]]);
      items.push(item);
    }
    return { success: true, updatedAt: updatedAt || nowIso, items: items };
  }

  const api = { list: listMain };
  api.known = knownMain;
  api.receive = receiveMain;
  return api;
})();

// GASから直接集めていた版の予約が残っていれば、自分の予約だけを消す（今はPCから集める）
function collectKishuCandidates() {
  ScriptApp.getProjectTriggers().forEach(function (t) {
    if (t.getHandlerFunction() === 'collectKishuCandidates') ScriptApp.deleteTrigger(t);
  });
  console.log('GASからの自動収集は終わりました。予約を消しました');
}
