// Exercise the installed DSH command registry and DeepSeek serializer, with a synthetic loopback server.
import { spawn, spawnSync } from 'node:child_process'
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { fileURLToPath } from 'node:url'
import { createServer } from 'node:http'
import assert from 'node:assert/strict'

const root = mkdtempSync(join(tmpdir(), 'dsh-test-'))
const home = join(root, 'home')
mkdirSync(home)
const dsh = process.env.DSH_BIN || 'dsh'
const plugin = process.env.DSH_TEST_BUNDLE || fileURLToPath(new URL('../dsh-plugin/', import.meta.url))
const driver = fileURLToPath(new URL('./dsh-driver.mjs', import.meta.url))
const env = {
  PATH:process.env.PATH, HOME:home, TMPDIR:root, DSH_HOME:join(root,'dsh'),
  NO_PROXY:'127.0.0.1,localhost', LANG:'en_US.UTF-8'
}
const install = spawnSync(dsh,['plugin','--profile','headless','add',plugin,'--offline'],{cwd:root,env,timeout:30000,encoding:'utf8'})
assert.equal(install.status,0,install.stderr)
const requests = []
const server = createServer(async (req, res) => {
  let body = ''
  for await (const chunk of req) body += chunk
  const parsed=JSON.parse(body)
  requests.push(parsed)
  const withThinking=JSON.stringify(parsed.messages).includes('TEST-VISIBLE')
  res.writeHead(200, { 'Content-Type': 'text/event-stream' })
  for (const evt of [
    {type:'message_start', message:{role:'assistant', usage:{input_tokens:0}}},
    ...(withThinking ? [
      {type:'content_block_start',index:0,content_block:{type:'thinking',thinking:'FAKE-INTERNAL-BLOCK'}},
      {type:'content_block_stop',index:0}
    ] : []),
    {type:'content_block_start',index:withThinking?1:0,content_block:{type:'text',text:'MOCK-ANSWER-我听着呢。'}},
    {type:'content_block_stop',index:withThinking?1:0},
    {type:'message_delta',delta:{stop_reason:'end_turn'},usage:{output_tokens:0}},
    {type:'message_stop'}
  ]) res.write('event: '+evt.type+'\ndata: '+JSON.stringify(evt)+'\n\n')
  res.end()
})
await new Promise((resolve,reject)=>server.once('error',reject).listen(0,'127.0.0.1',resolve))
const patch = join(root,'test.yml')
writeFileSync(patch, JSON.stringify([
  {id:'llm-deepseek',config:{baseURL:'http://127.0.0.1:'+server.address().port+'/anthropic',thinking:'disabled'}},
  {id:'session-title-llm',disabled:true},
  {insert:[{id:'companion-test-driver',name:driver}]}
]))
async function chat(prompt, lines = [], session, control=false) {
  const before = requests.length
  const args = ['--profile','headless','--patch',patch,...(session ? ['--session-id',session] : []),prompt]
  const child = spawn(dsh,args,{cwd:root,timeout:30000,env:{
    ...env,DSH_TEST_LINES:JSON.stringify(lines),DEEPSEEK_API_KEY:'test-loopback-only',
    DSH_TEST_CONTROL:control?'1':'0'
  }})
  let log = ''
  for (const out of [child.stdout,child.stderr]) out.on('data',data=>{ log += data })
  const code = await new Promise((resolve,reject)=>child.on('error',reject).on('close',resolve))
  if (code !== 0 || !log.includes('MOCK-ANSWER-')) throw Error(log || 'DSH process failed')
  const id = log.match(/Session: (\S+)/)?.[1]
  assert.ok(id,log)
  assert.equal(requests.length, before+1,log)
  return { id, body: requests.at(-1), log }
}
const visible = r=>r.body.messages.flatMap(m=>m.content.map(c=>c.text)).join('\n')
const policy = '当前为纯文字陪伴对话'
const size = value=>Buffer.byteLength(JSON.stringify(value))
function verify(r) {
  assert.equal(r.body.tools?.length || 0,0)
  assert.ok(r.body.system.includes(policy))
  assert.doesNotMatch(r.body.system,/Track every background job|Check the \[exit code|Use the workflow tool/u)
  assert.ok(!('dsh_session_log' in r.body))
  assert.equal(visible(r).match(/state=\{/gu)?.length,1)
}
try {
  const on = ['/companion on','/companion persona 熟悉自然','/companion pin 喜欢清茶']
  const a=await chat('我在西安大雁塔吃过擀面皮。',on)
  verify(a)
  const b=await chat('你还记得当年在西安那次吗？',['/companion status'],a.id)
  verify(b)
  assert.match(b.log,/2 条记录/u)
  assert.equal(visible(b).match(/擀面皮/gu)?.length,1)
  assert.doesNotMatch(visible(b),/ask":\[\]/u)
  const c=await chat('你还记得当年在西安那次吗？',['/companion on'])
  verify(c)
  assert.match(visible(c),/擀面皮/u)
  assert.match(visible(c),/喜欢清茶/u)
  const d=await chat('随便聊聊',[],c.id)
  verify(d)
  assert.doesNotMatch(visible(d),/擀面皮|西安|recall=/u)
  const e=await chat('今晚加班好累',['/companion proactive on'],d.id)
  verify(e)
  const f=await chat('有点累',[],e.id)
  verify(f)
  assert.match(visible(f),/ask.*加班.*hypothesis/u)
  const g=await chat('今天好累',[],f.id)
  verify(g)
  assert.doesNotMatch(visible(g),/加班|hypothesis/u)
  const other=await chat('还记得西安吗？',['/companion on 另一个角色'])
  verify(other)
  assert.doesNotMatch(visible(other),/擀面皮|喜欢清茶/u)
  const h=await chat('还记得西安吗？',['/companion forget 2'],g.id)
  verify(h)
  assert.doesNotMatch(visible(h),/擀面皮/u)
  const off=await chat('普通对话',['/companion off'],h.id)
  assert.doesNotMatch(visible(off),/喜欢清茶|擀面皮|state=\{/u)
  assert.ok(!off.body.system.includes(policy))
  assert.ok(off.body.tools.length>0)
  assert.ok(!('dsh_session_log' in off.body))
  const thinking=await chat('TEST-VISIBLE 今天想喝茶',['/companion on thoughts'])
  const revisit=await chat('继续聊吧',[],thinking.id)
  verify(revisit)
  assert.match(visible(revisit),/previous=.*TEST-VISIBLE.*MOCK-ANSWER/u)
  assert.doesNotMatch(JSON.stringify(revisit.body),/FAKE-INTERNAL-BLOCK/u)
  const free=await chat('普通会话')
  assert.ok('dsh_session_log' in free.body)
  assert.ok(!free.body.system.includes(policy))
  assert.ok(free.body.tools.length>0)
  console.log('DSH offline install, restart, isolation, recall, cooldown, forget and off passed.')
  if (process.argv.includes('--compare')) {
    // Both branches have zero tools, the same working directory, user text and model replies.
    const inputs = Array.from({length:12},(_,i)=>'第'+(i+1)+'天，'+[
      i===0?'我在西安大雁塔边买了一枚红色的邮票。':'我从楼下带了一小束花放在窗边。',
      '傍晚下了一会儿雨，街角开了家面馆。',
      '刚整理了几页旅行时记下的东西。'
    ][i%3]+('我散步时看见路灯亮了，想等天晴再出门。'.repeat(5)))
    inputs[11]='明天接着聊吧。'
    let last
    const costs=[]
    for (const control of [true,false]) {
      let session
      const log=[]
      for (const prompt of inputs) {
        last=await chat(prompt,session || control?[]:['/companion on compare'],session,control)
        session=last.id
        if (!control) verify(last)
        assert.equal(last.body.tools?.length || 0,0)
        const {system,messages,tools}=last.body
        log.push({full:size(last.body),input:size({system,messages,tools}),messages:size(messages)})
      }
      if (control) assert.match(visible(last),/红色的邮票/u)
      else assert.doesNotMatch(visible(last),/红色的邮票/u)
      costs.push({control,first:log[0],last:log.at(-1),total:log.reduce((sum,x)=>sum+x.full,0),inputTotal:log.reduce((sum,x)=>sum+x.input,0),messagesTotal:log.reduce((sum,x)=>sum+x.messages,0)})
      console.log(costs.at(-1))
    }
    assert.ok(costs[1].last.full < costs[0].last.full)
    assert.ok(costs[1].total < costs[0].total)
    assert.ok(costs[1].inputTotal < costs[0].inputTotal)
    const old=await chat('还记得在西安买的邮票吗？',[],last.id)
    verify(old)
    assert.match(visible(old),/红色的邮票/u)
    console.log('Old clue restored. Compared bytes only, no token or billing claims.')
  }
} finally {
  server.close()
  rmSync(root,{recursive:true,force:true})
}
