// Sparse lexical vectors: no downloaded models, network calls or generated facts.
export const DAY = 86_400_000
export const bytes = s => Buffer.byteLength(s, 'utf8')
export const normalize = s => s.normalize('NFKC').toLowerCase().replace(/[’']/gu, '').trim()
export const day = ms => new Date(ms + 8 * 3600_000).toISOString().slice(0, 10)

export function clip(text, max) {
  if (bytes(text) <= max) return text
  let n = 3, out = ''
  for (const ch of text) {
    n += bytes(ch)
    if (n > max) break
    out += ch
  }
  return out + '…'
}

const words = new Intl.Segmenter('zh', { granularity: 'word' })
const filler = /^(?:的|吗|我|我们|那次|记得|那年|当年|那天|之前|时候|回忆|你们|还是|一个|这个|今天|什么|事情|那个|记忆|那件|上次|以前|已经|一直|一下|真的|有点|现在|刚才|do|it|is|in|an|on|to|of|at|me|my|as|we|us|by|or|so|be|if|no|am|go|has|the|and|are|was|were|you|what|when|where|about|that|with|then|remember|recall|again|time|this|last|from|there|can|our|did|had|how|very|today|feel|feeling|her|his|for|not|but)$/iu
const recall = /记得|记不记|还记|想起|回忆|想得起|那年|当年|上次|那次|那回|那天|那家|曾经|以前|之前|那碗|那把|那条|那只|后来呢|\b(remember|recall|last time|back then|that (day|trip|time)|years? ago)\b/iu
const refusal = /别[再给我]*提|不要[再给我]*提|不想[再]*[提聊说谈]|换[个个新]*话题|不聊了|别问|别猜|别翻|别说|别再问|不要问|算了|别想|不想听|leave it|change (the )?subject|don'?t (mention|ask|bring|talk|recall)|stop asking/iu
const privateText = /不要记|别记|不要保存|不许记|别存|隐私|口令|密码|验证码|密钥|助记词|身份证|银行卡|私钥|token\s*[:=]|api[ _-]?key|pass(word|code)|\b(secret|bearer|otp)\b|sk-[\w-]{8,}|(?:\d[ -]?){11,}|do not (save|store|remember)|don'?t (save|store|remember)/iu
export const sensitive = /生病|诊断|医院|医药|抑郁|心理|病历|治疗|创伤|去世|分手|债务|住址|收入|就医|病情|trauma|medical|hospital|diagnos|grief|depression|salary/iu
const year = /\b((?:19|20)\d{2})\b/u
const moods = [
  ['tired', /疲[劳惫]|好累|很累|真累|心累|累了|累死|太累|点累|超累|^累[啊呀。！!…]*$|\b(tired|exhausted|worn out|drained)\b/iu],
  ['down', /难过|伤心|低落|不开心|失落|郁闷|\b(sad|upset|unhappy)\b/iu],
  ['stress', /紧张|焦虑|压力|担心|烦死|\b(anxious|nervous|stressed|worried)\b/iu],
  ['happy', /开心|高兴|好棒|太好了|\b(happy|excited|glad)\b/iu]
]
const causes = [
  ['work', /加班|赶工|熬夜工作|开会|项目上线|上夜班|赶进度|\b(overtime|night shift|deadline|working late)\b/iu],
  ['study', /考试|备考|赶论文|赶作业|\b(exams?|studying|homework)\b/iu],
  ['travel', /赶路|转机|坐飞机|出差|爬山|\b(hiking|flight|commute)\b/iu]
]
const tag = /(?:^|\s)#(地点|时间|物品|人物|话题|类型|place|time|item|person|topic|type)[:：=]([^\s，。！？,!?]{1,40})/giu
const aliases = {地点:'place',时间:'time',物品:'item',人物:'person',话题:'topic',类型:'type'}
const stopGrams = /^(那次|次吗|那天|年在|那年|当年|你还|还记|还在|记得|得当|上次|你说|我说|过去|的那|当时|有个|那个|你记|之前|我们|当初|那家|那里|大概|以前|一起|什么|然后|一次|现在|那碗|的是|今天|好累|很累|以前|时候|还有|可以|真的|没有|这次)$/u

// Use complete words plus character pairs. Exact substrings survive segmentation changes.
export function analyze(input, now = Date.now()) {
  const text = normalize(input)
  const denied = refusal.test(text)
  const secret = privateText.test(text)
  const restricted = sensitive.test(text) || /问到再说|问起再说|别主动|only (if|when) i ask/u.test(text)
  const cue = recall.test(text) || /(?:还记不记得|记不记得|想不想得起来|能想起|有印象|上回|那会儿|曾提过)/u.test(text)
  const question = /[?？]|[吗呢么]$|你还记|记不记|还记得|有印象|帮我回忆|想得起来|^(?:想得起|记得|what|where|when|who|why|do you|how|remember|recall)\b/u.test(text) ||
    (cue && /(?:那次|那天|那回|那把|那条|那只|那件|那家|后来呢)$/u.test(text))
  const neg = /不是加班|不是.*(?:工作|考试)|不想加班|不[再是太]?累|没[有再]*[加累]|没有.*(考试|开会)|不是因为|不紧张|不焦虑|不担心|不难过|不伤心|并不|并非|not (?:very )?(?:tired|sad|stressed)|didnt work|no overtime/u.test(text)
  const mood = neg ? '' : moods.find(([,re]) => re.test(text))?.[0] || ''
  const cause = neg ? '' : causes.find(([,re]) => re.test(text))?.[0] || ''
  const eventYear = text.match(year)?.[1] || (text.includes('去年') || /last year/u.test(text) ? String(Number(day(now).slice(0,4))-1) : '')
  const fields = []
  for (const match of text.matchAll(tag)) {
    if (fields.length<8) fields.push([aliases[match[1]] || match[1], match[2]])
  }
  if (eventYear) fields.push(['time', eventYear])
  const body = text.replace(tag, ' $2 ').replace(/你还记得|记不记得|还记得|记得|当年|上次|那次|那家|那天|那碗|以前|之前|那年|去年|那把|那条|那只|的时候|(?:19|20)\d{2}年?/gu, ' ')
  const terms = new Set()
  for (const seg of words.segment(body)) {
    const w = seg.segment
    if (seg.isWordLike && [...w].length >= 2 && w.length <= 48 && !filler.test(w) && !stopGrams.test(w) && !/^(?:好累|很累|还记|记不|当时|那时|还记得|那件事)$/u.test(w)) terms.add(w)
    if (terms.size >= 90) break
  }
  for (const [chunk] of body.matchAll(/\p{Script=Han}{2,}/gu)) {
    for (let i = 0; i < chunk.length - 1 && terms.size < 160; i++) {
      const pair = chunk.slice(i, i + 2)
      if (!/^[在和我的要吃是去跟了有把说个过那到就这给点还他她也都你很]|[的过了吗呢在和我吃你是有到]$/u.test(pair) && !filler.test(pair) && !stopGrams.test(pair)) terms.add(pair)
    }
  }
  const filters = fields.slice()
  if (cause) fields.push(['topic',cause])
  if (mood) fields.push(['mood',mood])
  if (cause && mood && !question && !restricted && !/可能|也许|如果|假如|猜|大概|他|她|朋友|they |might|maybe|if /iu.test(text)) fields.push(['association',mood])
  const keys = new Set([...terms].map(t => 'w:'+t))
  for (const [field,value] of fields) { keys.add(field+':'+value); keys.add('w:'+value) }
  const isCue = question && ((cue && terms.size > 0) || filters.length > 0)
  const neutral = !mood && /好些了|好多了|没事了|缓过来了|不累了|没那么累|feel better|fine now/iu.test(text)
  return { text, denied, secret, restricted, cue, question, mood, neutral, cause, eventYear,
    filters, keys:[...keys], terms:[...terms], isCue, association:keys.has('association:'+mood) }
}

export function stage(age, count) {
  if (age < 3 * DAY) return 'detail'
  const heat = .45 * Math.min(1, count / 6) + .35 * 2 ** (-age / (7 * DAY))
  return age < 7*DAY || (age < 14*DAY && heat >= .30) ? 'summary' : 'cold'
}

export function score(row, q, now, cold) {
  const text = normalize(row.user)
  const matches = q.terms.filter(t=>text.includes(t))
  const similarity = Math.min(1, matches.length / Math.sqrt(Math.max(1, q.terms.length * row.nterms)))
  const coverage = matches.length / Math.max(1, q.terms.length)
  const exact = q.filters.length > 0 || (matches.length > 0 && (coverage >= .65 || matches.some(t=>t.length >= 3)))
  const age = Math.max(0, now-row.at)
  const rank = cold ? .8 * similarity + .2 * coverage :
    .65 * similarity + .2 * 2 ** (-age / (7*DAY)) + .1 * Math.min(row.freq/6,1) + .05 * row.ongoing
  return {row, exact, matches, rank}
}

export function display(row, size, terms = []) {
  // An excerpt is always a slice of the user's text, never a generated summary.
  const text = row.user.replace(/\s+/gu,' ').trim()
  const needle = terms.find(t => normalize(text).includes(t))
  const match = needle ? normalize(text).indexOf(needle) : 0
  if (bytes(text) <= size || match < 8) return clip(text, size)
  return '…' + clip(text.slice(Math.max(0,match-6)), size-3)
}
