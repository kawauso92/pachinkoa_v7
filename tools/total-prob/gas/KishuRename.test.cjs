// KishuRename.gs を偽のGAS環境で試験する。Code.gs の本物の関数を読み込んで使う。
'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const crypto = require('crypto');

// 使い方：node KishuRename.test.cjs 今のGASの全文.gs（合言葉を入れていない写し。App Bの gas/next/Code.next.paste-ready.gs）
const CODE_GS = fs.readFileSync(process.argv[2] || path.join(__dirname, '../../../../pachinkob_v2/gas/next/Code.next.paste-ready.gs'), 'utf8');
const KISHU_GS = fs.readFileSync(path.join(__dirname, 'KishuRename.gs'), 'utf8');

function has(obj, key) {
  return Object.prototype.hasOwnProperty.call(obj || {}, key);
}

function isDateLike(v) {
  return v && Object.prototype.toString.call(v) === '[object Date]';
}

function makeBlankRow(cols) {
  const row = [];
  for (let i = 0; i < cols; i++) row.push('');
  return row;
}

function makeGrid(rows, cols) {
  const grid = [];
  for (let r = 0; r < rows; r++) grid.push(makeBlankRow(cols));
  return grid;
}

function evalFormula(formula) {
  const m = /^=\s*(-?\d+(?:\.\d+)?)\s*([+\-*/])\s*(-?\d+(?:\.\d+)?)\s*$/.exec(String(formula));
  if (!m) return 0;
  const a = Number(m[1]);
  const b = Number(m[3]);
  if (m[2] === '+') return a + b;
  if (m[2] === '-') return a - b;
  if (m[2] === '*') return a * b;
  return b === 0 ? 0 : a / b;
}

function pad2(n) {
  return String(n).padStart(2, '0');
}

function formatDateInZone(date, tz, pattern) {
  const ms = isDateLike(date) ? date.getTime() : new Date(date).getTime();
  const offset = tz === 'Asia/Tokyo' ? 9 * 3600000 : 0;
  const d = new Date(ms + offset);
  const parts = {
    yyyy: d.getUTCFullYear(),
    MM: pad2(d.getUTCMonth() + 1),
    dd: pad2(d.getUTCDate()),
    HH: pad2(d.getUTCHours()),
    mm: pad2(d.getUTCMinutes()),
    ss: pad2(d.getUTCSeconds())
  };
  return String(pattern).replace(/yyyy|MM|dd|HH|mm|ss/g, (k) => String(parts[k]));
}

class FakeRange {
  constructor(sheet, row, col, numRows, numCols) {
    this.sheet = sheet;
    this.env = sheet.env;
    this.row = row;
    this.col = col;
    this.numRows = numRows;
    this.numCols = numCols;
    this._validate();
  }

  _validate() {
    if (this.row < 1 || this.col < 1 || this.numRows < 1 || this.numCols < 1) {
      throw new Error('範囲の指定が不正です');
    }
    this.sheet._checkBounds(this.row, this.col, this.numRows, this.numCols);
  }

  getValues() {
    this.env.readRangeCalls++;
    const out = [];
    for (let r = 0; r < this.numRows; r++) {
      const row = [];
      for (let c = 0; c < this.numCols; c++) {
        row.push(this.env.cloneValue(this.sheet._getVal(this.row - 1 + r, this.col - 1 + c)));
      }
      out.push(row);
    }
    return out;
  }

  setNumberFormat(format) {
    this.setNumberFormats(Array.from({ length: this.numRows }, () => new Array(this.numCols).fill(format)));
    return this;
  }

  clearContent() {
    this.setValues(Array.from({ length: this.numRows }, () => new Array(this.numCols).fill('')));
    return this;
  }

  getValue() {
    return this.getValues()[0][0];
  }

  getFormulas() {
    this.env.readRangeCalls++;
    const out = [];
    for (let r = 0; r < this.numRows; r++) {
      const row = [];
      for (let c = 0; c < this.numCols; c++) {
        row.push(this.sheet._getForm(this.row - 1 + r, this.col - 1 + c));
      }
      out.push(row);
    }
    return out;
  }

  getDisplayValues() {
    this.env.readRangeCalls++;
    const out = [];
    for (let r = 0; r < this.numRows; r++) {
      const row = [];
      for (let c = 0; c < this.numCols; c++) {
        const rr = this.row - 1 + r;
        const cc = this.col - 1 + c;
        row.push(this.sheet._display(this.sheet._getVal(rr, cc), this.sheet._getFmt(rr, cc)));
      }
      out.push(row);
    }
    return out;
  }

  getNumberFormats() {
    this.env.readRangeCalls++;
    const out = [];
    for (let r = 0; r < this.numRows; r++) {
      const row = [];
      for (let c = 0; c < this.numCols; c++) {
        row.push(this.sheet._getFmt(this.row - 1 + r, this.col - 1 + c));
      }
      out.push(row);
    }
    return out;
  }

  setValues(values) {
    this._checkMatrix(values);
    this.env._mutate('setValues', this.sheet.name,
      { row: this.row, col: this.col, numRows: this.numRows, numCols: this.numCols });
    for (let r = 0; r < this.numRows; r++) {
      for (let c = 0; c < this.numCols; c++) {
        const rr = this.row - 1 + r;
        const cc = this.col - 1 + c;
        this.sheet._setVal(rr, cc, this.env.coerce(this.env.cloneValue(values[r][c]), this.sheet._getFmt(rr, cc)));
        this.sheet._setForm(rr, cc, '');
      }
    }
  }

  setValue(value) {
    this.setValues([[value]]);
  }

  setFormulas(formulas) {
    this._checkMatrix(formulas);
    this.env._mutate('setFormulas', this.sheet.name,
      { row: this.row, col: this.col, numRows: this.numRows, numCols: this.numCols });
    for (let r = 0; r < this.numRows; r++) {
      for (let c = 0; c < this.numCols; c++) {
        const rr = this.row - 1 + r;
        const cc = this.col - 1 + c;
        const f = String(formulas[r][c] || '');
        this.sheet._setForm(rr, cc, f);
        this.sheet._setVal(rr, cc, f ? evalFormula(f) : '');
      }
    }
  }

  setFormula(formula) {
    this.setFormulas([[formula]]);
  }

  setNumberFormats(formats) {
    this._checkMatrix(formats);
    this.env._mutate('setNumberFormats', this.sheet.name,
      { row: this.row, col: this.col, numRows: this.numRows, numCols: this.numCols });
    for (let r = 0; r < this.numRows; r++) {
      for (let c = 0; c < this.numCols; c++) {
        this.sheet._setFmt(this.row - 1 + r, this.col - 1 + c, String(formats[r][c] || 'General'));
      }
    }
  }

