// Durable Object: ทุกคำสั่งถูกประมวลผลทีละคำสั่ง (ไม่มีการจองชนกัน) และบันทึกลง SQLite ของ Durable Object
import { DurableObject } from 'cloudflare:workers';
import { seedState, publicState, adminState, publicActions, adminActions, expirePending, sendReminders, lateStartAlerts, reserveTick, ledgerSync, migrateTaxSplit, migrateUrgResched, migrateShuttleVil, ALLDONE_ROLES, urgentTick, urgentFor, urgentDue, urgentInit, UserError, uid, nowISO, ROLES, PERM, easyslipVerify, slipRecheckApply, MT_LANGS, hasThai, mtKey, mtSources } from './core.js';

const COLLS = ['guides', 'users', 'bookings', 'unavail'];
const COUNTERS = ['rotSeq', 'lastGuideId', 'seq', 'lastReminder'];
const KEEP = 300; // จำนวน log / แจ้งเตือนล่าสุดที่ถือไว้ในหน่วยความจำ
const SESSION_DAYS = 7;

/* ----- รหัสผ่าน: PBKDF2-SHA256 ----- */
const b64 = buf => btoa(String.fromCharCode(...new Uint8Array(buf)));
const unb64 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
async function pbkdf2(pw, salt, iter) {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(pw), 'PBKDF2', false, ['deriveBits']);
  return crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: iter }, key, 256);
}
export async function hashPw(pw) { const salt = crypto.getRandomValues(new Uint8Array(16)); return `pbkdf2$100000$${b64(salt)}$${b64(await pbkdf2(pw, salt, 100000))}` }
export async function verifyPw(pw, stored) {
  if (!stored) return false; const [, it, s, h] = stored.split('$'); const got = b64(await pbkdf2(pw, unb64(s), +it));
  let d = got.length ^ h.length; for (let i = 0; i < Math.min(got.length, h.length); i++) d |= got.charCodeAt(i) ^ h.charCodeAt(i); return d === 0;
}
const json = (o, status = 200, headers = {}) => new Response(JSON.stringify(o), { status, headers: { 'content-type': 'application/json; charset=utf-8', ...headers } });
const cookieOf = (req, name) => (req.headers.get('cookie') || '').split(/;\s*/).map(x => x.split('=')).find(([k]) => k === name)?.[1];

