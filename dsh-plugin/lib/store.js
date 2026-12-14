import { DatabaseSync } from 'node:sqlite'
import { createHash } from 'node:crypto'
import { chmodSync, mkdirSync, lstatSync } from 'node:fs'
import { join } from 'node:path'
import { analyze, bytes, clip, day, DAY, normalize } from './search.js'

const schema = [
  'CREATE TABLE IF NOT EXISTS spaces (name TEXT PRIMARY KEY, persona TEXT NOT NULL DEFAULT \'\', revision INTEGER NOT NULL DEFAULT 0)',
  'CREATE TABLE IF NOT EXISTS protected_sessions (sid TEXT PRIMARY KEY)',
  'CREATE TABLE IF NOT EXISTS bindings (sid TEXT PRIMARY KEY, space TEXT REFERENCES spaces(name), proactive INTEGER NOT NULL DEFAULT 0)',
  'CREATE TABLE IF NOT EXISTS events (' +
    'id INTEGER PRIMARY KEY AUTOINCREMENT, space TEXT NOT NULL REFERENCES spaces(name), sid TEXT, uid TEXT, at INTEGER NOT NULL, date TEXT NOT NULL,' +
    'user TEXT NOT NULL, reply TEXT NOT NULL, fingerprint TEXT NOT NULL, nterms INTEGER NOT NULL, mood TEXT NOT NULL,' +
    'ongoing INTEGER NOT NULL, kind TEXT NOT NULL, mode TEXT NOT NULL, rev INTEGER NOT NULL, UNIQUE(space,sid,uid))',
  'CREATE INDEX IF NOT EXISTS recent ON events(space,kind,mode,at DESC,id DESC)',
  'CREATE INDEX IF NOT EXISTS repeats ON events(space,fingerprint,date)',
  'CREATE TABLE IF NOT EXISTS terms (space TEXT, term TEXT, event INTEGER REFERENCES events(id) ON DELETE CASCADE, PRIMARY KEY(space,term,event)) WITHOUT ROWID',
  'CREATE INDEX IF NOT EXISTS from_event ON terms(event)',
  'CREATE TABLE IF NOT EXISTS thoughts (source INTEGER PRIMARY KEY REFERENCES events(id) ON DELETE CASCADE, at INTEGER, expires INTEGER, note TEXT NOT NULL)',
  'CREATE TABLE IF NOT EXISTS attempts (space TEXT, mood TEXT, at INTEGER NOT NULL, PRIMARY KEY(space,mood))',
  'PRAGMA user_version = 1'
]

export class Store {
  constructor(directory) {
    let path = ':memory:'
    if (directory) {
      mkdirSync(directory, {recursive:true,mode:0o700})
      if (!lstatSync(directory).isDirectory()) throw Error('Invalid memory directory')
      path = join(directory,'memory.sqlite')
      const stat = lstatSync(path, { throwIfNoEntry:false })
      if (stat && !stat.isFile()) throw Error('Invalid memory file')
    }
    this.db = new DatabaseSync(path,{timeout:750})
    if (directory && process.platform !== 'win32') chmodSync(path,0o600)
    this.db.exec('PRAGMA foreign_keys = ON; PRAGMA secure_delete = ON')
    const version = this.get('PRAGMA user_version').user_version
    if (version > 1) { this.close(); throw Error('Companion memory database requires a newer plugin') }
    if (!version) this.write(() => schema.forEach(sql=>this.db.exec(sql)))
  }

  close() { this.db.close() }
  all(sql,...args) { return this.db.prepare(sql).all(...args) }
  get(sql,...args) { return this.db.prepare(sql).get(...args) }
  run(sql,...args) { return this.db.prepare(sql).run(...args) }
  write(fn) {
    this.db.exec('BEGIN IMMEDIATE')
    try {
      const out = fn()
      this.db.exec('COMMIT')
      return out
    } catch (err) {
      this.db.exec('ROLLBACK')
      throw err
    }
  }

  binding(sid) {
    return this.get('SELECT b.*,s.persona,s.revision FROM bindings b JOIN spaces s ON b.space=s.name WHERE sid=?',sid)
  }
  bind(sid,space) {
    if (!/^[\p{L}\p{N}_-]{1,32}$/u.test(space)) throw Error('空间名限 1–32 个文字、数字、_ 或 -')
    this.write(()=>{
      this.run('INSERT OR IGNORE INTO spaces(name) VALUES (?)',space)
      this.run('INSERT OR IGNORE INTO protected_sessions(sid) VALUES (?)',sid)
      this.run('INSERT INTO bindings(sid,space) VALUES (?,?)',sid,space)
    })
  }
  protects(sid) {
    return !!this.get('SELECT 1 FROM protected_sessions WHERE sid=?',sid)
  }
  unbind(sid) { this.run('DELETE FROM bindings WHERE sid=?',sid) }
  setProactive(sid,value) {
    this.run('UPDATE bindings SET proactive=? WHERE sid=?',Number(value),sid)
  }