  // 範囲ごとのコピー。値・数式・書式を解釈し直さずに写す
  copyTo(dest) {
    if (dest.numRows !== this.numRows || dest.numCols !== this.numCols) throw new Error('コピー先の大きさが違います');
    this.env._mutate('range.copyTo', dest.sheet.name, { row: dest.row, col: dest.col, numRows: dest.numRows, numCols: dest.numCols });
    for (let r = 0; r < this.numRows; r++) {
      for (let c = 0; c < this.numCols; c++) {
        const from = [this.row - 1 + r, this.col - 1 + c], to = [dest.row - 1 + r, dest.col - 1 + c];
        dest.sheet._setVal(...to, this.env.cloneValue(this.sheet._getVal(...from)));
        dest.sheet._setForm(...to, this.sheet._getForm(...from));
        dest.sheet._setFmt(...to, this.sheet._getFmt(...from));
      }
    }
  }

  _checkMatrix(matrix) {
    if (!Array.isArray(matrix) || matrix.length !== this.numRows) {
      throw new Error('行数が範囲と一致しません');
    }
    matrix.forEach((row) => {
      if (!Array.isArray(row) || row.length !== this.numCols) {
        throw new Error('列数が範囲と一致しません');
      }
    });
  }
}

class FakeSheet {
  constructor(ss, name, maxRows, maxCols) {
    this.ss = ss;
    this.env = ss.env;
    this.name = name;
    this.maxRows = maxRows;
    this.maxCols = maxCols;
    this.vals = makeGrid(maxRows, maxCols);
    this.forms = makeGrid(maxRows, maxCols);
    this.fmts = makeGrid(maxRows, maxCols).map((row) => row.map(() => 'General'));
  }

  getName() { return this.name; }

  setName(name) {
    this.env._mutate('setName', this.name, { newName: name });
    const dup = this.ss.sheets.some((s) => s !== this && s.name === name);
    if (dup) throw new Error('シート名が重複しています: ' + name);
    this.name = name;
  }

  getParent() { return this.ss; }
  getMaxRows() { return this.maxRows; }
  appendRow(values) {
    const row = this.getLastRow() + 1;
    if (row > this.maxRows) this.insertRowsAfter(this.maxRows, 1);
    this.getRange(row, 1, 1, values.length).setValues([values]);
  }
  deleteRow(row) { this.deleteRows(row, 1); }
  getDataRange() { return this.getRange(1, 1, Math.max(1, this.getLastRow()), Math.max(1, this.getLastColumn())); }
  getMaxColumns() { return this.maxCols; }

  _getVal(r, c) { return has(this.vals[r] || {}, c) ? this.vals[r][c] : ''; }
  _setVal(r, c, v) { if (this.vals[r]) this.vals[r][c] = v; }
  _getForm(r, c) { return this.forms[r] ? this.forms[r][c] : ''; }
  _setForm(r, c, v) { if (this.forms[r]) this.forms[r][c] = v; }
  _getFmt(r, c) { return this.fmts[r] ? this.fmts[r][c] : 'General'; }
  _setFmt(r, c, v) { if (this.fmts[r]) this.fmts[r][c] = v; }

  _checkBounds(row, col, numRows, numCols) {
    if (row + numRows - 1 > this.maxRows || col + numCols - 1 > this.maxCols) {
      throw new Error('シートの最大行・列を超えています: ' + this.name);
    }
  }

  getRange(row, col, numRows, numCols) {
    if (numRows === undefined) numRows = 1;
    if (numCols === undefined) numCols = 1;
    return new FakeRange(this, row, col, numRows, numCols);
  }

  getLastRow() {
    for (let r = this.maxRows - 1; r >= 0; r--) {
      if (!this._rowBlank(this.vals[r])) return r + 1;
    }
    return 0;
  }

  getLastColumn() {
    for (let c = this.maxCols - 1; c >= 0; c--) {
      for (let r = 0; r < this.maxRows; r++) {
        if (this.vals[r][c] !== '' && this.vals[r][c] !== null && this.vals[r][c] !== undefined) return c + 1;
      }
    }
    return 0;
  }

  _rowBlank(row) {
    if (!row) return true;
    return row.every((v) => v === '' || v === null || v === undefined);
  }

  _display(value, format) {
    if (value === '' || value === null || value === undefined) return '';
    if (typeof value === 'number' && String(format).indexOf('[h]:mm') >= 0) {
      const mins = Math.round(value * 1440);
      return Math.floor(mins / 60) + ':' + pad2(mins % 60);
    }
    if (isDateLike(value) && String(format).indexOf('yyyy') >= 0) {
      return formatDateInZone(value, 'Asia/Tokyo', 'yyyy-MM-dd');
    }
    if (typeof value === 'number' && String(format).indexOf('%') >= 0) {
      return (value * 100).toFixed(1) + '%';
    }
    if (typeof value === 'number' && String(format).indexOf('0.00') >= 0) {
      return value.toFixed(2);
    }
    return String(value);
  }

  copyTo(destSs) {
    this.env._mutate('copyTo', this.name, {});
    const newName = this.name + ' のコピー ' + (this.env.sheets.length + 1);
    const copy = new FakeSheet(destSs, newName, this.maxRows, this.maxCols);
    copy.vals = this.env.cloneMatrix(this.vals);
    copy.forms = this.env.cloneMatrix(this.forms);
    copy.fmts = this.env.cloneMatrix(this.fmts);
    destSs.sheets.push(copy);
    return copy;
  }

  deleteRows(start, howMany) {
    this.env._mutate('deleteRows', this.name, { row: start, numRows: howMany });
    this.vals.splice(start - 1, howMany);
    this.forms.splice(start - 1, howMany);
    this.fmts.splice(start - 1, howMany);
    this.maxRows -= howMany;
  }

  deleteColumns(start, howMany) {
    this.env._mutate('deleteColumns', this.name, { col: start, numCols: howMany });
    for (let r = 0; r < this.maxRows; r++) {
      this.vals[r].splice(start - 1, howMany);
      this.forms[r].splice(start - 1, howMany);
      this.fmts[r].splice(start - 1, howMany);
    }
    this.maxCols -= howMany;
  }

  insertRowsAfter(afterRow, howMany) {
    this.env._mutate('insertRowsAfter', this.name, { row: afterRow, numRows: howMany });
    const blankV = makeGrid(howMany, this.maxCols);
    const blankF = makeGrid(howMany, this.maxCols);
    const blankFmt = makeGrid(howMany, this.maxCols).map((r) => r.map(() => 'General'));
    this.vals.splice(afterRow, 0, ...blankV);
    this.forms.splice(afterRow, 0, ...blankF);
    this.fmts.splice(afterRow, 0, ...blankFmt);
    this.maxRows += howMany;
  }

