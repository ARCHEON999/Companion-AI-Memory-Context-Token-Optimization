import { analyze, bytes, DAY, display, score, stage, sensitive } from './search.js'

// Limits count serialized UTF-8 bytes, including labels and line breaks. They do not claim a tokenizer.
export const LIMITS = {pin:160,state:320,recent:320,facts:320,recall:480}
const line = (k,v) => k+'='+JSON.stringify(v)+'\n'
const record = (row,max,terms=[]) => [row.date,display(row,max,terms)]
function fits(k,v) { return bytes(line(k,v))<=LIMITS[k] }
function rank(a,b) {
  return Number(b.exact)-Number(a.exact) || b.rank-a.rank || a.row.id-b.row.id
}
function moodState(rows,now) {
  // Weight recent signals smoothly, with no reset at local midnight.
  const moods = rows.filter(r=>r.mood && now-r.at<7*DAY).slice(0,5)
  if (!moods.length) return
  const current = moods[0]
  if (current.mood==='better') return ['better',current.date]
  let weight = 0
  for (const m of moods) {
    if (m.mood==='better') break
    weight += (m.mood===current.mood ? 1 : -.3) * 2**(-Math.max(0,now-m.at)/(2*DAY))
  }
  return [current.mood,current.date,Math.round(Math.min(1,Math.max(0,weight))*10)/10]
}

export function plan(store,b,user,now=Date.now(),kept=new Set()) {
  const q = analyze(user,now)
  const { space } = b
  const visible = !q.secret && !q.denied
  const blocks = {state:{persona:b.persona || '温和自然，尊重边界，熟悉但不擅自揣测。'}}
  const selected = new Set(kept)
  const ids = {recent:[],facts:[],recall:[]}
  const hot = visible ? store.hot(space,now) : []
  const same = r=>selected.has(r.fingerprint)
  const add = r=>selected.add(r.fingerprint)
  const remember = q.isCue
  const empathize = !q.cue && Boolean(q.mood)
  const question = q.question || q.isCue
  const state = blocks.state
  if (visible) {
    const pins = store.pins(space).map(p=>p.user)
    if (pins.length) blocks.pin=pins
    const signal = moodState(hot,now)
    if (signal && !remember && !empathize && !q.neutral) state.pastMood=signal
    if (!question && !empathize) {
      const pending = hot.find(r=>r.ongoing && !same(r) && now-r.at<14*DAY)
      if (pending) {
        const open = record(pending,72)
        if (fits('state',{...state,open})) { state.open=open; add(pending) }
      }
    }
  }

  // Cue and proactive routes are mutually exclusive. No cue is inferred from an old record.
  let action = 'silent'
  if (visible && remember) {
    const found = store.matches(space,q.terms,q.filters)
      .filter(r=>!sensitive.test(r.user) || q.terms.some(term=>sensitive.test(term) && r.user.includes(term)))
      .map(r=>score(r,q,now,true))
      .filter(x=>x.matches.length || q.filters.length)
      .sort(rank)
    const items = []
    for (const hit of found) {
      if (items.length===3) break
      if (same(hit.row) || (found[0].exact && !hit.exact)) continue
      const item = record(hit.row,118,hit.matches)
      if (!fits('recall',{ask:[...items,item]})) continue
      add(hit.row)
      items.push(item)
      ids.recall.push(hit.row.id)
    }
    const inWindow = new Set(found.filter(x=>kept.has(x.row.fingerprint)).map(x=>x.row.fingerprint)).size
    action = items.length+inWindow===1 && found[0]?.exact ? 'use' : 'ask'
    if (items.length || !inWindow) blocks.recall = {[action]:items}
  } else if (visible && q.cue && q.question) {
    action='ask'
    blocks.recall={ask:[]}
  } else if (visible && b.proactive && empathize && !q.cause && !q.restricted && !q.question &&
      !/因为|由于|所以|缘故|原因|because|due to/iu.test(q.text) && store.allowAttempt(space,q.mood,now)) {
    const candidates = store.matches(space,['association:'+q.mood],[],true)
      .filter(r=>!same(r)).map(r=>score(r,q,now,true)).sort(rank)
    const first = candidates[0]?.row
    const cause = first && analyze(first.user).cause
    // Competing explanations are a reason to listen rather than guess.
    if (first && cause && candidates.every(x=>analyze(x.row.user).cause===cause)) {
      const tentative = {ask:[record(first,144)]}
      const thought = store.thoughts(space,now).find(t=>t.source===first.id)
      if (thought && bytes(',"hypothesis":'+JSON.stringify(thought.note))<=96) tentative.hypothesis=thought.note
      if (fits('recall',tentative)) {
        blocks.recall=tentative
        action='ask'
        ids.recall.push(first.id)
        add(first)
      }
    }
  }

  // Do not reveal a work/study association through a second, "hot" route.
  if (visible && !question && !empathize && !q.restricted && !q.neutral) {
    const pool = []
    for (const row of hot) {
      if (same(row) || now-row.at>=14*DAY) continue
      row.freq = store.frequency(space,row,now)
      row.stage = stage(now-row.at,row.freq)
      if (row.stage!=='cold') pool.push(score(row,q,now,false))
    }
    const perTopic = new Map()
    function select(k,hits,n) {
      const items = []
      for (const hit of hits) {
        if (items.length>=n) break
        const r = hit.row
        if (same(r)) continue
        const topic = analyze(r.user).cause || hit.matches[0] || r.fingerprint
        if ((perTopic.get(topic)||0)>=2) continue
        const item = record(r,r.stage==='detail'?112:60,hit.matches)
        if (!fits(k,[...items,item])) continue
        add(r)
        items.push(item)
        ids[k].push(r.id)
        perTopic.set(topic,(perTopic.get(topic)||0)+1)
      }
      if (items.length) blocks[k]=items
    }
    select('facts',pool.filter(x=>x.matches.length).sort((a,b)=>b.rank-a.rank || a.row.id-b.row.id),4)
    const resume = /接着|继续|昨天|回来了|早[上安]|晚安|刚才|然后|go on|continue|morning|back again/iu.test(q.text)
    if (resume) select('recent',pool.filter(x=>now-x.row.at<7*DAY),3)
  }

  const pieces = {}
  for (const k of Object.keys(LIMITS)) {
    if (!blocks[k]) continue
    if (!fits(k,blocks[k])) throw Error('Companion budget exceeded: '+k)
    pieces[k] = line(k,blocks[k])
  }
  const text = Object.values(pieces).join('')
  return {text,bytes:bytes(text),pieces,ids,action}
}
