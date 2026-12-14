import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { Store } from '../dsh-plugin/lib/store.js'
import { analyze, bytes, stage, DAY } from '../dsh-plugin/lib/search.js'
import { plan, LIMITS } from '../dsh-plugin/lib/plan.js'
import { windowFor, replacePrefix, snapshot, lockProjection } from '../dsh-plugin/lib/window.js'
const now=Date.parse('2026-12-14T00:01:00+08:00')
const yearsAgo=now-3650*DAY
function setup(t) {
  const db=new Store()
  t.after(()=>db.close())
  db.bind('s','main')
  let i=0
  const say=(user,when=now,reply='听到了')=>db.record('s','u'+(++i),user,reply,when)
  const ask=(user,when=now,kept)=>plan(db,db.binding('s'),user,when,kept)
  return {db,say,ask}
}

test('records survive reopen, a different space cannot recall them',t=>{
  const dir=mkdtempSync(join(tmpdir(),'companion-store-'))
  t.after(()=>rmSync(dir,{recursive:true,force:true}))
  let db=new Store(dir)
  db.bind('s','小鱼')
  db.setPersona('小鱼','轻松温和')
  db.pin('小鱼','爱喝茶')
  db.record('s','a','我在西安看过大雁塔','我懂',yearsAgo)
  db.close()
  db=new Store(dir)
  t.after(()=>db.close())
  db.bind('other','小猫')
  assert.doesNotMatch(plan(db,db.binding('other'),'还记得西安吗？',now).text,/大雁塔|轻松温和|喝茶/u)
  assert.match(plan(db,db.binding('s'),'还记得西安吗？',now).text,/爱喝茶.*\n.*轻松温和.*\n.*大雁塔/u)
  assert.throws(()=>db.bind('x','../x'))
  assert.throws(()=>db.change('小猫',2,'forget'))
})

test('recent details become excerpts then cold without discarding the raw dialogue',t=>{
  const {db,say,ask}=setup(t)
  const raw='我在西安看过大雁塔，'+('沿着河边走了一段路。'.repeat(12))
  say(raw)
  assert.equal(stage(2*DAY,1),'detail')
  assert.equal(stage(4*DAY,1),'summary')
  assert.equal(stage(8*DAY,1),'cold')
  assert.equal(stage(8*DAY,6),'summary')
  assert.equal(stage(15*DAY,6),'cold')
  assert.ok(ask('我回来了',now+DAY).bytes>ask('我回来了',now+4*DAY).bytes)
  assert.doesNotMatch(ask('我回来了',now+14*DAY).text,/大雁塔/u)
  assert.match(ask('你还记得当年在西安那次吗',now+2000*DAY).text,/大雁塔/u)
  assert.equal(db.get('SELECT user FROM events').user,raw)
})

test('old cue search is independent of the hot window and ignores event age',t=>{
  const {say,ask}=setup(t)
  say('我在西安大雁塔吃过擀面皮。',yearsAgo)
  for (let i=0;i<110;i++) say('今天收集了第'+i+'张车票',now-i)
  assert.equal(ask('你还记得当年在西安那次吗').action,'use')
  assert.match(ask('你还记得当年在西安那次吗').text,/擀面皮/u)
  assert.doesNotMatch(ask('你好呀').text,/擀面皮/u)
  assert.doesNotMatch(ask('还记得吗？').text,/车票|西安/u)
})

test('ambiguous places prompt clarification; a more precise cue narrows the match',t=>{
  const {say,ask}=setup(t)
  say('2014年我在西安大雁塔见到了小北。',yearsAgo)
  say('2019年我在西安老城区买了一件木雕。',now)
  const p=ask('你还记得当年在西安那次吗？')
  assert.equal(p.action,'ask')
  assert.equal(p.ids.recall.length,2)
  assert.match(p.text,/大雁塔/u)
  assert.match(p.text,/老城区/u)
  assert.match(ask('大雁塔那次').text,/小北/u)
  assert.doesNotMatch(ask('还记得2019年西安那次吗？').text,/小北/u)
  assert.doesNotMatch(ask('还记得2026年西安那次吗？').text,/木雕|小北/u)
})

test('typed filters intersect, and exact tags work without a dictionary',t=>{
  const {say,ask}=setup(t)
  say('春天的旅行 #地点:西安 #人物:小安 #物品:相机 #话题:摄影 #类型:旅行 #时间:春季',yearsAgo)
  say('秋天的旅行 #地点:杭州 #人物:小安 #物品:相机',yearsAgo)
  for (const cue of ['#地点:西安 #物品:相机','#人物:小安 #话题:摄影','#类型:旅行','#时间:春季']) {
    const p=ask('还记得 '+cue+' 吗？')
    assert.match(p.text,/春天/u)
    assert.doesNotMatch(p.text,/秋天/u)
  }
})

