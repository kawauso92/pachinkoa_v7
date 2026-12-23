// 既存端末の設定引き継ぎ、背景と透け具合の保存、スキン別の表示切り替え
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const vm = require('node:vm')
const read = file => fs.readFileSync(path.join(__dirname, '..', file), 'utf8')
const html = read('index.html')
const code = read('v8.js').split(' const showSettings=')[0] + '})()'
const key = 'appa-v8-display'
let saved = JSON.stringify({skin:1, photo:2, density:'65'})
function start(){
  const els = {}
  const dataset = {}
  const document = {
    body:{dataset, style:{setProperty(){}}},
    querySelector:s=>els[s]??={},
    querySelectorAll(s){
      const id=s.split(' ')[0].slice(1)
      const line=html.split('\n').find(l=>l.includes('id="'+id+'"'))
      return els[s]=Array.from(line.matchAll(/<button\b/g),()=>({setAttribute(k,v){this[k]=v}}))
    }
  }
  const window={selectMeter(skin){assert.equal(skin,dataset.skin)}}
  const localStorage={
    getItem(k){assert.equal(k,key);return saved},
    setItem(k,v){assert.equal(k,key);saved=v}
  }
  vm.runInNewContext(code,{document,window,localStorage})
  return {els,dataset,choose:(id,i)=>els['#'+id+' button'][i].onclick()}
}
const first=start()
assert.equal(first.dataset.skin,'rail')
assert.equal(first.dataset.ffWall,'stream')
assert.equal(first.els['#v-opacity input'].value,'65')
first.choose('v-skins',2)
assert.equal(first.els['#eva-walls'].hidden,false)
first.choose('eva-walls',1)
first.choose('v-skins',3)
assert.equal(first.els['#eva-walls'].hidden,true)
first.choose('oki-walls',2)
first.choose('oki-glass',2)
const next=start()
assert.deepEqual(next.dataset,{deck:'1',skin:'oki',ffWall:'stream',wall:'resort',evaWall:'unit',glass:2})
next.choose('v-skins',0)
assert.equal(next.els['#v-photos'].hidden,false)
assert.equal(next.els['#oki-walls'].hidden,true)
// 宵桜とサイバーは番号の末尾に足し、専用の背景選びは出さない
for(const [i,name] of [[4,'yoi'],[5,'neon']]){
  next.choose('v-skins',i)
  const again=start()
  assert.equal(again.dataset.skin,name)
  assert.equal(again.dataset.glass,2)
  for(const id of ['#v-photos','#eva-walls','#oki-walls'])assert.equal(again.els[id].hidden,true)
}
saved='{"skin":999,"photo":-1}'
assert.equal(start().dataset.skin,'mako')
saved='invalid'
assert.equal(start().dataset.glass,1)
