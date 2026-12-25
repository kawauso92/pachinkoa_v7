// 今あるGASのコードを書き換えずに、機種の自動追加と名前の切り替えをつなぐ。
// GASはファイルを上から順に読むので、このファイルは必ず今のコードより下（後から追加した位置）に置く。
var KishuHooks = (function () {
  var MARK = '__kishuHook';
  var OLD_NAME_MESSAGE = '機種名が新しくなっています。画面を更新してから、もう一度保存してください';

  function mark(fn) { fn[MARK] = true; return fn; }

  // 古い画面から届いた記録は、機種名だけ正式名に直して今までの処理へ渡す
  function wrapSubmit(original) {
    return mark(function (data) {
      if (data && typeof data.kishu === 'string') data.kishu = KishuRename.resolve(data.kishu);
      return original.apply(this, arguments);
    });
  }

  // 古い画面が、切り替え前の名前で機種一覧を丸ごと書き戻すのを止める
  function wrapSaveMaster(original) {
    return mark(function (data) {
      if (data && data.key === 'kishus' && Array.isArray(data.data)) {
        var names = data.data.map(function (k) { return k && k.name; });
        if (KishuRename.hasOldName(names)) throw new Error(OLD_NAME_MESSAGE);
      }
      return original.apply(this, arguments);
    });
  }

  // 合言葉の確認は、これらを呼ぶ doGet・doPost が先に済ませている
  function wrapGet(original) {
    return mark(function (e) {
      var action = e && e.parameter && e.parameter.action;
      try {
        if (action === 'listKishuCandidates') return res(KishuCandidates.list());
        if (action === 'knownKishu') {
          var registered = KISHU_RENAME_MAP.map(function (m) { return String(m.id); });
          return res({ success: true, known: KishuCandidates.known(), registered: registered });
        }
      } catch (error) { return res({ success: false, error: error.message }); }
      return original.apply(this, arguments);
    });
  }

  // PCが集めた記事を受け取る。doPost がロックを取ってから呼ぶ
  function wrapPost(original) {
    return mark(function (e) {
      var data = JSON.parse(e && e.postData ? e.postData.contents : '{}');
      if (data.action !== 'receiveKishu') return original.apply(this, arguments);
      try { return res(KishuCandidates.receive(data.items)); }
      catch (error) { return res({ success: false, error: error.message }); }
    });
  }

  // つなぐ相手が4つともあり、あとから上書きされていないか
  function isReady() {
    return [typeof submitRecord === 'function' && submitRecord,
      typeof saveMasterData === 'function' && saveMasterData,
      typeof doPostLegacy === 'function' && doPostLegacy,
      typeof doGetLegacy === 'function' && doGetLegacy].every(function (fn) { return fn && fn[MARK] === true; });
  }

  return { wrapSubmit: wrapSubmit, wrapSaveMaster: wrapSaveMaster, wrapGet: wrapGet, wrapPost: wrapPost, isReady: isReady };
})();

// 置く順番を間違えたときは何もしない（今までの動きのまま。名前の切り替えは isReady を見て止まる）
if (typeof submitRecord === 'function' && typeof saveMasterData === 'function' &&
    typeof doGetLegacy === 'function' && typeof doPostLegacy === 'function') {
  submitRecord = KishuHooks.wrapSubmit(submitRecord);
  saveMasterData = KishuHooks.wrapSaveMaster(saveMasterData);
  doGetLegacy = KishuHooks.wrapGet(doGetLegacy);
  doPostLegacy = KishuHooks.wrapPost(doPostLegacy);
}