test('only a user statement contributes heat; same-day repeats cap at three',t=>{
  const {db,say,ask}=setup(t)
  const text='喜欢西安的小吃'
  for (let i=0;i<8;i++) say(text)
  db.record('s','u1',text,'重复事件',now)
  say('还记得西安那次吗？',now,'我喜欢从未去过的南京。')
  const r=db.hot('main',now)[0]
  assert.equal(db.frequency('main',r,now),3)
  assert.equal(db.hot('main',now).length,8)
  assert.doesNotMatch(ask('还记得南京吗？').text,/从未去过/u)
  assert.equal(ask('还记得西安吗？').ids.recall.length,1)
  assert.equal(db.frequency('main',r,now),3)
})

test('persona and tone survive midnight. Recent signals ease, and named preferences stay',t=>{
  const {db,say,ask}=setup(t)
  db.setPersona('main','嘴硬心软')
  db.pin('main','先听我说，别上来讲道理')
  say('今天有点难过',now-2*60_000)
  say('明天要接着画小猫',now-12000)
  const morning=ask('早安')
  assert.match(morning.text,/嘴硬心软/u)
  assert.match(morning.text,/别上来讲道理/u)
  assert.match(morning.text,/down/u)
  assert.match(morning.text,/画小猫/u)
  say('现在好多了',now)
  assert.match(ask('你好').text,/better/u)
  assert.doesNotMatch(ask('你好',now+30*DAY).text,/down|better|画小猫/u)
  assert.match(ask('你好',now+30*DAY).text,/嘴硬心软/u)
  assert.throws(()=>db.pin('main','量'.repeat(150)))
})

test('proactive associations are opt-in, tentative, and rate limited across midnight',t=>{
  const {db,say,ask}=setup(t)
  db.setProactive('s',true)
  say('昨天加班到了半夜，真的好累。',now-DAY)
  db.setProactive('s',false)
  assert.doesNotMatch(ask('我好累').text,/加班|hypothesis/u)
  db.setProactive('s',true)
  const p=ask('我好累',now-120000)
  assert.equal(p.action,'ask')
  assert.match(p.text,/加班.*hypothesis/u)
  assert.doesNotMatch(ask('太累了').text,/加班|hypothesis/u)
  assert.match(ask('还记得上次加班吗？').text,/半夜/u)
  assert.equal(ask('太累了',now+DAY).action,'ask')
  assert.equal(ask('太累了',now+10*DAY).action,'ask')
  assert.doesNotMatch(ask('太累了',now+12*DAY).text,/hypothesis/u)
})

test('sensitive, negated, third-person and conflicting causes stay silent',t=>{
  const {db,say,ask}=setup(t)
  db.setProactive('s',true)
  say('我在医院加班很累')
  say('她加班很累')
  say('我没有加班，很累')
  say('加班这么晚可能会很累')
  assert.equal(ask('我好累').action,'silent')
  say('我加班好累')
  say('我在备考好累')
  assert.equal(ask('好累',now+2*DAY).action,'silent')
  assert.equal(ask('赶路好累',now+3*DAY).action,'silent')
  assert.equal(ask('别提了我很累',now+4*DAY).action,'silent')
  say('别再提了')
  assert.equal(db.binding('s').proactive,0)
})

test('reflections expire separately; corrections and restrictions invalidate their derived state',t=>{
  const {db,say,ask}=setup(t)
  db.setProactive('s',true)
  const a=say('我加班好累',now)
  say('我今晚考试压力很大',now+1)
  assert.equal(db.thoughts('main',now+2).length,1)
  assert.equal(db.thoughts('main',now+8*DAY).length,0)
  assert.doesNotMatch(ask('还记得工作吗？').text,/也许/u)
  db.change('main',a,'only')
  assert.equal(db.thoughts('main',now).length,0)
  assert.doesNotMatch(ask('我好累').text,/加班/u)
  assert.match(ask('还记得加班吗？').text,/加班/u)
  const replacement=db.change('main',a,'correct','那天其实是在赶路')
  assert.doesNotMatch(ask('还记得加班吗？').text,/加班/u)
  assert.match(ask('还记得赶路吗？').text,/赶路/u)
  db.change('main',replacement,'forget')
  assert.doesNotMatch(ask('还记得赶路吗？').text,/赶路/u)
  assert.equal(db.all('PRAGMA foreign_key_check').length,0)
  db.clear('main')
  for (const table of ['terms','thoughts','events','attempts']) assert.equal(db.get('SELECT COUNT(*) n FROM '+table).n,0)
})

test('private text, stale completions and guessed assistant facts do not enter the store',t=>{
  const {db,say,ask}=setup(t)
  assert.equal(say('这条别记，今天在杭州'),undefined)
  assert.equal(say('我的密码是虚构内容'),undefined)
  assert.equal(say('测试',now,'验证码是虚构内容'),undefined)
  db.clear('main')
  assert.equal(db.record('s','stale','已经撤销','模拟',now,0),undefined)
  assert.equal(db.hot('main',now).length,0)
  assert.doesNotMatch(ask('还记得杭州吗？').text,/今天在杭州/u)
})