  insertColumnsAfter(afterCol, howMany) {
    this.env._mutate('insertColumnsAfter', this.name, { col: afterCol, numCols: howMany });
    for (let r = 0; r < this.maxRows; r++) {
      this._insertBlankCols(this.vals[r], afterCol, howMany, '');
      this._insertBlankCols(this.forms[r], afterCol, howMany, '');
      this._insertBlankCols(this.fmts[r], afterCol, howMany, 'General');
    }
    this.maxCols += howMany;
  }

  _insertBlankCols(row, afterCol, howMany, blank) {
    const blanks = [];
    for (let i = 0; i < howMany; i++) blanks.push(blank);
    row.splice(afterCol, 0, ...blanks);
  }
}

class FakeSpreadsheet {
  constructor(env) {
    this.env = env;
    this.sheets = [];
  }

  getSheetByName(name) {
    return this.sheets.find((s) => s.name === name) || null;
  }

  insertSheet(name) {
    this.env._mutate('insertSheet', name, {});
    if (this.getSheetByName(name)) throw new Error('シート名が重複しています: ' + name);
    const sheet = new FakeSheet(this, name, this.env.defaultRows, this.env.defaultCols);
    this.sheets.push(sheet);
    return sheet;
  }

  deleteSheet(sheet) {
    this.env._mutate('deleteSheet', sheet.name, {});
    const idx = this.sheets.indexOf(sheet);
    if (idx < 0) throw new Error('シートが見つかりません');
    this.sheets.splice(idx, 1);
  }

  getSheets() { return this.sheets.slice(); }
  getId() { return 'YOUR_SPREADSHEET_ID'; }
}

function pad2Local(n) { return String(n).padStart(2, '0'); }

function makeUtilities() {
  return {
    DigestAlgorithm: { SHA_256: 'SHA_256' },
    computeDigest(alg, value) {
      return crypto.createHash('sha256').update(String(value), 'utf8').digest();
    },
    base64EncodeWebSafe(data) {
      const buf = Buffer.isBuffer(data) ? data : Buffer.from(data.map((b) => b & 255));
      return buf.toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
    },
    formatDate(date, tz, pattern) {
      return formatDateInZone(date, tz, pattern);
    }
  };
}

function attachMutation(env) {
  env._mutate = function (kind, sheetName, extra) {
    if (env.seeding) return;
    if (env.hardCrash) throw new Error('hard crash');
    env.writeCount++;
    env.writes.push(Object.assign({ kind, sheet: sheetName, n: env.writeCount }, extra || {}));
    if (env.failAt && env.writeCount === env.failAt) {
      throw new Error('injected failure at write ' + env.writeCount);
    }
    if (env.hardAt && env.writeCount >= env.hardAt) {
      env.hardCrash = true;
      throw new Error('hard crash at write ' + env.writeCount);
    }
  };
  env.cloneValue = function (v) {
    if (isDateLike(v)) return env.vmDate ? new env.vmDate(v.getTime()) : new Date(v.getTime());
    return v;
  };
  env.coerce = function (v, format) {
    if (typeof v !== 'string' || format === '@') return v;
    if (/^-?\d+(\.\d+)?$/.test(v)) return Number(v);
    if (/^\d{1,2}:\d{2}$/.test(v)) return new env.vmDate(Date.UTC(1899, 11, 30) + timeSerial(v) * 864e5);
    if (/^\d{4}-\d{2}-\d{2}$/.test(v)) return env.makeDate(v);
    return v;
  };
  env.cloneMatrix = function (m) {
    return m.map((row) => row.map((v) => env.cloneValue(v)));
  };
  env.resetCounters = function () {
    env.writeCount = 0;
    env.writes = [];
    env.readRangeCalls = 0;
    env.propReads = 0;
    env.failAt = 0;
    env.hardAt = 0;
    env.hardCrash = false;
  };
}

function attachSheetHelpers(env) {
  env.createSheet = function (name, maxRows, maxCols) {
    const sh = new FakeSheet(env.spreadsheet, name, maxRows || 100, maxCols || 32);
    env.spreadsheet.sheets.push(sh);
    return sh;
  };
  env.getSheet = function (name) { return env.spreadsheet.getSheetByName(name); };
  env.seedValues = function (sheet, row, col, rows) {
    rows.forEach((vals, ri) => {
      vals.forEach((v, ci) => {
        sheet._setVal(row - 1 + ri, col - 1 + ci, env.cloneValue(v));
        sheet._setForm(row - 1 + ri, col - 1 + ci, '');
      });
    });
  };
  env.seedFormula = function (sheet, row, col, formula, format) {
    sheet._setForm(row - 1, col - 1, formula);
    sheet._setVal(row - 1, col - 1, evalFormula(formula));
    if (format) sheet._setFmt(row - 1, col - 1, format);
  };
  env.seedFormat = function (sheet, row, col, numRows, numCols, format) {
    for (let r = 0; r < numRows; r++) {
      for (let c = 0; c < numCols; c++) sheet._setFmt(row - 1 + r, col - 1 + c, format);
    }
  };
}

function attachDateHelpers(env) {
  env.makeDate = function (ymd) {
    const [y, m, d] = ymd.split('-').map(Number);
    return new env.vmDate(Date.UTC(y, m - 1, d, 1, 0, 0));
  };
  env.makeDateFromMs = function (ms) { return new env.vmDate(ms); };
  env.snapshot = function (name) {
    const sh = env.getSheet(name);
    return { vals: env.cloneMatrix(sh.vals), forms: env.cloneMatrix(sh.forms), fmts: env.cloneMatrix(sh.fmts) };
  };
  env.propsSnapshot = function () { return Object.assign({}, env.props); };
  env.setMap = function (map) { env.sandbox.KISHU_RENAME_MAP = map; };
}

function makePropsService(env) {
  return {
    getProperty(k) { env.propReads++; return has(env.props, k) ? env.props[k] : null; },
    getProperties() { env.propReads++; return Object.assign({}, env.props); },
    setProperty(k, v) { env._mutate('prop.set', null, { key: k }); env.props[k] = String(v); },
    setProperties(obj) {
      env._mutate('prop.setMany', null, { keys: Object.keys(obj) });
      Object.keys(obj).forEach((k) => { env.props[k] = String(obj[k]); });
    },
    deleteProperty(k) {
      if (!has(env.props, k)) return;
      env._mutate('prop.delete', null, { key: k });
      delete env.props[k];
    }
  };
}