  invalidate(space) {
    // Don't re-send a native exchange whose answer could repeat a retracted detail.
    this.run('UPDATE spaces SET revision=revision+1 WHERE name=?',space)
  }
  setPersona(space,value) {
    if (bytes(JSON.stringify(value))>148 || analyze(value).secret) throw Error('角色描述过长或含敏感信息 / Shorten or remove secrets')
    this.run('UPDATE spaces SET persona=?,revision=revision+1 WHERE name=?',value,space)
  }

  // Only commit once the host has finished the turn. Never replay arbitrary historical logs.
  record(sid,uid,user,reply,at=Date.now(),expectedRevision) {
    return this.write(()=>{
      const binding = this.binding(sid)
      if (!binding || (expectedRevision !== undefined && binding.revision !== expectedRevision)) return
      const {space,proactive} = binding
      const q = analyze(user,at)
      if (!user.trim() || q.secret || analyze(reply,at).secret) return
      if (this.get('SELECT 1 FROM events WHERE space=? AND sid=? AND uid=?',space,sid,uid)) return
      if (q.denied) {
        this.run('UPDATE bindings SET proactive=0 WHERE space=?',space)
        // A refusal also removes matching material from hot suggestions. Explicit cues still work.
        const terms=q.cause ? ['topic:'+q.cause] : q.terms.map(t=>'w:'+t)
        if (terms.length) {
          const marks=terms.map(()=>'?').join(',')
          this.run("UPDATE events SET mode='only' WHERE space=? AND id IN (SELECT event FROM terms WHERE space=? AND term IN ("+marks+"))",space,space,...terms)
          this.run("DELETE FROM thoughts WHERE source IN (SELECT id FROM events WHERE space=? AND mode='only')",space)
        }
        this.invalidate(space)
        return
      }
      const kind = q.question ? 'query' : 'event'
      const transient = (q.cue && q.question) || (proactive && q.mood && !q.cause)
      const mode = q.restricted ? 'only' : transient ? 'once' : 'normal'
      const id = this.insert(space,sid,uid,user,reply,at,kind,mode,q)
      this.run('DELETE FROM thoughts WHERE expires<=?',at)
      if (proactive && kind==='event' && mode==='normal' && q.association) {
        const stats = this.get('SELECT MAX(t.at) AS last,COUNT(CASE WHEN e.date=? THEN 1 END) AS today FROM thoughts t JOIN events e ON e.id=t.source WHERE e.space=?',day(at),space)
        if (stats.today<2 && (stats.last===null || at-stats.last>=DAY/4)) {
          this.run('INSERT INTO thoughts VALUES (?,?,?,?)',id,at,at+7*DAY,
            '也许和'+({work:'工作',study:'学习',travel:'出行'})[q.cause]+'有关，先听，不要断定。')
        }
      }
      return id
    })
  }

  insert(space,sid,uid,user,reply,at,kind,mode,q=analyze(user,at)) {
    const fp = createHash('sha256').update(normalize(user).replace(/\s+/gu,' ')).digest('hex')
    const pending = /还没|待办|别忘了|下次|等我|约好|明天要|还要|not yet|still need|remind me/iu.test(user)
    const rev = this.get('SELECT revision FROM spaces WHERE name=?',space).revision
    const {lastInsertRowid:id} = this.run(
      'INSERT INTO events(space,sid,uid,at,date,user,reply,fingerprint,nterms,mood,ongoing,kind,mode,rev) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)',
      space,sid,uid,at,day(at),user,reply,fp,q.terms.length,q.neutral?'better':q.mood,Number(pending),kind,mode,rev)
    if (kind==='event') {
      const add = this.db.prepare('INSERT OR IGNORE INTO terms VALUES (?,?,?)')
      for (const key of q.keys) add.run(space,key,id)
    }
    return id
  }

  pin(space,value,now=Date.now()) {
    return this.write(()=>{
      const pins = this.pins(space)
      if (!value || analyze(value).secret || analyze(value).restricted) throw Error('不能固定空白、敏感或限提内容 / Unsafe pin')
      if (pins.length>=4 || bytes('pin='+JSON.stringify([...pins.map(r=>r.user),value])+'\n')>160)
        throw Error('固定区已满，请缩短或先移除一条 / Pin limit reached')
      return this.insert(space,null,null,value,'',now,'pin','normal')
    })
  }
  pins(space) { return this.all("SELECT id,user FROM events WHERE space=? AND kind='pin' AND mode='normal' ORDER BY id",space) }