test('serialized multilingual data stays within each independent budget',t=>{
  const {db,say,ask}=setup(t)
  db.pin('main','喜欢看书')
  for (let i=0;i<55;i++) say('西安的书店'+i+'号：'+('花🌸"\\'.repeat(200)),now-i)
  for (const input of ['西安书店','你还记得西安的书店吗？','早安','我好累']) {
    const p=ask(input)
    assert.ok(bytes(p.text)<=1600)
    for (const [k,v] of Object.entries(p.pieces)) assert.ok(bytes(v)<=LIMITS[k])
    assert.ok(p.ids.facts.length<=4 && p.ids.recent.length<=3 && p.ids.recall.length<=3)
    assert.ok(!p.text.includes('\ufffd'))
  }
})

test('English recall works and a sparse clue cannot access unrelated memories',t=>{
  const {say,ask}=setup(t)
  say('I bought a postcard in Xi’an.',yearsAgo)
  assert.match(ask("Do you remember that time in Xi'an?").text,/postcard/u)
  assert.doesNotMatch(ask('Do you remember?').text,/postcard/u)
  assert.equal(analyze('很累').isCue,false)
  assert.equal(analyze('还记得那次吗').isCue,false)
})

test('bounded history preserves complete pairs and atomically replaces the old memory prefix',()=>{
  const system={role:'system',content:[]}
  const arr=[system,snapshot('old')]
  for (let i=0;i<9;i++) arr.push(snapshot('u'+i,{kind:'user'}),{role:'assistant',content:[{type:'text',text:'ok'}]})
  const nodes=arr.map((_,i)=>i+1)
  let batch
  const session={seq:44,surface:{nodes},deriveMessages:()=>arr,append:x=>{batch=x}}
  const v=windowFor(session,m=>m.id)
  assert.equal(v.count,6)
  assert.equal(v.cut,8)
  assert.ok(v.used<=2000)
  replacePrefix(session,{estimateMessage:()=>4},v,'new',5)
  assert.deepEqual(batch.map(x=>x[0]),['compaction/start','compaction/summary','user/message','compaction/end'])
  assert.deepEqual(batch[1][1].shadowedSeqs,nodes.slice(1,8))
  assert.deepEqual(batch[2][2].surfaceOp,{op:'replace',startSeq:2,endSeq:8})
  assert.equal(batch[2][1].content[0].text,'new')
  assert.equal(arr[1].content[0].text,'old')
  assert.equal(windowFor(session,()=>false).count,0)
  arr.push({role:'tool',content:[]})
  nodes.push(21)
  assert.throws(()=>windowFor(session,()=>true))
  assert.equal(lockProjection.apply(false,{type:'compaction/start'}),true)
  assert.equal(lockProjection.apply(true,{type:'compaction/end'}),false)
})

test('a refused topic cannot reappear from hot details or a stale reflection',t=>{
  const {db,say,ask}=setup(t)
  db.setProactive('s',true)
  say('我周五加班好累。')
  say('别再提加班了。')
  assert.doesNotMatch(ask('早安').text,/加班/u)
  assert.match(ask('还记得加班吗？').text,/周五/u)
  assert.equal(db.thoughts('main',now).length,0)
})

test('visible pair kept when the provider also returned a reasoning block',()=>{
  const messages=[{role:'system'},snapshot('old'),snapshot('我想去西安',{kind:'user'}),
    {role:'assistant',content:[{type:'reasoning',text:'DO_NOT_SEND'},{type:'text',text:'什么时候去？'}]}]
  const view=windowFor({surface:{nodes:[0,1,2,3]},deriveMessages:()=>messages},()=>true)
  assert.doesNotMatch(view.excerpt,/DO_NOT_SEND/u)
  assert.match(view.excerpt,/西安.*什么时候/u)
  assert.equal(view.cut,4)
  assert.ok(view.used<=2000)
})

test('a previous session prefix never revives an old turn after cooling or a correction',t=>{
  const {db,say}=setup(t)
  const id=say('我上次到过西安',now)
  const m={id:'u1',content:[{text:'我上次到过西安'}]}
  assert.ok(db.canKeep(db.binding('s'),m,'听到了',now+DAY))
  assert.ok(!db.canKeep(db.binding('s'),m,'听到了',now+20*DAY))
  db.change('main',id,'correct','我上次到过杭州')
  assert.ok(!db.canKeep(db.binding('s'),m,'听到了',now+DAY))
  db.unbind('s')
  assert.equal(db.protects('s'),true)
  assert.equal(db.protects('unrelated'),false)
})

test('a place alone does not unlock sensitive details, and a wrong location is not a date hit',t=>{
  const {say,ask}=setup(t)
  say('2019年我在西安医院听到一个消息',yearsAgo)
  say('2020年在杭州拍了照片',yearsAgo)
  assert.doesNotMatch(ask('还记得当年西安那次吗？').text,/医院/u)
  assert.doesNotMatch(ask('还记得2020年西安那次吗？').text,/杭州/u)
  assert.match(ask('还记得西安医院那次吗？').text,/消息/u)
})