function makeSandbox(env, propsService, lock) {
  return {
    SpreadsheetApp: {
      openById() { return env.spreadsheet; },
      getActiveSpreadsheet() { return env.spreadsheet; },
      flush() {}
    },
    PropertiesService: { getScriptProperties() { return propsService; } },
    LockService: { getScriptLock() { return lock; } },
    Utilities: makeUtilities(),
    ContentService: {
      MimeType: { JSON: 'JSON', JAVASCRIPT: 'JAVASCRIPT' },
      createTextOutput(text) {
        return { text, _mime: '', setMimeType(m) { this._mime = m; return this; }, getContent() { return this.text; } };
      }
    },
    Logger: { log(msg) { env.logs.push(String(msg)); } },
    console: {
      log(msg) { env.logs.push(String(msg)); },
      warn(msg) { env.logs.push(String(msg)); },
      error(msg) { env.logs.push(String(msg)); }
    }
  };
}

function createEnv(files) {
  const env = {
    sheets: [], props: {}, writeCount: 0, writes: [], readRangeCalls: 0,
    propReads: 0, failAt: 0, hardAt: 0, hardCrash: false, seeding: false,
    logs: [], defaultRows: 100, defaultCols: 32
  };
  env.spreadsheet = new FakeSpreadsheet(env);
  attachMutation(env);
  attachSheetHelpers(env);
  const propsService = makePropsService(env);
  const lock = { waitLock(ms) { env.lockWait = ms; }, tryLock() { return true; }, releaseLock() {} };
  const sandbox = makeSandbox(env, propsService, lock);
  const ctx = vm.createContext(sandbox);
  env.ctx = ctx;
  env.sandbox = sandbox;
  env.vmDate = vm.runInContext('Date', ctx);
  attachDateHelpers(env);
  (files || [CODE_GS, KISHU_GS]).forEach((source) => vm.runInContext(source, ctx));
  vm.runInContext('globalThis.__AutoHoshu = AutoHoshu;', ctx);
  env.AutoHoshu = sandbox.__AutoHoshu;
  env.api = sandbox;
  return env;
}

// 偽シートの初期データを作る補助。
function timeSerial(text) {
  const [h, m] = text.split(':').map(Number);
  return ((h || 0) * 60 + (m || 0)) / 1440;
}

function makeRecord(env, opt) {
  const row = new Array(26).fill('');
  const jikan = opt.jikan || '1:30';
  row[0] = env.makeDate(opt.date || '2026-12-20');
  row[1] = opt.shop || '店A';
  row[2] = opt.kishu;
  row[3] = '1';
  row[4] = opt.uchi || '田中';
  row[6] = timeSerial(jikan);
  row[7] = opt.kitai === undefined ? 1800 : opt.kitai;
  row[8] = opt.shigoto === undefined ? 5000 : opt.shigoto;
  row[9] = 100;
  row[10] = opt.soKaiten === undefined ? 2000 : opt.soKaiten;
  row[14] = opt.sagitama === undefined ? 15000 : opt.sagitama;
  row[15] = opt.hoshu === undefined ? 0 : opt.hoshu;
  row[21] = 1;
  row[22] = opt.genkin === undefined ? 1000 : opt.genkin;
  row[23] = 0;
  return row;
}

function makeKishuRow(name, jikan) {
  const row = new Array(32).fill('');
  row[0] = name;
  row[1] = 100;
  row[4] = 500;
  row[21] = 100;
  row[22] = 5000;
  row[23] = 2000;
  row[24] = jikan;
  row[25] = 10;
  row[26] = 5;
  row[27] = 'メーカー';
  return row;
}

function setupSheets(env, config) {
  const recSheet = env.createSheet('稼働記録', Math.max(50, config.records.length + 10), 26);
  const kishuSheet = env.createSheet('機種一覧', Math.max(20, config.kishus.length + 10), 32);
  env.createSheet('店マスタ', 20, 3);
  env.createSheet('打ち手マスタ', 20, 2);
  env.seedValues(env.getSheet('店マスタ'), 1, 1, [['店名', '交換率', '換金手数料(%)'], ['店A', 4, 2]]);
  env.seedValues(env.getSheet('打ち手マスタ'), 1, 1, [['名前', '種別'], ['田中', '社員']]);
  const recHeader = new Array(26).fill('');
  recHeader[0] = '日付'; recHeader[2] = '機種名'; recHeader[4] = '打ち手';
  recHeader[6] = '時間'; recHeader[10] = '回転'; recHeader[14] = '差玉'; recHeader[15] = '報酬';
  env.seedValues(recSheet, 1, 1, [recHeader]);
  const kishuHeader = new Array(32).fill('');
  kishuHeader[0] = '機種名'; kishuHeader[24] = '時間効率';
  env.seedValues(kishuSheet, 1, 1, [kishuHeader]);
  env.seedValues(recSheet, 2, 1, config.records);
  env.seedValues(kishuSheet, 2, 1, config.kishus);
  for (let r = 2; r <= config.records.length + 1; r++) {
    env.seedFormat(recSheet, r, 1, 1, 1, 'yyyy-mm-dd');
    env.seedFormat(recSheet, r, 7, 1, 1, '[h]:mm');
    env.seedFormula(recSheet, r, 10, '=1+2', '0.00');
  }
  for (let r = 2; r <= config.kishus.length + 1; r++) {
    env.seedFormula(kishuSheet, r, 20, '=1+2', '0.00');
  }
  if (config.autoStart) env.props.autoHoshuStartDate_v1 = config.autoStart;
  env.setMap(config.map);
  env.seeding = false;
  env.resetCounters();
}

function assert(cond, msg) {
  if (!cond) throw new Error(msg || 'assertion failed');
}

function equalValue(a, b) {
  if (isDateLike(a) || isDateLike(b)) {
    return isDateLike(a) && isDateLike(b) && a.getTime() === b.getTime();
  }
  if (typeof a === 'number' && typeof b === 'number' && Number.isNaN(a) && Number.isNaN(b)) return true;
  return a === b;
}

function assertGridEqual(actual, expected, label) {
  assert(actual.length === expected.length, label + ': 行数が違います ' + actual.length + ' / ' + expected.length);
  for (let r = 0; r < expected.length; r++) {
    assert(actual[r].length === expected[r].length, label + ': 列数が違います 行' + (r + 1));
    for (let c = 0; c < expected[r].length; c++) {
      if (!equalValue(actual[r][c], expected[r][c])) {
        throw new Error(label + ': ' + (r + 1) + '行' + (c + 1) + '列が違います ' +
          JSON.stringify(actual[r][c]) + ' / ' + JSON.stringify(expected[r][c]));
      }
    }
  }
}

function assertSheetEqual(actualSnap, expectedSnap, label) {
  assertGridEqual(actualSnap.vals, expectedSnap.vals, label + ' 値');
  assertGridEqual(actualSnap.forms, expectedSnap.forms, label + ' 数式');
  assertGridEqual(actualSnap.fmts, expectedSnap.fmts, label + ' 書式');
}

