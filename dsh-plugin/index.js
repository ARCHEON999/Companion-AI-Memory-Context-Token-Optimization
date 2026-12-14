import { join } from 'node:path'
import { Store } from './lib/store.js'
import { analyze } from './lib/search.js'
import { plan } from './lib/plan.js'
import { POLICY, body, lockProjection, plain, replacePrefix, snapshot, windowFor } from './lib/window.js'

export const name = 'archeon-companion-memory'
export const inject = ['agents','sessions','sessionProjections','commands','systemPrompt','tools','tokenMeter','profileContext','sessionLogDeepSeek']
const help = '/companion on [空间名] · status · persona <性格> · pin <习惯> · list [词] · proactive on|off · thoughts · only <ID> · correct <ID> <更正> · forget <ID> · clear CONFIRM · off'
const ok = text=>({kind:'success',text})
const error = text=>({kind:'error',text})

export async function apply(ctx) {
  const locks = await ctx.sessionProjections.register(lockProjection)
  const store = new Store(join(ctx.profileContext.dir,'companion-memory'))
  // The provider's incremental session log is separate from the prompt. Exclude only opted-in
  // IDs, including after /off, so accumulated commands and older excerpts cannot be backfilled.
  ctx.sessionLogDeepSeek.registerExclusion(({sessionId})=>store.protects(sessionId))
  const active = new Map()
  const pending = new Map()

  function attach(agent) {
    if (active.has(agent)) return
    const disposers = []
    try {
      disposers.push(agent.ctx.tools.restrict({allow:[]}))
      disposers.push(agent.ctx.tools.guard(()=>'纯文字陪伴模式 / Companion chat is text only'))
      // Scoped prompt entries for tools the text-only agent can no longer use.
      for (const tool of ['bash','jobs','workflow','goal']) {
        disposers.push(agent.ctx.systemPrompt.section({name:'tool:'+tool,order:100,text:''}))
      }
      disposers.push(agent.ctx.systemPrompt.section({
        name:'archeon-memory-policy',order:10500,interpolate:false,text:POLICY
      }))
      active.set(agent,disposers)
    } catch (err) {
      for (const dispose of disposers.reverse()) dispose()
      throw err
    }
  }
  function detach(agent) {
    const resources=active.get(agent)
    active.delete(agent)
    pending.delete(agent.session)
    if (resources) for (const dispose of resources.reverse()) dispose()
  }
  function restore(agent) {
    if (store.binding(agent.session.id)) attach(agent)
  }
  ctx.effect(()=>()=>{
    for (const agent of active.keys()) detach(agent)
    store.close()
  })
  ctx.on('agent/created',({agent})=>{ restore(agent) },{prepend:true})
  ctx.on('agent/disposed',({agent})=>{ detach(agent) })
  for (const agent of ctx.agents.list()) restore(agent)

  function command({agent,rawInput,signal}) {
    if (signal.aborted || agent.status!=='idle') return error('请等本轮结束 / Wait until idle')
    const session=agent.session
    const sid=session.id
    const b=store.binding(sid)
    const input=rawInput.trim()
    const [verb,...rest]=input.split(/\s+/u)
    const arg=rest.join(' ')
    if (!verb || verb==='help') return ok(help)
    if (verb==='status') {
      if (!b) return ok('未开启 / Off. /companion on [name]')
      const n=store.get('SELECT COUNT(*) AS n FROM events WHERE space=?',b.space).n
      return ok(b.space+' · '+n+' 条记录 / records · proactive '+(b.proactive?'on':'off')+' · 0 background LLM calls')
    }
    if (verb==='on') {
      if (b) return error('本对话已绑定 / Already enabled: '+b.space)
      if (session.inheritedEventCount || session.surface.nodes.length)
        return error('请在全新空白对话中开启 / Start in a fresh empty chat')
      const space=arg || 'main'
      store.bind(sid,space)
      try { attach(agent) } catch (err) { store.unbind(sid); throw err }
      return ok('已开启 '+space+'，仅限本对话。文字本地保存，按线索召回，工具已关闭。/ On. Local text archive, tools off. /companion help')
    }
    if (!b) return error('请先在空白对话输入 /companion on [name]')
    if (locks.stateOf(session)) return error('DSH 正在压缩 / Busy')
    if (verb==='list') return ok(store.list(b.space,arg) || '暂无记录 / Empty')
    if (verb==='thoughts') return ok(store.thoughts(b.space,Date.now()).map(r=>'?#'+r.source+' '+r.note).join('\n') || '暂无猜想 / Empty')
    if (verb==='off' && !arg) {
      replacePrefix(session,ctx.tokenMeter,windowFor(session,null,true),'[Companion memory off]',null)
      store.unbind(sid)
      detach(agent)
      return ok('已停止。保留已有本地资料和 DSH 日志。/ Off. Archive and DSH logs retained.')
    }
    if (verb==='persona') {
      store.setPersona(b.space,arg)
    } else if (verb==='pin') {
      return ok('已固定 / Pinned #'+store.pin(b.space,arg))
    } else if (verb==='proactive' && ['on','off'].includes(arg)) {
      store.setProactive(sid,arg==='on')
    } else if (verb==='clear' && arg==='CONFIRM') {
      store.clear(b.space)
    } else if (['only','correct','forget'].includes(verb) && /^#?\d+$/u.test(rest[0]||'') &&
        (verb==='correct' ? rest.length>1 : rest.length===1)) {
      store.change(b.space,Number(rest[0].replace('#','')),verb,rest.slice(1).join(' '))
    } else return error(help)
    return ok('已更新，下轮生效。DSH 原日志保留。/ Updated for next request. DSH logs retained.')
  }
  ctx.commands.register({
    name:'companion',definitionId:'@archeon999/dsh-companion-memory',
    description:'陪伴记忆 · local companion memory',input:{hint:'on [name] | help | status | off'},recordInput:false,
    handler(invocation) {
      try { return command(invocation) }
      catch (err) { return error(err.code ? '本地存储不可用 / Local storage error' : err.message) }
    }
  })

  ctx.on('agent/pre-step',async ({agent,turn,step,signal},next)=>{
    if (!active.has(agent)) return next()
    const decision=await next()
    if (decision.kind!=='enter' || signal.aborted) return decision
    const session=agent.session
    const b=store.binding(session.id)
    const people=decision.messages.filter(m=>m.role==='user' && m.source.kind==='user')
    if (!b || step!==1 || people.length!==1 || !plain(people[0]) || locks.stateOf(session))
      throw Error('仅接受单条用户文字消息 / Companion needs one text message and an idle compactor')
    const m=people[0]
    const user=body(m)
    const q=analyze(user)
    const drop=q.denied || q.secret || q.restricted || (q.mood && !q.cause)
    const view=windowFor(session,(f,last)=>store.canKeep(b,f,body(last)),drop)
    const now=Date.now()
    const packet=plan(store,b,user,now,view.kept)
    const memory=packet.text+(view.excerpt || '')
    const replaced=replacePrefix(session,ctx.tokenMeter,view,memory,turn)
    const messages=replaced ? decision.messages : [snapshot(memory), ...decision.messages]
    pending.set(session,{uid:m.id,turn,user,revision:b.revision,admitted:false})
    return {...decision,messages,startsRequestSeries:true}
  },{prepend:true})

  ctx.on('session/event',(session,event)=>{
    const p=pending.get(session)
    if (!p) return
    const d=event.data
    if (event.type==='user/message' && d.source.kind==='user' && d.id===p.uid && event.surfaceOp==='append') p.admitted=true
    if (event.type==='assistant/message' && d.turn===p.turn && !d.interrupted) {
      p.reply=d.message.content.filter(c=>c.type==='text').map(c=>c.text).join('\n')
    }
    if (event.type!=='turn/end' || d.turn!==p.turn) return
    pending.delete(session)
    if (!p.admitted || !p.reply || d.reason.kind!=='completed') return
    try { store.record(session.id,p.uid,p.user,p.reply,event.time,p.revision) }
    catch { ctx.logger.warn('Companion memory write failed. Turn not indexed.') }
  })
}