  change(space,id,action,replacement) {
    return this.write(()=>{
      const old = this.get('SELECT * FROM events WHERE id=? AND space=?',id,space)
      if (!old) throw Error('找不到记录 / Unknown ID')
      if (action==='only' && old.kind!=='event') throw Error('只有事件能设为按需回忆 / Events only')
      if (action==='correct' && (old.kind!=='event' || !replacement || analyze(replacement).secret || bytes(replacement)>2048))
        throw Error('请提供简短的事件更正 / Correct an event with a short statement')
      if (!['forget','correct','only'].includes(action)) throw Error('Unknown operation')
      this.invalidate(space)
      // Identical repetitions must not bring a deleted fact back.
      const args = [space,old.fingerprint]
      if (action==='only') {
        this.run("UPDATE events SET mode='only' WHERE space=? AND fingerprint=?",...args)
        this.run('DELETE FROM thoughts WHERE source IN (SELECT id FROM events WHERE space=? AND fingerprint=?)',...args)
      } else {
        this.run('DELETE FROM events WHERE space=? AND fingerprint=?',...args)
        if (action==='correct') return this.insert(space,null,null,replacement,'',old.at,'event',
          analyze(replacement).restricted?'only':old.mode)
      }
    })
  }

  clear(space) {
    this.write(()=>{
      this.run('DELETE FROM events WHERE space=?',space)
      this.run('DELETE FROM attempts WHERE space=?',space)
      this.run('UPDATE bindings SET proactive=0 WHERE space=?',space)
      this.setPersona(space,'')
    })
  }

  // A compact local list for human controls, never passed to the model.
  list(space,filter='') {
    return this.all('SELECT id,date,kind,mode,user FROM events WHERE space=? AND instr(user,?)>0 ORDER BY id DESC LIMIT 12',space,filter)
      .map(r=>'#'+r.id+' '+r.date+' '+r.kind+'/'+r.mode+' '+clip(r.user.replace(/\s+/gu,' '),85)).join('\n')
  }
  thoughts(space,now) {
    return this.all("SELECT t.source,t.note FROM thoughts t JOIN events e ON e.id=t.source WHERE e.space=? AND e.mode='normal' AND t.expires>? ORDER BY t.at DESC LIMIT 8",space,now)
  }
  canKeep(b,m,reply,now=Date.now()) {
    return this.get("SELECT fingerprint FROM events WHERE space=? AND sid=? AND uid=? AND mode='normal' AND rev=? AND at>=? AND user=? AND reply=?",
      b.space,b.sid,m.id,b.revision,now-3*DAY,m.content.map(c=>c.text).join('\n'),reply)?.fingerprint
  }
  allowAttempt(space,mood,now) {
    return this.run('INSERT INTO attempts VALUES (?,?,?) ON CONFLICT(space,mood) DO UPDATE SET at=excluded.at WHERE attempts.at<=?',space,mood,now,now-DAY).changes===1
  }

  // The date cap is applied before frequency saturation. Query, tool and assistant text never count.
  frequency(space,row,now) {
    return this.get("SELECT COALESCE(SUM(n),0) AS freq FROM (SELECT MIN(3,COUNT(*)) AS n FROM events WHERE space=? AND fingerprint=? AND kind='event' AND mode='normal' AND at BETWEEN ? AND ? GROUP BY date)",space,row.fingerprint,now-30*DAY,now).freq
  }
  hot(space,now=Date.now()) {
    return this.all("SELECT id,user,at,date,nterms,ongoing,mood,fingerprint FROM events WHERE space=? AND kind='event' AND mode='normal' AND at BETWEEN ? AND ? ORDER BY at DESC,id DESC LIMIT 64",space,now-14*DAY,now)
  }
  matches(space,terms,filters,proactive=false) {
    if (!terms.length && !filters.length) return []
    const keys = proactive ? terms : terms.map(t=>'w:'+t)
    const required = [...new Set(filters.map(([k,v])=>k+':'+v))]
    if (!keys.length) keys.push(...required)
    const marks = keys.map(()=>'?').join(',')
    // Match before limiting. Never preselect the newest rows, even for very old exact hits.
    const constraints = required.map(()=>' AND EXISTS (SELECT 1 FROM terms f WHERE f.space=e.space AND f.event=e.id AND f.term=?)').join('')
    const sql = 'SELECT e.id,e.user,e.at,e.date,e.nterms,e.ongoing,e.mood,e.fingerprint,e.mode,COUNT(*) AS hits '+
      'FROM terms t JOIN events e ON e.id=t.event WHERE t.space=? AND e.space=? AND t.term IN ('+marks+') '+
      "AND e.kind='event' "+(proactive?"AND e.mode='normal' ":'')+constraints+
      ' GROUP BY e.id ORDER BY hits DESC,e.id ASC LIMIT 64'
    return this.all(sql,space,space,...keys,...required)
  }
}