function assertThrows(fn, pattern, msg) {
  let thrown = null;
  try { fn(); } catch (e) { thrown = e; }
  assert(thrown, (msg || '例外が出ませんでした'));
  if (pattern) {
    assert(pattern.test(String(thrown.message)), '例外の内容が違います: ' + thrown.message);
  }
  return thrown;
}

function statusMap(env) {
  const result = env.AutoHoshu.status();
  const map = {};
  result.groups.forEach((g) => { map[g.date + '_' + g.uchi] = g.status; });
  return map;
}

function payTotal(env, date, uchi) {
  return env.api.paymentConfirmedTotal(date, uchi);
}

// ---------- 各試験 ----------
function normalConfig() {
  return {
    map: [
      { id: 'K1', to: '正式名A', from: ['旧名A'] },
      { id: 'K2', to: '正式名B', from: ['旧名B1', '旧名B2'] }
    ],
    kishus: [
      makeKishuRow('旧名A', 1000),
      makeKishuRow('旧名B1', 2000),
      makeKishuRow('旧名B2', 3000),
      makeKishuRow('試し打ち', 500)
    ],
    records: [
      makeRecord(env0(), { date: '2026-12-20', uchi: '田中', kishu: '旧名A', sagitama: 15000 }),
      makeRecord(env0(), { date: '2026-12-20', uchi: '田中', kishu: '旧名B1', sagitama: 18000 }),
      makeRecord(env0(), { date: '2026-12-20', uchi: '佐藤', kishu: '旧名B2', sagitama: 12000 }), // 佐藤行1
      makeRecord(env0(), { date: '2026-12-20', uchi: '佐藤', kishu: '旧名B2', sagitama: 8000 }),
      makeRecord(env0(), { date: '2026-12-20', uchi: '佐藤', kishu: '試し打ち', sagitama: 5000 }),
      makeRecord(env0(), { date: '2026-12-21', uchi: '田中', kishu: '旧名A', sagitama: 16000 })
    ],
    autoStart: '2026-12-17'
  };
}

// makeRecord が env を使うため、env生成前に仮のDateを作れるようにする。
function env0() {
  return { makeDate(ymd) {
    const [y, m, d] = ymd.split('-').map(Number);
    return new Date(Date.UTC(y, m - 1, d, 1, 0, 0));
  } };
}

function createNormalEnv() {
  const env = createEnv();
  const cfg = normalConfig();
  // 日付は vm の Date に直す。
  cfg.records.forEach((row) => {
    if (isDateLike(row[0])) {
      row[0] = env.makeDateFromMs(row[0].getTime());
    }
  });
  setupSheets(env, cfg);
  return env;
}

function prepareConfirmed(env, dates) {
  dates.forEach((date) => {
    const res = env.AutoHoshu.run(date);
    assert(res.success, 'AutoHoshu.run が失敗: ' + JSON.stringify(res.errors));
  });
  env.resetCounters();
}

function checkNormalPreview(env, ctx) {
  env.resetCounters();
  assert(env.api.KishuRename.resolve('旧名A') === '旧名A', '未切替でresolveが変えました');
  assert(env.api.KishuRename.resolve('旧名B2') === '旧名B2', '未切替でresolveが変えました');
  assert(env.api.KishuRename.resolve('旧名A') === '旧名A', '未切替でresolveが変えました');
  assert(env.propReads === 1, 'resolveの読み込みが1回ではありません: ' + env.propReads);
  assert(env.api.KishuRename.hasOldName(['旧名A']) === false, '未切替でhasOldNameがtrue');
  env.resetCounters();
  const prev = env.api.previewKishuRename();
  assert(env.writeCount === 0, 'previewが書き込みました: ' + env.writeCount);
  assert(prev.success === true, 'previewが失敗: ' + JSON.stringify(prev.problems));
  assert(prev.targets.length === 2, 'previewの対象数が違います');
  assert(prev.recordCount === 5, 'previewの記録件数が違います: ' + prev.recordCount);
  assert(prev.mergeRows.indexOf(3) >= 0, 'まとめる行に3がありません: ' + JSON.stringify(prev.mergeRows));
  assert(prev.rehashGroupCount >= 1, '再計算する組がありません');
  assert(prev.rateChangedGroups.length >= 1, '時間効率が変わる組がありません');
  assert(env.logs.some((l) => l.indexOf('正式名A') >= 0), 'previewのログに名前がありません');
}

function checkNormalWrites(env) {
  assert(env.writes.every((w) => !(w.sheet === '稼働記録' && w.kind === 'setValues' &&
    (w.col !== 3 || w.numCols !== 1))), '稼働記録のC列以外に書き込みました');
  const allowed = env.writes.every((w) => {
    if (w.sheet !== '機種一覧' || w.kind !== 'setValues') return true;
    return (w.col === 1 && w.numCols === 1) || (w.col === 29 && w.numCols === 4);
  });
  assert(allowed, '機種一覧のA・AC〜AF以外にsetValuesしました');
}

function checkNormalRecords(env, initialRec) {
  const recAfter = env.snapshot('稼働記録');
  assert(recAfter.vals[1][2] === '正式名A', '旧名Aが変わっていません');
  assert(recAfter.vals[2][2] === '正式名B', '旧名B1が変わっていません');
  assert(recAfter.vals[4][2] === '正式名B', '旧名B2が変わっていません');
  assert(recAfter.vals[5][2] === '試し打ち', '対応表に無い機種が変わりました');
  assert(recAfter.forms[1][9] === '=1+2', '数式が壊れました');
  assert(recAfter.fmts[1][6] === '[h]:mm', '時間書式が壊れました');
  assert(isDateLike(recAfter.vals[1][0]), '日付がDateでなくなりました');
  assert(recAfter.fmts[1][0] === 'yyyy-mm-dd', '日付書式が壊れました');
  for (let r = 0; r < initialRec.vals.length; r++) {
    for (let c = 0; c < initialRec.vals[r].length; c++) {
      if (c === 2) continue;
      assert(equalValue(recAfter.vals[r][c], initialRec.vals[r][c]), 'C列以外の値が変わりました');
    }
  }
  return recAfter;
}

function checkNormalKishu(env) {
  const k = env.snapshot('機種一覧');
  assert(k.vals[1][0] === '正式名A', '機種一覧の正式名Aがありません');
  assert(k.vals[2][0] === '正式名B', '機種一覧の正式名Bがありません');
  assert(k.vals[3][0] === '試し打ち', '試し打ちが消えました');
  assert(k.vals[2][24] === 3000, '記録の多い行が残っていません');
  assert(k.vals[0][28] === '実測時速', 'AC列の見出しがありません');
  assert(k.vals[1][28] !== '', '実測時速が入っていません');
  assert(k.forms[1][19] === '=1+2', '機種一覧の数式が壊れました');
}