/* ----- แปลภาษา (1 ม.ค. 2570) ----- */
const MT_SYS = lang => `You translate the customer website of "Pha Ngaem Trail" (ผาแง่ม), a community-run guided hike to the Pha Ngaem cliff viewpoint near Doi Inthanon, Chiang Mai, Thailand. Translate each Thai string in the JSON array into natural, polite ${lang === 'zh' ? 'Simplified Chinese (简体中文)' : 'English'} for international tourists. Keep numbers, prices (฿), times, dates, phone numbers, URLs, e-mail addresses, emoji, line breaks and list markers exactly. Write ผาแง่ม as "Pha Ngaem". Write Thai personal names and village names in Latin letters (romanized). Do not add explanations. Reply with ONLY a JSON array of strings with the same number of items in the same order.`;
const MT_MODELS = ['@cf/meta/llama-3.3-70b-instruct-fp8-fast', '@cf/google/gemma-3-12b-it', '@cf/meta/llama-3.1-8b-instruct-fast'];
const mtParse = (r, n) => {
  let t = r?.response ?? r?.result?.response ?? r;
  if (Array.isArray(t)) return t.length === n ? t.map(x => String(x ?? '').trim()) : null;
  if (typeof t !== 'string') t = JSON.stringify(t ?? '');
  t = t.replace(/^\s*```(?:json)?\s*/i, '').replace(/```\s*$/, '');
  const a = t.indexOf('['), b = t.lastIndexOf(']');
  if (a >= 0 && b > a) { try { const j = JSON.parse(t.slice(a, b + 1)); if (Array.isArray(j) && j.length === n) return j.map(x => String(x ?? '').trim()) } catch (e) { /* ไม่ใช่ JSON */ } }
  return n === 1 && t.trim() && !/^\s*[\[{]/.test(t) ? [t.trim()] : null;
};
const mtBatches = L => { const out = []; let cur = [], len = 0; for (const s of L) { if (cur.length && (len + s.length > 1500 || cur.length >= 12)) { out.push(cur); cur = []; len = 0 } cur.push(s); len += s.length } if (cur.length) out.push(cur); return out };

/* เหตุผลที่ LINE ส่งไม่สำเร็จ (อ่านง่าย) */
const lineErr = (st, m) => { m = String(m || ''); return st === 429 ? (/monthly limit/i.test(m) ? ' — โควตาข้อความ LINE OA เดือนนี้เต็ม' : ' — ส่งถี่เกินไป') : st === 401 ? ' — LINE_CHANNEL_TOKEN ไม่ถูกต้องหรือถูกยกเลิก' : st === 403 ? ' — ช่อง LINE ไม่มีสิทธิ์ส่งข้อความ' : m ? ' — ' + m.slice(0, 80) : '' };
export class Engine extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env); this.env = env; this.sql = ctx.storage.sql; this.db = null; this.cache = null; this.fails = new Map();
    this.sql.exec(`CREATE TABLE IF NOT EXISTS docs(coll TEXT, id TEXT, json TEXT, PRIMARY KEY(coll,id));
      CREATE TABLE IF NOT EXISTS meta(k TEXT PRIMARY KEY, json TEXT);
      CREATE TABLE IF NOT EXISTS audit(n INTEGER PRIMARY KEY AUTOINCREMENT, json TEXT);
      CREATE TABLE IF NOT EXISTS notif(id TEXT PRIMARY KEY, n INTEGER, json TEXT);
      CREATE TABLE IF NOT EXISTS sessions(token TEXT PRIMARY KEY, userId TEXT, exp INTEGER);
      CREATE TABLE IF NOT EXISTS ledger(n INTEGER PRIMARY KEY AUTOINCREMENT, no TEXT UNIQUE, date TEXT, type TEXT, json TEXT);
      CREATE INDEX IF NOT EXISTS ledger_date ON ledger(date);`); // สมุดรายวัน (บันทึกต่อท้ายเท่านั้น · ผิด → กลับรายการ)
  }

  /* ----- โหลด / บันทึก ----- */
  /* การจองที่เลยเวลาชำระ (ยังไม่แนบสลิป) → ยกเลิกเป็น "หมดเวลาชำระเงิน" และคืนรอบให้ว่าง */
  async expireDue() {
    const db = await this.load(), now = nowISO();
    if (db.bookings.some(b => b.status === 'pending' && !b.slip && b.expiresAt && b.expiresAt < now)) await this.run({ id: '-', name: 'ระบบ', role: 'system' }, d => expirePending(d));
    else if (db.bookings.some(b => (b.rreq || []).some(r => r.st === 'pending' && r.exp < now))) await this.run({ id: '-', name: 'ระบบ', role: 'system' }, () => 0); // คำขอไกด์สำรองหมดเวลา → ส่งต่อคนถัดไปทันที
  }
  stateFor(db, actor) {
    const st = { ...adminState(db, actor), lineReady: !!(this.env.LINE_CHANNEL_TOKEN && this.env.LINE_CHANNEL_SECRET), slipProvider: this.env.EASYSLIP_API_KEY ? 'EasySlip' : (this.env.SLIPOK_API_KEY && this.env.SLIPOK_BRANCH_ID) ? 'SlipOK' : '' };
    if (PERM.content.includes(actor.role)) try { st.mt = this.mtInfo(db) } catch (e) { console.error('mtInfo', e) } // สถานะแปลภาษาอัตโนมัติ (หน้าจัดการเนื้อหา)
    if (actor.role === 'guide' && actor.guideId) { // กล่องแจ้งเตือนของไกด์: ดึงจากฐานข้อมูลโดยตรง (ย้อนหลังได้ไกลกว่า log ในหน่วยความจำ)
      try { st.notifications = this.sql.exec(`SELECT json FROM notif WHERE json_extract(json,'$.to') = ? ORDER BY n DESC LIMIT 100`, 'guide:' + actor.guideId).toArray().map(r => JSON.parse(r.json)).map(n => ({ id: n.id, at: n.at, title: n.title, body: n.body, message: n.message, kind: n.kind || '', from: n.fromName || '', url: n.url || '' })) } catch (e) { }
    }
    return st;
  }
  async load() {
    if (this.db) return this.db;
    const meta = Object.fromEntries(this.sql.exec('SELECT k,json FROM meta').toArray().map(r => [r.k, JSON.parse(r.json)]));
    if (!meta.settings) { // ครั้งแรก: สร้างข้อมูลตั้งต้น + ผู้ดูแลระบบ
      const db = seedState();
      if (this.env.ADMIN_PASSWORD) db.users.push({ id: 'u' + uid(), username: this.env.ADMIN_USERNAME || 'admin', pw: await hashPw(this.env.ADMIN_PASSWORD), name: 'ผู้ดูแลระบบ', role: 'superadmin', active: true });
      this.db = db; this.cache = { meta: {}, docs: {} }; COLLS.forEach(c => this.cache.docs[c] = new Map()); this.persist(); return this.db;
    }
    const db = { settings: meta.settings, site: meta.site, acct: meta.acct || null, ...meta.counters };
    this.cache = { meta: { settings: JSON.stringify(meta.settings), site: JSON.stringify(meta.site), counters: JSON.stringify(meta.counters), acct: JSON.stringify(meta.acct ?? null) }, docs: {} };
    COLLS.forEach(c => { db[c] = []; this.cache.docs[c] = new Map() });
    for (const r of this.sql.exec('SELECT coll,id,json FROM docs')) { if (db[r.coll]) { db[r.coll].push(JSON.parse(r.json)); this.cache.docs[r.coll].set(r.id, r.json) } }
    db.bookings.sort((a, b) => a.createdAt.localeCompare(b.createdAt));
    db.audit = this.sql.exec(`SELECT json FROM audit ORDER BY n DESC LIMIT ${KEEP}`).toArray().map(r => JSON.parse(r.json));
    db.notifications = this.sql.exec(`SELECT json FROM notif ORDER BY n DESC LIMIT ${KEEP}`).toArray().map(r => JSON.parse(r.json));
    this.db = db;
    if (db.acct?.on && !db.acct.mon) { // สมุดบัญชีที่เปิดก่อนมียอดรายเดือน → คำนวณจากตาราง ledger ครั้งเดียว
      const mon = {}; for (const r of this.sql.exec('SELECT json FROM ledger').toArray()) { const e = JSON.parse(r.json), M = (mon[e.date.slice(0, 7)] ||= {}); for (const [w, v] of Object.entries(e.lines || {})) M[w] = Math.round(((M[w] || 0) + v) * 100) / 100 }
      db.acct.mon = mon; db.acct.per = db.acct.per || {}; this.persist();
    }
    if (db.settings.vehicleFee === undefined) { db.settings.vehicleFee = 30; this.persist() } // ค่ารถเข้าอุทยาน (ค่าเริ่มต้น)
    if (db.settings.motoFee === undefined) { db.settings.motoFee = 20; this.persist() } // ค่ารถจักรยานยนต์เข้าอุทยาน (ค่าเริ่มต้น)
    if (db.settings.shuttleFee === undefined) { db.settings.shuttleFee = 40; this.persist() } // ค่ารถรับส่ง ต่อคน (ค่าเริ่มต้น)
    if (urgentInit(db)) this.persist(); // ระบบตอบรับงานเร่งด่วน: งานเดิมถือว่ารับแล้ว
    if (!db.settings.taxSplitV1) { // แยกสำรองภาษีออกจากค่าอุทยาน (ครั้งเดียว) → ลงสมุดรายวันส่วนที่เปลี่ยน (ถ้าเปิดใช้)
      Object.assign(db, { $actor: { id: '-', name: 'ระบบ', role: 'system' }, $audit: [], $notify: [], $ledger: [], $ledgerUpd: [], $ledgerReset: false });
      migrateTaxSplit(db); if (db.acct?.on) try { ledgerSync(db) } catch (e) { console.error('ledgerSync taxSplit', e) }
      this.persist(); db.$audit = []; db.$notify = []; db.$actor = null;
    }
    if (!db.settings.shVilV1) { // ส่วนกลางหมู่บ้านจากค่ารถรับส่ง ย้อนหลัง (ครั้งเดียว · 18 ธ.ค.)
      Object.assign(db, { $actor: { id: '-', name: 'ระบบ', role: 'system' }, $audit: [], $notify: [], $ledger: [], $ledgerUpd: [], $ledgerReset: false });
      try { migrateShuttleVil(db) } catch (e) { console.error('shVil', e); db.settings.shVilV1 = true }
      if (db.acct?.on) try { ledgerSync(db) } catch (e) { console.error('ledgerSync shVil', e) }
      this.persist(); db.$audit = []; db.$notify = []; db.$actor = null;
    }
    if (!db.settings.urgReschedV1) { // แก้กรณีงานเร่งด่วนที่ลูกค้าเลื่อนวัน (ครั้งเดียว · 11 ธ.ค.)
      Object.assign(db, { $actor: { id: '-', name: 'ระบบ', role: 'system' }, $audit: [], $notify: [], $ledger: [], $ledgerUpd: [], $ledgerReset: false });
      try { migrateUrgResched(db) } catch (e) { console.error('urgResched', e); db.settings.urgReschedV1 = true }
      if (db.acct?.on) try { ledgerSync(db) } catch (e) { console.error('ledgerSync urgResched', e) }
      this.persist(); const pend = db.$notify; db.$audit = []; db.$notify = []; db.$actor = null; if (pend.length) this.ctx.waitUntil(this.deliver(pend)); // แจ้งไกด์ที่งานเปลี่ยน
    }
    if (db.settings.extraGuideFee === undefined) { db.settings.extraGuideFee = +db.settings.split?.guide || 700; this.persist() } // ค่าไกด์เพิ่ม (กลุ่มเกินจำนวนต่อไกด์)
    if (db.users.some(u => !u.no)) this.persist();
    if (!db.settings.slot1) { db.settings.maxGroupsPerSlot = 1; db.settings.slot1 = true; this.persist() } // รอบละ 1 กลุ่ม — จองแล้วรอบนั้นเต็ม (ผู้ใช้เลือก 1 ธ.ค. 69 · ครั้งเดียว ปรับได้ที่ตั้งค่า)
    if (!db.settings.slotV2) { db.settings.slotStep = 15; db.settings.slotV2 = true; this.persist() } // ปรับรอบเป็นทุก 15 นาที (ครั้งเดียว)
    if (!db.users.length && this.env.ADMIN_PASSWORD) { db.users.push({ id: 'u' + uid(), username: this.env.ADMIN_USERNAME || 'admin', pw: await hashPw(this.env.ADMIN_PASSWORD), name: 'ผู้ดูแลระบบ', role: 'superadmin', active: true }); this.persist() }
    return db;
  }
  persist() {
    const db = this.db, c = this.cache;
    { let m = Math.max(0, ...db.users.map(u => +u.no || 0)); db.users.forEach(u => { if (!u.no) u.no = ++m }) } // รหัสผู้ใช้ (ID) เรียงตามลำดับที่สร้าง
    const counters = Object.fromEntries(COUNTERS.map(k => [k, db[k] ?? null]));
    for (const [k, v] of [['settings', db.settings], ['site', db.site], ['counters', counters], ['acct', db.acct ?? null]]) {
      const s = JSON.stringify(v); if (c.meta[k] !== s) { this.sql.exec('INSERT OR REPLACE INTO meta(k,json) VALUES(?,?)', k, s); c.meta[k] = s }
    }
    for (const coll of COLLS) {
      const seen = new Set();
      for (const o of db[coll]) { const s = JSON.stringify(o); seen.add(o.id); if (c.docs[coll].get(o.id) !== s) { this.sql.exec('INSERT OR REPLACE INTO docs(coll,id,json) VALUES(?,?,?)', coll, o.id, s); c.docs[coll].set(o.id, s) } }
      for (const id of [...c.docs[coll].keys()]) if (!seen.has(id)) { this.sql.exec('DELETE FROM docs WHERE coll=? AND id=?', coll, id); c.docs[coll].delete(id) }
    }
    if (db.$ledgerReset) this.sql.exec('DELETE FROM ledger');
    if (db.$wipeLogs) { this.sql.exec('DELETE FROM audit'); this.sql.exec('DELETE FROM notif'); db.$wipeLogs = false } // ล้างข้อมูลเพื่อเริ่มใหม่
    for (const id of db.$dropUsers || []) this.sql.exec('DELETE FROM sessions WHERE userId=?', id); db.$dropUsers = [];
    for (const e of db.$ledger || []) this.sql.exec('INSERT INTO ledger(no,date,type,json) VALUES(?,?,?,?)', e.no, e.date, e.type, JSON.stringify(e));
    for (const u of db.$ledgerUpd || []) { const r = this.ledgerGet(u.no); if (r) { Object.assign(r, u); this.sql.exec('UPDATE ledger SET json=? WHERE no=?', JSON.stringify(r), u.no) } }
    db.$ledger = []; db.$ledgerUpd = []; db.$ledgerReset = false;
    for (const a of db.$audit || []) { this.sql.exec('INSERT INTO audit(json) VALUES(?)', JSON.stringify(a)); db.audit.unshift(a) }
    for (const n of db.$notify || []) { this.saveNotif(n, true); db.notifications.unshift(n) }
    db.audit.length = Math.min(db.audit.length, KEEP); db.notifications.length = Math.min(db.notifications.length, KEEP);
  }
  async wipeR2(prefixes) {
    const B = this.env.IMAGES; if (!B) return; let n = 0;
    for (const prefix of prefixes) { let cursor; do { const r = await B.list({ prefix, cursor, limit: 1000 }); const keys = r.objects.map(o => o.key); if (keys.length) { await B.delete(keys); n += keys.length } cursor = r.truncated ? r.cursor : undefined } while (cursor) }
    console.log('wipeR2', prefixes.join(','), n);
  }
  backup() { // ไฟล์สำรองทั้งหมด (ไม่รวมรหัสผ่าน)
    const db = this.db, all = (q) => this.sql.exec(q).toArray().map(r => JSON.parse(r.json));
    return { app: 'phangamtrail', at: new Date().toISOString(), settings: db.settings, site: db.site, counters: { seq: db.seq, rotSeq: db.rotSeq, lastGuideId: db.lastGuideId }, acct: db.acct ?? null,
      bookings: db.bookings, guides: db.guides, unavail: db.unavail, users: db.users.map(({ pw, ...u }) => u),
      audit: all('SELECT json FROM audit ORDER BY n'), notifications: all('SELECT json FROM notif ORDER BY n'), ledger: all('SELECT json FROM ledger ORDER BY n') };
  }
  ledgerGet(no) { const r = this.sql.exec('SELECT json FROM ledger WHERE no=?', no).toArray()[0]; return r ? JSON.parse(r.json) : null }
  saveNotif(n, insert) {
    if (insert) { const m = this.sql.exec('SELECT COALESCE(MAX(n),0)+1 AS m FROM notif').one().m; n._n = m; this.sql.exec('INSERT INTO notif(id,n,json) VALUES(?,?,?)', n.id, m, JSON.stringify(n)) }
    else this.sql.exec('UPDATE notif SET json=? WHERE id=?', JSON.stringify(n), n.id);
  }
  /* รันคำสั่งแบบ all-or-nothing: ถ้าผิดพลาดกลางทาง ทิ้งสถานะในหน่วยความจำแล้วโหลดใหม่จาก SQLite */
  async run(actor, fn) {
    const db = await this.load(); db.$actor = actor; db.$audit = []; db.$notify = []; db.$ledger = []; db.$ledgerUpd = []; db.$ledgerReset = false;
    try {
      const out = await fn(db);
      if (db.$actor) { const a = db.$actor; db.$actor = { id: '-', name: 'ระบบ', role: 'system' }; try { reserveTick(db) } catch (e) { console.error('reserveTick', e) } try { urgentTick(db) } catch (e) { console.error('urgentTick', e) } finally { db.$actor = a } } // ไกด์สำรอง: หมดเวลา/ส่งคำขอคนถัดไป
      if (db.acct?.on) try { ledgerSync(db) } catch (e) { console.error('ledgerSync', e) } // สมุดรายวัน: ลงรายการจากการจองอัตโนมัติ
      this.persist(); const pending = db.$notify; db.$audit = []; db.$notify = [];
      if (db.$r2Wipe) { const pre = db.$r2Wipe; db.$r2Wipe = null; this.ctx.waitUntil(this.wipeR2(pre)) } // ลบรูปสลิป/รูปกลุ่ม/หลักฐานบัญชีใน R2
      if (pending.length) this.ctx.waitUntil(this.deliver(pending));
      return out;
    } catch (e) { this.db = null; this.cache = null; throw e }
  }

  /* ----- ส่งแจ้งเตือนจริง: LINE Messaging API + อีเมล (Resend) ----- */
  async deliver(list) {
    const env = this.env;
    for (const n of list) {
      try {
        if (n.channel === 'line') {
          if (!env.LINE_CHANNEL_TOKEN) n.status = 'ยังไม่ได้ตั้งค่า LINE OA';
          else if (!n.to) n.status = 'ไกด์ยังไม่ได้ผูก LINE กับ OA';
          else { const r = await fetch(`${env.LINE_API_URL || 'https://api.line.me'}/v2/bot/message/push`, { method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${env.LINE_CHANNEL_TOKEN}` }, body: JSON.stringify({ to: n.to, messages: [{ type: 'text', text: n.message }] }) }); n.status = r.ok ? 'ส่งแล้ว' : `ส่งไม่สำเร็จ (${r.status}${lineErr(r.status, (await r.json().catch(() => ({}))).message)})` }
        } else if (n.channel === 'push') {
          n.status = await this.pushDeliver(n);
        } else if (n.channel === 'email') {
          if (!env.RESEND_API_KEY || !env.MAIL_FROM) n.status = 'ยังไม่ได้ตั้งค่าอีเมล';
          else { const r = await fetch('https://api.resend.com/emails', { method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${env.RESEND_API_KEY}` }, body: JSON.stringify({ from: env.MAIL_FROM, to: [n.to], subject: n.subject || '[ผาแง่ม] แจ้งเตือน', text: n.message }) }); n.status = r.ok ? 'ส่งแล้ว' : `ส่งไม่สำเร็จ (${r.status})` }
        }
      } catch (e) { n.status = 'ส่งไม่สำเร็จ (' + (e.message || 'error') + ')' }
      this.saveNotif(n, false);
    }
  }

  /* ----- แจ้งเตือนในแอป (Web Push แบบไม่มี payload + กล่องข้อความ) ----- */
  async vapid() {
    let v = await this.ctx.storage.get('vapid');
    if (!v) {
      const k = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
      v = { pub: b64u(await crypto.subtle.exportKey('raw', k.publicKey)), jwk: await crypto.subtle.exportKey('jwk', k.privateKey) };
      await this.ctx.storage.put('vapid', v);
    }
    return v;
  }
  async pushDeliver(n) {
    const db = await this.load(), t = String(n.to || '');
    const users = t.startsWith('guide:') ? db.users.filter(u => u.active && u.guideId === t.slice(6))
      : t.startsWith('roles:') ? db.users.filter(u => u.active && t.slice(6).split(',').includes(u.role))
      : t.startsWith('user:') ? db.users.filter(u => u.active && u.id === t.slice(5)) : [];
    const subs = (await this.ctx.storage.get('pushsubs')) || [], mine = subs.filter(x => users.some(u => u.id === x.userId));
    if (!mine.length) return users.length ? 'ยังไม่ได้เปิดแจ้งเตือนในแอป' : t.startsWith('guide:') ? 'ไกด์ยังไม่มีบัญชีเข้าแอป' : 'ไม่มีผู้รับ';
    const item = { id: uid(), title: n.title || 'ผาแง่ม', body: n.body || n.message || '', url: n.url || '/#admin', at: nowISO(), ...(n.sticky ? { sticky: true } : {}), ...(n.kind ? { kind: n.kind } : {}) };
    for (const u of users) { const k = 'inbox:' + u.id, box = (await this.ctx.storage.get(k)) || []; box.push(item); await this.ctx.storage.put(k, box.slice(-20)) }
    let ok = 0; const dead = [];
    for (const sub of mine) { const st = await this.webPush(sub.endpoint).catch(() => 0); if (st >= 200 && st < 300) ok++; else if (st === 404 || st === 410) dead.push(sub.endpoint) }
    if (dead.length) await this.ctx.storage.put('pushsubs', subs.filter(x => !dead.includes(x.endpoint)));
    return ok ? `ส่งแล้ว (${ok} เครื่อง)` : 'ส่งไม่สำเร็จ';
  }
  async webPush(endpoint) {
    const v = await this.vapid(), aud = new URL(endpoint).origin;
    const h = b64u(JSON.stringify({ typ: 'JWT', alg: 'ES256' })), p = b64u(JSON.stringify({ aud, exp: Math.floor(Date.now() / 1000) + 12 * 3600, sub: 'https://phangamtrail.com' }));
    const key = await crypto.subtle.importKey('jwk', v.jwk, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign']);
    const sig = b64u(await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key, new TextEncoder().encode(h + '.' + p)));
    const r = await fetch(endpoint, { method: 'POST', headers: { TTL: '86400', Urgency: 'high', Authorization: `vapid t=${h}.${p}.${sig}, k=${v.pub}`, 'Content-Length': '0' } });
    return r.status;
  }

  /* ----- แปลภาษาอัตโนมัติ (1 ม.ค. 2570): ข้อความที่แอดมินเขียน → English / 简体中文 ด้วย Workers AI · แคชในตาราง meta แถว 'mt' (ไม่อยู่ในไฟล์สำรอง — แปลใหม่ได้เสมอ) ----- */
  mtLoad() {
    if (!this.mt) { const r = this.sql.exec("SELECT json FROM meta WHERE k='mt'").toArray()[0]; this.mt = r ? JSON.parse(r.json) : {} }
    const M = this.mt; MT_LANGS.forEach(l => { M[l] ||= {} }); M.err ||= {}; MT_LANGS.forEach(l => { M.err[l] ||= {} }); M.stat ||= {}; return M;
  }
  mtSave() { this.sql.exec('INSERT OR REPLACE INTO meta(k,json) VALUES(?,?)', 'mt', JSON.stringify(this.mt)) }
  mtFor(db) { const M = this.mtLoad(), keys = mtSources(db).map(mtKey), o = {}; for (const l of MT_LANGS) { o[l] = {}; for (const k of keys) if (M[l][k]) o[l][k] = M[l][k] } return o }
  mtInfo(db) { const M = this.mtLoad(), src = mtSources(db); return { n: src.length, done: Object.fromEntries(MT_LANGS.map(l => [l, src.filter(s => M[l][mtKey(s)]).length])), stat: M.stat, busy: !!this.mtBusy, ai: !!(this.env.AI || this.env.MT_MOCK) } }
  mtKick(db) { // มีข้อความที่ยังไม่ได้แปล → แปลเบื้องหลัง (ล้มเหลวล่าสุดไม่ถึง 10 นาที → รอรอบ cron)
    try { const M = this.mtLoad(), st = M.stat; if (this.mtBusy || (st.ok === false && Date.now() - Date.parse(st.at || 0) < 600e3)) return;
      if (mtSources(db).some(s => MT_LANGS.some(l => !M[l][mtKey(s)]))) this.ctx.waitUntil(this.mtFill()) } catch (e) { console.error('mtKick', e) }
  }
  async mtRun(list, lang, from = 0) {
    if (this.env.MT_MOCK) return list.map(s => `[${lang}] ${s}`); // ทดสอบในเครื่อง
    if (!this.env.AI) throw new Error('ยังไม่ได้เปิดใช้ Workers AI (binding "AI")');
    const models = [...new Set([this.env.MT_MODEL, ...MT_MODELS].filter(Boolean))]; let lastErr = null;
    for (let i = from; i < models.length; i++) {
      try {
        const r = await Promise.race([this.env.AI.run(models[i], { messages: [{ role: 'system', content: MT_SYS(lang) }, { role: 'user', content: JSON.stringify(list) }], max_tokens: 4096, temperature: 0.1 }), new Promise((_, no) => setTimeout(() => no(new Error('แปลนานเกิน 45 วินาที')), 45000))]);
        const out = mtParse(r, list.length);
        if (out && out.every(Boolean)) { this.mtModel = models[i]; return out }
        if (list.length > 1) { const one = []; for (const s of list) one.push((await this.mtRun([s], lang, i))[0] || ''); return one } // ได้ไม่ครบ → แปลทีละข้อความ
        lastErr = new Error('ได้คำแปลไม่ครบ (' + models[i] + ')');
      } catch (e) { lastErr = e; console.error('mtRun', models[i], e?.message || e) }
    }
    try { // สำรองสุดท้าย: โมเดลแปลภาษาโดยเฉพาะ (ทีละข้อความ)
      const out = []; for (const s of list) { const r = await this.env.AI.run('@cf/meta/m2m100-1.2b', { text: s, source_lang: 'th', target_lang: lang }); out.push(String(r?.translated_text || '').trim()) }
      if (out.every(Boolean)) { this.mtModel = 'm2m100'; return out }
    } catch (e) { lastErr = lastErr || e }
    throw lastErr || new Error('แปลไม่สำเร็จ');
  }
  async mtFill(force) {
    if (this.mtBusy) return this.mtBusy;
    this.mtBusy = (async () => {
      const M = this.mtLoad(), db = await this.load(), src = mtSources(db); let n = 0;
      try {
        for (const l of MT_LANGS) for (const batch of mtBatches(src.filter(s => force || !M[l][mtKey(s)]))) {
          const out = await this.mtRun(batch, l); batch.forEach((s, i) => { if (out[i]) { M[l][mtKey(s)] = out[i]; n++ } }); this.mtSave();
        }
        const keep = new Set(src.map(mtKey)); for (const l of MT_LANGS) for (const k of Object.keys(M[l])) if (!keep.has(k)) delete M[l][k]; // ลบคำแปลของข้อความที่ไม่มีแล้ว
        M.stat = { at: nowISO(), ok: true, n, model: this.mtModel || '', err: '' };
      } catch (e) { M.stat = { at: nowISO(), ok: false, n, model: this.mtModel || '', err: String(e?.message || e).slice(0, 200) }; console.error('mtFill', e) }
      this.mtSave(); return M.stat;
    })().finally(() => { this.mtBusy = null });
    return this.mtBusy;
  }

  /* ----- เซสชัน ----- */
  async actorOf(req) {
    const t = cookieOf(req, 'pg_sess'); if (!t) return null;
    const s = this.sql.exec('SELECT userId,exp FROM sessions WHERE token=?', t).toArray()[0]; if (!s || s.exp < Date.now()) return null;
    const db = await this.load(); const u = db.users.find(x => x.id === s.userId && x.active); return u ? { id: u.id, name: u.name, role: u.role, guideId: u.guideId || null, username: u.username } : null;
  }
  sessionCookie(token, maxAge) { return `pg_sess=${token}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${maxAge}` }

  /* ----- เส้นทางภายใน (worker.js ส่งต่อมา) ----- */
  async fetch(req) {
    const url = new URL(req.url), path = url.pathname;
    try {
      if (path.startsWith('/api/public/') || path.startsWith('/api/admin/')) await this.expireDue(); // หมดเวลาชำระ → คืนรอบทันที ไม่ต้องรอ cron
      if (path === '/api/public/state') { const db = await this.load(); this.mtKick(db); let mt = {}; try { mt = this.mtFor(db) } catch (e) { console.error('mtFor', e) } return json({ ...publicState(db), mt }) }
      if (path === '/api/public/tr' && req.method === 'POST') { // แปลข้อความแจ้งเตือน/ข้อผิดพลาดจากระบบ สำหรับหน้าเว็บภาษาอังกฤษ/จีน (แคช · จำกัดความถี่)
        const p = await req.json().catch(() => ({})), l = MT_LANGS.includes(p.lang) ? p.lang : null, t = String(p.t || '').trim().slice(0, 300);
        if (!l || !hasThai(t)) return json({ ok: true, text: t });
        const M = this.mtLoad(), k = mtKey(t); if (M.err[l][k]) return json({ ok: true, text: M.err[l][k] });
        const now = Date.now(); this.trq = (this.trq || []).filter(x => now - x < 60e3); if (this.trq.length >= 30) return json({ ok: true, text: t }); this.trq.push(now);
        try { const [x] = await this.mtRun([t], l); if (x) { M.err[l][k] = x; const ks = Object.keys(M.err[l]); if (ks.length > 800) ks.slice(0, ks.length - 800).forEach(z => delete M.err[l][z]); this.mtSave(); return json({ ok: true, text: x }) } } catch (e) { console.error('tr', e?.message || e) }
        return json({ ok: true, text: t });
      }
      if (path.startsWith('/api/public/')) {
        const name = path.slice(12), fn = publicActions[name]; if (!fn || req.method !== 'POST') return json({ error: 'not found' }, 404);
        const p = await req.json().catch(() => ({}));
        if (name === 'createBooking') { // จำกัดความถี่ต่อ IP แบบง่าย
          const ip = req.headers.get('cf-connecting-ip') || '-', k = 'bk:' + ip, f = this.fails.get(k) || { n: 0, t: Date.now() };
          if (Date.now() - f.t > 3600e3) { f.n = 0; f.t = Date.now() } if (++f.n > 20) return json({ error: 'ทำรายการบ่อยเกินไป กรุณาลองใหม่ภายหลัง' }, 429); this.fails.set(k, f);
        }
        const out = await this.run({ id: '-', name: 'ลูกค้า', role: 'public' }, db => fn(db, p)); return json(out);
      }
      if (path === '/api/auth/login' && req.method === 'POST') {
        const p = await req.json().catch(() => ({})), username = String(p.username || '').trim(), k = 'lg:' + username.toLowerCase(), f = this.fails.get(k);
        if (f && f.n >= 5 && Date.now() - f.t < 10 * 60e3) return json({ error: 'ใส่รหัสผิดหลายครั้ง กรุณารอ 10 นาที' }, 429);
        const db = await this.load(); const u = db.users.find(x => x.username === username && x.active);
        if (!u) { const off = db.users.find(x => x.username === username && !x.active); if (off && await verifyPw(String(p.password || ''), off.pw)) return json({ error: 'บัญชีนี้ถูกหยุดใช้งานชั่วคราว — กรุณาติดต่อผู้ดูแลระบบ' }, 403) }
        if (!u || !await verifyPw(String(p.password || ''), u.pw)) { this.fails.set(k, { n: (f && Date.now() - f.t < 10 * 60e3 ? f.n : 0) + 1, t: Date.now() }); return json({ error: 'ชื่อผู้ใช้หรือรหัสผ่านไม่ถูกต้อง' }, 401) }
        this.fails.delete(k);
        const token = [...crypto.getRandomValues(new Uint8Array(32))].map(b => b.toString(16).padStart(2, '0')).join('');
        this.sql.exec('INSERT INTO sessions(token,userId,exp) VALUES(?,?,?)', token, u.id, Date.now() + SESSION_DAYS * 86400e3);
        this.sql.exec('DELETE FROM sessions WHERE exp<?', Date.now());
        await this.run({ id: u.id, name: u.name, role: u.role }, db => { db.$audit.push({ id: uid(), at: nowISO(), userId: u.id, userName: u.name, action: 'login', detail: `เข้าสู่ระบบ (${u.username})` }) });
        return json({ ok: true }, 200, { 'set-cookie': this.sessionCookie(token, SESSION_DAYS * 86400) });
      }
      if (path === '/api/auth/logout') { const t = cookieOf(req, 'pg_sess'); if (t) this.sql.exec('DELETE FROM sessions WHERE token=?', t); return json({ ok: true }, 200, { 'set-cookie': this.sessionCookie('', 0) }) }
      if (path === '/api/push/key') return json({ key: (await this.vapid()).pub });
      if (path.startsWith('/api/push/')) {
        const a = await this.actorOf(req); if (!a) return json({ error: 'กรุณาเข้าสู่ระบบ' }, 401);
        const body = req.method === 'POST' ? await req.json().catch(() => ({})) : {};
        if (path === '/api/push/subscribe') {
          const ep = String(body.endpoint || ''); if (!/^https:\/\//.test(ep) || ep.length > 1000) return json({ error: 'ข้อมูลไม่ถูกต้อง' }, 400);
          const subs = ((await this.ctx.storage.get('pushsubs')) || []).filter(x => x.endpoint !== ep);
          subs.push({ userId: a.id, endpoint: ep, ua: String(req.headers.get('user-agent') || '').slice(0, 120), at: nowISO() }); await this.ctx.storage.put('pushsubs', subs.slice(-500));
          return json({ ok: true, msg: 'เปิดแจ้งเตือนในเครื่องนี้แล้ว' });
        }
        if (path === '/api/push/unsubscribe') { const subs = ((await this.ctx.storage.get('pushsubs')) || []).filter(x => x.endpoint !== body.endpoint); await this.ctx.storage.put('pushsubs', subs); return json({ ok: true }) }
        if (path === '/api/push/status') { const subs = ((await this.ctx.storage.get('pushsubs')) || []).filter(x => x.userId === a.id); return json({ count: subs.length, endpoints: subs.map(x => x.endpoint) }) }
        if (path === '/api/push/inbox') { const k = 'inbox:' + a.id, box = (await this.ctx.storage.get(k)) || []; await this.ctx.storage.delete(k); return json({ items: box }) }
        if (path === '/api/push/test') return json({ msg: await this.pushDeliver({ to: 'user:' + a.id, title: '🔔 ทดสอบแจ้งเตือน', body: 'แอปผาแง่มรับแจ้งเตือนในเครื่องนี้ได้แล้ว ✅', url: '/#admin-me' }) });
        return json({ error: 'not found' }, 404);
      }
      if (path === '/api/auth/me') { const a = await this.actorOf(req); return json({ me: a, pages: a ? ROLES[a.role].pages : [] }) }
      if (path === '/api/auth/status') { const db = await this.load(); return json({ hasUsers: db.users.length > 0 }) }

      if (path.startsWith('/api/admin/')) {
        const actor = await this.actorOf(req); if (!actor) return json({ error: 'กรุณาเข้าสู่ระบบ' }, 401);
        if (path === '/api/admin/state') { const db = await this.load(); return json(this.stateFor(db, actor)) }
        if (path === '/api/admin/urgent') { // งานเร่งด่วนที่รอไกด์กดรับ/ไม่รับ (แอปไกด์ตรวจทุก 15 วินาที) · ถึงเวลา → ส่งต่อคนถัดไปทันที
          if (actor.role !== 'guide') return json({ items: [] });
          if (urgentDue(await this.load())) await this.run({ id: '-', name: 'ระบบ', role: 'system' }, () => ({}));
          return json({ items: urgentFor(await this.load(), actor.guideId), now: new Date().toISOString() });
        }
        if (path === '/api/admin/alerts') { // แจ้งเตือนในแอป (มีเสียง): การเดินเสร็จสิ้นทุกกลุ่ม — ย้อนหลัง 18 ชม.
          if (!ALLDONE_ROLES.includes(actor.role)) return json({ items: [] });
          if (urgentDue(await this.load())) await this.run({ id: '-', name: 'ระบบ', role: 'system' }, () => ({})); // งานเร่งด่วนหมดเวลาตอบรับ → ส่งต่อ
          const db = await this.load(), since = Date.now() - 18 * 3600e3;
          return json({ items: db.notifications.filter(n => n.kind === 'alldone' && Date.parse(n.at) > since).slice(0, 5).map(n => ({ id: n.id, at: n.at, title: n.title, body: n.body, date: n.date })) });
        }
        if (path === '/api/admin/slipquota') { // โควตา EasySlip (ไม่เสียโควตา) — แคช 10 นาที
          if (actor.role === 'guide') return json({ error: 'ไม่มีสิทธิ์' }, 403);
          if (!this.env.EASYSLIP_API_KEY) return json({ provider: (this.env.SLIPOK_API_KEY && this.env.SLIPOK_BRANCH_ID) ? 'SlipOK' : '' });
          if (!this.esq || Date.now() - this.esq.t > 600e3) {
            try { const r = await fetch(`${this.env.EASYSLIP_URL || 'https://api.easyslip.com'}/v1/me`, { headers: { authorization: `Bearer ${this.env.EASYSLIP_API_KEY}` } }); const j = await r.json().catch(() => ({}));
              this.esq = { t: Date.now(), v: r.ok && j.data ? { provider: 'EasySlip', used: j.data.usedQuota ?? null, max: j.data.maxQuota ?? null, remaining: j.data.remainingQuota ?? null, expiredAt: j.data.expiredAt || null } : { provider: 'EasySlip', error: j.message === 'unauthorized' ? 'คีย์ EasySlip ไม่ถูกต้อง' : 'อ่านโควตาไม่ได้' } };
            } catch (e) { this.esq = { t: Date.now() - 540e3, v: { provider: 'EasySlip', error: 'ติดต่อ EasySlip ไม่ได้' } } }
          }
          return json(this.esq.v);
        }
        if (path === '/api/admin/lineStatus') { // ตรวจสถานะ LINE OA: token · โควตาเดือนนี้ · ผู้รับแจ้งเตือน · ผลส่งจากระบบเดือนนี้
          if (!PERM.lineRcpt.includes(actor.role)) return json({ error: 'ไม่มีสิทธิ์' }, 403);
          const tok = this.env.LINE_CHANNEL_TOKEN, out = { token: !!tok, secret: !!this.env.LINE_CHANNEL_SECRET };
          if (tok) {
            const g = async p => { try { const r = await fetch((this.env.LINE_API_URL || 'https://api.line.me') + p, { headers: { authorization: `Bearer ${tok}` } }); return { st: r.status, j: await r.json().catch(() => ({})) } } catch (e) { return { st: 0, j: { message: e.message } } } };
            const [info, quota, used] = await Promise.all([g('/v2/bot/info'), g('/v2/bot/message/quota'), g('/v2/bot/message/quota/consumption')]);
            out.info = info.st === 200 ? { name: info.j.displayName || '', id: info.j.basicId || '' } : { err: info.st, msg: info.j.message || '' };
            out.quota = quota.st === 200 ? { type: quota.j.type, value: quota.j.value ?? null } : { err: quota.st };
            out.used = used.st === 200 ? used.j.totalUsage ?? null : null;
          }
          const db = await this.load();
          out.staff = db.users.filter(u => u.active && u.role !== 'guide').map(u => ({ name: u.name, role: u.role, linked: !!u.lineUserId, ev: u.lineEv || {} }));
          out.rcpt = (db.settings.lineRcpt || []).map(r => ({ name: r.name, linked: !!r.lineUserId, ev: r.ev || {} }));
          out.oa = String(db.settings.lineOa || '');
          const d = new Date(Date.now() + 7 * 3600e3), from = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1) - 7 * 3600e3).toISOString(); // ต้นเดือน (เวลาไทย)
          const c = { guide: 0, staff: 0, fail: 0, skip: 0, lastFail: null, lastOk: null };
          for (const r of this.sql.exec('SELECT json FROM notif ORDER BY n').toArray()) {
            const n = JSON.parse(r.json); if (n.channel !== 'line' || !(n.at >= from)) continue;
            if (n.status === 'ส่งแล้ว') { n.guideId ? c.guide++ : c.staff++; c.lastOk = n.at }
            else if (/^ส่งไม่สำเร็จ/.test(n.status || '')) { c.fail++; c.lastFail = { at: n.at, status: n.status, to: n.toLabel || '' } }
            else c.skip++;
          }
          out.month = c;
          return json(out);
        }
        if (path === '/api/admin/sliprecheck' && req.method === 'POST') { // เจ้าหน้าที่กด "ส่งตรวจซ้ำ" → ตรวจกับ EasySlip อีกรอบ
          if (!PERM.confirmPay.includes(actor.role)) return json({ error: 'ไม่มีสิทธิ์ทำรายการนี้' }, 403);
          if (!this.env.EASYSLIP_API_KEY) return json({ error: 'ยังไม่ได้เชื่อม EasySlip (ตั้งค่า EASYSLIP_API_KEY)' }, 400);
          const p = await req.json().catch(() => ({})), b = (await this.load()).bookings.find(x => x.id === p.id);
          if (!b || !b.slip) return json({ error: 'ไม่พบสลิปของการจองนี้' }, 404);
          if (b.status !== 'pending') return json({ error: 'ส่งตรวจซ้ำได้เฉพาะการจองที่ยังไม่ยืนยันรับเงิน' }, 400);
          let verify;
          if (b.slipQr) verify = await easyslipVerify(this.env, { payload: b.slipQr }, { dup: false }); // ไม่ให้ EasySlip นับว่า "เคยตรวจแล้ว" จากการตรวจครั้งแรกของเราเอง
          else { const obj = this.env.IMAGES && await this.env.IMAGES.get(b.slip.replace(/^\/img\//, '')); if (!obj) return json({ error: 'ไม่พบไฟล์รูปสลิป' }, 404); verify = await easyslipVerify(this.env, { file: await obj.arrayBuffer(), type: obj.httpMetadata?.contentType }, { dup: false }) }
          const out = await this.run(actor, db => slipRecheckApply(db, { id: p.id, verify }));
          const db = await this.load(); return json({ ...out, state: this.stateFor(db, actor) });
        }
        if (path === '/api/admin/backup') { // ดาวน์โหลดไฟล์สำรอง (ผู้ดูแลระบบสูงสุด)
          if (actor.role !== 'superadmin') return json({ error: 'เฉพาะผู้ดูแลระบบสูงสุด' }, 403);
          await this.load(); const name = `phangam-backup-${new Date(Date.now() + 7 * 3600e3).toISOString().slice(0, 16).replace(/[-:T]/g, '')}.json`;
          return new Response(JSON.stringify(this.backup(), null, 1), { headers: { 'content-type': 'application/json; charset=utf-8', 'content-disposition': `attachment; filename="${name}"`, 'cache-control': 'no-store' } });
        }
        if (path === '/api/admin/ledger') { // สมุดรายวัน: ค้นตามช่วงวันที่ / ประเภท / รหัสจอง
          if (!PERM.acctView.includes(actor.role)) return json({ error: 'ไม่มีสิทธิ์' }, 403);
          const p = await req.json().catch(() => ({})), d = v => /^\d{4}-\d{2}-\d{2}$/.test(v || '') ? v : null;
          const types = Array.isArray(p.types) ? p.types.map(String) : [], q = String(p.q || '').trim().toLowerCase();
          let rows = this.sql.exec('SELECT json FROM ledger WHERE date>=? AND date<=? ORDER BY n DESC LIMIT 5000', d(p.from) || '0000-01-01', d(p.to) || '9999-12-31').toArray().map(r => JSON.parse(r.json));
          if (types.length) rows = rows.filter(r => types.includes(r.type));
          if (q) rows = rows.filter(r => [r.no, r.ref, r.desc, r.by, r.cat, r.party, r.note].some(x => String(x || '').toLowerCase().includes(q)));
          return json({ rows: rows.slice(0, +p.limit > 0 ? Math.min(+p.limit, 5000) : 2000), total: rows.length });
        }
        if (path === '/api/admin/mtRefresh' && req.method === 'POST') { // หน้าจัดการเนื้อหา: แปลภาษาอังกฤษ/จีนใหม่ทั้งหมด (ทำเบื้องหลัง)
          if (!PERM.content.includes(actor.role)) return json({ error: 'ไม่มีสิทธิ์ทำรายการนี้' }, 403);
          if (!this.env.AI && !this.env.MT_MOCK) return json({ error: 'ยังไม่ได้เปิดใช้ Workers AI — เพิ่ม binding "AI" ใน Cloudflare' }, 400);
          this.ctx.waitUntil(this.mtFill(true)); await new Promise(r => setTimeout(r, 50));
          const db = await this.load(); return json({ ok: true, msg: 'เริ่มแปลใหม่แล้ว — ใช้เวลาประมาณ 1–2 นาที', state: this.stateFor(db, actor) });
        }
        const name = path.slice(11), fn = adminActions[name]; if (!fn || req.method !== 'POST') return json({ error: 'not found' }, 404);
        const p = await req.json().catch(() => ({}));
        const out = await this.run(actor, db => fn(db, p, { hash: hashPw, verify: verifyPw, ledgerGet: no => this.ledgerGet(no) }));
        const db = await this.load(); this.mtKick(db); return json({ ...out, state: this.stateFor(db, actor) });
      }
      if (path === '/internal/can') { // worker ถามสิทธิ์ก่อนอัปโหลดรูป
        const actor = await this.actorOf(req); return json({ actor });
      }
      if (path === '/internal/tick') {
        const out = await this.run({ id: '-', name: 'ระบบ', role: 'system' }, db => ({ expired: expirePending(db), reminded: sendReminders(db), late: lateStartAlerts(db) }));
        this.mtKick(await this.load()); return json(out);
      }
      if (path === '/internal/line') return this.lineEvents(await req.json());
      return json({ error: 'not found' }, 404);
    } catch (e) {
      if (e instanceof UserError) return json({ error: e.message, ...(e.extra || {}) }, e.status || 400);
      console.error(e); return json({ error: 'เกิดข้อผิดพลาดในระบบ' }, 500);
    }
  }

  /* ----- LINE webhook: ไกด์พิมพ์เบอร์โทรใน OA เพื่อผูกบัญชีรับแจ้งเตือน ----- */
  async lineEvents(body) {
    const replies = [];
    await this.run({ id: '-', name: 'LINE OA', role: 'system' }, db => {
      for (const ev of body.events || []) {
        const userId = ev.source?.userId; if (!userId || !ev.replyToken) continue;
        const by = db.settings.lineLinkBy || 'both', how = { phone: '“เบอร์โทรศัพท์”', name: '“ชื่อ นามสกุล”', both: '“เบอร์โทรศัพท์” หรือ “ชื่อ นามสกุล”' }[by] || 'เบอร์โทรศัพท์';
        if (ev.type === 'follow') { replies.push([ev.replyToken, `สวัสดีครับ ไกด์ผาแง่มพิมพ์ ${how} ที่ลงทะเบียนไว้ เพื่อผูกบัญชีและรับแจ้งเตือนงานนำเที่ยว`]); continue }
        if (ev.type !== 'message' || ev.message?.type !== 'text') continue;
        const text = ev.message.text.trim(), digits = text.replace(/\D/g, '');
        const sm = text.match(/^ผูกหลังบ้าน\s*[:：]?\s*([A-Za-z0-9]{6})\b/); // ผู้ใช้หลังบ้านผูก LINE (รหัสจากเมนู ฉัน)
        if (sm) {
          const code = sm[1].toUpperCase(), u = db.users.find(x => x.active && x.role !== 'guide' && x.lineCode === code && x.lineCodeExp > Date.now());
          const rc = !u && (db.settings.lineRcpt || []).find(x => x.code === code && x.codeExp > Date.now());
          if (rc) { // ผู้รับแจ้งเตือนเพิ่มเติม
            rc.lineUserId = userId; delete rc.code; delete rc.codeExp; rc.linkedAt = nowISO();
            const on = Object.entries({ newbook: 'มีการจองใหม่', slipwait: 'สลิปรอตรวจ', paid: 'ชำระเงินสำเร็จ' }).filter(([k]) => rc.ev?.[k] !== false).map(([, l]) => l);
            db.$audit.push({ id: uid(), at: nowISO(), userId: '-', userName: 'LINE OA', action: 'user', detail: `ผู้รับแจ้งเตือนเพิ่มเติมผูก LINE: ${rc.name}` });
            replies.push([ev.replyToken, `ผูก LINE สำเร็จ ✅\nคุณ${rc.name} จะได้รับแจ้งเตือนจากระบบจองผาแง่ม: ${on.join(' · ') || '(ยังไม่ได้เลือกเรื่อง — ให้ผู้ดูแลระบบเลือกให้)'}`]);
            continue;
          }
          if (u) {
            db.users.forEach(x => { if (x !== u && x.lineUserId === userId) x.lineUserId = '' });
            u.lineUserId = userId; delete u.lineCode; delete u.lineCodeExp;
            db.$audit.push({ id: uid(), at: nowISO(), userId: u.id, userName: u.name, action: 'user', detail: `ผูก LINE รับแจ้งเตือนหลังบ้าน (${u.name})` });
            replies.push([ev.replyToken, `ผูก LINE สำเร็จ ✅\nคุณ${u.name} จะได้รับแจ้งเตือนจากระบบหลังบ้าน: มีการจองใหม่ · สลิปรอตรวจ · ชำระเงินสำเร็จ\nเลือกเปิด/ปิดแต่ละเรื่องได้ที่เมนู “ฉัน” ในระบบหลังบ้าน`]);
          } else replies.push([ev.replyToken, 'รหัสผูกไม่ถูกต้องหรือหมดอายุแล้ว — กรุณากด “ผูก LINE” ที่เมนู ฉัน ในระบบหลังบ้านเพื่อสร้างรหัสใหม่']);
          continue;
        }
        const norm = t => String(t || '').toLowerCase().replace(/^(นาย|นางสาว|นาง|น\.ส\.|mr\.?|mrs\.?|ms\.?|miss)\s*/i, '').replace(/[\s.]+/g, '');
        let g = null, err = '';
        const qr = /^ผูก\s*LINE/i.test(text); // ข้อความจาก QR ผูก LINE รายคน: "ผูก LINE: ชื่อ นามสกุล เบอร์"
        if (qr) {
          g = db.guides.find(x => x.active !== false && (x.phone || '').replace(/\D/g, '') === digits) || null;
          if (!g) err = 'ไม่พบไกด์ตามข้อมูลใน QR (อาจถูกแก้ไขเบอร์โทรแล้ว) กรุณาขอ QR ใหม่จากผู้จัดการไกด์';
        } else
        if (by !== 'name' && digits.length >= 9 && digits.length >= text.replace(/\s/g, '').length - 2) {
          g = db.guides.find(x => x.active !== false && (x.phone || '').replace(/\D/g, '') === digits) || null;
          if (!g) err = 'ไม่พบเบอร์นี้ในรายชื่อไกด์';
        } else if (by !== 'phone') {
          const k = norm(text), m = k.length >= 3 ? db.guides.filter(x => x.active !== false && norm(`${x.firstName}${x.lastName}`) === k) : [];
          if (m.length === 1) g = m[0]; else err = m.length > 1 ? 'พบไกด์ชื่อนี้มากกว่า 1 คน กรุณาพิมพ์เบอร์โทรแทน' : 'ไม่พบชื่อ-นามสกุลนี้ในรายชื่อไกด์ (พิมพ์ชื่อและนามสกุลให้ตรงกับที่ลงทะเบียน)';
        } else err = 'กรุณาพิมพ์เบอร์โทรศัพท์ที่ลงทะเบียนไว้';
        if (g) {
          db.guides.forEach(x => { if (x !== g && x.lineUserId === userId) x.lineUserId = '' });
          g.lineUserId = userId; db.$audit.push({ id: uid(), at: nowISO(), userId: '-', userName: 'LINE OA', action: 'guide', detail: `ผูก LINE กับไกด์ ${g.firstName} ${g.lastName}` });
          replies.push([ev.replyToken, `ผูกบัญชีสำเร็จ ✅ คุณ${g.firstName} ${g.lastName} จะได้รับแจ้งเตือนงานนำเที่ยวผ่าน LINE นี้`]);
        } else replies.push([ev.replyToken, `${err} — กรุณาพิมพ์ ${how} ให้ตรงกับที่ลงทะเบียน หรือติดต่อผู้จัดการไกด์`]);
      }
    });
    if (this.env.LINE_CHANNEL_TOKEN) for (const [replyToken, text] of replies)
      await fetch('https://api.line.me/v2/bot/message/reply', { method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${this.env.LINE_CHANNEL_TOKEN}` }, body: JSON.stringify({ replyToken, messages: [{ type: 'text', text }] }) }).catch(() => { });
    return json({ ok: true });
  }
}

function b64u(x) { const b = typeof x === 'string' ? new TextEncoder().encode(x) : new Uint8Array(x); let s = ''; b.forEach(c => s += String.fromCharCode(c)); return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '') }
