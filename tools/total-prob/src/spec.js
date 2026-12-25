// 公開APIの記事HTMLから、機種のまとめ情報を読み取る
// Nodeでは module.exports、Google Apps Script ではグローバル SPEC だけを公開する
(function (root) {
  'use strict';

  // HTML5の名前付き文字参照のうち、日本語記事でよく使われるもの
  const ENTITIES = {
    // 基本記号・空白
    amp: '&', AMP: '&', lt: '<', LT: '<', gt: '>', GT: '>', quot: '"', QUOT: '"', apos: "'",
    nbsp: '\u00A0', ensp: '\u2002', emsp: '\u2003', thinsp: '\u2009',
    zwnj: '\u200C', zwj: '\u200D', lrm: '\u200E', rlm: '\u200F',
    copy: '\u00A9', COPY: '\u00A9', reg: '\u00AE', REG: '\u00AE', trade: '\u2122',
    para: '\u00B6', sect: '\u00A7', deg: '\u00B0', plusmn: '\u00B1',
    times: '\u00D7', divide: '\u00F7', micro: '\u00B5', middot: '\u00B7',
    bull: '\u2022', hellip: '\u2026', ndash: '\u2013', mdash: '\u2014', horbar: '\u2015',
    lsquo: '\u2018', rsquo: '\u2019', ldquo: '\u201C', rdquo: '\u201D',
    laquo: '\u00AB', raquo: '\u00BB', lsaquo: '\u2039', rsaquo: '\u203A',
    sbquo: '\u201A', bdquo: '\u201E', dagger: '\u2020', Dagger: '\u2021',
    permil: '\u2030', prime: '\u2032', Prime: '\u2033', oline: '\u203E', frasl: '\u2044',
    euro: '\u20AC', cent: '\u00A2', pound: '\u00A3', curren: '\u00A4', yen: '\u00A5',
    brvbar: '\u00A6', uml: '\u00A8', ordf: '\u00AA', ordm: '\u00BA', not: '\u00AC',
    shy: '\u00AD', macr: '\u00AF', acute: '\u00B4', cedil: '\u00B8',
    sup1: '\u00B9', sup2: '\u00B2', sup3: '\u00B3',
    frac14: '\u00BC', frac12: '\u00BD', frac34: '\u00BE', iquest: '\u00BF', iexcl: '\u00A1',
    // ラテン文字と記号
    Agrave: '\u00C0', Aacute: '\u00C1', Acirc: '\u00C2', Atilde: '\u00C3',
    Auml: '\u00C4', Aring: '\u00C5', AElig: '\u00C6', Ccedil: '\u00C7',
    Egrave: '\u00C8', Eacute: '\u00C9', Ecirc: '\u00CA', Euml: '\u00CB',
    Igrave: '\u00CC', Iacute: '\u00CD', Icirc: '\u00CE', Iuml: '\u00CF',
    ETH: '\u00D0', Ntilde: '\u00D1', Ograve: '\u00D2', Oacute: '\u00D3',
    Ocirc: '\u00D4', Otilde: '\u00D5', Ouml: '\u00D6', Oslash: '\u00D8',
    Ugrave: '\u00D9', Uacute: '\u00DA', Ucirc: '\u00DB', Uuml: '\u00DC',
    Yacute: '\u00DD', THORN: '\u00DE', szlig: '\u00DF',
    agrave: '\u00E0', aacute: '\u00E1', acirc: '\u00E2', atilde: '\u00E3',
    auml: '\u00E4', aring: '\u00E5', aelig: '\u00E6', ccedil: '\u00E7',
    egrave: '\u00E8', eacute: '\u00E9', ecirc: '\u00EA', euml: '\u00EB',
    igrave: '\u00EC', iacute: '\u00ED', icirc: '\u00EE', iuml: '\u00EF',
    eth: '\u00F0', ntilde: '\u00F1', ograve: '\u00F2', oacute: '\u00F3',
    ocirc: '\u00F4', otilde: '\u00F5', ouml: '\u00F6', oslash: '\u00F8',
    ugrave: '\u00F9', uacute: '\u00FA', ucirc: '\u00FB', uuml: '\u00FC',
    yacute: '\u00FD', thorn: '\u00FE', yuml: '\u00FF',
    OElig: '\u0152', oelig: '\u0153', Scaron: '\u0160', scaron: '\u0161',
    Yuml: '\u0178', fnof: '\u0192', circ: '\u02C6', tilde: '\u02DC',
    // ギリシャ文字
    Alpha: '\u0391', Beta: '\u0392', Gamma: '\u0393', Delta: '\u0394',
    Epsilon: '\u0395', Zeta: '\u0396', Eta: '\u0397', Theta: '\u0398',
    Iota: '\u0399', Kappa: '\u039A', Lambda: '\u039B', Mu: '\u039C',
    Nu: '\u039D', Xi: '\u039E', Omicron: '\u039F', Pi: '\u03A0',
    Rho: '\u03A1', Sigma: '\u03A3', Tau: '\u03A4', Upsilon: '\u03A5',
    Phi: '\u03A6', Chi: '\u03A7', Psi: '\u03A8', Omega: '\u03A9',
    alpha: '\u03B1', beta: '\u03B2', gamma: '\u03B3', delta: '\u03B4',
    epsilon: '\u03B5', zeta: '\u03B6', eta: '\u03B7', theta: '\u03B8',
    iota: '\u03B9', kappa: '\u03BA', lambda: '\u03BB', mu: '\u03BC',
    nu: '\u03BD', xi: '\u03BE', omicron: '\u03BF', pi: '\u03C0',
    rho: '\u03C1', sigmaf: '\u03C2', sigma: '\u03C3', tau: '\u03C4',
    upsilon: '\u03C5', phi: '\u03C6', chi: '\u03C7', psi: '\u03C8',
    omega: '\u03C9', thetasym: '\u03D1', upsih: '\u03D2', piv: '\u03D6',
    // 矢印・数学記号・その他
    larr: '\u2190', uarr: '\u2191', rarr: '\u2192', darr: '\u2193', harr: '\u2194',
    crarr: '\u21B5', lArr: '\u21D0', uArr: '\u21D1', rArr: '\u21D2',
    dArr: '\u21D3', hArr: '\u21D4',
    forall: '\u2200', part: '\u2202', exist: '\u2203', empty: '\u2205', nabla: '\u2207',
    isin: '\u2208', notin: '\u2209', ni: '\u220B', prod: '\u220F', sum: '\u2211',
    minus: '\u2212', lowast: '\u2217', radic: '\u221A', prop: '\u221D', infin: '\u221E',
    ang: '\u2220', and: '\u2227', or: '\u2228', cap: '\u2229', cup: '\u222A',
    int: '\u222B', there4: '\u2234', sim: '\u223C', cong: '\u2245', asymp: '\u2248',
    ne: '\u2260', equiv: '\u2261', le: '\u2264', ge: '\u2265', sub: '\u2282',
    sup: '\u2283', nsub: '\u2284', sube: '\u2286', supe: '\u2287',
    oplus: '\u2295', otimes: '\u2297', perp: '\u22A5', sdot: '\u22C5',
    lceil: '\u2308', rceil: '\u2309', lfloor: '\u230A', rfloor: '\u230B',
    lang: '\u2329', rang: '\u232A', loz: '\u25CA', spades: '\u2660',
    clubs: '\u2663', hearts: '\u2665', diams: '\u2666',
    check: '\u2713', cross: '\u2717', star: '\u2606', starf: '\u2605',
    phone: '\u260E', female: '\u2640', male: '\u2642'
  };
  const LEGACY_NAMES = (
    'AElig AMP Aacute Acirc Agrave Aring Atilde Auml COPY Ccedil ETH Eacute Ecirc ' +
    'Egrave Euml GT Iacute Icirc Igrave Iuml LT Ntilde Oacute Ocirc Ograve Oslash ' +
    'Otilde Ouml QUOT REG THORN Uacute Ucirc Ugrave Uuml Yacute aacute acirc acute ' +
    'aelig agrave amp aring atilde auml brvbar ccedil cedil cent copy curren deg ' +
    'divide eacute ecirc egrave eth euml frac12 frac14 frac34 gt iacute icirc iexcl ' +
    'igrave iquest iuml laquo lt macr micro middot nbsp not ntilde oacute ocirc ograve ' +
    'ordf ordm oslash otilde ouml para plusmn pound quot raquo reg sect shy sup1 sup2 ' +
    'sup3 szlig thorn times uacute ucirc ugrave uml uuml yacute yen yuml'
  ).split(' ');
  const NAMED = Object.create(null);
  for (const name of Object.keys(ENTITIES)) {
    NAMED[name + ';'] = ENTITIES[name];
  }
  for (const name of LEGACY_NAMES) {
    NAMED[name] = ENTITIES[name];
  }

  // 数値文字参照のHTML5互換マップ
  const INVALID_CHARREFS = {
    0x00: '\uFFFD', 0x0D: '\r',
    0x80: '\u20AC', 0x81: '\u0081', 0x82: '\u201A', 0x83: '\u0192',
    0x84: '\u201E', 0x85: '\u2026', 0x86: '\u2020', 0x87: '\u2021',
    0x88: '\u02C6', 0x89: '\u2030', 0x8A: '\u0160', 0x8B: '\u2039',
    0x8C: '\u0152', 0x8D: '\u008D', 0x8E: '\u017D', 0x8F: '\u008F',
    0x90: '\u0090', 0x91: '\u2018', 0x92: '\u2019', 0x93: '\u201C',
    0x94: '\u201D', 0x95: '\u2022', 0x96: '\u2013', 0x97: '\u2014',
    0x98: '\u02DC', 0x99: '\u2122', 0x9A: '\u0161', 0x9B: '\u203A',
    0x9C: '\u0153', 0x9D: '\u009D', 0x9E: '\u017E', 0x9F: '\u0178'
  };

  const PY_SPACE_CLASS = '[\\t\\n\\v\\f\\r \\x1c-\\x1f\\x85\\xa0\\u1680\\u2000-\\u200a\\u2028\\u2029\\u202f\\u205f\\u3000]';
  const PY_SPACE_RE = new RegExp(PY_SPACE_CLASS);

  function hasOwn(obj, key) {
    return Object.prototype.hasOwnProperty.call(obj, key);
  }

  // 全角数字を半角に直す（Python の float/int は全角数字も読める）
  function toAsciiDigits(s) {
    return s.replace(/[\uFF10-\uFF19]/g, function (ch) {
      return String.fromCharCode(ch.charCodeAt(0) - 0xFEE0);
    });
  }

  // Python の str.strip() と同じ空白を前後から取り除く
  function pyStrip(s) {
    let a = 0;
    let b = s.length;
    while (a < b && PY_SPACE_RE.test(s[a])) a++;
    while (b > a && PY_SPACE_RE.test(s[b - 1])) b--;
    return s.slice(a, b);
  }

  // Python の str.strip(chars) と同じく、指定した文字だけを前後から取り除く
  function stripChars(s, chars) {
    let a = 0;
    let b = s.length;
    while (a < b && chars.indexOf(s[a]) !== -1) a++;
    while (b > a && chars.indexOf(s[b - 1]) !== -1) b--;
    return s.slice(a, b);
  }

  // 数値文字参照をUnicodeの文字に戻す
  function decodeNumericCharref(body) {
    const text = body.slice(body[1] === 'x' || body[1] === 'X' ? 2 : 1).replace(/;$/, '');
    const num = parseInt(text, body[1] === 'x' || body[1] === 'X' ? 16 : 10);
    if (!Number.isFinite(num)) return '\uFFFD';
    if (hasOwn(INVALID_CHARREFS, num)) return INVALID_CHARREFS[num];
    if (num > 0x10FFFF || (num >= 0xD800 && num <= 0xDFFF)) return '\uFFFD';
    if (num !== 0 && (num <= 0x08 || num === 0x0B || (num >= 0x0E && num <= 0x1F) ||
        (num >= 0x7F && num <= 0x9F) || (num >= 0xFDD0 && num <= 0xFDEF) ||
        (num & 0xFFFF) === 0xFFFE || (num & 0xFFFF) === 0xFFFF)) return '';
    return String.fromCodePoint(num);
  }

  // 名前付き文字参照をHTML5と同じように（旧来の名前は短縮形も）戻す
  function decodeNamedCharref(body) {
    if (hasOwn(NAMED, body)) return NAMED[body];
    for (let x = body.length - 1; x >= 2; x--) {
      const prefix = body.slice(0, x);
      if (hasOwn(NAMED, prefix)) return NAMED[prefix] + body.slice(x);
    }
    return '&' + body;
  }

  // Python の html.unescape 相当
  function htmlUnescape(s) {
    const re = /&(#[0-9]+;?|#[xX][0-9a-fA-F]+;?|[^\t\n\f <&#;]{1,32};?)/g;
    return s.replace(re, function (whole, body) {
      if (body[0] === '#') return decodeNumericCharref(body);
      return decodeNamedCharref(body);
    });
  }

  // タグを除去し、文字参照を戻し、前後の空白を落とす
  function clean(x) {
    const noBr = x.replace(/<br[^>]*>/g, '\n');
    const noTag = noBr.replace(/<[^>]+>/g, '');
    return pyStrip(htmlUnescape(noTag));
  }

  // figure 内の表を [キャプション, 行配列] の一覧として取り出す
  function tables(s) {
    if (typeof s !== 'string') throw new Error('記事本文が文字列ではありません');
    const out = [];
    const figRe = /<figure class="wp-block-table[^"]*">([\s\S]*?)<\/figure>/g;
    let m;
    while ((m = figRe.exec(s)) !== null) {
      const body = m[1];
      const cm = /<figcaption[^>]*>([\s\S]*?)<\/figcaption>/.exec(body);
      const cap = cm ? clean(cm[1]) : '';
      const rows = [];
      const span = new Map();
      const trParts = body.split(/<tr[^>]*>/).slice(1);
      for (const r of trParts) {
        const cells = [];
        const cellRe = /<t[dh]([^>]*)>([\s\S]*?)<\/t[dh]>/g;
        let cmatch;
        while ((cmatch = cellRe.exec(r)) !== null) {
          const rm = /rowspan="([\d\uFF10-\uFF19]+)"/.exec(cmatch[1]);
          const n = rm ? parseInt(toAsciiDigits(rm[1]), 10) : 1;
          cells.push([n, clean(cmatch[2])]);
        }
        const row = [];
        let ci = 0;
        let col = 0;
        while (ci < cells.length || span.has(col)) {
          if (span.has(col)) {
            const entry = span.get(col);
            row.push(entry[1]);
            entry[0] -= 1;
            if (entry[0] === 0) span.delete(col);
          } else {
            const cell = cells[ci];
            ci++;
            row.push(cell[1]);
            if (cell[0] > 1) span.set(col, [cell[0] - 1, cell[1]]);
          }
          col++;
        }
        if (row.length > 0) rows.push(row);
      }
      out.push([cap, rows]);
    }
    if (out.length === 0) throw new Error('記事本文に表が見つかりません');
    return out;
  }

  // 文字列から最初の数値（カンマ区切り可）を取り出す
  function num(t) {
    const s = t || '';
    const m = s.match(/[\d\uFF10-\uFF19,]+(?:\.[\d\uFF10-\uFF19]+)?/);
    if (!m) return null;
    const v = Number(toAsciiDigits(m[0]).replace(/,/g, ''));
    if (!Number.isFinite(v)) return null;
    return v;
  }

  // 「1/xxx」の形から分母の数値を取り出す
  function den(t) {
    const m = (t || '').match(/1\/([\d\uFF10-\uFF19.,]+)/);
    if (!m) return null;
    const v = Number(toAsciiDigits(m[1]).replace(/,/g, ''));
    return Number.isFinite(v) ? v : null;
  }

  // まとめ用の表から機種名・算出条件・トータル確率などを読み取る
  function summary(s) {
    const tm = /<title>([\s\S]*?)<\/title>/.exec(s);
    if (!tm) throw new Error('記事本文にタイトルが見つかりません');
    const T = tables(s);
    const r = {};
    const titleText = clean(tm[1]).replace(/^【[^\n]*?】/, '');
    r.name = pyStrip(titleText.split('|')[0]);
    r.conds = [];
    for (const table of T) {
      const cap = table[0];
      const rows = table[1];
      if (cap.indexOf('各算出条件時平均値') === 0) {
        for (const x of rows.slice(1)) {
          if (x.length < 8) throw new Error('平均値の表の列数が足りません');
          r.conds.push({
            cond: x.slice(0, 2).join(' '),
            ts: num(x[2]), heiren: num(x[5]), avgR: num(x[6]), balls: num(x[7])
          });
        }
      }
      if (cap.indexOf('各算出条件時トータル確率') === 0) {
        if (rows.slice(1).some(function (x) { return x.length < 4; })) {
          throw new Error('トータル確率の表の列数が足りません');
        }
        r.t1R = rows.slice(1).map(function (x) { return den(x[2]); });
        r.oneR = rows.slice(1).map(function (x) { return num(x[3]); });
      }
      if (cap.indexOf('各算出条件時ボーダー') === 0) {
        if (rows.slice(1).some(function (x) { return x.length < 3; })) {
          throw new Error('ボーダーの表の列数が足りません');
        }
        r.border = rows.slice(1).map(function (x) { return num(x[2]); });
      }
    }
    const featureRe = new RegExp('【機種特徴】(?:<[^>]+>|' + PY_SPACE_CLASS + ')*([^<]*)');
    const fm = featureRe.exec(s);
    r.feature = fm ? fm[1] : '';
    return r;
  }

  // 記事に含まれる spec-detail/数字 のリンク先IDを返す（最頻・同数なら先頭）
  function detailId(specPost) {
    if (!specPost || !specPost.content || typeof specPost.content.rendered !== 'string') {
      throw new Error('スペック記事の本文が見つかりません');
    }
    const content = specPost.content.rendered;
    const counts = new Map();
    const re = /spec-detail\/([\d\uFF10-\uFF19]+)/g;
    let m;
    while ((m = re.exec(content)) !== null) {
      const id = m[1];
      counts.set(id, (counts.get(id) || 0) + 1);
    }
    let best = null;
    let bestCount = 0;
    for (const entry of counts) {
      if (entry[1] > bestCount) {
        best = entry[0];
        bestCount = entry[1];
      }
    }
    return best;
  }

  // 本文中の【機種備考】から、箇条書きに近い行を取り出す
  function extractNotes(raw) {
    const withBreaks = raw.replace(/<br[^>]*>|<\/p>|<\/li>/g, '\n');
    const text = htmlUnescape(withBreaks.replace(/<[^>]+>/g, ''));
    const m = /【機種備考】([\s\S]*?)(?:【|$)/.exec(text);
    if (!m) return [];
    const out = [];
    for (const line of m[1].split('\n')) {
      const trimmed = stripChars(line, ' ･・');
      if (trimmed) out.push(trimmed);
    }
    return out;
  }

  // 本文のrendered文字列を取り出す
  function renderedContent(post, label) {
    if (!post || !post.content || typeof post.content.rendered !== 'string') {
      throw new Error(label + 'の本文が見つかりません');
    }
    return post.content.rendered;
  }

  // 表から基本情報（キャプションなしの表の1列目→2列目）を作る
  function basicInfo(T) {
    const basic = Object.create(null);
    for (const table of T) {
      if (table[0] !== '') continue;
      for (const row of table[1]) {
        if (row.length > 1) basic[row[0]] = row[1];
      }
    }
    return basic;
  }

  // スペック記事と詳細記事から、機種1件分のデータを組み立てる
  function readMachine(specPost, detailPost) {
    if (!specPost || !detailPost) throw new Error('記事データが渡されていません');
    if (specPost.id === undefined || specPost.id === null) throw new Error('スペック記事にIDがありません');
    if (typeof specPost.date !== 'string') throw new Error('スペック記事に日付がありません');
    const specContent = renderedContent(specPost, 'スペック記事');
    const detailContent = renderedContent(detailPost, '詳細記事');
    if (!specPost.title || typeof specPost.title.rendered !== 'string') {
      throw new Error('スペック記事にタイトルがありません');
    }
    const title = htmlUnescape(specPost.title.rendered);
    const sum = summary('<title>' + title + '</title>' + specContent);
    const T = tables(detailContent);
    if (T.length === 0) throw new Error('詳細記事に表が見つかりません');
    const basic = basicInfo(T);
    const getBasic = function (key) { return key in basic ? basic[key] : ''; };
    let type = '';
    if (title.indexOf('【') !== -1) {
      const m = /【([^\n]*?)】/.exec(title);
      if (!m) throw new Error('機種名の【】が閉じていません');
      type = m[1];
    }
    const merged = detailId(specPost);
    const detail = merged !== null ? merged : String(detailPost.id);
    const note = [];
    const seen = new Set();
    for (const raw of [specContent, detailContent]) {
      for (const line of extractNotes(raw)) {
        if (!seen.has(line)) {
          seen.add(line);
          note.push(line);
        }
      }
    }
    return {
      id: String(specPost.id),
      detail: detail,
      title: title,
      date: specPost.date.slice(0, 10),
      sum: sum,
      tables: T,
      intro: getBasic('導入予定日'),
      maker: getBasic('メーカー'),
      type: type,
      units: getBasic('販売予定台数'),
      note: note
    };
  }

  const api = { readMachine: readMachine, detailId: detailId };
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  } else {
    root.SPEC = api;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this);