function checkNormalApplyResult(env, ctx) {
  assert(JSON.stringify(statusMap(env)) === JSON.stringify(ctx.statusBefore), '組の状態が変わりました');
  assert(payTotal(env, '2026-12-20', '田中') === ctx.payBefore1, '支払確認額が変わりました');
  assert(payTotal(env, '2026-12-20', '佐藤') === ctx.payBefore2, '支払確認額が変わりました');
}

function checkNormalPostSwitch(env, recAfter) {
  env.resetCounters();
  assert(env.api.KishuRename.resolve('旧名A') === '正式名A', 'resolveが正式名にしません');
  assert(env.api.KishuRename.resolve('旧名A') === '正式名A', 'resolveが正式名にしません');
  assert(env.api.KishuRename.hasOldName(['正式名A', '旧名B2']) === true, 'hasOldNameがtrueになりません');
  assert(env.api.KishuRename.hasOldName(['正式名A']) === false, 'hasOldNameがfalseになりません');
  assert(env.propReads === 1, '切り替え後のresolve読み込みが1回ではありません: ' + env.propReads);
  env.resetCounters();
  const second = env.api.applyKishuRename();
  assert(second.status === 'done' && String(second.message).indexOf('済み') >= 0, '2回目が済みになりません');
  assert(env.writeCount === 0, '2回目が書き込みました');
  assertSheetEqual(env.snapshot('稼働記録'), recAfter, '2回目の稼働記録');
}

function checkNormalRestore(env, ctx) {
  const restored = env.api.restoreKishuRename();
  assert(restored.success && restored.restored, 'restoreが失敗: ' + JSON.stringify(restored));
  assertSheetEqual(env.snapshot('稼働記録'), ctx.initialRec, 'restore後の稼働記録');
  assertSheetEqual(env.snapshot('機種一覧'), ctx.initialKishu, 'restore後の機種一覧');
  const pAfter = env.propsSnapshot();
  const conf = (obj) => Object.keys(obj).filter((k) => k.indexOf('autoHoshuConfirmed_v1_') === 0)
    .reduce((o, k) => { o[k] = obj[k]; return o; }, {});
  assert(JSON.stringify(conf(pAfter)) === JSON.stringify(conf(ctx.initialProps)), 'restoreで照合値が戻りません');
  assert(!has(pAfter, 'kishuRename_v1'), 'restore後も済みの印が残っています');
  assert(!has(pAfter, 'kishuRename_v1_working'), 'restore後も作業中の印が残っています');
  assert(env.api.KishuRename.resolve('旧名A') === '旧名A', 'restore後にresolveが旧名を変えます');
  assert(env.api.KishuRename.hasOldName(['旧名A']) === false, 'restore後にhasOldNameがtrueです');
  assert(env.spreadsheet.sheets.some((s) => s.name.indexOf('控え_') === 0), '控えのシートが消えました');
}

function testNormal() {
  const env = createNormalEnv();
  prepareConfirmed(env, ['2026-12-20', '2026-12-21']);
  const ctx = {
    initialRec: env.snapshot('稼働記録'),
    initialKishu: env.snapshot('機種一覧'),
    initialProps: env.propsSnapshot(),
    statusBefore: statusMap(env)
  };
  ctx.payBefore1 = payTotal(env, '2026-12-20', '田中');
  ctx.payBefore2 = payTotal(env, '2026-12-20', '佐藤');
  assert(ctx.payBefore1 > 0 && ctx.payBefore2 > 0, '支払確認額が0です');
  checkNormalPreview(env, ctx);
  env.resetCounters();
  const applied = env.api.applyKishuRename();
  assert(applied.success && applied.status === 'done', 'applyが失敗: ' + JSON.stringify(applied));
  checkNormalWrites(env);
  const recAfter = checkNormalRecords(env, ctx.initialRec);
  checkNormalKishu(env);
  checkNormalApplyResult(env, ctx);
  checkNormalPostSwitch(env, recAfter);
  checkNormalRestore(env, ctx);
}

const TESTS = [];
function addTest(name, fn) { TESTS.push({ name, fn }); }

function smallConfig(env, map) {
  return {
    map: map || [{ id: 'K1', to: '正式名A', from: ['旧名A1', '旧名A2'] }],
    kishus: [makeKishuRow('旧名A1', 1000), makeKishuRow('旧名A2', 2000)],
    records: [
      makeRecord(env, { date: '2026-12-20', uchi: '田中', kishu: '旧名A1', sagitama: 15000 }),
      makeRecord(env, { date: '2026-12-20', uchi: '田中', kishu: '旧名A2', sagitama: 17000 }),
      makeRecord(env, { date: '2026-12-20', uchi: '佐藤', kishu: '旧名A2', sagitama: 16000 })
    ],
    autoStart: '2026-12-17'
  };
}

function testChangedPendingUntouched() {
  const env = createEnv();
  const cfg = {
    map: [{ id: 'K1', to: '正式名A', from: ['旧名A'] }],
    kishus: [makeKishuRow('旧名A', 1000)],
    records: [
      makeRecord(env, { date: '2026-12-20', uchi: '田中', kishu: '旧名A', sagitama: 15000 }),
      makeRecord(env, { date: '2026-12-21', uchi: '田中', kishu: '旧名A', sagitama: 16000 }),
      makeRecord(env, { date: '2026-12-22', uchi: '田中', kishu: '旧名A', sagitama: 17000 })
    ],
    autoStart: '2026-12-17'
  };
  setupSheets(env, cfg);
  prepareConfirmed(env, ['2026-12-20', '2026-12-21']);
  const changedKey = 'autoHoshuConfirmed_v1_2026-12-21_' + encodeURIComponent('田中');
  const savedChanged = JSON.parse(env.props[changedKey]);
  env.getSheet('稼働記録')._setVal(2, 15, savedChanged.hoshu + 111);
  const pendingKey = 'autoHoshuConfirmed_v1_2026-12-22_' + encodeURIComponent('田中');
  assert(!has(env.props, pendingKey), '未確定なのにプロパティがあります');
  const rawChangedBefore = env.props[changedKey];
  const statusBefore = statusMap(env);
  assert(statusBefore['2026-12-20_田中'] === 'confirmed', '確定済みが作れません');
  assert(statusBefore['2026-12-21_田中'] === 'changed', '変更ありが作れません');
  assert(statusBefore['2026-12-22_田中'] === 'pending', '未確定が作れません');
  const payBefore = payTotal(env, '2026-12-20', '田中');
  env.resetCounters();
  const applied = env.api.applyKishuRename();
  assert(applied.success, 'apply失敗: ' + JSON.stringify(applied));
  assert(applied.rehashGroupCount === 1, '作り直す組が1つではありません: ' + applied.rehashGroupCount);
  assert(JSON.stringify(statusMap(env)) === JSON.stringify(statusBefore), '状態が変わりました');
  assert(env.props[changedKey] === rawChangedBefore, '変更ありのプロパティが変わりました');
  assert(!has(env.props, pendingKey), '未確定にプロパティができました');
  assert(payTotal(env, '2026-12-20', '田中') === payBefore, '確定済みの支払確認が通りません');
  assertThrows(() => payTotal(env, '2026-12-21', '田中'), /変更|確定/, '変更ありが支払確認を通りました');
  assertThrows(() => payTotal(env, '2026-12-22', '田中'), /確定/, '未確定が支払確認を通りました');
}

