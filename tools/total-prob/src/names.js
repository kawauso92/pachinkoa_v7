// 公開サイトの機種名・メーカー名を、アプリで見せる書き方にそろえる
(function (root, api) { if (typeof module === 'object' && module.exports) module.exports = api; else root.NAMES = api; })(typeof self !== 'undefined' ? self : this, (() => {
  // ブランド名→普段の登録で使う親メーカー名。ここに無いものは「その他」
  const MAKERS = { SANKYO: 'SANKYO', ビスティ: 'SANKYO', JB: 'SANKYO', 三洋物産: 'SANYO', SanThree: 'SANYO', 'D-light': 'DAIICHI', 七匠: 'DAIICHI', 大一商会: 'DAIICHI',
    'サンセイR&D': 'SanseiR&D', '京楽産業.': '京楽', 'オッケー.': '京楽', 大都技研: '大都技研', 平和: '平和', アムテックス: '平和', サミー: 'サミー', タイヨーエレック: 'サミー', 銀座: 'サミー',
    藤商事: '藤商事', オレンジ: '藤商事', JFJ: '藤商事', ニューギン: 'ニューギン', EXCITE: 'ニューギン' };
  const maker = name => MAKERS[String(name || '').trim()] || 'その他';
  // 半角の句読点・中黒、波線、空白、ver.の大文字小文字だけをそろえる。言葉は足さない・削らない
  const machine = name => String(name || '').replace(/｡/g, '。').replace(/､/g, '、').replace(/･/g, '・').replace(/〜/g, '～').replace(/[\s　]+/g, ' ')
    .replace(/^(PA|eA|e|P) (?=\S)/, '$1').replace(/(?<!SIL)ver(?:\.(?!\d)|(?=$|[\s～]))/gi, 'ver.').trim();
  return { MAKERS, maker, machine };
})());
