// GASに足す1ファイルを作る。登録名の対応表が入るので、出力は公開リポジトリに置かない。
// 使い方：node build-kishu.cjs 対応表.json 出力.gs   （対応表＝[{id,to,from:[…]}]）
const fs = require('node:fs'), path = require('node:path');
const [mapFile, out] = process.argv.slice(2);
if (!mapFile || !out) throw Error('使い方：node build-kishu.cjs 対応表.json 出力.gs');
const read = name => fs.readFileSync(path.join(__dirname, name), 'utf8').replaceAll('\r\n', '\n').trimEnd();
const map = JSON.parse(fs.readFileSync(mapFile, 'utf8'));
if (!Array.isArray(map) || !map.length) throw Error('対応表が空です');
const parts = [
  '// 機種の自動追加と、機種名の切り替え。今あるコードの下に、新しいファイルとして足す。',
  `var KISHU_RENAME_MAP = ${JSON.stringify(map, null, 1)};`,
  ...['../src/hyou.js', '../src/spec.js', '../src/names.js', 'KishuCandidates.gs', 'KishuRename.gs', 'KishuHooks.gs'].map(read),
];
const source = parts.join('\n\n') + '\n';
new Function(source); // 書き方の間違いを先に見つける
fs.writeFileSync(out, source);
console.log('作成', path.basename(out), Math.round(source.length / 1024) + 'KB', '対応表', map.length + '件');