function testMappingErrors() {
  const badMaps = [
    [{ to: '正式名A', from: ['旧名A'] }, { to: '正式名B', from: ['旧名A'] }],
    [{ to: '正式名A', from: ['旧名A'] }, { to: '正式名B', from: ['正式名A'] }],
    [{ to: '', from: ['旧名A'] }],
    [{ to: '正式名A', from: [''] }]
  ];
  badMaps.forEach((badMap, idx) => {
    const env = createEnv();
    const cfg = smallConfig(env, badMap);
    cfg.records = [makeRecord(env, { date: '2026-12-20', uchi: '田中', kishu: '旧名A', sagitama: 15000 })];
    cfg.kishus = [makeKishuRow('旧名A', 1000)];
    setupSheets(env, cfg);
    const recBefore = env.snapshot('稼働記録');
    const kishuBefore = env.snapshot('機種一覧');
    env.resetCounters();
    const preview = env.api.previewKishuRename();
    assert(preview.success === false && preview.problems.length > 0, '不正な対応表' + idx + 'で問題になりません');
    assert(env.writeCount === 0, 'previewが書き込みました');
    assertThrows(() => env.api.applyKishuRename(), /対応表|問題|空|重な|2か所/, '不正な対応表' + idx);
    assert(env.writeCount === 0, '不正な対応表で書き込みました: ' + idx);
    assertSheetEqual(env.snapshot('稼働記録'), recBefore, '不正な対応表' + idx + 'の稼働記録');
    assertSheetEqual(env.snapshot('機種一覧'), kishuBefore, '不正な対応表' + idx + 'の機種一覧');
    assert(env.spreadsheet.sheets.length === 4, '不正な対応表で控えができました');
  });
}

function testMissingAndWhitespace() {
  const env = createEnv();
  const cfg = {
    map: [
      { id: 'K1', to: '正式名A', from: ['正式名A', '旧名A'] },
      { id: 'K2', to: '正式名Z', from: ['無い旧名'] }
    ],
    kishus: [makeKishuRow('旧名A', 1000), makeKishuRow(' 旧名A ', 1200), makeKishuRow('試し打ち', 500)],
    records: [
      makeRecord(env, { date: '2026-12-20', uchi: '田中', kishu: '旧名A', sagitama: 15000 }),
      makeRecord(env, { date: '2026-12-20', uchi: '田中', kishu: ' 旧名A ', sagitama: 15000 }),
      makeRecord(env, { date: '2026-12-20', uchi: '佐藤', kishu: '試し打ち', sagitama: 6000 })
    ],
    autoStart: '2026-12-17'
  };
  setupSheets(env, cfg);
  env.resetCounters();
  const preview = env.api.previewKishuRename();
  assert(preview.success === true, '見つからないだけで止まりました: ' + JSON.stringify(preview.problems));
  assert(preview.warnings.some((w) => w.indexOf('無い旧名') >= 0 && w.indexOf('見つか') >= 0), '見つからない警告がありません');
  assert(preview.warnings.some((w) => w.indexOf('空白') >= 0), '空白の警告がありません');
  const applied = env.api.applyKishuRename();
  assert(applied.success, 'applyが失敗: ' + JSON.stringify(applied));
  assert(applied.warnings.some((w) => w.indexOf('無い旧名') >= 0), 'applyの警告がありません');
  const recAfter = env.snapshot('稼働記録');
  assert(recAfter.vals[1][2] === '正式名A', '旧名Aが変わりません');
  assert(recAfter.vals[2][2] === ' 旧名A ', '空白違いの名前が変わりました');
  assert(recAfter.vals[3][2] === '試し打ち', '試し打ちが変わりました');
  const kishuAfter = env.snapshot('機種一覧');
  assert(kishuAfter.vals[1][0] === '正式名A', '機種一覧の旧名Aが変わりません');
  assert(kishuAfter.vals[2][0] === ' 旧名A ', '機種一覧の空白違いが変わりました');
  assert(kishuAfter.vals[3][0] === '試し打ち', '機種一覧の試し打ちが変わりました');
}

function buildWriteFailureBaseline() {
  const env = createEnv();
  const cfg = smallConfig(env);
  setupSheets(env, cfg);
  prepareConfirmed(env, ['2026-12-20']);
  env.resetCounters();
  const result = env.api.applyKishuRename();
  assert(result.success, '基準applyが失敗: ' + JSON.stringify(result));
  return env;
}

function testFailureAtEveryWrite() {
  const baseline = buildWriteFailureBaseline();
  const totalWrites = baseline.writeCount;
  assert(totalWrites > 5, '書き込み回数が少なすぎます: ' + totalWrites);
  for (let failAt = 1; failAt <= totalWrites; failAt++) {
    const env = createEnv();
    const cfg = smallConfig(env);
    setupSheets(env, cfg);
    prepareConfirmed(env, ['2026-12-20']);
    const recBefore = env.snapshot('稼働記録');
    const kishuBefore = env.snapshot('機種一覧');
    const propsBefore = env.propsSnapshot();
    env.resetCounters();
    env.failAt = failAt;
    assertThrows(() => env.api.applyKishuRename(), null, '書き込み' + failAt + 'で例外が出ません');
    assertSheetEqual(env.snapshot('稼働記録'), recBefore, '失敗' + failAt + 'の稼働記録');
    assertSheetEqual(env.snapshot('機種一覧'), kishuBefore, '失敗' + failAt + 'の機種一覧');
    assert(JSON.stringify(env.propsSnapshot()) === JSON.stringify(propsBefore),
      '失敗' + failAt + 'でプロパティが戻りません: ' + JSON.stringify(env.propsSnapshot()));
  }
}

function findLowestWrite(env, sheet, kind) {
  const hit = env.writes.find((w) => w.sheet === sheet && w.kind === kind);
  assert(hit, '書き込みが見つかりません: ' + sheet + ' ' + kind);
  return hit.n;
}

