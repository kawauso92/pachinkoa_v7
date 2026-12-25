// 登録済みの機種名を正式名へ一括で切り替える。
// 公開するのは KishuRename と previewKishuRename / applyKishuRename / restoreKishuRename。
var KishuRename = (function () {
  var DONE_KEY = 'kishuRename_v1';
  var WORK_KEY = 'kishuRename_v1_working';
  var CONF_PREFIX = 'autoHoshuConfirmed_v1_';
  var START_KEY = 'autoHoshuStartDate_v1';
  var REC_SHEET = '稼働記録';
  var KISHU_SHEET = '機種一覧';
  var SPEED_COL = 29; // AC列
  var SPEED_HEADERS = ['実測時速', '通常回転合計', '稼働時間合計', '回数'];
  var cachedInfo = null;

  // ---------- 共通ユーティリティ ----------
  function has(obj, key) {
    return Object.prototype.hasOwnProperty.call(obj || {}, key);
  }

  function nowText() {
    return Utilities.formatDate(new Date(), 'Asia/Tokyo', 'yyyy-MM-dd HH:mm:ss');
  }

  function todayText() {
    return Utilities.formatDate(new Date(), 'Asia/Tokyo', 'yyyy-MM-dd');
  }

  function logValue(value) {
    var text = typeof value === 'string' ? value : JSON.stringify(value);
    if (typeof console !== 'undefined' && console.log) console.log(text);
    if (typeof Logger !== 'undefined' && Logger.log) Logger.log(text);
  }

  function isDate(v) {
    return v instanceof Date || Object.prototype.toString.call(v) === '[object Date]';
  }

  function cellEqual(a, b) {
    if (isDate(a) || isDate(b)) {
      if (!isDate(a) || !isDate(b)) return false;
      return a.getTime() === b.getTime();
    }
    if (typeof a === 'number' && typeof b === 'number' &&
        Number.isNaN(a) && Number.isNaN(b)) return true;
    return a === b;
  }

  function isBlank(v) {
    return v === '' || v === null || v === undefined;
  }

  function rowBlank(row) {
    if (!row) return true;
    for (var i = 0; i < row.length; i++) {
      if (!isBlank(row[i])) return false;
    }
    return true;
  }

  function firstDiffMatrix(a, b, label) {
    var rows = Math.max(a.length, b.length);
    for (var r = 0; r < rows; r++) {
      var ar = a[r] || [];
      var br = b[r] || [];
      var cols = Math.max(ar.length, br.length);
      for (var c = 0; c < cols; c++) {
        if (!cellEqual(ar[c], br[c])) {
          return label + ' の ' + (r + 1) + '行' + (c + 1) + '列が一致しません';
        }
      }
    }
    return null;
  }

  // ---------- 対応表の検証 ----------
  function validateMap() {
    var problems = [];
    var lookup = {};
    var oldNames = [];
    var items = [];
    var seenFrom = {};
    var raw;
    try { raw = KISHU_RENAME_MAP; } catch (e) { raw = undefined; }
    if (!Array.isArray(raw)) {
      problems.push('KISHU_RENAME_MAP が配列で指定されていません');
      return { problems: problems, lookup: lookup, oldNames: oldNames, items: items };
    }
    raw.forEach(function (item, idx) {
      validateMapItem(item, idx, problems, seenFrom, lookup, oldNames, items);
    });
    Object.keys(lookup).forEach(function (oldName) {
      var to = lookup[oldName];
      if (has(lookup, to)) {
        var msg = '正式名が別の登録名と重なっています: ' + to;
        if (problems.indexOf(msg) < 0) problems.push(msg);
      }
    });
    return { problems: problems, lookup: lookup, oldNames: oldNames, items: items };
  }

  function validateMapItem(item, idx, problems, seenFrom, lookup, oldNames, items) {
    if (!item || typeof item !== 'object') {
      problems.push('対応表[' + idx + '] がオブジェクトではありません');
      return;
    }
    if (typeof item.to !== 'string' || item.to.trim() === '') {
      problems.push('対応表[' + idx + '] の正式名が空です');
      return;
    }
    if (!Array.isArray(item.from)) {
      problems.push('対応表[' + idx + '] の from が配列ではありません');
      return;
    }
    var effective = [];
    item.from.forEach(function (from) {
      if (typeof from !== 'string' || from.trim() === '') {
        problems.push('対応表[' + idx + '] の登録名が空です');
        return;
      }
      if (has(seenFrom, from)) {
        problems.push('同じ登録名が2か所以上にあります: ' + from);
      } else {
        seenFrom[from] = true;
      }
      if (from === item.to) return; // 変更なし
      if (!has(lookup, from)) oldNames.push(from);
      lookup[from] = item.to;
      if (effective.indexOf(from) < 0) effective.push(from);
    });
    items.push({ id: item.id || '', to: item.to, oldNames: effective });
  }

  // ---------- シート読み取り ----------
  function readSheetSnap(sheet) {
    var lastRow = sheet.getLastRow();
    var lastCol = typeof sheet.getLastColumn === 'function'
      ? sheet.getLastColumn() : sheet.getMaxColumns();
    var values = [];
    var formulas = [];
    if (lastRow >= 1 && lastCol >= 1) {
      var range = sheet.getRange(1, 1, lastRow, lastCol);
      values = range.getValues();
      formulas = typeof range.getFormulas === 'function'
        ? range.getFormulas() : values.map(function (r) { return r.map(function () { return ''; }); });
    }
    return { lastRow: lastRow, lastCol: lastCol, values: values, formulas: formulas };
  }

  function filterAutoProps(allProps) {
    var out = {};
    Object.keys(allProps || {}).forEach(function (key) {
      if (key.indexOf(CONF_PREFIX) === 0) out[key] = allProps[key];
    });
    return out;
  }

  function extractAutoRecords(recValues, propsObj) {
    var start = propsObj ? propsObj[START_KEY] : null;
    var today = todayText();
    var out = [];
    for (var i = 1; i < recValues.length; i++) {
      var r = recValues[i] || [];
      var date = isDate(r[0])
        ? Utilities.formatDate(r[0], 'Asia/Tokyo', 'yyyy-MM-dd')
        : String(r[0] === null || r[0] === undefined ? '' : r[0]).slice(0, 10);
      var uchi = String(r[4] || '');
      if (!date || !uchi || uchi === '自分') continue;
      if (!start || String(date) < start || date >= today) continue;
      out.push({
        row: i + 1, date: date, uchi: uchi,
        kishu: String(r[2] || ''),
        sagitama: r[14], genkinInvest: r[22], kitaiJikyu: r[7],
        soKaiten: r[10], hoshu: r[15], shigoto: r[8], mochiRatio: r[21]
      });
    }
    return out;
  }

  function kishusFromValues(values) {
    var out = [];
    for (var i = 1; i < values.length; i++) {
      var r = values[i] || [];
      if (r[0]) out.push({ name: r[0], jikan: r[24] });
    }
    return out;
  }

  function rateMapFromKishus(kishus) {
    var map = {};
    (kishus || []).forEach(function (k) {
      if (!k || !k.name) return;
      var rate = Number(k.jikan);
      map[k.name] = Number.isFinite(rate) && rate > 0 ? rate : 0;
    });
    return map;
  }

  function hashRecords(records, rates) {
    var value = JSON.stringify(records.map(function (r) {
      return [r.row, r.date, r.uchi, r.kishu, r.sagitama,
        r.genkinInvest, r.kitaiJikyu, r.soKaiten, rates[r.kishu] || 0];
    }));
    return Utilities.base64EncodeWebSafe(
      Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, value));
  }

  // ---------- 確定状態の計算 ----------
  function computeGroups(autoRecords, kishus, propsObj, issues) {
    var rates = rateMapFromKishus(kishus);
    var dates = [];
    autoRecords.forEach(function (r) {
      if (dates.indexOf(r.date) < 0) dates.push(r.date);
    });
    var groups = [];
    dates.forEach(function (date) {
      var people = [];
      autoRecords.forEach(function (r) {
        if (r.date === date && people.indexOf(r.uchi) < 0) people.push(r.uchi);
      });
      people.forEach(function (uchi) {
        var records = autoRecords.filter(function (r) {
          return r.date === date && r.uchi === uchi;
        });
        var key = CONF_PREFIX + encodeURIComponent(date) + '_' + encodeURIComponent(uchi);
        var raw = propsObj ? propsObj[key] : null;
        var saved = null;
        if (raw) {
          try { saved = JSON.parse(raw); } catch (e) {
            if (issues) issues.push('確定情報がJSONとして読めません: ' + key);
          }
        }
        var hash = hashRecords(records, rates);
        var amountsMatch = saved && records.every(function (r) {
          return Number(r.hoshu || 0) === (r.row === saved.row ? saved.hoshu : 0);
        });
        var status = saved ? (saved.hash === hash && amountsMatch ? 'confirmed' : 'changed') : 'pending';
        groups.push({
          date: date, uchi: uchi, key: key, records: records,
          hash: hash, raw: raw, saved: saved, status: status
        });
      });
    });
    return groups;
  }

  // ---------- 変更計画 ----------
  function buildPlan(ss, mapInfo, propsObj) {
    var problems = mapInfo.problems.slice();
    var warnings = [];
    var plan = {
      lookup: mapInfo.lookup, warnings: warnings, problems: problems,
      targets: [], recChanges: [], kishuARenames: [],
      deleteRows: [], keptKishuRows: [], renameByOrigRow: {},
      rehashGroups: [], newPropValues: {}, rateChangedGroups: []
    };
    if (problems.length) return plan;
    var recSheet = ss.getSheetByName(REC_SHEET);
    var kishuSheet = ss.getSheetByName(KISHU_SHEET);
    if (!recSheet || !kishuSheet) {
      problems.push('「稼働記録」または「機種一覧」が見つかりません');
      return plan;
    }
    plan.recSnap = readSheetSnap(recSheet);
    plan.kishuSnap = readSheetSnap(kishuSheet);
    plan.recSheetRef = recSheet;
    plan.kishuSheetRef = kishuSheet;
    plan._propsObj = propsObj;
    collectSheetChanges(plan, mapInfo, warnings, problems);
    if (problems.length) return plan;
    buildExpectedNames(plan);
    analyzeGroups(plan, mapInfo, propsObj, problems);
    return plan;
  }

  function collectSheetChanges(plan, mapInfo, warnings, problems) {
    var recVals = plan.recSnap.values;
    var kishuVals = plan.kishuSnap.values;
    var recCount = countByColumn(recVals, 2);
    var kishuRows = rowsByName(kishuVals);
    scanWhitespaceVariants(recVals, 2, mapInfo.oldNames, '稼働記録', warnings);
    scanWhitespaceVariants(kishuVals, 0, mapInfo.oldNames, '機種一覧', warnings);
    collectRecordChanges(plan, recVals, problems);
    var targets = groupTargets(mapInfo);
    targets.order.forEach(function (to) {
      collectTargetPlan(plan, targets.byTo[to], recCount, kishuRows, warnings, problems);
    });
    plan.recChanges.sort(function (x, y) { return x.row - y.row; });
    plan.deleteRows.sort(function (x, y) { return x - y; });
    plan.kishuARenames.sort(function (x, y) { return x.row - y.row; });
  }

  function countByColumn(values, colIndex) {
    var counts = {};
    for (var i = 1; i < values.length; i++) {
      var v = (values[i] || [])[colIndex];
      if (typeof v === 'string') counts[v] = (counts[v] || 0) + 1;
    }
    return counts;
  }

  function rowsByName(values) {
    var rows = {};
    for (var i = 1; i < values.length; i++) {
      var v = (values[i] || [])[0];
      if (typeof v !== 'string' || v === '') continue;
      if (!rows[v]) rows[v] = [];
      rows[v].push(i + 1);
    }
    return rows;
  }

  function collectRecordChanges(plan, recVals, problems) {
    var lookup = plan.lookup;
    for (var i = 1; i < recVals.length; i++) {
      var name = (recVals[i] || [])[2];
      if (typeof name !== 'string' || !has(lookup, name)) continue;
      if (plan.recSnap.formulas[i] && plan.recSnap.formulas[i][2]) {
        problems.push('稼働記録のC列' + (i + 1) + '行目に数式があります');
      }
      plan.recChanges.push({ row: i + 1, from: name, to: lookup[name] });
    }
  }

  function groupTargets(mapInfo) {
    var byTo = {};
    var order = [];
    mapInfo.items.forEach(function (item) {
      if (!item.oldNames.length) return;
      if (!byTo[item.to]) {
        byTo[item.to] = { id: item.id, ids: [], to: item.to, from: [], oldNames: [] };
        order.push(item.to);
      }
      if (item.id && byTo[item.to].ids.indexOf(item.id) < 0) {
        byTo[item.to].ids.push(item.id);
      }
      item.oldNames.forEach(function (oldName) {
        if (byTo[item.to].oldNames.indexOf(oldName) < 0) {
          byTo[item.to].oldNames.push(oldName);
          byTo[item.to].from.push(oldName);
        }
      });
    });
    return { byTo: byTo, order: order };
  }

  function scanWhitespaceVariants(values, colIndex, oldNames, sheetName, warnings) {
    var oldTrim = {};
    oldNames.forEach(function (n) { oldTrim[n.trim()] = n; });
    var seen = {};
    for (var i = 1; i < values.length; i++) {
      var v = (values[i] || [])[colIndex];
      if (typeof v !== 'string' || v === '' || has(oldTrim, v)) continue;
      var match = oldTrim[v.trim()];
      if (match && v !== match) {
        var key = sheetName + '\u0001' + v + '\u0001' + match;
        if (!seen[key]) {
          seen[key] = true;
          warnings.push(sheetName + 'に前後の空白だけが違う名前があります（見つからない扱い・変更しません）: "' + v + '"');
        }
      }
    }
  }

  function collectTargetPlan(plan, target, recCount, kishuRows, warnings, problems) {
    var formalRows = kishuRows[target.to] || [];
    var candidates = [];
    formalRows.forEach(function (row) {
      candidates.push({ row: row, original: target.to, count: recCount[target.to] || 0 });
    });
    target.oldNames.forEach(function (oldName) {
      var count = recCount[oldName] || 0;
      var rows = kishuRows[oldName] || [];
      if (count === 0 && rows.length === 0) {
        warnings.push('シートに見つからない登録名です: ' + oldName);
      }
      rows.forEach(function (row) {
        candidates.push({ row: row, original: oldName, count: count });
      });
    });
    candidates.sort(function (a, b) {
      return b.count - a.count || a.row - b.row;
    });
    var keep = candidates.length ? candidates[0] : null;
    var deleteRows = candidates.slice(1).map(function (c) { return c.row; });
    var rename = null;
    if (keep && keep.original !== target.to) {
      if (plan.kishuSnap.formulas[keep.row - 1] && plan.kishuSnap.formulas[keep.row - 1][0]) {
        problems.push('機種一覧のA列' + keep.row + '行目に数式があります');
      }
      rename = { row: keep.row, from: keep.original, to: target.to };
      plan.kishuARenames.push(rename);
      plan.renameByOrigRow[keep.row] = target.to;
    }
    deleteRows.forEach(function (r) { plan.deleteRows.push(r); });
    var oldCount = 0;
    var counts = {};
    target.oldNames.forEach(function (oldName) {
      counts[oldName] = recCount[oldName] || 0;
      oldCount += counts[oldName];
    });
    plan.targets.push({
      id: target.id, ids: target.ids, to: target.to,
      from: target.from, oldNames: target.oldNames,
      recordCount: oldCount, recordCounts: counts,
      machineRows: candidates.map(function (c) { return c.row; }).sort(function (a, b) { return a - b; }),
      keepRow: keep ? keep.row : null,
      keepOriginalName: keep ? keep.original : null,
      mergeRows: deleteRows.slice().sort(function (a, b) { return a - b; }),
      renameRow: rename
    });
  }

  function buildExpectedNames(plan) {
    var baseKishu = plan.kishuSnap.values;
    var deleteSet = {};
    plan.deleteRows.forEach(function (r) { deleteSet[r] = true; });
    var kept = [];
    for (var r = 1; r <= plan.kishuSnap.lastRow; r++) {
      if (!deleteSet[r]) kept.push(r);
    }
    while (kept.length > 1 && rowBlank(baseKishu[kept[kept.length - 1] - 1])) kept.pop();
    plan.keptKishuRows = kept;
    plan.keepRowNumbers = plan.targets.map(function (t) { return t.keepRow; })
      .filter(function (r) { return r !== null; });
    var newRows = [];
    kept.forEach(function (origRow) {
      var row = (baseKishu[origRow - 1] || []).slice();
      if (has(plan.renameByOrigRow, origRow)) row[0] = plan.renameByOrigRow[origRow];
      newRows.push(row);
    });
    plan.newKishuValues = newRows;
    plan.newKishus = kishusFromValues(newRows);
    var oldAuto = extractAutoRecords(plan.recSnap.values, plan._propsObj);
    plan.oldAutoRecords = oldAuto;
    plan.oldKishus = kishusFromValues(baseKishu);
    plan.newAutoRecords = oldAuto.map(function (r) {
      var copy = {};
      Object.keys(r).forEach(function (k) { copy[k] = r[k]; });
      if (has(plan.lookup, copy.kishu)) copy.kishu = plan.lookup[copy.kishu];
      return copy;
    });
  }

  function analyzeGroups(plan, mapInfo, propsObj, problems) {
    var issues = [];
    var before = computeGroups(plan.oldAutoRecords, plan.oldKishus, propsObj, issues);
    var after = computeGroups(plan.newAutoRecords, plan.newKishus, propsObj, []);
    issues.forEach(function (m) { problems.push(m); });
    if (problems.length) return;
    plan.beforeGroups = before;
    plan.beforeStatus = {};
    var afterByKey = {};
    after.forEach(function (g) { afterByKey[g.key] = g; });
    var oldRates = rateMapFromKishus(plan.oldKishus);
    var newRates = rateMapFromKishus(plan.newKishus);
    var expectedProps = {};
    Object.keys(filterAutoProps(propsObj)).forEach(function (k) {
      expectedProps[k] = propsObj[k];
    });
    before.forEach(function (g) {
      plan.beforeStatus[g.key] = g.status;
      var newGroup = afterByKey[g.key];
      if (!newGroup) {
        problems.push('対象の組が切り替え後に見つかりません: ' + g.key);
        return;
      }
      if (hasRateChange(g.records, plan.lookup, oldRates, newRates)) {
        plan.rateChangedGroups.push({ date: g.date, uchi: g.uchi, key: g.key });
      }
      handleGroupProjection(plan, g, newGroup, expectedProps, problems);
    });
    plan.expectedAutoProps = expectedProps;
    plan.rehashGroupCount = plan.rehashGroups.length;
    plan.totalRecordCount = countDataRows(plan.recSnap.values);
  }

  function hasRateChange(records, lookup, oldRates, newRates) {
    return records.some(function (r) {
      var newName = has(lookup, r.kishu) ? lookup[r.kishu] : r.kishu;
      return (oldRates[r.kishu] || 0) !== (newRates[newName] || 0);
    });
  }

  function handleGroupProjection(plan, oldGroup, newGroup, expectedProps, problems) {
    if (oldGroup.status === 'confirmed' && oldGroup.saved) {
      if (newGroup.hash !== oldGroup.saved.hash) {
        var obj = JSON.parse(oldGroup.raw);
        obj.hash = newGroup.hash;
        var newRaw = JSON.stringify(obj);
        plan.rehashGroups.push({
          date: oldGroup.date, uchi: oldGroup.uchi, key: oldGroup.key,
          oldHash: oldGroup.saved.hash, newHash: newGroup.hash, newRaw: newRaw
        });
        plan.newPropValues[oldGroup.key] = newRaw;
        expectedProps[oldGroup.key] = newRaw;
      }
      return;
    }
    if (oldGroup.status === 'changed' && oldGroup.saved &&
        oldGroup.saved.hash === newGroup.hash &&
        newGroup.status === 'confirmed') {
      problems.push('変更ありの組が切り替え後に確定になってしまいます: ' + oldGroup.key);
      return;
    }
    if (oldGroup.status !== newGroup.status) {
      problems.push('組の状態が切り替え後に変わってしまいます: ' + oldGroup.key);
    }
  }

  function countDataRows(values) {
    var count = 0;
    for (var i = 1; i < values.length; i++) {
      if (!rowBlank(values[i])) count++;
    }
    return count;
  }

  // ---------- 本物の確定処理との照合 ----------
  // AutoHoshu.status は自分でロックを取って放すので、こちらのロックの外で呼ぶ
  function officialStatus() {
    try { return AutoHoshu.status(); }
    catch (e) { return { error: e && e.message ? e.message : String(e) }; }
  }

  // 自前で数えた確定状態が、本物の結果と1組ずつ同じか確かめる。違えば切り替えない
  function compareOfficial(plan, official) {
    if (plan.problems.length) return;
    if (!official || official.error || !Array.isArray(official.groups)) {
      plan.problems.push('報酬の確定状態を確認できません: ' + ((official && official.error) || '不明'));
      return;
    }
    var mine = {};
    var info = { startDate: official.startDate || '', confirmed: 0, changed: 0, pending: 0, notConfirmed: [] };
    plan.beforeGroups.forEach(function (g) { mine[g.date + ' ' + g.uchi] = g.status; });
    official.groups.forEach(function (g) {
      var name = g.date + ' ' + g.uchi;
      info[g.status]++;
      if (g.status !== 'confirmed') info.notConfirmed.push(name + (g.status === 'changed' ? '（変更あり）' : '（未確定）'));
      if (mine[name] !== g.status) {
        plan.problems.push('確定状態の数え方が本物と違います: ' + name + ' 本物=' + g.status + ' こちら=' + mine[name]);
      }
      delete mine[name];
    });
    Object.keys(mine).forEach(function (name) { plan.problems.push('本物に無い組があります: ' + name); });
    plan.officialInfo = info;
  }

  // ---------- preview ----------
  function preview() {
    var propsObj = PropertiesService.getScriptProperties().getProperties();
    if (has(propsObj, DONE_KEY)) {
      var doneResult = {
        success: true, status: 'done', alreadyDone: true, message: '済みです',
        targets: [], recordCount: 0, totalRecordCount: 0, machineRows: [],
        keepRows: [], mergeRows: [], deleteRows: [],
        rateChangedGroups: [], rehashGroupCount: 0, rehashGroups: [],
        problems: [], warnings: [], issues: []
      };
      logSummary('切り替えの予定', doneResult);
      return doneResult;
    }
    var mapInfo = validateMap();
    var plan = { problems: mapInfo.problems.slice(), warnings: [], targets: [], recChanges: [],
      deleteRows: [], kishuARenames: [], rehashGroups: [], rateChangedGroups: [] };
    if (!plan.problems.length) {
      var ss = SpreadsheetApp.openById(SPREADSHEET_ID);
      plan = buildPlan(ss, mapInfo, propsObj);
      compareOfficial(plan, officialStatus());
    }
    if (typeof KishuHooks !== 'undefined' && !KishuHooks.isReady()) {
      plan.problems.push('今あるコードとつながっていません。追加したファイルを一番下に置いてください');
    }
    addWorkingWarning(plan, propsObj);
    var result = previewResult(plan);
    logSummary('切り替えの予定', result);
    return result;
  }

  function addWorkingWarning(plan, propsObj) {
    if (has(propsObj, WORK_KEY)) {
      plan.warnings.push('作業中の印が残っています。applyKishuRename() で先に復旧します');
    }
  }

  function previewResult(plan) {
    var warnings = plan.warnings || [];
    var problems = plan.problems || [];
    return {
      success: problems.length === 0,
      status: 'preview',
      alreadyDone: false,
      message: problems.length ? '問題があります' : '変更予定です',
      targets: plan.targets || [],
      names: (plan.targets || []).map(function (t) { return { from: t.from, to: t.to }; }),
      recordCount: (plan.recChanges || []).length,
      totalRecordCount: plan.totalRecordCount || 0,
      machineRows: (plan.targets || []).reduce(function (arr, t) {
        return arr.concat(t.machineRows || []);
      }, []).sort(function (a, b) { return a - b; }),
      keepRows: plan.keepRowNumbers || [],
      mergeRows: plan.deleteRows || [],
      deleteRows: plan.deleteRows || [],
      renameRows: (plan.kishuARenames || []).map(function (x) { return x.row; }),
      officialInfo: plan.officialInfo || null,
      rateChangedGroups: plan.rateChangedGroups || [],
      rehashGroupCount: (plan.rehashGroups || []).length,
      rehashGroups: (plan.rehashGroups || []).map(function (g) {
        return { date: g.date, uchi: g.uchi, key: g.key };
      }),
      problems: problems,
      warnings: warnings,
      issues: problems.concat(warnings)
    };
  }

  // 実行ログに、結果を日本語で短く出す
  function logSummary(title, r) {
    var lines = ['【' + title + '】' + (r.message || '')];
    if (r.recordCount !== undefined && !r.alreadyDone) {
      lines.push('名前を変える記録：' + r.recordCount + '件（全' + r.totalRecordCount + '件）');
      lines.push('1つにまとめて消す機種の行：' + (r.mergeRows || []).length + '行');
      lines.push('確定済みのまま引き継ぐ報酬：' + r.rehashGroupCount + '組（金額は変わりません）');
      (r.rateChangedGroups || []).forEach(function (g) {
        lines.push('時間効率が変わる組：' + g.date + ' ' + g.uchi);
      });
      (r.targets || []).forEach(function (t) { lines.push('・' + t.from.join('、') + ' → ' + t.to); });
    }
    if (r.officialInfo) {
      var o = r.officialInfo;
      lines.splice(1, 0, '報酬の自動確定：開始日 ' + (o.startDate || '未設定') + '、確定済み ' + o.confirmed + '組、変更あり ' +
        o.changed + '組、未確定 ' + o.pending + '組（本物の処理と一致を確認）');
      o.notConfirmed.forEach(function (name) { lines.push('確定済みではない組：' + name); });
    }
    (r.problems || []).forEach(function (m) { lines.push('問題：' + m); });
    (r.warnings || []).forEach(function (m) { lines.push('お知らせ：' + m); });
    if (r.backupRecords) lines.push('控えのシート：' + [r.backupRecords, r.backupKishus, r.backupProps].join('、'));
    logValue(lines.join('\n'));
    return r;
  }

  // ---------- apply ----------
  function apply() {
    var official = officialStatus();
    var lock = LockService.getScriptLock();
    lock.waitLock(30000);
    try {
      return logSummary('切り替え', applyWithLock(official));
    } finally {
      lock.releaseLock();
    }
  }

  function applyWithLock(official) {
    // 古い画面からの記録を受ける準備がないまま、名前だけを変えない
    if (typeof KishuHooks !== 'undefined' && !KishuHooks.isReady()) {
      throw new Error('今あるコードとつながっていません。追加したファイルを一番下に置いてください。何も変更していません');
    }
    var propsSvc = PropertiesService.getScriptProperties();
    var propsAll = propsSvc.getProperties();
    var already = alreadyDoneResult(propsSvc, propsAll);
    if (already) return already;
    var recovered = recoverWorkingIfNeeded(propsSvc, propsAll);
    propsAll = recovered.propsAll;
    var mapInfo = validateMap();
    if (mapInfo.problems.length) {
      throw new Error('対応表に問題があるため何も変更しません: ' + mapInfo.problems.join(' / '));
    }
    var ss = SpreadsheetApp.openById(SPREADSHEET_ID);
    var plan = buildPlan(ss, mapInfo, propsAll);
    // 途中で止まった前回分を戻した直後は、本物の結果が古いので照合できない
    if (!recovered.warnings.length) compareOfficial(plan, official);
    if (plan.problems.length) {
      throw new Error('切り替えできないため何も変更しません: ' + plan.problems.join(' / '));
    }
    plan.warnings = recovered.warnings.concat(plan.warnings);
    if (!plan.recChanges.length && !plan.kishuARenames.length &&
        !plan.deleteRows.length && !plan.rehashGroups.length) {
      return { success: true, status: 'noop', message: '変更対象がありません',
        warnings: plan.warnings, issues: plan.warnings };
    }
    var names = makeBackupNames(ss);
    createBackup(ss, plan, propsAll, names);
    setWorkingMarker(propsSvc, names, ss);
    return runSwitch(ss, plan, propsSvc, names);
  }

  function alreadyDoneResult(propsSvc, propsAll) {
    if (!has(propsAll, DONE_KEY)) return null;
    if (has(propsAll, WORK_KEY)) {
      try { propsSvc.deleteProperty(WORK_KEY); } catch (e) { /* 済みなので無視 */ }
    }
    cachedInfo = null;
    return { success: true, status: 'done', alreadyDone: true, message: '済みです' };
  }

  function recoverWorkingIfNeeded(propsSvc, propsAll) {
    if (!has(propsAll, WORK_KEY)) return { propsAll: propsAll, warnings: [] };
    var warnings = recoverWorking(propsSvc, propsAll[WORK_KEY]);
    return { propsAll: propsSvc.getProperties(), warnings: warnings };
  }

  function runSwitch(ss, plan, propsSvc, names) {
    try {
      performSwitch(ss, plan, propsSvc);
      verifyApplied(ss, plan, propsSvc);
      var done = {
        status: 'done', done: true, appliedAt: nowText(),
        backupRecords: names.records, backupKishus: names.kishus, backupProps: names.props
      };
      propsSvc.setProperty(DONE_KEY, JSON.stringify(done));
      propsSvc.deleteProperty(WORK_KEY);
      cachedInfo = null;
      return applyResult(plan, names);
    } catch (err) {
      rollbackFromBackup(ss, names, propsSvc, err);
      cachedInfo = null;
      throw new Error('切り替えに失敗したため元に戻しました: ' +
        (err && err.message ? err.message : err));
    }
  }

  function applyResult(plan, names) {
    var warnings = plan.warnings || [];
    return {
      success: true, status: 'done', alreadyDone: false, message: '切り替えました',
      targets: plan.targets, recordCount: plan.recChanges.length,
      totalRecordCount: plan.totalRecordCount,
      mergeRows: plan.deleteRows, rehashGroupCount: plan.rehashGroups.length,
      rateChangedGroups: plan.rateChangedGroups,
      warnings: warnings, issues: warnings,
      backupRecords: names.records, backupKishus: names.kishus, backupProps: names.props
    };
  }

  function makeBackupNames(ss) {
    var ts = nowText().replace(/[^0-9]/g, '_');
    for (var n = 1; n < 1000; n++) {
      var base = '控え_' + ts + (n === 1 ? '' : '_' + n);
      var names = {
        records: base + '_稼働記録',
        kishus: base + '_機種一覧',
        props: base + '_照合値'
      };
      if (!ss.getSheetByName(names.records) && !ss.getSheetByName(names.kishus) &&
          !ss.getSheetByName(names.props)) return names;
    }
    throw new Error('控えのシート名を作れませんでした');
  }

  function createBackup(ss, plan, propsAll, names) {
    var created = [];
    try {
      var bRec = plan.recSheetRef.copyTo(ss);
      created.push(bRec);
      bRec.setName(names.records);
      verifyCopy(plan.recSnap, readSheetSnap(bRec), '稼働記録の控え');
      var bKishu = plan.kishuSheetRef.copyTo(ss);
      created.push(bKishu);
      bKishu.setName(names.kishus);
      verifyCopy(plan.kishuSnap, readSheetSnap(bKishu), '機種一覧の控え');
      var bProps = createPropsBackup(ss, names.props, propsAll);
      created.push(bProps);
      return { names: names, created: created };
    } catch (err) {
      created.forEach(function (sh) {
        if (typeof ss.deleteSheet !== 'function') return;
        try { ss.deleteSheet(sh); } catch (e) { /* 片付け失敗は無視 */ }
      });
      throw err;
    }
  }

  function verifyCopy(expected, actual, label) {
    if (actual.lastRow !== expected.lastRow || actual.lastCol !== expected.lastCol) {
      throw new Error(label + 'の大きさが元と一致しません');
    }
    var diff = firstDiffMatrix(expected.values, actual.values, label);
    if (diff) throw new Error(diff);
    var fdiff = firstDiffMatrix(expected.formulas, actual.formulas, label + 'の数式');
    if (fdiff) throw new Error(fdiff);
  }

  function createPropsBackup(ss, sheetName, propsAll) {
    var sheet = ss.insertSheet(sheetName);
    try {
      var conf = filterAutoProps(propsAll);
      var keys = Object.keys(conf);
      if (!keys.length) return sheet;
      var rows = keys.map(function (k) { return [k, conf[k]]; });
      sheet.getRange(1, 1, rows.length, 2).setValues(rows);
      var read = sheet.getRange(1, 1, rows.length, 2).getValues();
      for (var i = 0; i < rows.length; i++) {
        if (String(read[i][0]) !== rows[i][0] || String(read[i][1]) !== rows[i][1]) {
          throw new Error('照合値の控えが元と一致しません');
        }
      }
      return sheet;
    } catch (err) {
      if (typeof ss.deleteSheet === 'function') {
        try { ss.deleteSheet(sheet); } catch (e) { /* 片付け失敗は無視 */ }
      }
      throw err;
    }
  }

  function setWorkingMarker(propsSvc, names, ss) {
    var marker = {
      status: 'working', startedAt: nowText(),
      backupRecords: names.records, backupKishus: names.kishus, backupProps: names.props
    };
    try {
      propsSvc.setProperty(WORK_KEY, JSON.stringify(marker));
    } catch (err) {
      cleanupBackupSheets(ss, names);
      throw new Error('作業中の印を保存できませんでした: ' + err.message);
    }
  }

  function cleanupBackupSheets(ss, names) {
    if (typeof ss.deleteSheet !== 'function') return;
    [names.records, names.kishus, names.props].forEach(function (name) {
      var sh = ss.getSheetByName(name);
      if (sh) { try { ss.deleteSheet(sh); } catch (e) { /* 無視 */ } }
    });
  }

  // ---------- 書き換え本体 ----------
  function performSwitch(ss, plan, propsSvc) {
    plan.recSheetRef = ss.getSheetByName(REC_SHEET);
    plan.kishuSheetRef = ss.getSheetByName(KISHU_SHEET);
    writeKishuNames(plan.kishuSheetRef, plan);
    deleteKishuRows(plan.kishuSheetRef, plan.deleteRows);
    writeRecordNames(plan.recSheetRef, plan.recChanges);
    if (typeof updateMachineSpeeds !== 'function') {
      throw new Error('updateMachineSpeeds が見つかりません');
    }
    updateMachineSpeeds();
    writeConfirmedProps(propsSvc, plan.newPropValues);
    if (SpreadsheetApp.flush) SpreadsheetApp.flush();
  }

  function groupConsecutiveRows(rows) {
    var sorted = rows.slice().sort(function (a, b) { return a - b; });
    var groups = [];
    sorted.forEach(function (row) {
      var last = groups[groups.length - 1];
      if (last && row === last.end + 1) {
        last.end = row;
        last.rows.push(row);
      } else {
        groups.push({ start: row, end: row, rows: [row] });
      }
    });
    return groups;
  }

  function writeKishuNames(sheet, plan) {
    if (!plan.kishuARenames.length) return;
    var renameMap = {};
    plan.kishuARenames.forEach(function (x) { renameMap[x.row] = x.to; });
    var rows = plan.kishuARenames.map(function (x) { return x.row; });
    groupConsecutiveRows(rows).forEach(function (g) {
      var vals = g.rows.map(function (r) { return [renameMap[r]]; });
      sheet.getRange(g.start, 1, vals.length, 1).setValues(vals);
    });
  }

  function deleteKishuRows(sheet, deleteRows) {
    if (!deleteRows.length) return;
    var groups = groupConsecutiveRows(deleteRows);
    for (var i = groups.length - 1; i >= 0; i--) {
      var g = groups[i];
      sheet.deleteRows(g.start, g.end - g.start + 1);
    }
  }

  function writeRecordNames(sheet, changes) {
    if (!changes.length) return;
    var byRow = {};
    changes.forEach(function (c) { byRow[c.row] = c.to; });
    var rows = changes.map(function (c) { return c.row; });
    groupConsecutiveRows(rows).forEach(function (g) {
      var vals = g.rows.map(function (r) { return [byRow[r]]; });
      sheet.getRange(g.start, 3, vals.length, 1).setValues(vals);
    });
  }

  function writeConfirmedProps(propsSvc, updates) {
    var keys = Object.keys(updates || {});
    if (!keys.length) return;
    if (typeof propsSvc.setProperties === 'function') {
      propsSvc.setProperties(updates);
      return;
    }
    keys.forEach(function (k) { propsSvc.setProperty(k, updates[k]); });
  }

  // ---------- 検証 ----------
  function verifyApplied(ss, plan, propsSvc) {
    var errors = [];
    var recSheet = ss.getSheetByName(REC_SHEET);
    var kishuSheet = ss.getSheetByName(KISHU_SHEET);
    var afterRec = readSheetSnap(recSheet);
    var afterKishu = readSheetSnap(kishuSheet);
    checkRecordExpectation(afterRec, plan, errors, '切り替え後の稼働記録');
    checkRecordTotals(plan.recSnap.values, afterRec.values, errors);
    checkGroupSummary(plan.recSnap.values, afterRec.values, plan.lookup, errors);
    checkKishuKeptCells(afterKishu, plan, errors);
    checkPropsAfter(propsSvc.getProperties(), plan, errors);
    checkStatuses(plan, afterRec, afterKishu, propsSvc.getProperties(), errors);
    if (errors.length) throw new Error(errors.join(' / '));
  }

  function checkRecordExpectation(actual, plan, errors, label) {
    var expectedLastRow = plan.recSnap.lastRow;
    if (actual.lastRow !== expectedLastRow) {
      errors.push(label + 'の行数が変わりました');
      return;
    }
    var rows = expectedLastRow;
    var cols = plan.recSnap.lastCol;
    for (var r = 0; r < rows; r++) {
      var arow = actual.values[r] || [];
      var brow = plan.recSnap.values[r] || [];
      var aform = actual.formulas[r] || [];
      var bform = plan.recSnap.formulas[r] || [];
      for (var c = 0; c < cols; c++) {
        var expectedVal = brow[c];
        var expectedForm = bform[c];
        if (r >= 1 && c === 2 && typeof brow[c] === 'string' && has(plan.lookup, brow[c])) {
          expectedVal = plan.lookup[brow[c]];
          expectedForm = '';
        }
        if (!cellEqual(arow[c], expectedVal)) {
          errors.push(label + ' ' + (r + 1) + '行' + (c + 1) + '列の値が想定と違います');
          return;
        }
        if (expectedForm !== '' && aform[c] !== expectedForm) {
          errors.push(label + ' ' + (r + 1) + '行' + (c + 1) + '列の数式が変わりました');
          return;
        }
      }
    }
  }

  function sumColumn(values, colIndex) {
    var sum = 0;
    for (var i = 1; i < values.length; i++) {
      var row = values[i] || [];
      if (rowBlank(row)) continue;
      var n = Number(row[colIndex]);
      if (Number.isFinite(n)) sum += n;
    }
    return sum;
  }

  function nearEqual(a, b) {
    var diff = Math.abs(a - b);
    return diff <= 1e-6 * Math.max(1, Math.abs(a), Math.abs(b));
  }

  function checkRecordTotals(before, after, errors) {
    [8, 14, 15].forEach(function (col) {
      var a = sumColumn(before, col);
      var b = sumColumn(after, col);
      if (!nearEqual(a, b)) errors.push('合計が一致しません（列' + (col + 1) + '）');
    });
  }

  function summarizeKishu(values, mapFn, mapDefined) {
    var out = {};
    for (var i = 1; i < values.length; i++) {
      var row = values[i] || [];
      if (rowBlank(row)) continue;
      var raw = row[2];
      var key = mapDefined && typeof raw === 'string' && has(mapFn, raw) ? mapFn[raw] : raw;
      key = String(key === null || key === undefined ? '' : key);
      if (!out[key]) out[key] = { count: 0, sums: [0, 0, 0] };
      out[key].count++;
      [8, 14, 15].forEach(function (col, idx) {
        var n = Number(row[col]);
        if (Number.isFinite(n)) out[key].sums[idx] += n;
      });
    }
    return out;
  }

  function checkGroupSummary(before, after, lookup, errors) {
    var expected = summarizeKishu(before, lookup, true);
    var actual = summarizeKishu(after, {}, false);
    var keys = {};
    Object.keys(expected).forEach(function (k) { keys[k] = true; });
    Object.keys(actual).forEach(function (k) { keys[k] = true; });
    Object.keys(keys).forEach(function (k) {
      var e = expected[k] || { count: 0, sums: [0, 0, 0] };
      var a = actual[k] || { count: 0, sums: [0, 0, 0] };
      if (e.count !== a.count) {
        errors.push('機種別の件数が一致しません: ' + k);
        return;
      }
      for (var i = 0; i < 3; i++) {
        if (!nearEqual(e.sums[i], a.sums[i])) {
          errors.push('機種別の合計が一致しません: ' + k);
          return;
        }
      }
    });
  }

  function checkKishuKeptCells(actual, plan, errors) {
    var expectedRows = plan.keptKishuRows.length;
    if (actual.lastRow !== expectedRows) {
      errors.push('機種一覧の残した行数が一致しません');
      return;
    }
    for (var idx = 0; idx < expectedRows; idx++) {
      var origRow = plan.keptKishuRows[idx];
      var baseRow = plan.kishuSnap.values[origRow - 1] || [];
      var baseForm = plan.kishuSnap.formulas[origRow - 1] || [];
      var arow = actual.values[idx] || [];
      var aform = actual.formulas[idx] || [];
      for (var c = 0; c < plan.kishuSnap.lastCol; c++) {
        if (c >= 28 && c <= 31) continue; // AC〜AFは作り直す
        var expectedVal = baseRow[c];
        var expectedForm = baseForm[c];
        if (c === 0 && origRow >= 2 && has(plan.renameByOrigRow, origRow)) {
          expectedVal = plan.renameByOrigRow[origRow];
          expectedForm = '';
        }
        if (!cellEqual(arow[c], expectedVal)) {
          errors.push('機種一覧 ' + (idx + 1) + '行' + (c + 1) + '列の値が想定と違います');
          return;
        }
        if (expectedForm !== '' && aform[c] !== expectedForm) {
          errors.push('機種一覧 ' + (idx + 1) + '行' + (c + 1) + '列の数式が変わりました');
          return;
        }
      }
    }
  }

  function checkPropsAfter(afterPropsAll, plan, errors) {
    var after = filterAutoProps(afterPropsAll);
    var expected = plan.expectedAutoProps || {};
    var keys = {};
    Object.keys(after).forEach(function (k) { keys[k] = true; });
    Object.keys(expected).forEach(function (k) { keys[k] = true; });
    Object.keys(keys).forEach(function (k) {
      if (!has(after, k) || !has(expected, k) || after[k] !== expected[k]) {
        errors.push('照合値のプロパティが想定と違います: ' + k);
      }
    });
  }

  function checkStatuses(plan, afterRec, afterKishu, afterPropsAll, errors) {
    var start = afterPropsAll[START_KEY];
    var propsForGroup = {};
    propsForGroup[START_KEY] = start;
    var conf = filterAutoProps(afterPropsAll);
    Object.keys(conf).forEach(function (k) { propsForGroup[k] = conf[k]; });
    var autoRec = extractAutoRecords(afterRec.values, propsForGroup);
    var kishus = kishusFromValues(afterKishu.values);
    var groups = computeGroups(autoRec, kishus, propsForGroup, errors);
    var afterStatus = {};
    groups.forEach(function (g) { afterStatus[g.key] = g.status; });
    var keys = {};
    Object.keys(plan.beforeStatus).forEach(function (k) { keys[k] = true; });
    Object.keys(afterStatus).forEach(function (k) { keys[k] = true; });
    Object.keys(keys).forEach(function (k) {
      if (plan.beforeStatus[k] !== afterStatus[k]) {
        errors.push('組の状態が変わりました: ' + k);
      }
    });
  }

  // ---------- 自動復旧・戻す ----------
  function rollbackFromBackup(ss, names, propsSvc, originalErr) {
    try {
      restoreAllFromBackup(ss, names, propsSvc);
      verifyRestored(ss, names, propsSvc);
      propsSvc.deleteProperty(WORK_KEY);
      propsSvc.deleteProperty(DONE_KEY);
    } catch (rollbackErr) {
      var sheetList = [names.records, names.kishus, names.props].join('、');
      throw new Error('元に戻せませんでした。控えのシート「' + sheetList +
        '」から戻してください。原因: ' + (originalErr && originalErr.message ? originalErr.message : originalErr) +
        ' / 戻しエラー: ' + (rollbackErr && rollbackErr.message ? rollbackErr.message : rollbackErr));
    }
  }

  function restoreAllFromBackup(ss, names, propsSvc) {
    var bRec = ss.getSheetByName(names.records);
    var bKishu = ss.getSheetByName(names.kishus);
    var bProps = ss.getSheetByName(names.props);
    if (!bRec || !bKishu || !bProps) throw new Error('控えのシートが見つかりません');
    restoreSheetFromBackup(ss.getSheetByName(REC_SHEET), bRec);
    restoreSheetFromBackup(ss.getSheetByName(KISHU_SHEET), bKishu);
    restorePropsFromBackup(propsSvc, bProps);
  }

  function restorePropsFromBackup(propsSvc, bPropsSheet) {
    var backupMap = {};
    var last = bPropsSheet.getLastRow();
    if (last >= 1) {
      var rows = bPropsSheet.getRange(1, 1, last, 2).getValues();
      rows.forEach(function (row) {
        if (row[0]) backupMap[String(row[0])] = String(row[1]);
      });
    }
    var current = propsSvc.getProperties();
    Object.keys(current).forEach(function (k) {
      if (k.indexOf(CONF_PREFIX) === 0 && !has(backupMap, k)) {
        propsSvc.deleteProperty(k);
      }
    });
    writeConfirmedProps(propsSvc, backupMap);
  }

  function restoreSheetFromBackup(target, backup) {
    var bSnap = readSheetSnap(backup);
    var needRows = Math.max(bSnap.lastRow, 1);
    var needCols = Math.max(bSnap.lastCol, 1);
    if (target.getMaxRows() < needRows) {
      target.insertRowsAfter(target.getMaxRows(), needRows - target.getMaxRows());
    }
    if (target.getMaxColumns() < needCols) {
      target.insertColumnsAfter(target.getMaxColumns(), needCols - target.getMaxColumns());
    }
    // 値を書き直すと、文字で入った数字・時刻・日付の型が変わる。範囲ごと写して値・数式・書式を保つ
    backup.getRange(1, 1, needRows, needCols).copyTo(target.getRange(1, 1, needRows, needCols));
    clearExtraContent(target, needRows, needCols);
    matchSheetCapacity(target, backup);
  }

  function matchSheetCapacity(target, backup) {
    var wantRows = backup.getMaxRows();
    var wantCols = backup.getMaxColumns();
    if (target.getMaxRows() < wantRows) {
      target.insertRowsAfter(target.getMaxRows(), wantRows - target.getMaxRows());
    }
    if (target.getMaxColumns() < wantCols) {
      target.insertColumnsAfter(target.getMaxColumns(), wantCols - target.getMaxColumns());
    }
    if (target.getMaxRows() > wantRows && typeof target.deleteRows === 'function') {
      target.deleteRows(wantRows + 1, target.getMaxRows() - wantRows);
    }
    if (target.getMaxColumns() > wantCols && typeof target.deleteColumns === 'function') {
      target.deleteColumns(wantCols + 1, target.getMaxColumns() - wantCols);
    }
  }

  function clearExtraContent(target, keepRows, keepCols) {
    var lastRow = target.getLastRow();
    var lastCol = target.getLastColumn();
    if (lastCol > keepCols) {
      var blankRows = Math.max(lastRow, keepRows);
      target.getRange(1, keepCols + 1, blankRows, lastCol - keepCols)
        .setValues(makeBlankMatrix(blankRows, lastCol - keepCols));
    }
    if (lastRow > keepRows) {
      var cols = Math.max(lastCol, keepCols);
      target.getRange(keepRows + 1, 1, lastRow - keepRows, cols)
        .setValues(makeBlankMatrix(lastRow - keepRows, cols));
    }
  }

  function makeBlankMatrix(rows, cols) {
    var out = [];
    for (var r = 0; r < rows; r++) {
      var row = [];
      for (var c = 0; c < cols; c++) row.push('');
      out.push(row);
    }
    return out;
  }

  function verifyRestored(ss, names, propsSvc) {
    verifyCopy(readSheetSnap(ss.getSheetByName(names.records)),
      readSheetSnap(ss.getSheetByName(REC_SHEET)), '戻した稼働記録');
    verifyCopy(readSheetSnap(ss.getSheetByName(names.kishus)),
      readSheetSnap(ss.getSheetByName(KISHU_SHEET)), '戻した機種一覧');
    if (!propsSvc) return;
    var bProps = ss.getSheetByName(names.props);
    var expected = {};
    var last = bProps.getLastRow();
    if (last >= 1) {
      bProps.getRange(1, 1, last, 2).getValues().forEach(function (row) {
        if (row[0]) expected[String(row[0])] = String(row[1]);
      });
    }
    var actual = filterAutoProps(propsSvc.getProperties());
    var keys = {};
    Object.keys(expected).forEach(function (k) { keys[k] = true; });
    Object.keys(actual).forEach(function (k) { keys[k] = true; });
    Object.keys(keys).forEach(function (k) {
      if (!has(expected, k) || !has(actual, k) || expected[k] !== actual[k]) {
        throw new Error('戻した照合値が控えと一致しません: ' + k);
      }
    });
  }

  function recoverWorking(propsSvc, workRaw) {
    var marker;
    try { marker = JSON.parse(workRaw); } catch (e) {
      throw new Error('作業中の印が読めません。控えを確認してください');
    }
    var names = {
      records: marker.backupRecords, kishus: marker.backupKishus, props: marker.backupProps
    };
    var ss = SpreadsheetApp.openById(SPREADSHEET_ID);
    var bRec = ss.getSheetByName(names.records);
    var bKishu = ss.getSheetByName(names.kishus);
    var bProps = ss.getSheetByName(names.props);
    if (!bRec || !bKishu || !bProps) {
      throw new Error('作業中の控えが見つかりません: ' +
        [names.records, names.kishus, names.props].join('、'));
    }
    checkRecoveryRecords(readSheetSnap(ss.getSheetByName(REC_SHEET)), readSheetSnap(bRec));
    restoreAllFromBackup(ss, names, propsSvc);
    verifyRestored(ss, names, propsSvc);
    propsSvc.deleteProperty(WORK_KEY);
    propsSvc.deleteProperty(DONE_KEY);
    cachedInfo = null;
    return ['作業中の控えから元に戻してから再実行しました。控え: ' +
      [names.records, names.kishus].join('、')];
  }

  function checkRecoveryRecords(current, backup) {
    if (current.lastRow > backup.lastRow ||
        countDataRows(current.values) > countDataRows(backup.values)) {
      throw new Error('作業中の切り替えがありますが、稼働記録が増えたため戻せません。控えを確認してください');
    }
    var lookup = validateMap().lookup;
    for (var r = 0; r < backup.lastRow; r++) {
      var crow = current.values[r] || [];
      var brow = backup.values[r] || [];
      var cform = current.formulas[r] || [];
      var bform = backup.formulas[r] || [];
      for (var c = 0; c < backup.lastCol; c++) {
        var expected = brow[c];
        var expectedForm = bform[c];
        if (r >= 1 && c === 2 && typeof brow[c] === 'string' && has(lookup, brow[c])) {
          if (cellEqual(crow[c], lookup[brow[c]])) expectedForm = '';
          else if (!cellEqual(crow[c], brow[c])) {
            throw new Error('作業中の切り替えがありますが、稼働記録が変わったため戻せません');
          }
          continue;
        }
        if (!cellEqual(crow[c], expected) ||
            (expectedForm !== '' && cform[c] !== expectedForm)) {
          throw new Error('作業中の切り替えがありますが、稼働記録が変わったため戻せません');
        }
      }
    }
  }

  // ---------- restore（利用者操作） ----------
  function restore() {
    var lock = LockService.getScriptLock();
    lock.waitLock(30000);
    try {
      return logSummary('元に戻す', restoreWithLock());
    } finally {
      lock.releaseLock();
    }
  }

  function restoreWithLock() {
    var propsSvc = PropertiesService.getScriptProperties();
    var propsAll = propsSvc.getProperties();
    if (!has(propsAll, DONE_KEY)) {
      return restoreFail('切り替え済みの記録（kishuRename_v1）がないため戻せません');
    }
    var marker;
    try { marker = JSON.parse(propsAll[DONE_KEY]); } catch (e) {
      return restoreFail('切り替え済みの記録が読めません');
    }
    var names = {
      records: marker.backupRecords, kishus: marker.backupKishus, props: marker.backupProps
    };
    var ss = SpreadsheetApp.openById(SPREADSHEET_ID);
    var bRec = ss.getSheetByName(names.records);
    var bKishu = ss.getSheetByName(names.kishus);
    var bProps = ss.getSheetByName(names.props);
    if (!bRec || !bKishu || !bProps) {
      return restoreFail('控えのシートが見つからないため戻せません: ' +
        [names.records, names.kishus, names.props].join('、'));
    }
    var currentRec = readSheetSnap(ss.getSheetByName(REC_SHEET));
    var backupRec = readSheetSnap(bRec);
    if (currentRec.lastRow > backupRec.lastRow ||
        countDataRows(currentRec.values) > countDataRows(backupRec.values)) {
      return restoreFail('切り替え後に稼働記録が増えているため、記録を消さずに戻しません');
    }
    var check = checkPostSwitchState(ss, propsAll, names, bRec, bKishu, bProps);
    if (check) return restoreFail(check);
    try {
      restoreAllFromBackup(ss, names, propsSvc);
      verifyRestored(ss, names, propsSvc);
      propsSvc.deleteProperty(WORK_KEY);
      propsSvc.deleteProperty(DONE_KEY);
      cachedInfo = null;
      return {
        success: true, restored: true, status: 'restored',
        message: '元に戻しました',
        backupRecords: names.records, backupKishus: names.kishus, backupProps: names.props
      };
    } catch (err) {
      return restoreFail('戻し処理に失敗しました。控えのシート「' +
        [names.records, names.kishus, names.props].join('、') + '」を確認してください: ' + err.message);
    }
  }

  function restoreFail(reason) {
    return { success: false, restored: false, status: 'refused', error: reason, reason: reason, message: reason };
  }

  function checkPostSwitchState(ss, propsAll, names, bRec, bKishu, bProps) {
    var mapInfo = validateMap();
    if (mapInfo.problems.length) return '対応表が不正なため戻しません: ' + mapInfo.problems.join(' / ');
    var backupProps = {};
    var last = bProps.getLastRow();
    if (last >= 1) {
      bProps.getRange(1, 1, last, 2).getValues().forEach(function (row) {
        if (row[0]) backupProps[String(row[0])] = String(row[1]);
      });
    }
    var propsForPlan = {};
    Object.keys(propsAll).forEach(function (k) {
      if (k.indexOf(CONF_PREFIX) !== 0) propsForPlan[k] = propsAll[k];
    });
    Object.keys(backupProps).forEach(function (k) { propsForPlan[k] = backupProps[k]; });
    var plan = buildPlanFromBackup(ss, mapInfo, propsForPlan, bRec, bKishu);
    if (!plan || plan.problems.length) {
      return '控えから切り替え後の状態を確認できません: ' +
        (plan ? plan.problems.join(' / ') : '不明');
    }
    var expected = buildExpectedPostSwitch(bRec, plan);
    var curRec = readSheetSnap(ss.getSheetByName(REC_SHEET));
    if (curRec.lastRow !== expected.rec.lastRow) {
      return '切り替え後に稼働記録の行数が変わっているため戻しません';
    }
    var recDiff = firstDiffMatrix(expected.rec.values, curRec.values, '稼働記録') ||
      firstDiffMatrix(expected.rec.formulas, curRec.formulas, '稼働記録の数式');
    if (recDiff) return '切り替え後に稼働記録が変わっているため戻しません（' + recDiff + '）';
    var curKishu = readSheetSnap(ss.getSheetByName(KISHU_SHEET));
    if (curKishu.lastRow !== expected.kishu.lastRow) {
      return '切り替え後に機種一覧の行数が変わっているため戻しません';
    }
    var kDiff = firstDiffMatrix(expected.kishu.values, curKishu.values, '機種一覧') ||
      firstDiffMatrix(expected.kishu.formulas, curKishu.formulas, '機種一覧の数式');
    if (kDiff) return '切り替え後に機種一覧が変わっているため戻しません（' + kDiff + '）';
    var curAuto = filterAutoProps(propsAll);
    var expAuto = filterAutoProps(plan.expectedAutoProps);
    var keys = {};
    Object.keys(curAuto).forEach(function (k) { keys[k] = true; });
    Object.keys(expAuto).forEach(function (k) { keys[k] = true; });
    var propKeys = Object.keys(keys);
    for (var i = 0; i < propKeys.length; i++) {
      var k = propKeys[i];
      if (!has(curAuto, k) || !has(expAuto, k) || curAuto[k] !== expAuto[k]) {
        return '切り替え後に確定情報が変わっているため戻しません';
      }
    }
    return null;
  }

  // 控えのスナップショットから切り替え計画を作り直す。
  function buildPlanFromBackup(ss, mapInfo, propsObj, bRec, bKishu) {
    var recSnap = readSheetSnap(bRec);
    var kishuSnap = readSheetSnap(bKishu);
    var plan = {
      lookup: mapInfo.lookup, warnings: [], problems: [], targets: [],
      recChanges: [], kishuARenames: [], deleteRows: [],
      keptKishuRows: [], renameByOrigRow: {}, rehashGroups: [],
      newPropValues: {}, rateChangedGroups: [], recSnap: recSnap, kishuSnap: kishuSnap,
      _propsObj: propsObj
    };
    collectSheetChanges(plan, mapInfo, [], plan.problems);
    if (plan.problems.length) return plan;
    buildExpectedNames(plan);
    analyzeGroups(plan, mapInfo, propsObj, plan.problems);
    return plan;
  }

  function buildExpectedPostSwitch(bRec, plan) {
    var recValues = mapValuesWithLookup(plan.recSnap.values, plan.lookup);
    var recFormulas = plan.recSnap.formulas.map(function (r) { return r.slice(); });
    plan.recChanges.forEach(function (ch) {
      if (recFormulas[ch.row - 1]) recFormulas[ch.row - 1][2] = '';
    });
    var rec = { lastRow: plan.recSnap.lastRow, lastCol: plan.recSnap.lastCol,
      values: recValues, formulas: recFormulas };
    var kishu = buildExpectedKishuFull(bRec, plan);
    return { rec: rec, kishu: kishu };
  }

  function mapValuesWithLookup(values, lookup) {
    return values.map(function (row, idx) {
      var out = row.slice();
      if (idx >= 1 && typeof out[2] === 'string' && has(lookup, out[2])) {
        out[2] = lookup[out[2]];
      }
      return out;
    });
  }

  function buildExpectedKishuFull(bRec, plan) {
    var width = Math.max(plan.kishuSnap.lastCol, 32);
    var rows = [];
    var kept = plan.keptKishuRows;
    for (var idx = 0; idx < kept.length; idx++) {
      var origRow = kept[idx];
      var baseRow = plan.kishuSnap.values[origRow - 1] || [];
      var baseForm = plan.kishuSnap.formulas[origRow - 1] || [];
      var row = [];
      var form = [];
      for (var c = 0; c < width; c++) {
        row.push(c < baseRow.length ? baseRow[c] : '');
        form.push(c < baseForm.length ? baseForm[c] : '');
      }
      if (origRow >= 2 && has(plan.renameByOrigRow, origRow)) {
        row[0] = plan.renameByOrigRow[origRow];
        form[0] = '';
      }
      rows.push(row);
      plan._kishuForms = plan._kishuForms || [];
      plan._kishuForms.push(form);
    }
    var speedRows = computeExpectedSpeedRows(bRec, plan);
    var header = rows[0] || [];
    for (var s = 0; s < SPEED_HEADERS.length; s++) {
      header[SPEED_COL - 1 + s] = SPEED_HEADERS[s];
      plan._kishuForms[0][SPEED_COL - 1 + s] = '';
    }
    for (var r = 1; r < rows.length; r++) {
      var speed = speedRows(r, rows[r][0]);
      for (var k = 0; k < 4; k++) {
        rows[r][SPEED_COL - 1 + k] = speed[k];
        plan._kishuForms[r][SPEED_COL - 1 + k] = '';
      }
    }
    return { lastRow: rows.length, lastCol: width, values: rows, formulas: plan._kishuForms };
  }

  function computeExpectedSpeedRows(bRec, plan) {
    var stats = {};
    var last = plan.recSnap.lastRow;
    if (last >= 2) {
      var disp = bRec.getRange(2, 7, last - 1, 1).getDisplayValues();
      for (var i = 1; i < last; i++) {
        var row = plan.recSnap.values[i] || [];
        var name = row[2];
        if (typeof name === 'string' && has(plan.lookup, name)) name = plan.lookup[name];
        name = String(name === null || name === undefined ? '' : name).trim();
        var hours = speedHours(disp[i - 1] && disp[i - 1][0]);
        var rot = Number(row[10]);
        if (!name || !(hours > 0) || !(rot > 0)) continue;
        var st = stats[name] || (stats[name] = { rot: 0, hours: 0, count: 0 });
        st.rot += rot;
        st.hours += hours;
        st.count++;
      }
      Object.keys(stats).forEach(function (n) {
        stats[n].speed = stats[n].rot / stats[n].hours;
      });
    }
    return function (rowIndex, name) {
      var st = stats[String(name === null || name === undefined ? '' : name).trim()];
      if (!st) return ['', '', '', ''];
      return [Math.round(st.speed * 10) / 10, Math.round(st.rot),
        Math.round(st.hours * 100) / 100, st.count];
    };
  }

  function speedHours(text) {
    var m = /^(\d+):(\d{1,2})$/.exec(String(text || '').trim());
    if (!m) return null;
    var h = Number(m[1]) + Number(m[2]) / 60;
    return h > 0 ? h : null;
  }

  // ---------- resolve / hasOldName ----------
  function runtimeInfo() {
    var rawMap;
    try { rawMap = KISHU_RENAME_MAP; } catch (e) { rawMap = undefined; }
    if (cachedInfo && cachedInfo.mapRef === rawMap) return cachedInfo;
    var doneRaw = PropertiesService.getScriptProperties().getProperty(DONE_KEY);
    var mapInfo = validateMap();
    cachedInfo = {
      mapRef: rawMap,
      done: !!doneRaw,
      lookup: mapInfo.problems.length ? {} : mapInfo.lookup
    };
    return cachedInfo;
  }

  function resolveName(name) {
    var info = runtimeInfo();
    if (!info.done) return name;
    if (typeof name !== 'string') return name;
    return has(info.lookup, name) ? info.lookup[name] : name;
  }

  function hasOldName(names) {
    var info = runtimeInfo();
    if (!info.done) return false;
    if (typeof names === 'string') return has(info.lookup, names);
    if (!Array.isArray(names)) return false;
    return names.some(function (n) {
      return typeof n === 'string' && has(info.lookup, n);
    });
  }

  return {
    preview: preview,
    apply: apply,
    restore: restore,
    resolve: resolveName,
    hasOldName: hasOldName
  };
})();

function previewKishuRename() { return KishuRename.preview(); }
function applyKishuRename() { return KishuRename.apply(); }
function restoreKishuRename() { return KishuRename.restore(); }