function testCrashRecovery() {
  const baseline = buildWriteFailureBaseline();
  const baselineRec = baseline.snapshot('稼働記録');
  const baselineKishu = baseline.snapshot('機種一覧');
  const baselinePay = payTotal(baseline, '2026-12-20', '田中');
  const recordWrite = findLowestWrite(baseline, '稼働記録', 'setValues');
  const env = createEnv();
  setupSheets(env, smallConfig(env));
  prepareConfirmed(env, ['2026-12-20']);
  env.resetCounters();
  env.hardAt = recordWrite + 1;
  assertThrows(() => env.api.applyKishuRename(), null, '途中で落ちませんでした');
  assert(env.hardCrash, '硬い落下になっていません');
  assert(has(env.props, 'kishuRename_v1_working'), '作業中の印が残っていません');
  assert(!has(env.props, 'kishuRename_v1'), '済みの印があります');
  env.hardCrash = false;
  env.hardAt = 0;
  env.resetCounters();
  const recovered = env.api.applyKishuRename();
  assert(recovered.success, '再実行が失敗: ' + JSON.stringify(recovered));
  assert(!has(env.props, 'kishuRename_v1_working'), '再実行後も作業中の印があります');
  assert(has(env.props, 'kishuRename_v1'), '再実行後に済みの印がありません');
  assertSheetEqual(env.snapshot('稼働記録'), baselineRec, '再実行後の稼働記録');
  assertSheetEqual(env.snapshot('機種一覧'), baselineKishu, '再実行後の機種一覧');
  assert(payTotal(env, '2026-12-20', '田中') === baselinePay, '再実行後の支払確認額が違います');
}

function testCrashThenRecordAdded() {
  const baseline = buildWriteFailureBaseline();
  const recordWrite = findLowestWrite(baseline, '稼働記録', 'setValues');
  const env = createEnv();
  setupSheets(env, smallConfig(env));
  prepareConfirmed(env, ['2026-12-20']);
  env.resetCounters();
  env.hardAt = recordWrite + 1;
  assertThrows(() => env.api.applyKishuRename(), null, '途中で落ちませんでした');
  const recSheet = env.getSheet('稼働記録');
  const nextRow = recSheet.getLastRow() + 1;
  env.seedValues(recSheet, nextRow, 1, [makeRecord(env, {
    date: '2026-12-20', uchi: '新人', kishu: '旧名A2', sagitama: 10000
  })]);
  env.hardCrash = false;
  env.hardAt = 0;
  env.resetCounters();
  assertThrows(() => env.api.applyKishuRename(), /増/, '記録が増えたのに止まりませんでした');
  assert(recSheet._getVal(nextRow - 1, 2) === '旧名A2', '増えた記録が消えました');
  assert(has(env.props, 'kishuRename_v1_working'), '止まった後も作業中の印が消えました');
}

function testRestoreRejectsChanges() {
  const env = buildWriteFailureBaseline();
  const recSheet = env.getSheet('稼働記録');
  const nextRow = recSheet.getLastRow() + 1;
  env.seedValues(recSheet, nextRow, 1, [makeRecord(env, {
    date: '2026-12-20', uchi: '新人', kishu: '正式名A', sagitama: 10000
  })]);
  env.resetCounters();
  const refused = env.api.restoreKishuRename();
  assert(refused.success === false && refused.restored === false, '増えた記録があるのに戻しました');
  assert(String(refused.reason || refused.error).indexOf('増') >= 0, '拒否の理由がありません: ' + JSON.stringify(refused));
  assert(recSheet._getVal(nextRow - 1, 2) === '正式名A', '拒否したのに記録が消えました');
  assert(has(env.props, 'kishuRename_v1'), '拒否したのに済みの印が消えました');
  assert(env.writeCount === 0, '拒否したのに書き込みました');
}

function testRestoreRejectsEditedRecord() {
  const env = buildWriteFailureBaseline();
  const recSheet = env.getSheet('稼働記録');
  env.seedValues(recSheet, 2, 2, [['別の店']]);
  env.resetCounters();
  const refused = env.api.restoreKishuRename();
  assert(refused.success === false && refused.restored === false, '変わった記録があるのに戻しました');
  assert(String(refused.reason || refused.error).indexOf('変わ') >= 0, '拒否の理由が変わっていません: ' + JSON.stringify(refused));
  assert(recSheet._getVal(1, 1) === '別の店', '拒否したのに記録が戻りました');
}

function test5000Records() {
  const env = createEnv();
  const records = [];
  for (let i = 0; i < 5000; i++) {
    records.push(makeRecord(env, {
      date: '2026-12-20', uchi: '田中', kishu: '旧名A', sagitama: 15000
    }));
  }
  const cfg = {
    map: [{ id: 'K1', to: '正式名A', from: ['旧名A'] }],
    kishus: [makeKishuRow('旧名A', 1000)],
    records,
    autoStart: ''
  };
  setupSheets(env, cfg);
  env.resetCounters();
  const result = env.api.applyKishuRename();
  assert(result.success, '5000件のapplyが失敗: ' + JSON.stringify(result));
  assert(env.writeCount <= 20, '書き込み回数が多すぎます: ' + env.writeCount);
  assert(env.readRangeCalls <= 30, '読み込み回数が多すぎます: ' + env.readRangeCalls);
  const rec = env.getSheet('稼働記録');
  assert(rec._getVal(1, 2) === '正式名A', '1件目が変わりません');
  assert(rec._getVal(5000, 2) === '正式名A', '5000件目が変わりません');
  assert(env.getSheet('機種一覧')._getVal(1, 0) === '正式名A', '機種一覧が変わりません');
}

// テスト一覧と実行。
addTest('正常系（確定維持・支払確認・resolve・2回実行・restore・書き込み列）', testNormal);
addTest('変更あり・未確定は触らない', testChangedPendingUntouched);
addTest('対応表の間違いで止まる', testMappingErrors);
addTest('見つからない・空白違いは知らせて続ける', testMissingAndWhitespace);
addTest('書き込みのどの段階の例外でも元に戻る', testFailureAtEveryWrite);
addTest('途中で落ちた後の再実行', testCrashRecovery);
addTest('途中で落ちた後に記録が増えたら止める', testCrashThenRecordAdded);
addTest('記録が増えた後のrestore拒否', testRestoreRejectsChanges);
addTest('記録が変わった後のrestore拒否', testRestoreRejectsEditedRecord);
addTest('5000件でも読み書き回数が少ない', test5000Records);

module.exports = { CODE_GS, createEnv, setupSheets, makeRecord, makeKishuRow, assert, assertSheetEqual, payTotal, statusMap };

if (require.main === module) {
  let passed = 0;
  const failures = [];
  TESTS.forEach((t) => {
    try {
      t.fn();
      passed++;
      console.log('OK   ' + t.name);
    } catch (err) {
      failures.push({ name: t.name, err });
      console.log('FAIL ' + t.name + ': ' + (err && err.stack ? err.stack : err));
    }
  });
  console.log('\n' + passed + ' / ' + TESTS.length + ' tests passed');
  if (failures.length) process.exit(1);
}
