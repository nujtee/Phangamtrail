// ระบบจองเดินป่าผาแง่ม — ตรรกะหลัก (ฝั่งเซิร์ฟเวอร์ เป็นแหล่งความจริงเดียว)
// ทุกฟังก์ชันทำงานบนวัตถุ db ในหน่วยความจำ; engine.js เป็นผู้โหลด/บันทึกลง SQLite

/* ===== เวลา (ยึดเวลาไทย UTC+7 เสมอ ไม่ขึ้นกับเครื่องเซิร์ฟเวอร์) ===== */
const TZ = 7 * 3600e3;
export const pad = n => String(n).padStart(2, '0');
const bkk = (t = Date.now()) => new Date(t + TZ);
export const today = () => { const d = bkk(); return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}` };
export const addDays = (s, n) => { const d = new Date(s + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10) };
export const nowISO = () => new Date().toISOString();
const atBKK = (date, time) => new Date(`${date}T${time}:00+07:00`);
export const toMin = t => { const [h, m] = t.split(':').map(Number); return h * 60 + m };
const fromMin = m => pad(Math.floor(m / 60)) + ':' + pad(m % 60);
const TH_MON = ['ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.'];
const TH_DAY = ['อา.', 'จ.', 'อ.', 'พ.', 'พฤ.', 'ศ.', 'ส.'];
export const fmtDate = s => { const d = new Date(s + 'T00:00:00Z'); return `${TH_DAY[d.getUTCDay()]} ${d.getUTCDate()} ${TH_MON[d.getUTCMonth()]} ${d.getUTCFullYear() + 543}` };
const fmtDateS = s => { const d = new Date(s + 'T00:00:00Z'); return `${d.getUTCDate()} ${TH_MON[d.getUTCMonth()]}` };
export const baht = n => (Number(n) < 0 ? '−' : '') + '฿' + Math.abs(Number(n || 0)).toLocaleString('en-US');
export const uid = () => crypto.randomUUID().replace(/-/g, '').slice(0, 12);

/* ===== บทบาทและสิทธิ์ ===== */
export const ROLES = {
  superadmin: { label: 'ผู้ดูแลระบบสูงสุด', pages: ['dashboard', 'calendar', 'content', 'bookings', 'guides', 'fin', 'accounting', 'outacc', 'journal', 'payouts', 'park', 'refund', 'expense', 'close', 'payments', 'village', 'notifications', 'users', 'settings', 'backup', 'audit'] },
  admin: { label: 'ผู้ดูแลระบบ', pages: ['dashboard', 'calendar', 'content', 'bookings', 'guides', 'fin', 'accounting', 'outacc', 'journal', 'payouts', 'park', 'refund', 'expense', 'close', 'payments', 'village', 'notifications', 'settings', 'backup', 'audit'] },
  finance: { label: 'เจ้าหน้าที่บัญชี/การเงิน', pages: ['dashboard', 'calendar', 'bookings', 'fin', 'accounting', 'outacc', 'journal', 'payouts', 'park', 'refund', 'expense', 'close', 'payments', 'village', 'backup', 'audit'] },
  guidemgr: { label: 'ผู้จัดการไกด์', pages: ['dashboard', 'calendar', 'bookings', 'guides', 'payouts', 'park', 'notifications', 'audit'] }, // 31 ธ.ค. เพิ่มหน้านำส่งอุทยาน (ดูอย่างเดียว) // 4 ธ.ค. เพิ่มหน้าเบิกจ่ายไกด์
  staff: { label: 'เจ้าหน้าที่ประสานงาน', pages: ['dashboard', 'calendar', 'content', 'bookings', 'guides', 'notifications'] },
  guide: { label: 'ไกด์', pages: ['mytrips'] },
  checker: { label: 'เจ้าหน้าที่ตรวจก่อนเริ่มเดิน', pages: ['calendar'] }, // 1 ธ.ค. ผู้ใช้ขอ: เห็นเฉพาะหน้าปฏิทิน + กด "ผ่านการตรวจ"
};
export const PERM = {
  confirmPay: ['superadmin', 'admin', 'finance'],
  assign: ['superadmin', 'admin', 'guidemgr', 'staff'],
  markUnavail: ['superadmin', 'admin', 'guidemgr'],
  cancel: ['superadmin', 'admin', 'staff'],
  tripAdmin: ['superadmin', 'admin', 'guidemgr'],
  payout: ['superadmin', 'admin', 'finance'],
  payoutGuide: ['superadmin', 'admin', 'finance', 'guidemgr'], // ยืนยันจ่ายค่าไกด์ (ผู้จัดการไกด์ได้ตั้งแต่ 4 ธ.ค.) · โอนหมู่บ้านยังใช้ payout
  payoutUndo: ['superadmin'],
  editGuides: ['superadmin', 'admin', 'guidemgr', 'staff'],
  users: ['superadmin'],
  lineRcpt: ['superadmin', 'admin'], // เพิ่ม/ลบ ผู้รับแจ้งเตือน LINE เพิ่มเติม (ไม่ต้องมีบัญชีหลังบ้าน)
  settings: ['superadmin', 'admin'],
  payments: ['superadmin', 'admin', 'finance'],
  content: ['superadmin', 'admin', 'staff'],
  acctView: ['superadmin', 'admin', 'finance'], // ดูภาพรวม/สมุดรายวัน/รายงาน
  parkView: ['superadmin', 'admin', 'finance', 'guidemgr'], // ดูหน้านำส่งอุทยาน (ผู้จัดการไกด์ดูอย่างเดียว · 31 ธ.ค.)
  acctPost: ['superadmin', 'admin', 'finance'], // นำส่งอุทยาน · บันทึกรายจ่าย/รายรับอื่น
  acctSetup: ['superadmin', 'finance'], // เปิดใช้สมุดบัญชี (ยอดยกมา) · ตั้งค่าบัญชี
  acctRev: ['superadmin'], // กลับรายการ · ล้างสมุดบัญชี · เปิดงวดกลับ
  acctClose: ['superadmin', 'finance'], // กระทบยอดธนาคาร · ปิดงวด
  refundApprove: ['superadmin', 'admin'], // ยกเลิกและคืนเงิน (กำหนดยอดคืน)
  refundPay: ['superadmin', 'admin', 'finance'], // โอนคืนแล้ว + แนบสลิป
  checkin: ['superadmin', 'admin', 'finance', 'guidemgr', 'staff', 'checker'], // กด "ผ่านการตรวจ" ในวันเดินป่า (เจ้าหน้าที่หลังบ้านทุกบทบาท ยกเว้นไกด์)
  checkinUndo: ['superadmin', 'admin'], // ยกเลิกการกดผ่านการตรวจ (กดผิด)
};
const can = (actor, p) => !!actor && PERM[p].includes(actor.role);

export class UserError extends Error { constructor(m, status = 400, extra = null) { super(m); this.status = status; this.extra = extra } }
const fail = m => { throw new UserError(m) };
const need = (actor, p) => { if (!can(actor, p)) throw new UserError('ไม่มีสิทธิ์ทำรายการนี้', 403) };

/* ===== ข้อมูลตั้งต้น (ระบบจริง: ไม่มีไกด์/การจองตัวอย่าง) ===== */
function ph(label, hue) {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="800" height="600" viewBox="0 0 800 600"><defs><linearGradient id="a" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="hsl(${hue},55%,78%)"/><stop offset="1" stop-color="hsl(${hue},45%,92%)"/></linearGradient></defs><rect width="800" height="600" fill="url(#a)"/><path d="M0 600 L180 300 L300 430 L470 200 L800 600Z" fill="hsl(${(hue + 120) % 360},30%,38%)"/><path d="M0 600 L260 420 L420 520 L620 380 L800 600Z" fill="hsl(${(hue + 120) % 360},35%,28%)"/><text x="400" y="110" font-family="sans-serif" font-size="40" fill="#fff" text-anchor="middle">${label}</text><text x="400" y="160" font-family="sans-serif" font-size="22" fill="#fff" text-anchor="middle" opacity=".8">รูปตัวอย่าง — เปลี่ยนได้ที่หลังบ้าน</text></svg>`;
  return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
}
export function seedState() {
  const cats = [['c1', 'วิวผาแง่ม', 150], ['c2', 'ทะเลหมอก', 210], ['c3', 'ดอกไม้และธรรมชาติ', 100], ['c4', 'กิจกรรมเดินป่า', 30]];
  return {
    settings: {
      groupFee: 1100, entryRates: { ta: 30, tc: 30, fa: 30, fc: 30 }, maxGroup: 6, payDeadlineMin: 30,
      maxPeoplePerDay: 0, maxGroupsPerSlot: 1, slot1: true, maxGroupsPerGuideDay: 1, minLead: { v: 12, u: 'h' }, seasons: [], promos: [],
      slotStart: '06:00', slotEnd: '12:00', slotStep: 15, slotV2: true, tripHours: 3, bookAheadDays: 60, rules: '', vehicleFee: 30, motoFee: 20, shuttleFee: 40, shuttleVil: 5, lineLinkBy: 'both', lineOa: '',
      split: { guide: 700, village: 100, park: 300 }, extraGuideFee: 700, villageAcct: { bankName: '', accountName: '', accountNo: '' },
      channels: {
        bank: { on: false, mode: 'manual', bankName: '', accountName: '', accountNo: '' },
        promptpay: { on: false, mode: 'manual', id: '', name: '' },
        paypal: { on: false, mode: 'manual', email: '', me: '', passFee: true, feePct: 4.4, feeFixed: 11 },
        alipay: { on: false, mode: 'manual', accountId: '', name: '', image: '' },
        truemoney: { on: false, mode: 'manual', phone: '', name: '', image: '' },
      },
    },
    site: {
      home: { title: 'ผาแง่ม', subtitle: 'เดินป่าชมวิวพร้อมไกด์ชุมชนท้องถิ่น', intro: 'จองรอบเดินป่าออนไลน์ ชำระเงินง่าย ไกด์ท้องถิ่นพาเดินทุกกลุ่ม', hero: '' },
      gallery: { cats: cats.map(([id, name]) => ({ id, name })), imgs: cats.map(([id, name, hue]) => ({ id: uid(), cat: id, src: ph(name, hue), caption: '', at: nowISO() })) },
      stays: [],
      about: { title: 'เกี่ยวกับเรา', body: 'แก้ไขเนื้อหานี้ได้ที่หลังบ้าน เมนู “จัดการเนื้อหาเว็บไซต์”' },
      org: [],
    },
    guides: [], users: [], bookings: [], unavail: [],
    rotSeq: 0, lastGuideId: null, seq: 1000, lastReminder: '',
    audit: [], notifications: [],
  };
}

/* ===== ตัวช่วยคำนวณ ===== */
export const PAX = [['ta', 'คนไทย ผู้ใหญ่'], ['tc', 'คนไทย เด็ก'], ['fa', 'ชาวต่างชาติ ผู้ใหญ่'], ['fc', 'ชาวต่างชาติ เด็ก']];
const paxCount = p => PAX.reduce((a, [k]) => a + (+p[k] || 0), 0);
const entryOf = (p, r) => PAX.reduce((a, [k]) => a + (+p[k] || 0) * (+r[k] || 0), 0);
const gObj = (db, id) => db.guides.find(g => g.id === id);
const gName = (db, id) => { const g = gObj(db, id); return g ? `${g.firstName} ${g.lastName}` : '-' };
/* ไกด์ต่อกลุ่ม: 1 คนต่อ maxGroup คน · ค่าเริ่มต้นรับกลุ่มละไม่เกิน maxGroup คน (เกินให้จองกลุ่มใหม่)
   เปิด settings.bigGroup → รับกลุ่มใหญ่ได้ถึง MAX_GUIDES เท่า (เช่น 7–12 คน = ไกด์ 2 คน + ค่าไกด์เพิ่ม) */
export const MAX_GUIDES = 2;
export const maxGuidesOf = s => s?.bigGroup ? MAX_GUIDES : 1;
export const guidesFor = (s, people) => Math.min(maxGuidesOf(s), Math.max(1, Math.ceil((+people || 1) / Math.max(1, +s.maxGroup || 6))));
const needG = b => b.promo ? 0 : Math.max(1, +b.guidesNeeded || 1); // การจองโปรโมชั่นเดินฟรี = ไม่ใช้ไกด์
const gIds = b => [b.guideId, b.guide2Id].filter(Boolean);
const hasGuide = (b, gid) => !!gid && (b.guideId === gid || b.guide2Id === gid);
const missingG = b => Math.max(0, needG(b) - gIds(b).length);
const gNames = (db, b) => gIds(b).map(id => gName(db, id)).join(' + ') || '-';
const byId = (db, id) => db.bookings.find(b => b.id === id) || fail('ไม่พบรายการจอง');
export const activeGuides = db => db.guides.filter(g => g.active && !g.reserve).sort((a, b) => a.priority - b.priority); // ไกด์หลัก (อยู่ในคิววน)
/* ===== ไกด์สำรอง: ไม่อยู่ในคิววน · เรียกทีละคนตามลำดับ (rOrder) เมื่อไกด์หลักไม่พอ/ไม่ว่าง · เปิดล่วงหน้ารายวันได้ (g.pre) ===== */
export const reserveGuides = db => db.guides.filter(g => g.active && g.reserve).sort((a, b) => (a.rOrder || 0) - (b.rOrder || 0));
export const RS = db => ({ mode: 'auto', waitMin: 180, nearHours: 12, nearWaitMin: 30, rotate: true, countPre: true, notifyEmpty: true, ...(db.settings.reserve || {}) });
const preGuides = (db, date) => reserveGuides(db).filter(g => (g.pre || []).includes(date) && !unavailOn(db, g.id, date)); // สำรองที่เปิดล่วงหน้าวันนั้น
const capGuides = (db, date) => [...activeGuides(db), ...(RS(db).countPre ? preGuides(db, date) : [])]; // ไกด์ที่นับเป็นที่ว่างให้ลูกค้าจอง
export function slotList(db) { const s = db.settings, o = []; for (let m = toMin(s.slotStart); m <= toMin(s.slotEnd); m += Math.max(5, +s.slotStep || 15)) o.push(fromMin(m)); return o }
function guideBusy(db, gid, date, time, exceptId) {
  const dur = db.settings.tripHours * 60, st = toMin(time);
  return db.bookings.some(b => b.id !== exceptId && hasGuide(b, gid) && b.status !== 'cancelled' && b.trip !== 'paidcancel' && b.date === date && Math.abs(toMin(b.time) - st) < dur);
}
const unavailOn = (db, gid, date) => db.unavail.some(u => u.guideId === gid && u.date === date);
const guideDayCount = (db, gid, date, exceptId) => db.bookings.filter(b => b.id !== exceptId && hasGuide(b, gid) && b.status !== 'cancelled' && b.trip !== 'paidcancel' && b.date === date).length;
function guideBlocked(db, gid, date, time, exceptId, b) {
  const cap = +db.settings.maxGroupsPerGuideDay || 0;
  return (cap > 0 && guideDayCount(db, gid, date, exceptId) >= cap) || guideBusy(db, gid, date, time, exceptId) || unavailOn(db, gid, date) || !!(b && (b.declined || []).some(d => d.guideId === gid));
}
const dayGuides = (db, date) => capGuides(db, date).filter(g => !unavailOn(db, g.id, date));
const DONE = ['completed', 'noshow', 'paidcancel'];
const isDone = b => DONE.includes(b.trip);
const isLocked = b => b.trip === 'started' || isDone(b) || b.manual;
function normalizePriorities(db, firstId) {
  const tie = (a, b) => (a.id === firstId ? -1 : b.id === firstId ? 1 : 0);
  const L = db.guides.filter(g => !g.reserve).sort((a, b) => (a.active ? 0 : 1) - (b.active ? 0 : 1) || a.priority - b.priority || tie(a, b));
  L.forEach((g, i) => g.priority = i + 1);
  const R = db.guides.filter(g => g.reserve).sort((a, b) => (a.active ? 0 : 1) - (b.active ? 0 : 1) || (a.rOrder || 0) - (b.rOrder || 0) || tie(a, b));
  R.forEach((g, i) => { g.rOrder = i + 1; g.priority = 1000 + i + 1 });
}
function moveToLast(db, gid) {
  const g = gObj(db, gid); if (!g) return;
  if (g.reserve) g.rOrder = Math.max(0, ...db.guides.filter(x => x.reserve).map(x => x.rOrder || 0)) + 1;
  else g.priority = Math.max(0, ...db.guides.filter(x => !x.reserve).map(x => x.priority)) + 1;
  normalizePriorities(db, null);
}

/* ===== ฤดูกาล / จองล่วงหน้า ===== */
function earliestBooking(db) {
  const l = db.settings.minLead || { v: 0, u: 'h' }, v = +l.v || 0, d = new Date();
  if (l.u === 'm') d.setUTCMonth(d.getUTCMonth() + v); else d.setTime(d.getTime() + v * (l.u === 'd' ? 86400e3 : l.u === 'min' ? 60e3 : 3600e3)); // min = นาที (30 ธ.ค.) · m = เดือน
  return d;
}
const slotOpen = (db, date, time) => atBKK(date, time) >= earliestBooking(db);
function seasonCovers(x, date) {
  if (x.kind === 'date') return date >= x.from && date <= x.to;
  const m = +date.slice(5, 7), f = +x.from, t = +x.to; return f <= t ? (m >= f && m <= t) : (m >= f || m <= t);
}
const closedSeason = (db, date) => (db.settings.seasons || []).find(x => x.active && seasonCovers(x, date));
/* โปรโมชั่นเดินขึ้นฟรี (settings.promos): วันที่ถึงวันที่ · ฟรีทั้งหมด (ยอด ฿0 ยืนยันทันที ไม่ต้องแนบสลิป) · ไม่จับคู่ไกด์ ไม่กระทบคิวไกด์
   · จำกัดจำนวนคนต่อวัน (cap, 0 = ไม่จำกัด) · กลุ่มละไม่เกิน maxGroup คน · วันนั้นจองแบบมีไกด์ไม่ได้ · ช่วงปิดรับจองมีผลก่อนโปรโมชั่น */
export const promoOn = (db, date) => (db.settings.promos || []).find(x => x.active && date >= x.from && date <= x.to) || null;
/* ตั้งโปรโมชั่นทับวันที่มีการจองแบบมีไกด์อยู่แล้ว (ผู้ใช้เลือก 27 พ.ย.): ตัดไกด์ออก → เปลี่ยนเป็นเดินฟรี (วัน เวลา คนเหมือนเดิม)
   · จ่ายแล้ว/แนบสลิปแล้ว → คืนเงินเต็มจำนวน (เข้าหน้า ↩️ คืนเงิน · ลูกค้ากรอกบัญชีรับเงินคืนเองที่ "ตรวจสอบการจอง") · ยังไม่จ่าย → ยืนยันฟรีทันที
   · เอางานออกจากคิวแล้วจัดคิวใหม่ตั้งแต่งานแรกที่ถูกตัด → ไกด์คนเดิมได้งานถัดไปโดยไม่เสียคิว · แจ้งไกด์ทุกคนที่งานเปลี่ยน · อีเมลแจ้งลูกค้า */
const promoHit = (db, x) => db.bookings.filter(b => !b.promo && !b.refund && b.date >= today() && b.date >= x.from && b.date <= x.to
  && (b.status === 'pending' || (b.status === 'paid' && b.trip !== 'paidcancel' && b.trip !== 'started' && !isDone(b)))).sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time));
const hitView = (db, L) => L.map(b => ({ code: b.code, date: b.date, time: b.time, people: b.people, st: b.status === 'paid' ? 'paid' : b.slip ? 'review' : 'pending', amt: +b.total || 0, guides: gIds(b).length ? gNames(db, b) : '' }));
function promoConvert(db, pr) {
  const L = promoHit(db, pr); if (!L.length) return null;
  const now = nowISO(), keys = L.filter(b => b.qn != null).map(qKey).sort(), cut = new Set(); let rf = 0, rfAmt = 0;
  L.forEach(b => {
    const G = gIds(b).map(id => gObj(db, id)).filter(Boolean); G.forEach(g => { notifyGuide(db, g, b, 'promo'); cut.add(g.id) });
    const P = b.status === 'paid' ? 0 : partSum(b), T = P || +b.total || 0, money = T > 0 && (b.status === 'paid' || !!b.slip), chk = b.status !== 'paid' && !(P && b.slip === b.partial[b.partial.length - 1].url);
    b.promo = { id: pr.id, name: pr.name, conv: true, was: T, at: now };
    Object.assign(b, { guideId: null, guide2Id: null, manual: false, rlock: [], qn: null, trip: 'free', expiresAt: null });
    (b.rreq || []).forEach(r => { if (r.st === 'pending') { r.st = 'cancelled'; r.endAt = now } });
    if (money) { // จ่ายแล้ว → คืนเงินเต็มจำนวน (การจองยังอยู่ เดินฟรี)
      if (chk) Object.assign(b, { status: 'paid', paidConfirmedBy: 'โปรโมชั่นเดินฟรี (รับสลิปไว้ — ยังไม่ได้ตรวจยอด)', paidConfirmedAt: now });
      b.refund = { amt: T, ...(P ? { base: P } : {}), keep: 'fund', keepAmt: 0, reason: `วันโปรโมชั่น "${pr.name}" — เดินฟรี ไม่มีไกด์`, to: '', st: 'pending', at: now, by: db.$actor.id, byName: db.$actor.name, auto: true, chk };
      rf++; rfAmt += T; notifyCustomer(db, b, 'promo_refund');
    } else { // ยังไม่จ่าย → ยืนยันฟรีทันที
      Object.assign(b, { groupFee: 0, entryTotal: 0, vehicleFee: 0, motoFee: 0, vehicleTotal: 0, shuttleFee: 0, shuttleTotal: 0, shuttleVilFee: 0, shuttleVil: 0, extraGuideFee: 0, extraGuideTotal: 0, total: 0, split: Object.fromEntries(Object.keys(b.split || {}).map(k => [k, 0])),
        status: 'paid', paidAmount: 0, payFee: 0, paidConfirmedBy: 'โปรโมชั่นเดินฟรี', paidConfirmedAt: now });
      notifyCustomer(db, b, 'promo_conv');
    }
  });
  db.$qWhy = `คิวขยับเพราะตั้งวันโปรโมชั่นเดินฟรี "${pr.name}" ${fmtDateS(pr.from)}${pr.to !== pr.from ? '–' + fmtDateS(pr.to) : ''}`;
  const ch = keys.length ? rerunFrom(db, keys[0]) : []; delete db.$qWhy;
  const notified = new Set(cut); ch.forEach(c => [...c.old, ...c.nw].forEach(id => { if (!c.old.includes(id) || !c.nw.includes(id)) notified.add(id) }));
  log(db, 'promo', `โปรโมชั่น "${pr.name}": เปลี่ยน ${L.length} การจองเป็นเดินฟรี (${L.map(b => b.code).join(', ')})${rf ? ` · คืนเงิน ${rf} รายการ ${baht(rfAmt)}` : ''} · ตัดไกด์ ${cut.size} คน · จัดคิวใหม่ ${ch.length} งาน`);
  return { n: L.length, rf, rfAmt, cut: cut.size, shifted: ch.length, notified: notified.size };
}
const convMsg = r => r ? ` — เปลี่ยน ${r.n} การจองเป็นเดินฟรี${r.rf ? ` · คืนเงิน ${r.rf} รายการ ${baht(r.rfAmt)} (ดูที่ บัญชี → คืนเงิน)` : ''} · จัดคิวไกด์ใหม่ ${r.shifted} งาน · แจ้งไกด์ ${r.notified} คน` : '';
const dayPeople = (db, date) => db.bookings.filter(b => b.status !== 'cancelled' && b.trip !== 'paidcancel' && b.date === date).reduce((a, b) => a + (+b.people || 0), 0);
const seasonText = x => x.kind === 'date' ? `${fmtDate(x.from)} – ${fmtDate(x.to)}` : `${TH_MON[x.from - 1]} – ${TH_MON[x.to - 1]} ของทุกปี`;

/* ===== ความจุต่อรอบ ===== */
const freeGuides = (db, date, time) => capGuides(db, date).filter(g => !guideBlocked(db, g.id, date, time)).length;
function slotCapacity(db, date, time, people) {
  const s = db.settings, dur = s.tripHours * 60, cap = +s.maxGroupsPerGuideDay || 0;
  const live = db.bookings.filter(b => b.status !== 'cancelled' && b.trip !== 'paidcancel' && b.date === date), pend = live.filter(b => missingG(b) > 0);
  const W = L => L.reduce((a, b) => a + missingG(b), 0); // จำนวนไกด์ที่ยังต้องใช้ (กลุ่มใหญ่ = 2)
  let free = freeGuides(db, date, time) - W(pend.filter(b => Math.abs(toMin(b.time) - toMin(time)) < dur));
  if (cap > 0) { const dayLeft = dayGuides(db, date).reduce((a, g) => a + Math.max(0, cap - guideDayCount(db, g.id, date)), 0) - W(pend); free = Math.min(free, dayLeft) }
  if (+s.maxGroupsPerSlot > 0) free = Math.min(free, +s.maxGroupsPerSlot - live.filter(b => b.time === time).reduce((a, b) => a + needG(b), 0));
  let reason = free <= 0 ? 'เต็ม' : '';
  if (+s.maxPeoplePerDay > 0) { const left = +s.maxPeoplePerDay - live.reduce((a, b) => a + b.people, 0); if (left < (people || 1)) { free = 0; reason = left > 0 ? `เหลือ ${left} ที่` : 'เต็มวัน' } }
  return { free: Math.max(0, free), reason };
}
export function availability(db, date, people) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date || '')) fail('วันที่ไม่ถูกต้อง');
  const cs = closedSeason(db, date);
  if (cs) return { date, closed: { name: cs.name, text: seasonText(cs) }, slots: [] };
  if (date > addDays(today(), db.settings.bookAheadDays)) return { date, tooFar: true, slots: [] };
  const pr = promoOn(db, date);
  if (pr) { // วันโปรโมชั่น: ไม่ใช้ไกด์ จำกัดเฉพาะจำนวนคนต่อวัน
    const cap = +pr.cap || 0, left = cap > 0 ? cap - dayPeople(db, date) : null, n = Math.max(1, +people || 1), ok = left == null || left >= n;
    return { date, guides: 0, promo: { name: pr.name, note: pr.note || '', cap, left: left == null ? null : Math.max(0, left) },
      slots: slotList(db).map(t => !slotOpen(db, date, t) ? { t, free: 0, reason: 'lead' } : { t, free: ok ? (left == null ? 99 : Math.floor(left / n)) : 0, reason: ok ? '' : left > 0 ? `เหลือ ${left} ที่` : 'เต็มวัน' }) };
  }
  if (!dayGuides(db, date).length) return { date, noGuide: true, slots: [] };
  const gn = guidesFor(db.settings, people);
  return {
    date, guides: gn, slots: slotList(db).map(t => {
      if (!slotOpen(db, date, t)) return { t, free: 0, reason: 'lead' };
      const c = slotCapacity(db, date, t, people), f = Math.floor(c.free / gn); // free = จำนวนกลุ่มขนาดนี้ที่ยังรับได้ (กลุ่มใหญ่ใช้ไกด์ 2 คน)
      return { t, free: f, reason: f > 0 ? '' : c.free > 0 ? `ไกด์ว่างไม่พอ (ต้องใช้ ${gn} คน)` : c.reason || 'เต็ม' };
    })
  };
}

// ที่ว่างของวัน โดยไม่นับการจอง b เอง (ใช้ตอนเปลี่ยนวัน/เวลา)
function availWithout(db, b, date, people = b.people) { const i = db.bookings.indexOf(b); if (i >= 0) db.bookings.splice(i, 1); try { return availability(db, date, people) } finally { if (i >= 0) db.bookings.splice(i, 0, b) } }

/* ตรวจสลิปกับ EasySlip (secret EASYSLIP_API_KEY) — https://document.easyslip.com/en/v1/verify/bank/payload
   src: QR payload (string) หรือ { payload } หรือ { file: ArrayBuffer, type } (ส่งรูปให้ EasySlip อ่าน QR เอง) · opt.dup=false → ไม่ให้ EasySlip เช็กว่าเคยตรวจแล้ว (ใช้ตอนส่งตรวจซ้ำ) */
export const ES_MSG = { invalid_payload: 'QR ไม่ใช่สลิปที่ธนาคารรู้จัก', invalid_image: 'รูปนี้อ่าน QR สลิปไม่ได้', image_size_too_large: 'รูปใหญ่เกินกว่าที่ EasySlip รับได้', slip_not_found: 'ไม่พบรายการนี้ที่ธนาคาร (อาจเป็นสลิปปลอม)', slip_pending: 'ธนาคารยังไม่ส่งข้อมูล (โอนไม่ถึง 5 นาที) — ตรวจอีกครั้งภายหลัง', unauthorized: 'คีย์ EasySlip ไม่ถูกต้อง', quota_exceeded: 'โควตา EasySlip หมด', duplicate_slip: 'EasySlip แจ้งว่าสลิปนี้เคยถูกตรวจแล้ว (อาจใช้ซ้ำกับที่อื่น)' };
export async function easyslipVerify(env, src, opt = {}) {
  const dupQ = opt.dup === false ? '' : 'true', base = env.EASYSLIP_URL || 'https://api.easyslip.com', auth = { authorization: `Bearer ${env.EASYSLIP_API_KEY}` };
  const payload = typeof src === 'string' ? src : src?.payload;
  try {
    let r;
    const signal = AbortSignal.timeout(+env.EASYSLIP_TIMEOUT_MS || 15000); // EasySlip ตอบช้า/ค้าง → ไม่ให้ลูกค้ารอเงียบ (9 ธ.ค.) — นับเป็นระบบตรวจขัดข้อง: รับสลิปไว้ "รอตรวจสลิป"
    if (payload) r = await fetch(`${base}/v1/verify?payload=${encodeURIComponent(payload)}${dupQ ? '&checkDuplicate=true' : ''}`, { headers: auth, signal });
    else { const fd = new FormData(); fd.append('file', new Blob([src.file], { type: src.type || 'image/jpeg' }), 'slip.' + ((src.type || '').split('/')[1] || 'jpg')); if (dupQ) fd.append('checkDuplicate', 'true'); r = await fetch(`${base}/v1/verify`, { method: 'POST', headers: auth, body: fd, signal }) }
    const j = await r.json().catch(() => ({})), d = j.data || null, m = j.message || '';
    const pick = x => ({ amount: +(x.amount?.amount ?? x.amount) || 0, ref: x.transRef || '', time: x.date || null,
      recv: [x.receiver?.account?.bank?.account, x.receiver?.account?.proxy?.account].filter(Boolean).map(String),
      recvName: x.receiver?.account?.name?.th || x.receiver?.account?.name?.en || '', bank: x.sender?.bank?.short || '', payload: x.payload || '' });
    if (r.ok && j.status === 200 && d) return { ok: true, provider: 'EasySlip', ...pick(d), msg: 'ตรวจกับธนาคารผ่าน' };
    if (m === 'duplicate_slip' && d) return { ok: true, dup: true, provider: 'EasySlip', ...pick(d), msg: ES_MSG.duplicate_slip };
    return { ok: false, provider: 'EasySlip', code: m, notFound: m === 'slip_not_found', amount: 0, ref: '', msg: ES_MSG[m] || `ตรวจไม่ผ่าน (${m || r.status})` };
  } catch (e) { return { ok: false, provider: 'EasySlip', code: 'net', amount: 0, ref: '', msg: e?.name === 'TimeoutError' ? 'EasySlip ตอบช้า (เกิน 15 วินาที)' : 'ติดต่อ EasySlip ไม่ได้' } }
}

/* เจ้าหน้าที่กด "ส่งตรวจซ้ำ" (engine เรียก EasySlip แล้วส่งผลมา) — ใช้กติกาเดียวกับตอนลูกค้าแนบสลิป
   p: { id, verify } · ไม่อยู่ใน adminActions (กันไม่ให้ส่งผลตรวจปลอมมาจากหน้าเว็บ) */
export function slipRecheckApply(db, p) {
  need(db.$actor, 'confirmPay'); const b = byId(db, p.id), v = p.verify, who = db.$actor.name;
  if (b.status !== 'pending' || !b.slip) fail('ส่งตรวจซ้ำได้เฉพาะการจองที่แนบสลิปแล้วและยังไม่ยืนยันรับเงิน');
  if ((b.partial || []).some(x => x.url === b.slip)) fail('สลิปล่าสุดตรวจผ่านแล้ว (ชำระบางส่วน) — รอลูกค้าโอนเพิ่ม');
  const ch = db.settings.channels?.[b.payChannel] || {}, need0 = b.total, prev = b.slipIssue || [];
  const tOld = v?.ok && v.time && Date.parse(v.time) < Date.parse(b.createdAt) - 10 * 60e3, rOk = v?.ok ? recvMatch(db, v.recv) : null;
  const ref = v?.ok && v.ref ? String(v.ref).slice(0, 80) : b.slipRef;
  b.slipVerify = { ok: !!v?.ok, provider: String(v?.provider || 'EasySlip').slice(0, 20), amount: +v?.amount || 0, ref: String(v?.ref || '').slice(0, 80), msg: String(v?.msg || '').slice(0, 200), at: nowISO(), time: v?.time || null, recvOk: rOk, recv: (v?.recv || []).filter(Boolean).join(' / ').slice(0, 80), recvName: String(v?.recvName || '').slice(0, 80), dup: !!v?.dup, recheck: who };
  if (v?.ok && v.ref) b.slipRef = ref;
  if (v?.ok && v.payload && !b.slipQr) b.slipQr = String(v.payload).slice(0, 512);
  const dupB = v?.ok && v.ref ? db.bookings.find(x => x !== b && slipHit(x, v.ref, '', '')) : null;
  const prior = partSum(b), amt = v?.ok ? r2(+v.amount || 0) : 0, sum = r2(prior + amt);
  const keepK = ['dup', 'notslip', 'noqr', 'vdup'], I = prev.filter(x => keepK.includes(x.k) && !(x.k === 'noqr' && v?.ok)), add = (k, t, c) => { if (!I.some(x => x.k === k)) I.push({ k, t, c: c || '' }) };
  if (dupB) { add('dup', `สลิปซ้ำกับการจอง ${dupB.code}${dupB.status === 'paid' ? ' (ชำระแล้ว)' : ''}`, 'สลิปนี้เคยถูกใช้กับการจองอื่นแล้ว'); b.slipDup = dupB.code }
  if (v && !v.ok) { const bk = v.notFound || SLIP_CUST.includes(v.code); add(v.notFound || v.code === 'invalid_payload' ? 'fake' : v.code === 'slip_pending' ? 'wait' : 'sys', `${bk ? 'ตรวจกับธนาคารไม่ผ่าน' : 'ตรวจอัตโนมัติไม่ได้'}: ${b.slipVerify.msg}`, bk ? b.slipVerify.msg : '') }
  const clean = !!v?.ok && amt > 0 && !I.some(x => ['dup', 'notslip', 'vdup'].includes(x.k)) && rOk !== false && !tOld && SLIP_QR_CH.includes(b.payChannel);
  if (v?.ok) {
    if (!clean && sum < need0) add('short', `ยอดในสลิป ${baht(v.amount)} ไม่ครบ ${baht(r2(need0 - prior))}`, `ยอดเงินที่โอนไม่ตรง (${baht(v.amount)} จาก ${baht(r2(need0 - prior))}) กรุณาโอนให้ครบจำนวน`);
    if (rOk === false) add('recv', 'บัญชีผู้รับในสลิปไม่ตรงกับบัญชีของเรา', 'บัญชีผู้รับเงินในสลิปไม่ตรงกับบัญชีของเรา');
    if (tOld) add('old', 'สลิปโอนก่อนเวลาจอง (อาจเป็นสลิปเก่า)', 'สลิปโอนก่อนเวลาที่ทำการจอง');
  }
  const res = v?.ok ? `${baht(amt)}${v.ref ? ' · ref ' + v.ref : ''}` : b.slipVerify.msg;
  if (clean && sum < need0) { // ยอดไม่ครบ → เก็บเป็นชำระบางส่วน ให้ลูกค้าโอนเพิ่ม (เหมือนตอนแนบ)
    b.slipIssue = I.filter(x => x.k !== 'noqr').length ? I : null;
    (b.partial = b.partial || []).push({ url: b.slip, qr: b.slipQr || null, hash: b.slipHash || null, ref: ref || null, bank: b.slipBank || v.bank || null, amt, at: b.slipAt, time: v.time || null });
    b.paidAmount = sum; const remain = r2(need0 - sum);
    log(db, 'slip', `ส่งตรวจซ้ำ ${b.code} (EasySlip) โดย ${who} → ${res} — ยอดเงินที่โอนไม่ครบ: รวมได้รับ ${baht(sum)} จาก ${baht(need0)} · แจ้งลูกค้าโอนเพิ่ม ${baht(remain)}`);
    notifyCustomer(db, b, 'partial');
    return { msg: `ตรวจผ่าน แต่ยอดไม่ครบ — ได้รับ ${baht(sum)} จาก ${baht(need0)} · แจ้งลูกค้าโอนเพิ่ม ${baht(remain)} แล้ว`, pass: true, partial: true };
  }
  if (clean && prior) b.paidAmount = b.total;
  b.overpay = clean && sum > need0 ? { amt: r2(sum - need0), st: 'pending', at: nowISO() } : null;
  b.slipIssue = I.length ? I : null;
  log(db, 'slip', `ส่งตรวจซ้ำ ${b.code} (EasySlip) โดย ${who} → ${v?.ok ? 'ผ่าน · ' : 'ไม่ผ่าน · '}${res}${I.length ? ' · ยังมีปัญหา: ' + I.map(x => x.t).join(', ') : ''}`);
  if (clean && !I.length && ch.mode === 'auto') {
    confirmPayment(db, b, `ยืนยันอัตโนมัติ (ส่งตรวจซ้ำผ่าน — กดโดย ${who})`);
    return { msg: `ตรวจกับธนาคารผ่าน — ยืนยันการจองแล้ว${b.overpay?.amt ? ` (โอนเกิน ${baht(b.overpay.amt)})` : ''}`, pass: true, confirmed: true };
  }
  if (clean && !I.length) return { msg: 'ตรวจกับธนาคารผ่าน — กด "ยืนยันรับเงิน" ได้เลย (ช่องทางนี้ตั้งเป็นยืนยันเอง)', pass: true };
  return { msg: `ยังตรวจไม่ผ่าน: ${I.map(x => x.t).join(' · ') || res}`, pass: false };
}

/* ===== แจ้งเตือน / log ===== */
function log(db, action, detail) {
  const a = db.$actor;
  db.$audit.push({ id: uid(), at: nowISO(), userId: a?.id || '-', userName: a?.name || 'ระบบ', action, detail });
}
const SITE_URL = 'https://phangamtrail.com';
function notifyGuide(db, g, b, kind) {
  const head = { paidcancel: 'ℹ️ ลูกค้ายกเลิก (คุณยังได้รับค่าไกด์ตามปกติ และคิวของคุณย้ายไปลำดับสุดท้าย)', new: '📅 งานนำเที่ยวใหม่', cancel: '❌ ยกเลิกงานนำเที่ยว', remind: '⏰ เตือนงานนำเที่ยวพรุ่งนี้', test: '🔔 ทดสอบการแจ้งเตือน', job: '📋 แจ้งงานนำเที่ยวของคุณ', promo: '🎉 ยกเลิกงาน — วันนี้เป็นวันโปรโมชั่นเดินขึ้นฟรี (ไม่มีไกด์) คิวของคุณไม่เสีย ระบบจัดงานถัดไปให้ตามคิว' }[kind];
  const why = db.$qWhy && (kind === 'new' || kind === 'cancel') ? `\n(${db.$qWhy})` : ''; // เหตุผลที่คิวขยับ เช่น ตั้งวันโปรโมชั่น
  const link = kind === 'cancel' || kind === 'paidcancel' || kind === 'promo' ? '' : `\n\nเข้าระบบไกด์ (ดูงาน/กดเริ่ม-สิ้นสุด/แจ้งไม่ว่าง):\n${SITE_URL}/#admin-mytrips`;
  const urg = kind === 'new' && urgAsk(b); // งานเร่งด่วน → ข้อความเร่งด่วน + ให้กดรับ/ไม่รับในแอป
  const co = gIds(b).filter(x => x !== g.id).map(x => gName(db, x)), coTxt = needG(b) > 1 ? `\nกลุ่มนี้ใช้ไกด์ ${needG(b)} คน · ไกด์ร่วม: ${co.join(', ') || 'รอมอบหมาย'}` : '';
  const msg = `[ผาแง่ม] ${urg ? URG_MSG + `\nกด “รับงาน” หรือ “ไม่รับงาน” ในแอปภายใน ${URG_ACK_MIN} นาที (ไม่ตอบ = ส่งต่อไกด์คนถัดไป)` : head}${why}\nรหัสจอง ${b.code}\nวันที่ ${fmtDate(b.date)} เวลา ${b.time} น.\nผู้จอง ${b.name} (${b.people} คน) โทร ${b.phone}${coTxt}${link}`;
  const base = { at: nowISO(), guideId: g.id, bookingId: b.id || '', message: msg, status: 'pending' };
  db.$notify.push({ ...base, id: uid(), channel: 'line', to: g.lineUserId || '', toLabel: g.line || '' });
  if (g.email) db.$notify.push({ ...base, id: uid(), channel: 'email', to: g.email, toLabel: g.email, subject: `[ผาแง่ม] ${urg ? '🚨 งานเร่งด่วน' : head} ${b.code}` });
  db.$notify.push({ ...base, id: uid(), channel: 'push', to: 'guide:' + g.id, toLabel: 'แอป', title: urg ? '🚨 มีการจองเร่งด่วน — กดรับ/ไม่รับงาน' : head.replace(/\s*\(.*\)$/, ''), body: `${urg ? 'ให้ไปพบลูกค้าที่จุดนัดพบ ด่วนที่สุด · ' : ''}${b.code} · ${fmtDateS(b.date)} ${b.time} น. · ${b.name} (${b.people} คน)`, url: '/#admin-today', ...(urg ? { sticky: true, kind: 'urgent' } : {}) });
}
/* แจ้งเตือนในแอปถึงผู้จัดการไกด์/ผู้ดูแลระบบ */
const MGR_ROLES = ['guidemgr', 'admin', 'superadmin'];
/* แจ้งเตือนผู้ใช้หลังบ้านทาง LINE (ผูกที่เมนู ฉัน) — แต่ละคนเลือกเปิด/ปิดได้ทีละเรื่อง (u.lineEv) */
export const STAFF_EV = { newbook: '🆕 มีการจองใหม่', slipwait: '🧾 สลิปรอตรวจ', paid: '✅ ชำระเงินสำเร็จ' };
function notifyStaffLine(db, ev, body, bookingId) {
  const title = STAFF_EV[ev], skip = db.$actor?.id, sent = new Set();
  const push = (to, toLabel) => { if (sent.has(to)) return; sent.add(to); db.$notify.push({ id: uid(), at: nowISO(), guideId: null, bookingId: bookingId || '', channel: 'line', to, toLabel, title, message: `[ผาแง่ม] ${title}\n${body}\n\n${SITE_URL}/#admin-bookings`, status: 'pending' }) };
  for (const u of db.users) if (u.active && u.role !== 'guide' && u.lineUserId && (u.lineEv?.[ev] ?? true)) { if (u.id === skip) sent.add(u.lineUserId); else push(u.lineUserId, u.name) }
  for (const r of db.settings.lineRcpt || []) if (r.lineUserId && (r.ev?.[ev] ?? true)) push(r.lineUserId, r.name + ' (ผู้รับเพิ่มเติม)'); // ผู้รับแจ้งเตือนเพิ่มเติม
}
export const linkCode = () => { const A = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; return [...crypto.getRandomValues(new Uint8Array(6))].map(x => A[x % A.length]).join('') };
const rcptOut = s => (s.lineRcpt || []).map(r => ({ id: r.id, name: r.name, ev: r.ev, linked: !!r.lineUserId, at: r.at, by: r.by, codeExp: r.lineUserId ? null : r.codeExp || null }));
/* ไกด์กดสิ้นสุดการเดินครบทุกกลุ่มของวัน → แจ้งเตือนในแอป (มีเสียง) ถึงผู้ดูแลระบบ/ผู้จัดการไกด์/เจ้าหน้าที่ตรวจก่อนเริ่มเดิน
   นับเฉพาะกลุ่มที่ชำระแล้วและมีไกด์ (ไม่นับเดินฟรี/ยกเลิก/คืนเงิน) · ลูกค้าไม่มา/ยกเลิกไม่คืนเงิน = จบแล้ว · ต้องมีกลุ่มที่เดินจริงหรือบันทึกไม่มาอย่างน้อย 1
   แจ้งครั้งเดียวต่อวัน — ถ้ามีกลุ่มเพิ่มแล้วจบครบอีกครั้งจึงแจ้งใหม่ (settings.dayDone[วันที่] = จำนวนกลุ่มที่แจ้งไปแล้ว) */
export const ALLDONE_ROLES = ['superadmin', 'admin', 'guidemgr', 'checker'];
function dayDoneCheck(db, date) {
  if (!date || date > today()) return;
  const L = db.bookings.filter(b => b.date === date && b.status === 'paid' && !b.promo && !b.refund && b.trip !== 'free');
  if (!L.length || !L.every(isDone) || !L.some(b => b.trip === 'completed' || b.trip === 'noshow')) return;
  const D = (db.settings.dayDone ||= {}); if ((D[date] || 0) >= L.length) return;
  D[date] = L.length; const old = addDays(today(), -30); for (const k of Object.keys(D)) if (k < old) delete D[k];
  const ppl = L.reduce((a, b) => a + (+b.people || 0), 0), ns = L.filter(b => b.trip === 'noshow').length, pc = L.filter(b => b.trip === 'paidcancel').length;
  const title = '✅ การเดินเสร็จสิ้นทุกกลุ่ม', body = `${fmtDate(date)} · ${L.length} กลุ่ม · ${ppl} คน${ns ? ` · ลูกค้าไม่มา ${ns} กลุ่ม` : ''}${pc ? ` · ยกเลิก ${pc} กลุ่ม` : ''} — ไกด์กดสิ้นสุดการเดินครบทุกกลุ่มแล้ว`;
  db.$notify.push({ id: uid(), at: nowISO(), guideId: null, bookingId: '', kind: 'alldone', date, channel: 'push', to: 'roles:' + ALLDONE_ROLES.join(','), toLabel: 'ผู้ดูแลระบบ · ผู้จัดการไกด์ · เจ้าหน้าที่ตรวจ (แอป)', title, body, url: '/#admin', message: `${title}\n${body}`, status: 'pending' });
  log(db, 'trip_end', `${title} — ${body}`);
}
/* ===== งานเร่งด่วน: ไกด์ต้องกด "รับงาน" หรือ "ไม่รับงาน" ภายใน URG_ACK_MIN นาที (6 ธ.ค.) =====
   b.uack = { guideId: { st: 'wait'|'ok'|'no'|'timeout', at, exp, endAt } } · ไม่รับ/หมดเวลา → ข้ามไกด์คนนี้สำหรับงานนี้ (b.declined)
   + ต่อท้ายคิวเร่งด่วนทั้งหมด (settings.urgPen) → จัดไกด์คนถัดไป (แจ้งเตือนใหม่) · คิวปกติไม่เปลี่ยน */
export const URG_MSG = '🚨 มีการจองเร่งด่วนเกิดขึ้น ให้ไปพบลูกค้าที่จุดนัดพบ ด่วนที่สุด';
const urgAsk = b => !!b.urgent && b.status === 'paid' && !b.promo && b.trip === 'assigned' && atBKK(b.date, b.time).getTime() + 3600e3 > Date.now();
export function urgentFor(db, gid) {
  return db.bookings.filter(b => urgAsk(b) && b.uack?.[gid]?.st === 'wait' && hasGuide(b, gid)).map(b => ({ id: b.id, code: b.code, date: b.date, time: b.time, people: b.people, pax: b.pax, name: b.name, phone: b.phone, note: b.note || '', two: needG(b) > 1, exp: b.uack[gid].exp, at: b.uack[gid].at, msg: URG_MSG }));
}
export const urgentDue = db => db.bookings.some(b => b.uack && Object.values(b.uack).some(x => x.st === 'wait' && Date.parse(x.exp) <= Date.now()));
function urgentRelease(db, b, gid, how) {
  const g = gObj(db, gid), nm = g ? `${g.firstName} ${g.lastName}` : gid, reason = how === 'no' ? 'ไม่รับงานเร่งด่วน' : `ไม่ตอบรับงานเร่งด่วนภายใน ${URG_ACK_MIN} นาที`;
  Object.assign(b.uack[gid], { st: how, endAt: nowISO() });
  (b.declined ||= []).push({ guideId: gid, reason, byName: how === 'no' ? nm : 'ระบบ', at: nowISO(), urgent: true }); b.manual = false;
  if (b.rlock) b.rlock = b.rlock.filter(x => x !== gid);
  db.settings.urgPen = [...urgPenList(db).filter(x => x.g !== gid), { g: gid, at: nowISO() }]; // ต่อท้ายคนสุดท้ายของคิวเร่งด่วนทั้งหมด
  const res = rerunFrom(db, qKey(b)), ng = gIds(b).filter(x => x !== gid).map(x => gName(db, x)).join(', ');
  log(db, 'decline', `${how === 'no' ? '🙅 ' + nm + ' ไม่รับงานเร่งด่วน' : '⏰ ' + nm + ' ไม่ตอบรับงานเร่งด่วนภายใน ' + URG_ACK_MIN + ' นาที'} ${b.code} (${fmtDateS(b.date)} ${b.time} น.) → ย้ายไปต่อท้ายคิวเร่งด่วน (คิวปกติไม่เปลี่ยน) · ส่งต่อ ${ng || 'รอมอบหมาย'}`);
  notifyManagers(db, how === 'no' ? '🙅 ไกด์ไม่รับงานเร่งด่วน' : '⏰ ไกด์ไม่ตอบรับงานเร่งด่วน', `${nm} · ${b.code} · ${fmtDateS(b.date)} ${b.time} น. → ส่งต่อ ${ng || 'ยังไม่มีไกด์ว่าง'}`, b.id);
  res.filter(c => c.short).forEach(c => notifyManagers(db, '⚠️ มีงานที่ยังไม่มีไกด์', `${c.b.code} · ${fmtDateS(c.b.date)} ${c.b.time} น. · ${c.b.people} คน`, c.b.id));
  return res;
}
export function urgentInit(db) { // ครั้งเดียวตอนเปิดใช้: งานเร่งด่วนที่มอบหมายไว้ก่อนมีระบบตอบรับ = ถือว่ารับงานแล้ว (ไม่เด้ง/ไม่หมดเวลา)
  if (db.settings.urgAckV1) return false; db.settings.urgAckV1 = true;
  for (const b of db.bookings) if (urgAsk(b) && !b.uack) b.uack = Object.fromEntries(gIds(b).map(id => [id, { st: 'ok', at: nowISO(), legacy: true }]));
  return true;
}
export function urgentTick(db) { // เรียกหลังทุกคำสั่ง (engine.run): หมดเวลา → ส่งต่อ · ไกด์ใหม่ของงานเร่งด่วน → เริ่มนับเวลาตอบรับ
  const now = Date.now(); urgPenSweep(db);
  for (const b of db.bookings) {
    if (!b.uack && !urgAsk(b)) continue;
    const U = (b.uack ||= {}), ids = gIds(b);
    for (const [gid, x] of Object.entries(U)) if (x.st === 'wait' && !ids.includes(gid)) delete U[gid]; // ถูกย้ายออกจากงานแล้ว
    if (!urgAsk(b)) { for (const x of Object.values(U)) if (x.st === 'wait') { x.st = 'ok'; x.endAt = nowISO(); x.auto = true } continue } // เริ่มเดินแล้ว/ยกเลิก → ปิดคำขอ
    for (const [gid, x] of Object.entries(U)) if (x.st === 'wait' && Date.parse(x.exp) <= now && hasGuide(b, gid)) urgentRelease(db, b, gid, 'timeout');
    for (const gid of gIds(b)) if (!U[gid]) U[gid] = { st: 'wait', at: new Date(now).toISOString(), exp: new Date(now + URG_ACK_MIN * 60e3).toISOString() };
    if (!Object.keys(U).length) delete b.uack;
  }
  urgPenSweep(db);
}
function notifyManagers(db, title, body, bookingId) {
  db.$notify.push({ id: uid(), at: nowISO(), guideId: null, bookingId: bookingId || '', channel: 'push', to: 'roles:' + MGR_ROLES.join(','), toLabel: 'ผู้จัดการไกด์ (แอป)', title, body, url: '/#admin-today', message: `${title}\n${body}`, status: 'pending' });
}
export function lateStartAlerts(db) {
  const d = bkk(), t = today(), nowMin = d.getUTCHours() * 60 + d.getUTCMinutes(); let n = 0;
  db.bookings.filter(b => b.date === t && b.status === 'paid' && b.trip === 'assigned' && !b.lateAlert && toMin(b.time) + 15 <= nowMin).forEach(b => {
    b.lateAlert = true; n++; notifyManagers(db, '⏰ ไกด์ยังไม่กดเริ่มเดินทาง', `${b.code} รอบ ${b.time} น. · ไกด์ ${gNames(db, b)} · ${b.name} (${b.people} คน)`, b.id);
  });
  return n;
}

function notifyCustomer(db, b, kind) {
  if (!b.email) return;
  const det = `รหัสจอง: ${b.code}\nวันที่: ${fmtDate(b.date)}\nเวลาออกเดินทาง: ${b.time} น.\nจำนวน: ${b.people} คน (${PAX.filter(([k]) => b.pax?.[k]).map(([k, l]) => `${l} ${b.pax[k]}`).join(', ')})${b.vehicles ? `\nรถยนต์: ${b.vehicles} คัน` : ''}${b.motos ? `\nรถจักรยานยนต์: ${b.motos} คัน` : ''}${needG(b) > 1 ? `\nไกด์นำทาง: ${needG(b)} คน` : ''}\nผู้จอง: ${b.name} โทร ${b.phone}\nยอดชำระ: ${baht(b.paidAmount || b.total)}`;
  const T = {
    slip: ['ได้รับสลิปแล้ว — รอเจ้าหน้าที่ตรวจสอบ', `เรียน คุณ${b.name}\n\nเราได้รับหลักฐานการชำระเงินของการจอง ${b.code} แล้ว เจ้าหน้าที่จะตรวจสอบและแจ้งผลทางอีเมลนี้อีกครั้ง\n\n${det}`],
    refund_ok: ['ยกเลิกการจอง — อยู่ระหว่างคืนเงิน', `เรียน คุณ${b.name}\n\nการจอง ${b.code} ถูกยกเลิกแล้ว และอยู่ระหว่างโอนคืนเงินจำนวน ${baht(b.refund?.amt)}\nเหตุผล: ${b.refund?.reason || '-'}\nโอนคืนเข้า: ${b.refund?.to || '-'}\n\nเจ้าหน้าที่จะแจ้งทางอีเมลนี้อีกครั้งเมื่อโอนคืนเรียบร้อย\n\n${det}`],
    refunded: ['คืนเงินเรียบร้อยแล้ว ✅', `เรียน คุณ${b.name}\n\nเราโอนคืนเงินจำนวน ${baht(rfLeft(b.refund))} สำหรับการจอง ${b.code} เรียบร้อยแล้ว\nโอนเข้า: ${b.refund?.to || '-'}\nวันที่โอน: ${b.refund?.date ? fmtDate(b.refund.date) : '-'}${b.refund?.ref ? `\nเลขอ้างอิง: ${b.refund.ref}` : ''}\n\n${b.promo ? `การจองของคุณยังอยู่ เดินขึ้นฟรีได้ตามวันเวลาเดิม (วันโปรโมชั่น "${b.promo.name}" ไม่มีไกด์นำทาง)` : 'ขออภัยในความไม่สะดวก หวังว่าจะได้ต้อนรับในโอกาสหน้า'}\n\n${det}`],
    promo: ['ลงทะเบียนเดินขึ้นฟรีสำเร็จ ✅', `เรียน คุณ${b.name}\n\nการจอง ${b.code} ในวันโปรโมชั่น "${b.promo?.name || ''}" ได้รับการยืนยันแล้ว — ไม่มีค่าใช้จ่าย\n\n${det.replace(/\nยอดชำระ: .*$/, '\nค่าใช้จ่าย: ฟรี (โปรโมชั่น)')}\nสถานะ: ยืนยันแล้ว\n\nวันโปรโมชั่นไม่มีไกด์นำทาง กรุณาเดินตามเส้นทาง ดูแลความปลอดภัยของกลุ่ม และปฏิบัติตามกฎระเบียบอย่างเคร่งครัด\nกรุณามาถึงก่อนเวลาออกเดินทาง 15 นาที\nตรวจสอบการจองได้ที่ https://phangamtrail.com (เมนู "ตรวจสอบการจอง")`],
    partial: ['ยอดเงินที่โอนไม่ครบ — กรุณาโอนเพิ่ม', `เรียน คุณ${b.name}\n\nยอดเงินที่โอนไม่ตรง กรุณาโอนให้ครบจำนวน\nการจอง ${b.code}: ได้รับแล้ว ${baht(partSum(b))} จากยอดที่ต้องชำระ ${baht(b.total)}\nกรุณาโอนเพิ่มอีก ${baht(r2(+b.total - partSum(b)))} แล้วแนบสลิปของการโอนครั้งใหม่ที่ ${SITE_URL} → เมนู "ตรวจสอบการจอง" (รหัสจอง ${b.code} + เบอร์โทรที่ใช้จอง)\nเมื่อได้รับครบ ระบบจะยืนยันการจองให้ทันที\n\n${det}`],
    promo_conv: ['เปลี่ยนเป็นวันเดินขึ้นฟรี — ไม่ต้องชำระเงิน', `เรียน คุณ${b.name}\n\nวันที่ ${fmtDate(b.date)} ถูกกำหนดเป็นวันโปรโมชั่น "${b.promo?.name || ''}" เดินขึ้นฟรี ไม่มีไกด์นำทาง\nการจอง ${b.code} ของคุณจึงเปลี่ยนเป็นเดินขึ้นฟรี — ไม่ต้องชำระเงิน และยืนยันการจองแล้ว (วัน เวลา จำนวนคนเหมือนเดิม)\nหากโอนเงินมาแล้ว กรุณาติดต่อเจ้าหน้าที่เพื่อรับเงินคืน\n\n${det.replace(/\nยอดชำระ: .*$/, '\nค่าใช้จ่าย: ฟรี (โปรโมชั่น)')}\n\nวันโปรโมชั่นไม่มีไกด์นำทาง กรุณาเดินตามเส้นทาง ดูแลความปลอดภัยของกลุ่ม และปฏิบัติตามกฎระเบียบอย่างเคร่งครัด`],
    promo_refund: ['เปลี่ยนเป็นวันเดินขึ้นฟรี — คืนเงินเต็มจำนวน', `เรียน คุณ${b.name}\n\nวันที่ ${fmtDate(b.date)} ถูกกำหนดเป็นวันโปรโมชั่น "${b.promo?.name || ''}" เดินขึ้นฟรี ไม่มีไกด์นำทาง\nการจอง ${b.code} ของคุณยังอยู่ เดินขึ้นได้ตามวันเวลาเดิมโดยไม่มีค่าใช้จ่าย และเราจะคืนเงิน ${baht(b.refund?.amt)} เต็มจำนวน\n\nกรุณากรอกบัญชีธนาคารหรือพร้อมเพย์สำหรับรับเงินคืนที่ ${SITE_URL} → เมนู "ตรวจสอบการจอง" (ใช้รหัสจอง ${b.code} และเบอร์โทรที่ใช้จอง)\nเจ้าหน้าที่จะแจ้งทางอีเมลนี้อีกครั้งเมื่อโอนคืนเรียบร้อย\n\n${det}\n\nวันโปรโมชั่นไม่มีไกด์นำทาง กรุณาเดินตามเส้นทาง ดูแลความปลอดภัยของกลุ่ม และปฏิบัติตามกฎระเบียบอย่างเคร่งครัด`],
    resched: [b.$old ? 'เปลี่ยนวันเดินป่าแล้ว' : 'แก้ไขการจองแล้ว', `เรียน คุณ${b.name}\n\nเจ้าหน้าที่ได้${b.$old ? 'เปลี่ยนวันเดินป่า' : 'แก้ไขรายละเอียด'}ของการจอง ${b.code}\n${b.$old ? `จากเดิม: ${b.$old}\nเป็น: ${fmtDate(b.date)} เวลา ${b.time} น.\n` : ''}${b.$chg?.people ? `จำนวนผู้เดินป่า: ${b.$chg.people[0]} → ${b.$chg.people[1]} คน\n` : ''}${b.$chg?.veh ? `รถ: ${b.$chg.veh[0]} → ${b.$chg.veh[1]}\n` : ''}\n${b.status === 'pending' ? `ยอดที่ต้องชำระ${b.$chg?.diff ? `ใหม่ ${baht(b.total)} (เดิม ${baht(b.$chg.oT)})` : `เท่าเดิม ${baht(b.total)}`} — ชำระเงินและแนบสลิปได้ที่ ${SITE_URL} → เมนู "ตรวจสอบการจอง" (รหัสจอง ${b.code} + เบอร์โทรที่ใช้จอง)` : b.$chg?.how === 'collect' ? `ได้รับเงินส่วนต่าง ${baht(b.$chg.diff)} แล้ว · ยอดรวม ${baht(b.total)}` : b.$chg?.how === 'fund' ? `ยอดใหม่ ${baht(b.total)} — ส่วนต่าง ${baht(-b.$chg.diff)} ไม่คืนเงินตามเงื่อนไขการจอง` : 'การชำระเงินเดิมยังใช้ได้ ไม่ต้องชำระเพิ่ม'}\nหาก${b.$old ? 'วันเวลาใหม่' : 'รายละเอียด'}ไม่ถูกต้องหรือไม่สะดวก กรุณาติดต่อเจ้าหน้าที่\n\n${det.replace(/\nยอดชำระ: .*$/, `\nยอด${b.status === 'pending' ? 'ที่ต้องชำระ' : 'รวม'}: ${baht(b.total)}`)}`],
    confirmed: ['การจองเสร็จสมบูรณ์ ✅', `เรียน คุณ${b.name}\n\nการชำระเงินได้รับการยืนยันแล้ว การจองของคุณเสร็จสมบูรณ์\n\n${det}\nสถานะ: ชำระแล้ว — จองสำเร็จ\n\nกรุณามาถึงจุดนัดพบก่อนเวลาออกเดินทาง 15 นาที\nตรวจสอบการจองได้ที่ https://phangamtrail.com (เมนู "ตรวจสอบการจอง")\nชำระแล้วไม่คืนเงินทุกกรณี · ขอเลื่อนวันได้โดยติดต่อเจ้าหน้าที่`],
  }[kind];
  db.$notify.push({ id: uid(), at: nowISO(), guideId: null, custName: b.name, bookingId: b.id, channel: 'email', to: b.email, toLabel: b.email, subject: `[ผาแง่ม] ${T[0]} ${b.code}`, message: T[1], status: 'pending' });
}

/* ===== คิวไกด์ (คิววนต่อเนื่อง ไม่นับวัน) ===== */
function streamNext(db, ptr, b, skip) {
  const G = activeGuides(db); if (!G.length) return null; const i = G.findIndex(g => g.id === ptr), st = i >= 0 ? i + 1 : 0, sk = [].concat(skip || []);
  for (let k = 0; k < G.length; k++) { const g = G[(st + k) % G.length]; if (!sk.includes(g.id) && (!b || !guideBlocked(db, g.id, b.date, b.time, b.id, b))) return g }
  return null;
}
/* ===== คิวเร่งด่วน + คิวรอช่วยเหลือฉุกเฉิน (5 ธ.ค.) =====
   คิวเร่งด่วน: การจองที่จองล่วงหน้าต่ำกว่า urgentHours (12 ชม.) ไม่ใช้คิวปกติ — ได้ไกด์ถัดจาก "ไกด์คนสุดท้ายของคิวปกติ" ของวันนั้น
     เช่น คิวปกติวันนี้ถึงคนที่ 4 (พรุ่งนี้คนที่ 5, 6 มีงานคิวปกติ) → งานเร่งด่วนวันนี้ได้คนที่ 5, 6, … · งานคิวปกติวันอื่นยังอยู่ · คิวปกติไม่ขยับ
   คิวรอช่วยเหลือฉุกเฉิน: ต่อจากไกด์คนสุดท้ายของคิวปกติวันนั้น เว้น SB_SKIP คน (สำรองไว้รับคิวเร่งด่วน) แล้ว SB_N คนต่อมาเป็นเวร
   ข้ามคนที่ไม่ว่างวันนั้น/มีงานคิวปกติวันนั้น · เวรข้ามคนที่รับงานเร่งด่วนเกิน 2 ช่องด้วย · คำนวณใหม่ทุกครั้ง */
export const SB_N = 2, SB_SKIP = 2;
const urgH = db => +(db.settings.urgentHours ?? 12);
export const isUrgentAt = (db, date, time, at = Date.now()) => urgH(db) > 0 && atBKK(date, time).getTime() - at < urgH(db) * 3600e3;
/* ท้ายคิวเร่งด่วน (6 ธ.ค.): ไกด์ที่ไม่รับงานเร่งด่วน/ไม่ตอบภายในเวลา → ต่อท้ายคนสุดท้ายของคิวเร่งด่วนทั้งหมด (ไม่จำกัดวัน · คิวปกติไม่เปลี่ยน)
   settings.urgPen = [{ g: guideId, at }] เรียงตามลำดับที่เสียคิว — งานเร่งด่วนทุกวันให้ไกด์คนอื่นก่อน (ถ้าไม่มีคนอื่นว่างจึงใช้ ตามลำดับที่เสียคิว)
   กลับเข้าลำดับปกติเมื่อ: ไกด์หลักคนอื่นทุกคนได้รับงานเร่งด่วน (ถูกเรียก) หลังเวลาที่เสียคิวครบคนละครั้ง หรือไกด์คนนี้ได้รับงานเร่งด่วนอีกครั้ง */
export const URG_ACK_MIN = 5;
const urgPenList = db => { const P = db.settings.urgPen; if (Array.isArray(P)) return P; // แปลงรูปแบบเดิม (รายวัน) ครั้งเดียว
  const L = []; for (const ids of Object.values(P || {})) for (const g of ids) if (!L.some(x => x.g === g)) L.push({ g, at: nowISO() }); db.settings.urgPen = L; return L };
const urgPenOf = db => urgPenList(db).map(x => x.g);
function urgPenSweep(db) { // คืนลำดับเมื่อทุกคนข้างหน้าได้รับงานเร่งด่วนครบ
  const L = urgPenList(db); if (!L.length) return;
  const asked = db.bookings.flatMap(b => Object.entries(b.uack || {}).filter(([, x]) => !x.legacy).map(([g, x]) => ({ g, at: x.at })));
  const main = activeGuides(db).map(g => g.id);
  db.settings.urgPen = L.filter(e => { if (!main.includes(e.g)) return false; const after = new Set(asked.filter(a => a.at >= e.at).map(a => a.g));
    if (after.has(e.g)) return false; return !main.filter(id => id !== e.g).every(id => after.has(id)) });
}
/* คนที่ได้งานเร่งด่วนเมื่อวานแล้ว (8 ธ.ค.) → วันนี้ข้ามไปคนถัดไปก่อน (ถ้าไม่มีคนอื่นว่างจึงใช้) — กันคนเดิมได้งานเร่งด่วนติดกันเมื่อคิวปกติขยับน้อย */
const urgYest = (db, date) => { const y = addDays(date, -1); return [...new Set(db.bookings.filter(b => b.urgent && b.date === y && b.status !== 'cancelled' && b.qn != null && !b.promo).flatMap(gIds))] };
function urgNext(db, p, b, skip) {
  const pen = urgPenOf(db), yu = urgYest(db, b.date).filter(id => !pen.includes(id)), sk = [].concat(skip || []);
  return streamNext(db, p, b, [...sk, ...pen, ...yu]) || streamNext(db, p, b, [...sk, ...pen]) || pen.map(id => activeGuides(db).find(g => g.id === id)).find(g => g && !sk.includes(g.id) && !guideBlocked(db, g.id, b.date, b.time, b.id, b)) || null;
}
export function dayQueue(db, date, prevSb = []) { // prevSb = เวรฉุกเฉินของเมื่อวาน (ไม่ให้เป็นเวรซ้ำ 2 วันติด)
  const G = activeGuides(db); if (!G.length) return null;
  const main = b => [b.guide2Id, b.guideId].find(id => id && G.some(g => g.id === id));
  const live = db.bookings.filter(b => b.status !== 'cancelled' && b.qn != null && !b.promo && b.date <= date).sort((a, b) => qKey(a).localeCompare(qKey(b)));
  const lastN = [...live].reverse().find(b => !b.urgent && !b.manual && main(b)), last = lastN ? main(lastN) : null;
  const day = live.filter(b => b.date === date), on = b => b.trip !== 'paidcancel';
  const nBusy = new Set(day.filter(b => !b.urgent && on(b)).flatMap(gIds)), uBusy = new Set(day.filter(b => b.urgent && on(b)).flatMap(gIds));
  const i = last ? G.findIndex(g => g.id === last) : -1, urg = [], sb = [], pen = urgPenOf(db);
  const yu = urgYest(db, date).filter(id => !pen.includes(id)); // ได้งานเร่งด่วนเมื่อวาน → ไปหลังคนอื่น
  const R0 = G.map((_, k) => G[(i + 1 + k + G.length) % G.length]), R = [...R0.filter(g => !pen.includes(g.id) && !yu.includes(g.id)), ...R0.filter(g => yu.includes(g.id)), ...pen.map(id => R0.find(g => g.id === id)).filter(Boolean)]; // คนที่เสียคิวเร่งด่วนไปอยู่ท้ายสุด
  for (const g of R) {
    if (sb.length >= SB_N) break; if (nBusy.has(g.id) || unavailOn(db, g.id, date)) continue;
    if (urg.length < SB_SKIP) { urg.push(g.id); continue }
    if (!uBusy.has(g.id) && !prevSb.includes(g.id)) sb.push(g.id); // เป็นเวรเมื่อวานแล้ว → ข้ามไปคนถัดไป
  }
  return { last, lastDate: lastN?.date || null, urg, sb: day.length ? sb : [], n: day.filter(b => !b.urgent).length, u: day.filter(b => b.urgent).length, pen };
}
/* เวรฉุกเฉินคำนวณต่อเนื่องทีละวัน (8 ธ.ค.): คนที่เป็นเวรเมื่อวานไม่เป็นเวรซ้ำวันนี้ — กรณีวันถัดไปมีกลุ่มน้อย คิวปกติขยับแค่ 1–2 คน ช่วงเวรจะทับกัน
   เริ่มคำนวณจาก 35 วันก่อนวันนี้เสมอ เพื่อให้ผลตรงกันทุกหน้า (หลังบ้าน/แอปไกด์) */
function sbChain(db, to) {
  const f0 = addDays(today(), -35), out = {}; let pd = null, prev = [];
  const ds = [...new Set(db.bookings.filter(b => b.date >= f0 && b.date <= to && b.status !== 'cancelled' && b.qn != null && !b.promo).map(b => b.date))].sort();
  for (const d of ds) { const q = dayQueue(db, d, pd === addDays(d, -1) ? prev : []); out[d] = q; pd = d; prev = q?.sb || [] }
  return out;
}
export const dayQueueAt = (db, date) => sbChain(db, date)[date] || dayQueue(db, date);
export const standbyFor = (db, date) => dayQueueAt(db, date)?.sb || [];
export function standbyMap(db, from, to) { const m = {}; for (const [d, q] of Object.entries(sbChain(db, to))) if (d >= from && q?.sb?.length) m[d] = q.sb; return m }
function autoAssign(db, b) {
  const g = streamNext(db, db.lastGuideId, b);
  if (g) { b.guideId = g.id; b.trip = 'assigned'; db.lastGuideId = g.id; notifyGuide(db, g, b, 'new'); return g }
  b.guideId = null; b.trip = 'unassigned'; return null;
}
/* ลำดับคิว = วันเดินจริง → เวลา → ลำดับการชำระ (กลุ่มที่เดินก่อนได้ไกด์ก่อน; กลุ่มใหม่ที่เดินก่อนแทรกเข้ามา → คิวหลังจากนั้นขยับ) */
const qKey = b => `${b.date}|${b.time}|${String(b.qn ?? 0).padStart(9, '0')}`;
function assignOnPay(db, b) { b.qn = db.rotSeq++; rerunFrom(db, qKey(b)); return gObj(db, b.guideId) || null }
function rerunFrom(db, startKey) {
  const all = db.bookings.filter(b => b.status !== 'cancelled' && b.qn != null).sort((a, b) => qKey(a).localeCompare(qKey(b))), t = today();
  const lastG = b => [b.guide2Id, b.guideId].find(id => id && !gObj(db, id)?.reserve); // ไกด์หลักคนสุดท้ายของงาน (ไม่นับไกด์สำรอง)
  const prev = [...all].reverse().find(b => qKey(b) < startKey && lastG(b) && !b.manual && !b.urgent); let ptr = prev ? lastG(prev) : null;
  const d0 = startKey.slice(0, 10), seg = all.filter(b => qKey(b) >= startKey || (b.urgent && b.date >= d0)), before = new Map(), keepM = new Map(); // งานเร่งด่วนของวันเดียวกันที่อยู่ก่อนจุดเริ่ม → จัดใหม่ด้วย (อิงไกด์คนสุดท้ายของคิวปกติวันนั้น) · คิวปกติก่อนจุดเริ่มไม่ถูกแตะ
  seg.forEach(b => { if (!isLocked(b) && b.date >= t) { before.set(b.id, gIds(b)); keepM.set(b.id, gIds(b).filter(id => (b.rlock || []).includes(id) || (b.urgent && ['ok', 'wait'].includes(b.uack?.[id]?.st)))); b.guideId = null; b.guide2Id = null } });
  const changes = [];
  const place = (b, p) => { // จัดไกด์ให้งาน b ต่อจากไกด์ p ในคิววน → คืนไกด์คนสุดท้ายที่ใช้
    const n = needG(b), keep = (keepM.get(b.id) || []).filter(id => gObj(db, id) && !guideBlocked(db, id, b.date, b.time, b.id, b)), got = [];
    if (b.rlock) b.rlock = keep.filter(id => b.rlock.includes(id)); // ไกด์สำรองที่รับงานแล้ว = ล็อกไว้ ไม่ถูกย้ายออก
    for (let i = keep.length; i < n; i++) { const g = b.urgent ? urgNext(db, p, b, [...got, ...keep]) : streamNext(db, p, b, [...got, ...keep]); if (!g) break; got.push(g.id); p = g.id }
    got.push(...keep);
    for (const g of preGuides(db, b.date)) { if (got.length >= n) break; if (!got.includes(g.id) && !guideBlocked(db, g.id, b.date, b.time, b.id, b)) got.push(g.id) } // สำรองที่เปิดล่วงหน้าวันนั้น (ต่อจากไกด์หลัก)
    b.guideId = got[0] || null; b.guide2Id = got[1] || null; b.trip = got.length ? 'assigned' : 'unassigned';
    const old = before.get(b.id), rm = old.filter(x => !got.includes(x)), add = got.filter(x => !old.includes(x));
    if (rm.length || add.length || got.length < n) changes.push({ b, old, nw: got, short: got.length < n });
    rm.forEach(x => { const g = gObj(db, x); if (g) notifyGuide(db, g, b, 'cancel') });
    add.forEach(x => { const g = gObj(db, x); if (g) notifyGuide(db, g, b, 'new') });
    return p;
  };
  seg.forEach(b => { // คิวปกติ (ไม่รวมงานเร่งด่วน)
    if (b.urgent) return;
    if (!before.has(b.id)) { if (!b.manual && lastG(b)) ptr = lastG(b); return }
    ptr = place(b, ptr);
  });
  [...new Set(seg.filter(b => b.urgent).map(b => b.date))].forEach(d => { // คิวเร่งด่วน: ต่อจากไกด์คนสุดท้ายของคิวปกติ (วันนั้นหรือก่อนหน้า)
    const ln = [...all].reverse().find(b => b.date <= d && !b.urgent && !b.manual && lastG(b)); let pu = ln ? lastG(ln) : null;
    seg.filter(b => b.urgent && b.date === d).forEach(b => { if (!before.has(b.id)) { if (!b.manual && lastG(b)) pu = lastG(b); return } pu = place(b, pu) });
  });
  db.lastGuideId = ptr;
  const nm = L => L.length ? L.map(x => gName(db, x)).join(' + ') : '-';
  changes.filter(c => c.old.join() !== c.nw.join()).forEach(c => log(db, 'assign', `จัดคิวใหม่ ${c.b.code} (${fmtDateS(c.b.date)} ${c.b.time}): ${nm(c.old)} → ${c.nw.length ? nm(c.nw) : 'รอมอบหมาย'}${c.short && c.nw.length ? ` (ยังขาดไกด์ ${needG(c.b) - c.nw.length} คน)` : ''}`));
  return changes;
}
function markGuideUnavailable(db, gid, date, reason, bookingId) {
  const u = db.$actor, g = gObj(db, gid) || fail('ไม่พบไกด์');
  const unlock = b => { if (b.rlock) b.rlock = b.rlock.filter(x => x !== gid); (b.rreq || []).forEach(r => { if (r.gid === gid && r.st === 'pending') { r.st = 'declined'; r.reason = reason; r.endAt = nowISO() } }) };
  if (bookingId) { const b = byId(db, bookingId); b.declined = b.declined || []; b.declined.push({ guideId: gid, reason, byName: u.name, at: nowISO() }); b.manual = false; unlock(b) }
  else { db.unavail.push({ id: uid(), guideId: gid, date, reason, byName: u.name, byRole: u.role, at: nowISO() }); db.bookings.filter(b => b.date === date && (hasGuide(b, gid) || (b.rreq || []).some(r => r.gid === gid))).forEach(b => { if (b.manual && hasGuide(b, gid)) b.manual = false; unlock(b) }) }
  moveToLast(db, gid);
  if (u.role === 'guide') notifyManagers(db, '🙅 ไกด์แจ้งไม่ว่าง', `${g.firstName} ${g.lastName} · ${fmtDateS(date)}${bookingId ? ' งาน ' + byId(db, bookingId).code : ' ทั้งวัน'} — ${reason}`, bookingId);
  log(db, u.role === 'guide' ? 'decline' : 'unavail', `${g.firstName} ${g.lastName} ไม่ว่าง ${bookingId ? 'งาน ' + byId(db, bookingId).code : 'ทั้งวัน'} ${fmtDate(date)} — เหตุผล: ${reason} · ย้ายไปลำดับสุดท้าย (${g.priority})`);
  const aff = db.bookings.filter(b => b.status !== 'cancelled' && b.qn != null && b.date === date && !isLocked(b) && (bookingId ? b.id === bookingId : hasGuide(b, gid)));
  const res = aff.length ? rerunFrom(db, aff.map(qKey).sort()[0]) : [];
  res.filter(c => c.short).forEach(c => notifyManagers(db, '⚠️ มีงานที่ยังไม่มีไกด์', `${c.b.code} · ${fmtDateS(c.b.date)} ${c.b.time} น. · ${c.b.people} คน${c.nw.length ? ` · ยังขาดไกด์ ${needG(c.b) - c.nw.length} คน` : ''}`, c.b.id));
  return res;
}

/* ===== ไกด์สำรอง: ส่งคำขอทีละคน · หมดเวลา/ไม่สะดวก → คนถัดไป ===== */
const pendReq = b => (b.rreq || []).filter(r => r.st === 'pending');
const hhmm = iso => new Date(new Date(iso).getTime() + 7 * 3600e3).toISOString().slice(11, 16);
const dayOf = iso => new Date(new Date(iso).getTime() + 7 * 3600e3).toISOString().slice(0, 10);
const needsReserve = b => b.status === 'paid' && b.qn != null && !isDone(b) && b.trip !== 'started' && missingG(b) > 0 && atBKK(b.date, b.time) > new Date();
const slotFee = b => !b.guideId ? +b.split?.guide || 0 : +(b.split?.guide2 ?? b.split?.guide) || 0; // ค่าไกด์ของตำแหน่งที่ว่าง
function reqBusy(db, gid, b) { // มีคำขอค้างอยู่กับงานอื่นที่เวลาทับกัน
  const dur = db.settings.tripHours * 60;
  return db.bookings.some(x => x.id !== b.id && x.date === b.date && Math.abs(toMin(x.time) - toMin(b.time)) < dur && pendReq(x).some(r => r.gid === gid));
}
function nextReserve(db, b) {
  const asked = new Set((b.rreq || []).filter(r => r.st !== 'cancelled').map(r => r.gid));
  return reserveGuides(db).find(g => !asked.has(g.id) && !hasGuide(b, g.id) && !guideBlocked(db, g.id, b.date, b.time, b.id, b) && !reqBusy(db, g.id, b));
}
function askReserve(db, b, g) {
  const s = RS(db), now = Date.now(), start = atBKK(b.date, b.time).getTime(), near = start - now < s.nearHours * 3600e3;
  const exp = Math.max(now + 5 * 60e3, Math.min(now + (near ? s.nearWaitMin : s.waitMin) * 60e3, start - 15 * 60e3));
  const r = { id: uid(), gid: g.id, at: nowISO(), exp: new Date(exp).toISOString(), st: 'pending', by: db.$actor?.role === 'system' ? 'ระบบ' : db.$actor?.name || 'ระบบ' };
  (b.rreq = b.rreq || []).push(r); b.rempty = false;
  const expTxt = `${dayOf(r.exp) === today() ? '' : fmtDateS(dayOf(r.exp)) + ' '}${hhmm(r.exp)} น.`;
  const msg = `[ผาแง่ม] 🙋 คำขอเปิดใช้ไกด์สำรอง\nไกด์หลักไม่พอในรอบนี้ ขอให้ช่วยนำทาง\nรหัสจอง ${b.code}\nวันที่ ${fmtDate(b.date)} เวลา ${b.time} น.\nกลุ่ม ${b.people} คน · ค่าไกด์ ${baht(slotFee(b))}\nกรุณาตอบภายใน ${expTxt} (ไม่ตอบ = ส่งต่อไกด์สำรองคนถัดไป)\n\nกดรับงาน / ไม่สะดวก:\n${SITE_URL}/#admin-today`;
  const base = { at: nowISO(), guideId: g.id, bookingId: b.id, kind: 'reserve', message: msg, status: 'pending' };
  db.$notify.push({ ...base, id: uid(), channel: 'line', to: g.lineUserId || '', toLabel: g.line || '' });
  if (g.email) db.$notify.push({ ...base, id: uid(), channel: 'email', to: g.email, toLabel: g.email, subject: `[ผาแง่ม] คำขอเปิดใช้ไกด์สำรอง ${b.code} ${fmtDateS(b.date)} ${b.time} น.` });
  db.$notify.push({ ...base, id: uid(), channel: 'push', to: 'guide:' + g.id, toLabel: 'แอป', title: '🙋 คำขอเปิดใช้ไกด์สำรอง', body: `${b.code} · ${fmtDateS(b.date)} ${b.time} น. · ${b.people} คน — ตอบภายใน ${expTxt}`, url: '/#admin-today' });
  notifyManagers(db, '🧭 ส่งคำขอถึงไกด์สำรอง', `${b.code} · ${fmtDateS(b.date)} ${b.time} น. → S${g.rOrder} ${g.firstName} ${g.lastName} (ตอบภายใน ${expTxt})`, b.id);
  log(db, 'reserve', `ส่งคำขอถึงไกด์สำรอง S${g.rOrder} ${g.firstName} ${g.lastName} — ${b.code} (${fmtDateS(b.date)} ${b.time} น.) ตอบภายใน ${expTxt}`);
  return r;
}
/* เรียกหลังทุกคำสั่ง + cron: ปิดคำขอที่หมดเวลา/ไม่จำเป็นแล้ว แล้วส่งคำขอถึงสำรองคนถัดไป (โหมดอัตโนมัติ) */
export function reserveTick(db) {
  if (!db.bookings.some(b => (b.rreq || []).length) && !reserveGuides(db).length) return 0;
  const s = RS(db), now = nowISO(), hasRes = reserveGuides(db).length > 0; let n = 0;
  db.bookings.forEach(b => {
    pendReq(b).forEach(r => {
      if (!needsReserve(b)) { r.st = 'cancelled'; r.endAt = now; n++ }
      else if (r.exp < now) { r.st = 'expired'; r.endAt = now; n++; log(db, 'reserve', `หมดเวลาตอบรับ — ${gName(db, r.gid)} · ${b.code}`) }
    });
    if (s.mode !== 'auto' || !hasRes || !needsReserve(b)) return;
    for (let k = missingG(b) - pendReq(b).length; k > 0; k--) {
      const g = nextReserve(db, b);
      if (!g) {
        if (!pendReq(b).length && !b.rempty) { b.rempty = true; if (s.notifyEmpty) notifyManagers(db, '⚠️ ไกด์สำรองหมดแล้ว', `${b.code} · ${fmtDateS(b.date)} ${b.time} น. · ${b.people} คน — ยังขาดไกด์ ${missingG(b)} คน กรุณาเลือกไกด์เองหรือติดต่อลูกค้า`, b.id); log(db, 'reserve', `ไกด์สำรองหมด — ${b.code} ยังขาดไกด์ ${missingG(b)} คน`) }
        break;
      }
      askReserve(db, b, g); n++;
    }
  });
  return n;
}
const reruns = (db, L) => { const k = L.filter(b => b.status !== 'cancelled' && b.qn != null && !isLocked(b)).map(qKey).sort(); return k.length ? rerunFrom(db, k[0]) : [] };

/* ===== ชำระเงิน ===== */
function paypalCharge(db, total) {
  const c = db.settings.channels.paypal; if (!c.passFee) return { charge: total, fee: 0 };
  const charge = Math.ceil((total + (+c.feeFixed || 0)) / (1 - (+c.feePct || 0) / 100)); return { charge, fee: charge - total };
}
function confirmPayment(db, b, how) {
  b.status = 'paid'; b.paidConfirmedBy = db.$actor?.name || 'ระบบอัตโนมัติ'; b.paidConfirmedAt = nowISO();
  const g = assignOnPay(db, b);
  notifyCustomer(db, b, 'confirmed');
  notifyStaffLine(db, 'paid', `${b.code} · ${baht(b.paidAmount || b.total)} · ${how}${b.partial?.length ? ` (รวม ${b.partial.length + 1} สลิป)` : ''}${b.overpay?.amt ? `\n💸 ลูกค้าโอนเกิน ${baht(b.overpay.amt)} — ต้องคืนส่วนเกิน` : ''}\n${b.name} · ${b.people} คน · เดิน ${fmtDateS(b.date)} ${b.time} น.\nไกด์: ${g ? gNames(db, b) : 'ยังไม่มีไกด์ว่าง'}`, b.id);
  if (missingG(b)) notifyManagers(db, '⚠️ มีงานที่ยังไม่มีไกด์', `${b.code} · ${fmtDateS(b.date)} ${b.time} น. · ${b.people} คน${g ? ` · ยังขาดไกด์ ${missingG(b)} คน` : ''}`, b.id);
  log(db, 'confirm_payment', `${how} ${b.code} ${baht(b.paidAmount || b.total)}${b.payFee ? ` (รวมค่าธรรมเนียม PayPal ${baht(b.payFee)})` : ''} → ${g ? 'ไกด์ ' + gNames(db, b) : '(ยังไม่มีไกด์ว่าง)'}${missingG(b) && g ? ` (ยังขาดไกด์ ${missingG(b)} คน)` : ''}`);
  return g;
}
export function expirePending(db) {
  const now = nowISO(); let n = 0;
  db.bookings.forEach(b => {
    if (b.status === 'pending' && !b.slip && b.expiresAt && b.expiresAt < now) {
      b.status = 'cancelled'; b.cancelReason = 'หมดเวลาชำระเงิน'; b.expired = true; b.cancelledAt = now; n++;
      log(db, 'cancel', `หมดเวลาชำระเงิน ${b.code} (${fmtDateS(b.date)} ${b.time} น.) — ไม่ชำระภายใน ${db.settings.payDeadlineMin} นาที · คืนรอบให้ว่างแล้ว`);
    }
  });
  return n;
}
export function sendReminders(db) {
  const d = bkk(); if (d.getUTCHours() < 18) return 0; const t = today(); if (db.lastReminder === t) return 0;
  db.lastReminder = t; const tm = addDays(t, 1); let n = 0;
  db.bookings.filter(b => b.date === tm && b.status === 'paid' && b.trip === 'assigned' && b.guideId).forEach(b => gIds(b).forEach(id => { const g = gObj(db, id); if (g) { notifyGuide(db, g, b, 'remind'); n++ } }));
  return n;
}

/* ===== มุมมองข้อมูลที่ส่งให้ client ===== */
/* ===== ตรวจสลิป: QR บนสลิปโอนเงิน (Slip Verify Mini-QR ตามมาตรฐานธนาคาร) ===== */
const tlvList = s => { const out = []; let i = 0; while (i < s.length) { const t = s.slice(i, i + 2), l = s.slice(i + 2, i + 4); if (!/^\d{2}$/.test(t) || !/^\d{2}$/.test(l)) return null; const v = s.slice(i + 4, i + 4 + +l); if (v.length !== +l) return null; out.push([t, v]); i += 4 + +l } return out };
const crc16 = s => { let c = 0xFFFF; for (let i = 0; i < s.length; i++) { c ^= s.charCodeAt(i) << 8; for (let j = 0; j < 8; j++) c = c & 0x8000 ? ((c << 1) ^ 0x1021) & 0xFFFF : (c << 1) & 0xFFFF } return c.toString(16).toUpperCase().padStart(4, '0') };
export const BANKS = { '002': 'กรุงเทพ', '004': 'กสิกรไทย', '006': 'กรุงไทย', '011': 'ทหารไทยธนชาต', '014': 'ไทยพาณิชย์', '022': 'ซีไอเอ็มบี', '024': 'ยูโอบี', '025': 'กรุงศรี', '030': 'ออมสิน', '033': 'ธอส.', '034': 'ธ.ก.ส.', '065': 'ธนชาต', '066': 'อิสลาม', '067': 'ทิสโก้', '069': 'เกียรตินาคินภัทร', '070': 'ไอซีบีซี', '071': 'ไทยเครดิต', '073': 'แลนด์ แอนด์ เฮ้าส์' };
/** คืน {kind:'bank'|'truemoney', bank, ref} ถ้าเป็น QR สลิปโอนเงินจริงตามโครงสร้าง + checksum, ไม่ใช่ → null */
export function parseSlipQr(raw) {
  const s = String(raw || '').trim(); if (s.length < 20 || s.length > 512) return null;
  const top = tlvList(s); if (!top || top.length < 2 || top[0][0] !== '00' || top[top.length - 1][0] !== '91') return null;
  const T = Object.fromEntries(top), crc = T['91']; if (!/^[0-9a-fA-F]{1,4}$/.test(crc)) return null;
  const body = s.slice(0, s.length - crc.length - 4), want = crc.toUpperCase().padStart(4, '0');
  if (crc16(body + '9104') !== want && crc16(body + '91' + String(crc.length).padStart(2, '0')) !== want) return null;
  const sub = tlvList(T['00']); if (!sub) return null; const S = Object.fromEntries(sub);
  if (S['00'] === '01' && S['01'] === '01') { const ref = S['03'] || ''; return ref.length >= 6 ? { kind: 'truemoney', bank: 'TrueMoney', ref } : null }
  if (S['00'] !== undefined && S['00'] !== '000001') return null;
  if (T['51'] !== 'TH') return null;
  const ref = S['02'] || ''; if (ref.length < 10) return null;
  return { kind: 'bank', bank: S['01'] || '', ref };
}
const SLIP_QR_CH = ['bank', 'promptpay']; // ช่องทางที่ต้องเป็นสลิปธนาคารที่มี QR
const slipRefOf = x => x.slipRef || parseSlipQr(x.slipQr)?.ref || '';
/* ชำระบางส่วน (ผู้ใช้เลือก 29 พ.ย.): สลิปจริงที่ธนาคารยืนยันแต่ยอดไม่ครบ → เก็บไว้ใน b.partial แล้วให้ลูกค้าโอนเพิ่มส่วนที่ขาด · รวมครบ → ยืนยันอัตโนมัติ
   โอนเกิน → ยืนยันได้ แจ้งหลังบ้าน (b.overpay) ให้คืนส่วนเกิน หรือเข้ากองทุน */
export const partSum = b => r2((b.partial || []).reduce((a, x) => a + (+x.amt || 0), 0));
const slipHit = (x, ref, qr, hash) => (ref && (slipRefOf(x) === ref || (x.partial || []).some(y => y.ref === ref))) || (qr && (x.slipQr === qr || (x.partial || []).some(y => y.qr === qr))) || (hash && (x.slipHash === hash || x.staffSlip?.hash === hash || (x.partial || []).some(y => y.hash === hash)));
/* บัญชีผู้รับในสลิป (ปิดบางหลัก เช่น xxx-x-x4197-x, 12xxxx3456, 08xxxxxx42) ตรงกับบัญชีของเราไหม: true/false, null = ไม่มีข้อมูล */
function maskFits(mask, num) {
  const m = String(mask || '').replace(/[^0-9xX*]/g, '').replace(/[X*]/g, 'x'); if (!/\d/.test(m)) return null;
  if (m.length === num.length) return [...m].every((c, i) => c === 'x' || c === num[i]);
  const lead = m.match(/^\d+/)?.[0] || '', tail = m.match(/\d+$/)?.[0] || '', mids = (m.match(/\d+/g) || []).filter(x => x !== lead && x !== tail && x.length >= 3);
  if (lead && !num.startsWith(lead)) return false; if (tail && !num.endsWith(tail)) return false;
  return mids.every(x => num.includes(x));
}
function recvMatch(db, vals) {
  const c = db.settings.channels, ours = [];
  [c.bank?.accountNo, c.promptpay?.id, c.truemoney?.phone].map(x => String(x || '').replace(/\D/g, '')).filter(Boolean).forEach(n => { ours.push(n); if (/^0\d{9}$/.test(n)) ours.push('66' + n.slice(1), '0066' + n.slice(1)) });
  const res = (vals || []).map(v => ours.map(n => maskFits(v, n))).filter(r => r.some(x => x !== null));
  if (!res.length) return null; return res.some(r => r.some(x => x === true));
}
const NOT_SLIP = 'รูปนี้ไม่ใช่สลิปโอนเงิน (ไม่พบ QR ตรวจสอบสลิปของธนาคาร) — กรุณาแนบสลิปที่บันทึกจากแอปธนาคาร แบบเต็มใบ ไม่ครอป ให้เห็น QR มุมสลิปชัดเจน';
function slipValidate(db, p) {
  const code = String(p.code || '').trim().toUpperCase(), phone = String(p.phone || '').replace(/\D/g, '');
  const b = db.bookings.find(x => (x.id === p.id || x.code === code) && x.phone === phone) || fail('ไม่พบการจอง');
  if (b.status === 'cancelled' && (b.expired || b.cancelReason === 'หมดเวลาชำระเงิน')) fail('หมดเวลาชำระเงินแล้ว — ระบบคืนรอบนี้ให้ว่างแล้ว กรุณาจองใหม่ (หากโอนเงินไปแล้ว กรุณาติดต่อเจ้าหน้าที่)');
  if (b.status !== 'pending') fail('รายการนี้ไม่อยู่ในสถานะรอชำระ');
  const ch = db.settings.channels[p.channel]; if (!ch?.on) fail('ช่องทางชำระเงินไม่ถูกต้อง');
  const qr = String(p.qr || '').trim().slice(0, 512), hash = String(p.hash || '').slice(0, 64), info = parseSlipQr(qr);
  // settings.slipPolicy (ผู้ใช้เลือก 28 พ.ย.): 'mixed' (ค่าเริ่มต้น) = ไม่ใช่สลิป/สลิปซ้ำ → ปฏิเสธทันที · สลิปจริงแต่ตรวจกับธนาคารไม่ผ่าน → รับไว้ "รอตรวจสลิป"
  //   'reject' = ปฏิเสธทุกกรณี (ยกเว้นธนาคารยังไม่ส่งข้อมูล/ระบบตรวจขัดข้อง) · 'review' = รับไว้ทุกกรณี ให้เจ้าหน้าที่ตรวจ
  const pol = slipPol(db), rej = pol === 'reject', notSlip = SLIP_QR_CH.includes(p.channel) && !info;
  // mixed (1 ธ.ค. ผู้ใช้เลือก): รูปที่ไม่มี QR เลย (เช่น สลิป MyMo บางแบบ) → รับไว้ "รอตรวจสลิป" · มี QR แต่ไม่ใช่ QR สลิป → ปฏิเสธ
  if (notSlip && (pol === 'reject' || (pol === 'mixed' && qr))) throw new UserError(NOT_SLIP, 400, { rej: 'notslip' });
  const ref = info?.ref || '';
  if ((b.partial || []).some(y => (ref && y.ref === ref) || (qr && y.qr === qr) || (hash && y.hash === hash))) throw new UserError(`สลิปนี้แนบไว้แล้ว (ได้รับ ${baht(partSum(b))}) — ยอดเงินที่โอนยังไม่ครบ กรุณาโอนเพิ่มอีก ${baht(r2(+b.total - partSum(b)))} แล้วแนบสลิปของการโอนครั้งใหม่`, 400, { rej: 'dup' });
  const dup = db.bookings.find(x => x !== b && (x.slip || x.partial?.length) && slipHit(x, ref, qr, hash)) || null;
  if (dup && pol !== 'review') throw new UserError(DUP_MSG, 400, { rej: 'dup', dupCode: dup.code });
  return { b, ch, qr, hash, info, ref, dup, notSlip, rej };
}
const SLIP_RK = { notslip: 'ไม่ใช่สลิป', dup: 'สลิปซ้ำ', short: 'ยอดไม่ครบ', fake: 'ไม่พบที่ธนาคาร', recv: 'บัญชีผู้รับไม่ตรง', old: 'สลิปเก่า', vdup: 'เคยตรวจแล้ว' };
export const slipPol = db => ['reject', 'review'].includes(db.settings.slipPolicy) ? db.settings.slipPolicy : 'mixed';
const DUP_MSG = 'สลิปนี้เคยถูกใช้กับการจองอื่นแล้ว — กรุณาแนบสลิปของการโอนครั้งนี้ (หากเข้าใจผิด กรุณาติดต่อเจ้าหน้าที่)';
const SLIP_REJ = { fake: 'ไม่พบรายการโอนนี้ที่ธนาคาร — กรุณาตรวจสอบและแนบสลิปที่ถูกต้อง (หากเพิ่งโอน ให้รอ 5 นาทีแล้วลองใหม่ หรือติดต่อเจ้าหน้าที่)', recv: 'บัญชีผู้รับเงินในสลิปไม่ใช่บัญชีของเรา — กรุณาตรวจสอบแล้วแนบสลิปที่ถูกต้อง', old: 'สลิปนี้โอนก่อนเวลาที่ทำการจอง — กรุณาแนบสลิปของการโอนครั้งนี้', vdup: DUP_MSG };
const SLIP_CUST = ['slip_not_found', 'invalid_payload', 'slip_pending']; // ผลตรวจธนาคารที่แจ้งลูกค้าได้ (ที่เหลือเป็นปัญหาฝั่งระบบ เช่น คีย์/โควตา)
const PUBLIC_CH = { bank: ['on', 'mode', 'bankName', 'accountName', 'accountNo'], promptpay: ['on', 'mode', 'id', 'name'], paypal: ['on', 'mode', 'email', 'me', 'passFee', 'feePct', 'feeFixed'], alipay: ['on', 'mode', 'accountId', 'name', 'image'], truemoney: ['on', 'mode', 'phone', 'name', 'image'] };
/* ----- แปลภาษาอัตโนมัติ (1 ม.ค. 2570): ข้อความที่แอดมินเขียน (หน้าเว็บลูกค้า) → English / 简体中文 · แปลที่ engine ด้วย Workers AI ----- */
export const MT_LANGS = ['en', 'zh'];
export const hasThai = s => /[\u0E01-\u0E3A\u0E40-\u0E5B]/.test(String(s ?? '')); // อักษรไทย (ไม่นับ ฿)
/* กุญแจแคชคำแปล: FNV-1a 32 บิต + ความยาว (หน้าเว็บใช้สูตรเดียวกัน) */
export function mtKey(s) { s = String(s ?? '').trim(); let h = 0x811c9dc5; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0 } return h.toString(36) + '.' + s.length.toString(36) }
/* ข้อความภาษาไทยทั้งหมดที่ลูกค้าเห็นและมาจากหลังบ้าน (เนื้อหาเว็บ · กฎ · ฤดูกาล · โปรโมชัน · ชื่อธนาคาร) */
export function mtSources(db) {
  const S = db.site || {}, s = db.settings || {}, o = new Set(), add = v => { v = String(v ?? '').trim(); if (v && hasThai(v) && v.length <= 6000) o.add(v) };
  const h = S.home || {}; [h.title, h.subtitle, h.intro, h.park?.name, h.park?.note].forEach(add);
  [S.about?.title, S.about?.body].forEach(add);
  (S.org || []).forEach(x => { add(x.name); add(x.pos) });
  (S.stays || []).forEach(x => [x.name, x.desc, x.price].forEach(add));
  (S.gallery?.cats || []).forEach(c => add(c.name)); (S.gallery?.imgs || []).forEach(g => add(g.caption));
  add(s.rules);
  (s.seasons || []).filter(x => x.active).forEach(x => add(x.name));
  (s.promos || []).filter(x => x.active && x.to >= today()).forEach(x => { add(x.name); add(x.note) });
  for (const [k, c] of Object.entries(s.channels || {})) if (c?.on) { add(c.bankName); if (k !== 'bank') add(c.name) }
  return [...o];
}
export function publicState(db) {
  const s = db.settings, ch = {};
  for (const [k, f] of Object.entries(PUBLIC_CH)) { if (s.channels[k]?.on) { ch[k] = {}; f.forEach(x => ch[k][x] = s.channels[k][x]) } else ch[k] = { on: false } }
  return {
    settings: { groupFee: s.groupFee, entryRates: s.entryRates, maxGroup: s.maxGroup, maxGroupsPerSlot: +s.maxGroupsPerSlot || 0, payDeadlineMin: s.payDeadlineMin, slotStart: s.slotStart, slotEnd: s.slotEnd, slotStep: s.slotStep, rules: s.rules || '', receipt: s.receipt || {}, slipPolicy: slipPol(db), vehicleFee: +(s.vehicleFee ?? 30), motoFee: +(s.motoFee ?? 20), shuttleFee: +(s.shuttleFee ?? 40), extraGuideFee: +(s.extraGuideFee ?? s.split?.guide ?? 700), maxGuides: maxGuidesOf(s), bookAheadDays: s.bookAheadDays, minLead: s.minLead, seasons: (s.seasons || []).filter(x => x.active), promos: (s.promos || []).filter(x => x.active && x.to >= today()).map(x => ({ id: x.id, name: x.name, from: x.from, to: x.to, cap: +x.cap || 0, note: x.note || '' })), channels: ch },
    site: db.site, guideCount: activeGuides(db).length, today: today(),
  };
}
export function bookingView(b) {
  if (!b) return null;
  const k = ['id', 'code', 'date', 'time', 'people', 'pax', 'groupFee', 'entryTotal', 'entryRates', 'paidConfirmedAt', 'vehicles', 'vehicleFee', 'motos', 'motoFee', 'vehicleTotal', 'shuttleFee', 'shuttleTotal', 'guidesNeeded', 'extraGuideFee', 'extraGuideTotal', 'total', 'status', 'expiresAt', 'payChannel', 'paidAmount', 'payFee', 'cancelReason', 'expired', 'name', 'createdAt'];
  const o = {}; k.forEach(x => o[x] = b[x]); o.slip = !!b.slip; if (b.promo) { o.promo = b.promo.name; if (b.promo.conv) o.promoConv = true }
  if (b.status === 'pending' && b.partial?.length) { const P = partSum(b); o.part = { paid: P, need: +b.total, remain: r2(+b.total - P), waiting: b.slip === b.partial[b.partial.length - 1].url, n: b.partial.length } }
  if (b.overpay?.amt) o.over = { amt: b.overpay.amt, st: b.overpay.st, toSet: !!b.overpay.to }; if (b.status === 'pending' && b.slip && b.slipIssue?.length) { const c = b.slipIssue.map(x => x.c).filter(Boolean); if (c.length) o.slipIssue = c } if (b.refund) o.refund = { amt: b.refund.amt, st: b.refund.st, date: b.refund.date || null, toSet: !!b.refund.to, conv: !!b.promo?.conv, auto: !!b.refund.auto }; o.phone = b.phone.replace(/^(\d{3})\d+(\d{3})$/, '$1xxxx$2'); if (b.email) o.email = b.email.replace(/^(.{2})[^@]*(@.*)$/, '$1***$2'); return o;
}
const safeUser = u => ({ offAt: u.offAt || null, offBy: u.offBy || null, id: u.id, no: u.no || null, username: u.username, name: u.name, email: u.email || '', phone: u.phone || '', role: u.role, guideId: u.guideId || null, active: u.active, line: !!u.lineUserId, lineEv: u.lineEv || null });
export function adminState(db, actor) {
  const base = { settings: { ...db.settings, lineRcpt: rcptOut(db.settings) }, site: db.site, rotSeq: db.rotSeq, lastGuideId: db.lastGuideId, me: safeUser(actor), today: today(), notifSeenAt: db.users.find(u => u.id === actor.id)?.notifSeenAt || '' };
  if (actor.role === 'guide') {
    return {
      ...base, settings: { ...db.settings, channels: {}, villageAcct: {}, parkAcct: {}, acct: undefined, lineRcpt: undefined }, site: undefined,
      guides: db.guides.filter(g => g.id === actor.guideId), users: [],
      coGuides: [...new Set(db.bookings.filter(b => hasGuide(b, actor.guideId) && b.status !== 'cancelled').flatMap(gIds))].filter(id => id !== actor.guideId)
        .map(id => gObj(db, id)).filter(Boolean).map(g => ({ id: g.id, firstName: g.firstName, lastName: g.lastName, phone: g.phone || '' })), // ไกด์ร่วมงาน (กลุ่มใหญ่ 2 ไกด์)
      unavail: db.unavail.filter(u => u.guideId === actor.guideId),
      standby: Object.entries(standbyMap(db, today(), addDays(today(), 120))).filter(([, ids]) => ids.includes(actor.guideId)).map(([date, ids]) => ({ date, with: ids.filter(id => id !== actor.guideId).map(id => gObj(db, id)).filter(Boolean).map(g => ({ name: `${g.firstName} ${g.lastName}`, phone: g.phone || '' })) })), // เวรรอช่วยเหลือฉุกเฉินของฉัน
      bookings: db.bookings.filter(b => hasGuide(b, actor.guideId) && b.status !== 'cancelled'), audit: [],
      urgent: urgentFor(db, actor.guideId), // งานเร่งด่วนที่รอกดรับ/ไม่รับ
      reqs: db.bookings.filter(b => pendReq(b).some(r => r.gid === actor.guideId)).map(b => { const r = pendReq(b).find(x => x.gid === actor.guideId); return { id: b.id, code: b.code, date: b.date, time: b.time, people: b.people, two: needG(b) > 1, fee: slotFee(b), exp: r.exp, at: r.at } }), // คำขอเปิดใช้ไกด์สำรองที่รอตอบ
      notifications: db.notifications.filter(n => n.guideId === actor.guideId && n.channel === 'push').slice(0, 100).map(n => ({ id: n.id, at: n.at, title: n.title, body: n.body, message: n.message, kind: n.kind || '', from: n.fromName || '', url: n.url || '' })),
    };
  }
  if (actor.role === 'checker') { // เจ้าหน้าที่ตรวจก่อนเริ่มเดิน: เฉพาะข้อมูลที่หน้าปฏิทินใช้ (ไม่มีเบอร์โทร/อีเมล/สลิป/ยอดเงิน)
    const K = ['id', 'code', 'date', 'time', 'people', 'pax', 'vehicles', 'motos', 'name', 'status', 'trip', 'promo', 'guideId', 'guide2Id', 'guidesNeeded', 'checked', 'createdAt'];
    return {
      ...base, settings: { ...db.settings, channels: {}, villageAcct: {}, parkAcct: {}, acct: undefined, lineRcpt: undefined }, site: undefined,
      guides: db.guides.map(g => ({ id: g.id, firstName: g.firstName, lastName: g.lastName, active: g.active, reserve: !!g.reserve, priority: g.priority })), users: [], unavail: [], audit: [], notifications: [], acct: null,
      bookings: db.bookings.filter(b => b.status !== 'cancelled').map(b => Object.fromEntries(K.filter(k => b[k] !== undefined).map(k => [k, b[k]]))),
    };
  }
  return {
    ...base, guides: db.guides, users: db.users.map(safeUser), unavail: db.unavail, bookings: db.bookings,
    audit: db.audit, notifications: db.notifications, standby: standbyMap(db, addDays(today(), -14), addDays(today(), 120)), dayq: (C => Object.fromEntries([0, 1].map(k => addDays(today(), k)).map(d => [d, C[d] || dayQueue(db, d)])))(sbChain(db, addDays(today(), 1))), // คิวเร่งด่วนวันนี้/พรุ่งนี้ // คิวรอช่วยเหลือฉุกเฉิน {วันที่: [guideId,…]}
    acct: can(actor, 'acctView') ? { ...(db.acct || { on: false }), preview: db.acct?.on ? null : openPreview(db) }
      : can(actor, 'parkView') && db.acct?.on ? { on: true, view: 'park', start: db.acct.start, openPark: db.acct.openPark || 0, pr: db.acct.pr || [], bal: { park: db.acct.bal?.park || 0 } } : null, // ผู้จัดการไกด์: เฉพาะข้อมูลหน้านำส่งอุทยาน // สมุดบัญชี: ยอดกระเป๋า (รายการดึงแยกที่ /api/admin/ledger)
  };
}

/* ===== คำสั่งจากหน้าเว็บสาธารณะ ===== */
export const publicActions = {
  availability(db, p) { return availability(db, p.date, +p.people || 1) },
  createBooking(db, p) {
    const s = db.settings, pax = { ta: +p.pax?.ta || 0, tc: 0, fa: +p.pax?.fa || 0, fc: 0 } /* ยกเลิกประเภทเด็กแล้ว */, people = paxCount(pax);
    const maxP = s.maxGroup * maxGuidesOf(s);
    if (people < 1) fail('กรุณาระบุจำนวนผู้เดินป่า');
    if (people > maxP) fail(maxGuidesOf(s) > 1 ? `จำนวนคนต้องอยู่ระหว่าง 1–${maxP} คน` : `จองได้ไม่เกิน ${maxP} คนต่อกลุ่ม — ถ้ามีมากกว่า ${maxP} คน กรุณาแยกจองเป็นกลุ่มใหม่`);
    const gn = guidesFor(s, people), xFee = +(s.extraGuideFee ?? s.split?.guide ?? 700), xTotal = (gn - 1) * xFee; // เกิน maxGroup คน → เพิ่มไกด์ + ค่าไกด์เพิ่ม
    if (Object.values(pax).some(v => v < 0 || !Number.isInteger(v))) fail('จำนวนคนไม่ถูกต้อง');
    const name = String(p.name || '').trim().slice(0, 120), phone = String(p.phone || '').replace(/\D/g, '');
    if (!name) fail('กรุณากรอกชื่อ-นามสกุล');
    if (!/^0\d{8,9}$/.test(phone) && !/^\d{8,15}$/.test(phone)) fail('กรุณากรอกเบอร์โทรให้ถูกต้อง');
    const email = String(p.email || '').trim().slice(0, 120);
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) fail('กรุณากรอกอีเมลให้ถูกต้อง');
    if ((s.rules || '').trim() && !p.acceptRules) fail('กรุณาอ่านและยอมรับกฎระเบียบก่อนจอง');
    if (!slotList(db).includes(p.time)) fail('กรุณาเลือกเวลาออกเดินทาง');
    // กันส่งซ้ำ (กดซ้ำ/เน็ตหลุดแล้วส่งใหม่): คำขอเดิม (nonce เดิม) → คืนการจองเดิม ไม่สร้างใหม่
    const nonce = String(p.nonce || '').replace(/[^\w-]/g, '').slice(0, 40);
    if (nonce) { const prev = db.bookings.find(b => b.nonce === nonce && b.phone === phone); if (prev) return { booking: bookingView(prev), repeat: true } }
    // กันจองซ้ำ: เบอร์หรืออีเมลเดียวกันมีการจองที่ยังใช้งานอยู่ในวันเดียวกัน → ถามยืนยันก่อน (จองหลายกลุ่มได้ถ้ายืนยัน)
    const em = email.toLowerCase(), live = b => b.status === 'pending' || (b.status === 'paid' && b.trip !== 'paidcancel');
    const same = db.bookings.filter(b => live(b) && b.date === p.date && (b.phone === phone || (b.email || '').toLowerCase() === em));
    if (same.length && !p.allowDup) {
      const x = same.find(b => b.time === p.time) || same[0], mine = x.phone === phone && (x.email || '').toLowerCase() === em, sameTime = x.time === p.time;
      throw new UserError(sameTime ? `เบอร์โทร/อีเมลนี้มีการจองรอบ ${fmtDate(p.date)} ${p.time} น. อยู่แล้ว` : `เบอร์โทร/อีเมลนี้มีการจองวันที่ ${fmtDate(p.date)} อยู่แล้ว (รอบ ${x.time} น.)`, 409,
        { dup: { sameTime, time: x.time, people: x.people, status: x.status === 'paid' ? 'paid' : x.slip ? 'review' : 'pending', count: same.length, ...(mine ? { code: x.code } : {}) } });
    }
    const av = availability(db, p.date, people);
    if (av.closed) fail(`วันนี้ปิดรับจอง: ${av.closed.name}`);
    if (av.tooFar) fail(`จองล่วงหน้าได้ไม่เกิน ${s.bookAheadDays} วัน`);
    const sl = av.slots.find(x => x.t === p.time);
    if (!sl || sl.reason === 'lead') fail('รอบนี้ต้องจองล่วงหน้ามากกว่านี้ กรุณาเลือกรอบอื่น');
    if (av.promo && people > +s.maxGroup) fail(`วันโปรโมชั่นจองได้กลุ่มละไม่เกิน ${s.maxGroup} คน — ถ้ามีมากกว่า ${s.maxGroup} คน กรุณาแยกจองเป็นกลุ่มใหม่`);
    if (av.promo && sl.free <= 0) fail(av.promo.left > 0 ? `วันโปรโมชั่นนี้เหลือที่ว่าง ${av.promo.left} คน — กรุณาลดจำนวนคนหรือเลือกวันอื่น` : 'วันโปรโมชั่นนี้เต็มแล้ว กรุณาเลือกวันอื่น');
    if (sl.free <= 0) fail(/^ไกด์ว่างไม่พอ/.test(sl.reason) ? `รอบนี้มีไกด์ว่างไม่พอสำหรับกลุ่ม ${people} คน (ต้องใช้ไกด์ ${gn} คน) กรุณาเลือกรอบอื่น` : 'รอบนี้เต็มแล้ว กรุณาเลือกรอบอื่น');
    if (db.bookings.filter(b => b.phone === phone && b.status === 'pending').length >= 3) fail('เบอร์นี้มีการจองที่รอชำระอยู่หลายรายการ กรุณาชำระหรือรอให้หมดเวลาก่อน');
    const vehicles = 0, vehicleFee = +(s.vehicleFee ?? 30), motos = 0 /* หน้าจองไม่รับจำนวนรถแล้ว (31 ธ.ค.) — หลังบ้านเพิ่มรถได้ที่ปุ่มเลื่อนวัน/แก้จำนวน */, motoFee = +(s.motoFee ?? 20), vehicleTotal = vehicles * vehicleFee + motos * motoFee; // ค่ารถรวม (รถยนต์ + จักรยานยนต์)
    if (vehicles + motos > people) fail(`จำนวนรถยนต์และรถจักรยานยนต์รวมกันต้องไม่เกินจำนวนผู้เดินป่า (${people} คน)`);
    const entryTotal = entryOf(pax, s.entryRates), created = nowISO();
    const shuttleFee = Math.max(0, +(s.shuttleFee ?? 40) || 0), shuttleTotal = people * shuttleFee; // ค่ารถรับส่ง ต่อคน (ทุกคนในการจอง)
    const shuttleVilFee = shuttleFee ? Math.min(shuttleFee, Math.max(0, +(s.shuttleVil ?? 5) || 0)) : 0, shuttleVil = people * shuttleVilFee; // ส่วนกลางหมู่บ้านจากค่ารถรับส่ง (หักจากค่ารถ · 18 ธ.ค.)
    const b = {
      id: uid(), code: 'PG' + (++db.seq), qn: null, date: p.date, time: p.time, people, pax, entryRates: { ...s.entryRates },
      name, phone, email, rulesAccepted: !!(s.rules || '').trim(), line: String(p.line || '').trim().slice(0, 60), note: String(p.note || '').trim().slice(0, 500),
      groupFee: +s.groupFee, entryTotal, vehicles, vehicleFee, motos, motoFee, vehicleTotal, shuttleFee, shuttleTotal, shuttleVilFee, shuttleVil, guidesNeeded: gn, extraGuideFee: gn > 1 ? xFee : 0, extraGuideTotal: xTotal,
      total: +s.groupFee + xTotal + entryTotal + vehicleTotal + shuttleTotal, split: { ...s.split, ...(gn > 1 ? { guide2: xFee } : {}) },
      status: 'pending', slip: null, paidConfirmedBy: null, paidConfirmedAt: null, guideId: null, trip: 'unassigned', startedAt: null, endedAt: null,
      nonce: nonce || null, payout: { paid: false }, createdAt: created, expiresAt: new Date(Date.parse(created) + (+s.payDeadlineMin || 30) * 60e3).toISOString(),
      urgent: isUrgentAt(db, p.date, p.time, Date.parse(created)) || undefined, // จองล่วงหน้าต่ำกว่า urgentHours (12 ชม.) → คิวเร่งด่วน
    };
    const pr = av.promo ? promoOn(db, p.date) : null;
    if (pr) Object.assign(b, { // โปรโมชั่นเดินฟรี: ฟรีทั้งหมด ยืนยันทันที ไม่จับคู่ไกด์ (ไม่มี qn → ไม่เข้าคิวไกด์ · ไม่ลงสมุดบัญชี)
      promo: { id: pr.id, name: pr.name }, groupFee: 0, entryTotal: 0, vehicleFee: 0, motoFee: 0, vehicleTotal: 0, shuttleFee: 0, shuttleTotal: 0, shuttleVilFee: 0, shuttleVil: 0, guidesNeeded: 0, extraGuideFee: 0, extraGuideTotal: 0, total: 0,
      split: Object.fromEntries(Object.keys(s.split || {}).map(k => [k, 0])), status: 'paid', paidAmount: 0, payFee: 0, paidConfirmedBy: 'โปรโมชั่นเดินฟรี', paidConfirmedAt: created, trip: 'free', expiresAt: null,
    });
    db.bookings.push(b);
    db.$actor = { id: '-', name: 'ลูกค้า (' + name + ')', role: 'public' };
    if (pr) notifyCustomer(db, b, 'promo');
    notifyStaffLine(db, 'newbook', `${b.code} · เดิน ${fmtDateS(b.date)} ${b.time} น. · ${people} คน · ${pr ? 'ฟรี' : baht(b.total)}\n${name} · ${phone}\nสถานะ: ${pr ? `ยืนยันแล้ว — 🎉 ${pr.name} (เดินฟรี ไม่มีไกด์)` : `รอชำระเงิน (ภายใน ${+s.payDeadlineMin || 30} นาที)`}`, b.id);
    log(db, 'booking', `จองใหม่ ${b.code} ${fmtDate(b.date)} ${b.time} · ${people} คน${pr ? ` · 🎉 โปรโมชั่น "${pr.name}" (ฟรี ไม่มีไกด์ ยืนยันทันที)` : `${gn > 1 ? ` (ไกด์ ${gn} คน +${baht(xTotal)})` : ''} · ${baht(b.total)}`}${same.length ? ` (ยืนยันจองเพิ่ม — เบอร์/อีเมลนี้มีการจองวันเดียวกันอยู่แล้ว ${same.length} รายการ)` : ''}`);
    return { booking: bookingView(b) };
  },
  lookup(db, p) {
    const code = String(p.code || '').trim().toUpperCase(), phone = String(p.phone || '').replace(/\D/g, '');
    const b = db.bookings.find(x => x.code === code && x.phone === phone);
    if (!b) fail('ไม่พบการจอง ตรวจสอบรหัสและเบอร์โทร');
    return { booking: bookingView(b) };
  },
  refundTo(db, p) { // ลูกค้ากรอกบัญชีรับเงินคืน (การจองที่ถูกเปลี่ยนเป็นวันโปรโมชั่น)
    const code = String(p.code || '').trim().toUpperCase(), phone = String(p.phone || '').replace(/\D/g, '');
    const b = db.bookings.find(x => x.code === code && x.phone === phone) || fail('ไม่พบการจอง'), r = b.refund?.st === 'pending' && b.refund.auto ? b.refund : b.overpay?.st === 'pending' ? b.overpay : null;
    if (!r) fail('การจองนี้ไม่มีรายการรอคืนเงิน');
    const to = String(p.to || '').trim().slice(0, 200); if (to.length < 8) fail('กรุณากรอกชื่อธนาคาร ชื่อบัญชี และเลขบัญชี (หรือเบอร์พร้อมเพย์)');
    r.to = to; r.toAt = nowISO(); db.$actor = { id: '-', name: 'ลูกค้า (' + b.name + ')', role: 'public' };
    log(db, 'refund', `ลูกค้ากรอกบัญชีรับเงินคืน ${b.code}`); return { booking: bookingView(b) };
  },
  slipRejected(db, p) { // บันทึกการแนบสลิปที่ถูกปฏิเสธ (เรียกจาก worker เท่านั้น) → หลังบ้านเห็นป้าย "ถูกปฏิเสธ N ครั้ง"
    const code = String(p.code || '').trim().toUpperCase(), phone = String(p.phone || '').replace(/\D/g, ''), b = db.bookings.find(x => x.code === code && x.phone === phone); if (!b) return { ok: true };
    const k = String(p.k || '').slice(0, 12), t = String(p.t || '').slice(0, 200), dc = String(p.dupCode || '').slice(0, 12);
    (b.slipRej = b.slipRej || []).push({ at: nowISO(), k, t, ...(dc ? { dup: dc } : {}) }); if (b.slipRej.length > 20) b.slipRej = b.slipRej.slice(-20);
    db.$actor = { id: '-', name: 'ลูกค้า (' + b.name + ')', role: 'public' }; log(db, 'slip', `ปฏิเสธสลิป ${b.code}: ${SLIP_RK[k] || k}${dc ? ' (ซ้ำกับ ' + dc + ')' : ''}`);
    return { ok: true };
  },
  /* ความพยายามแนบสลิปแต่ละครั้ง (9 ธ.ค.) — ลูกค้าแจ้ง "กดส่งแล้วเงียบหาย" → เก็บผล/สาเหตุให้หลังบ้านเห็น
     p: {code, phone, aid, st: start|fail|blocked|rej|ok, why, ua, net, kb, src} · รายงานจากหน้าเว็บลูกค้า และ worker (src=server) */
  slipTry(db, p) {
    const code = String(p.code || '').trim().toUpperCase(), phone = String(p.phone || '').replace(/\D/g, ''), b = db.bookings.find(x => x.code === code && x.phone === phone);
    const aid = String(p.aid || '').replace(/[^\w-]/g, '').slice(0, 24); if (!b || !aid) return { ok: true };
    const st = ['start', 'fail', 'blocked', 'rej', 'ok'].includes(p.st) ? p.st : 'fail', L = b.slipTry || (b.slipTry = []);
    let e = L.find(x => x.aid === aid);
    if (!e) { e = { aid, at: nowISO() }; L.push(e); if (L.length > 20) b.slipTry = L.slice(-20) }
    const prev = e.st; e.st = prev === 'ok' ? 'ok' : st; e.up = nowISO(); e.src = p.src === 'server' ? 'server' : 'client';
    const why = String(p.why || '').slice(0, 160); if (why && st !== 'start') e.why = why;
    if (p.ua) e.ua = String(p.ua).slice(0, 60); if (p.net) e.net = String(p.net).slice(0, 24); if (+p.kb > 0) e.kb = Math.min(1e6, Math.round(+p.kb));
    if (e.st === 'ok' && b.slipTry.every(x => x.st === 'ok')) delete b.slipTry; // ส่งสำเร็จตั้งแต่ครั้งแรก → ไม่ต้องเก็บ
    else if ((st === 'fail' || st === 'blocked') && prev !== st && prev !== 'ok') { db.$actor = { id: '-', name: 'ลูกค้า (' + b.name + ')', role: 'public' }; log(db, 'slip', `แนบสลิปไม่สำเร็จ ${b.code}: ${why || '-'}${e.ua ? ' · ' + e.ua : ''}`) }
    return { ok: true };
  },
  slipCheck(db, p) { const r = slipValidate(db, p); return { ok: true, skipVerify: !!(r.dup || r.notSlip) } }, // สลิปซ้ำ/ไม่ใช่สลิป → ไม่ต้องเสียโควตาตรวจกับธนาคาร // ตรวจก่อนอัปโหลด (เรียกจาก worker เท่านั้น)
  slip(db, p) { // p: {code, phone, channel, url, qr, hash, verify} — url ได้จากการอัปโหลดเข้า R2 แล้ว
    const { b, ch, qr, hash, info, ref, dup, notSlip, rej } = slipValidate(db, p);
    const v = p.verify || null;
    b.slip = p.url; b.payChannel = p.channel; b.slipQr = qr || null; b.slipHash = hash || null; b.slipAt = nowISO(); b.slipRef = ref || null; b.slipBank = info ? (BANKS[info.bank] || info.bank) : null;
    if (p.channel === 'paypal') { const x = paypalCharge(db, b.total); b.paidAmount = x.charge; b.payFee = x.fee } else { b.paidAmount = b.total; b.payFee = 0 }
    // ผลตรวจ: ผ่านทุกข้อ + ช่องทางออโต้ → ยืนยันทันที / ไม่ผ่านข้อใด → รับสลิปไว้ สถานะ "รอตรวจสลิป" พร้อมเหตุผล (b.slipIssue) ให้เจ้าหน้าที่ตรวจ
    const need = b.paidAmount || b.total;
    const tOld = v?.ok && v.time && Date.parse(v.time) < Date.parse(b.createdAt) - 10 * 60e3, rOk = v?.ok ? recvMatch(db, v.recv) : null;
    b.slipVerify = v ? { ok: !!v.ok, provider: String(v.provider || 'SlipOK').slice(0, 20), amount: +v.amount || 0, ref: String(v.ref || '').slice(0, 80), msg: String(v.msg || '').slice(0, 200), at: nowISO(), time: v.time || null, recvOk: rOk, recv: (v.recv || []).filter(Boolean).join(' / ').slice(0, 80), recvName: String(v.recvName || '').slice(0, 80), old: !!tOld, dup: !!v.dup, notFound: !!v.notFound } : null;
    b.slipDup = dup ? dup.code : null;
    const prior = partSum(b), amt = v?.ok ? r2(+v.amount || 0) : 0, sum = r2(prior + amt);
    const clean = !!v?.ok && amt > 0 && !dup && rOk !== false && !tOld && !v.dup && SLIP_QR_CH.includes(p.channel); // สลิปจริง เข้าบัญชีเรา ธนาคารยืนยัน → นับเป็นเงินที่ได้รับ
    const I = [], add = (k, t, c) => I.push({ k, t, c: c || '' });
    if (dup) add('dup', `สลิปซ้ำกับการจอง ${dup.code}${dup.status === 'paid' ? ' (ชำระแล้ว)' : ''}`, 'สลิปนี้เคยถูกใช้กับการจองอื่นแล้ว');
    if (notSlip) qr ? add('notslip', 'QR ในรูปไม่ใช่ QR สลิปธนาคาร', 'รูปที่แนบไม่ใช่สลิปโอนเงินจากแอปธนาคาร') : add('noqr', 'อ่าน QR บนสลิปไม่ได้', 'ระบบอ่าน QR บนสลิปไม่ได้');
    if (v && !v.ok) { const bk = v.notFound || SLIP_CUST.includes(v.code); add(v.notFound || v.code === 'invalid_payload' ? 'fake' : v.code === 'slip_pending' ? 'wait' : 'sys', `${bk ? 'ตรวจกับธนาคารไม่ผ่าน' : 'ตรวจอัตโนมัติไม่ได้'}: ${b.slipVerify.msg}`, bk ? b.slipVerify.msg : '') }
    if (v?.ok) {
      if (!clean && sum < need) add('short', `ยอดในสลิป ${baht(v.amount)} ไม่ครบ ${baht(r2(need - prior))}`, `ยอดเงินที่โอนไม่ตรง (${baht(v.amount)} จาก ${baht(r2(need - prior))}) กรุณาโอนให้ครบจำนวน`);
      if (rOk === false) add('recv', 'บัญชีผู้รับในสลิปไม่ตรงกับบัญชีของเรา', 'บัญชีผู้รับเงินในสลิปไม่ตรงกับบัญชีของเรา');
      if (tOld) add('old', 'สลิปโอนก่อนเวลาจอง (อาจเป็นสลิปเก่า)', 'สลิปโอนก่อนเวลาที่ทำการจอง');
      if (v.dup) add('vdup', `${b.slipVerify.provider} แจ้งว่าสลิปนี้เคยถูกตรวจแล้ว (อาจใช้ซ้ำกับที่อื่น)`, 'สลิปนี้เคยถูกใช้ที่อื่นแล้ว');
    }
    const hard = rej && I.find(x => SLIP_REJ[x.k]); if (hard) throw new UserError(SLIP_REJ[hard.k], 400, { rej: hard.k }); // โหมดปฏิเสธทุกกรณี (ยกเว้นธนาคารยังไม่ส่งข้อมูล/ระบบขัดข้อง)
    b.slipIssue = I.length ? I : null;
    db.$actor = { id: '-', name: 'ลูกค้า (' + b.name + ')', role: 'public' };
    if (clean && sum < need) { // ชำระบางส่วน → เก็บสลิปไว้ ให้ลูกค้าโอนเพิ่มส่วนที่ขาด
      (b.partial = b.partial || []).push({ url: p.url, qr: qr || null, hash: hash || null, ref: ref || null, bank: b.slipBank, amt, at: b.slipAt, time: v.time || null });
      b.paidAmount = sum; const remain = r2(need - sum);
      log(db, 'slip', `แนบสลิป ${b.code} ยอด ${baht(amt)} (${b.slipBank || '-'} · ref ${ref}) — ยอดเงินที่โอนไม่ครบ: รวมได้รับ ${baht(sum)} จาก ${baht(need)} · ค้างโอนเพิ่ม ${baht(remain)}`);
      notifyCustomer(db, b, 'partial');
      return { booking: bookingView(b), verified: false, partial: { paid: sum, need, remain } };
    }
    if (clean && prior) b.paidAmount = b.total; // รวมหลายสลิปครบแล้ว
    b.overpay = clean && sum > need ? { amt: r2(sum - need), st: 'pending', at: nowISO() } : null; // โอนเกิน → ยืนยันได้ แจ้งหลังบ้านคืนส่วนเกิน
    log(db, 'slip', `แนบหลักฐานการชำระ ${b.code} ผ่าน ${p.channel}${info ? ` (QR สลิปถูกต้อง · ${b.slipBank || '-'} · ref ${ref})` : qr ? ' (QR ไม่ใช่สลิปธนาคาร — ตรวจด้วยตา)' : ' (ไม่มี QR สลิป — ตรวจด้วยตา)'}${clean && prior ? ` · รวม ${b.partial.length + 1} สลิป ${baht(sum)}` : ''}${b.overpay ? ` · โอนเกิน ${baht(b.overpay.amt)}` : ''}${I.length ? ` · ⚠ ตรวจไม่ผ่าน: ${I.map(x => x.t).join(' · ')}` : ''}`);
    if (ch.mode === 'auto' && v?.ok && !I.length) {
      db.$actor = { id: 'auto', name: 'ระบบอัตโนมัติ (ตรวจสลิป)', role: 'system' };
      confirmPayment(db, b, 'ยืนยันอัตโนมัติ (สลิปผ่านการตรวจ)');
      return { booking: bookingView(b), verified: true, over: b.overpay?.amt || 0 };
    }
    notifyCustomer(db, b, 'slip');
    const why = I.length ? I.map(x => x.t).join(' · ') : ch.mode !== 'auto' ? 'ช่องทางนี้ตั้งให้เจ้าหน้าที่ตรวจเอง' : !v ? 'ตรวจอัตโนมัติไม่ได้' : '';
    notifyStaffLine(db, 'slipwait', `${b.code} · ${baht(b.paidAmount || b.total)} ผ่าน ${CH_LAB[p.channel] || p.channel}\n${b.name} · ${b.people} คน · เดิน ${fmtDateS(b.date)} ${b.time} น.${why ? `\n⚠ ${why}` : ''}\nกรุณาตรวจสลิปแล้วกด “ยืนยันรับเงิน”`, b.id);
    return { booking: bookingView(b), verified: false, verifyMsg: v && !v.ok ? b.slipVerify.msg : '', issues: I.map(x => x.c).filter(Boolean) };
  },
};

/* ===== บัญชี: สมุดรายวัน (บัญชีคู่ แสดงผลเป็น "กระเป๋าเงิน") =====
   กระเป๋า: bank เงินในบัญชีรับชำระ · dep เงินรับล่วงหน้า · gd ค้างจ่ายไกด์ · vil ค้างโอนหมู่บ้าน · park ค้างนำส่งอุทยาน · ref ค้างคืนลูกค้า · fund กองทุนดำเนินงาน
   กฎ: ทุกรายการต้องสมดุล (ธนาคารเปลี่ยนเท่ากับผลรวมกระเป๋าอื่นที่เปลี่ยน) → ธนาคาร = ผลรวมกระเป๋าอื่น เสมอ
   รายการที่บันทึกแล้วลบไม่ได้ ผิด → "กลับรายการ" · รายการจากการจองลงอัตโนมัติด้วย ledgerSync:
   เทียบ "ข้อเท็จจริง" ของการจองตอนนี้ (factsOf) กับที่ลงไว้แล้ว (b.lk) → ลงส่วนที่เพิ่ม / กลับรายการส่วนที่หายไปหรือเปลี่ยน */
export const WAL = ['bank', 'dep', 'gd', 'vil', 'park', 'shut', 'tax', 'ref', 'fund'];
const SIGN_ROLES = ['ผู้จัดทำ', 'ผู้ตรวจสอบ', 'ประธาน'];
export const AS = db => ({
  start: '2026-12-01', bankLabel: '',
  cats: ['ค่าธรรมเนียมธนาคาร', 'ค่าตรวจสลิป EasySlip', 'ค่าเว็บไซต์/ระบบ', 'อุปกรณ์/ปฐมพยาบาล', 'อบรมไกด์', 'อื่นๆ'],
  icats: ['เงินบริจาค', 'ดอกเบี้ยธนาคาร', 'อื่นๆ'],
  signers: SIGN_ROLES.map(role => ({ role, name: '', pos: '' })), ...(db.settings.acct || {}),
});
const r2 = x => Math.round((+x || 0) * 100) / 100;
const ymOf = d => String(+d.slice(0, 4) + 543).slice(2) + d.slice(5, 7);
const clean = L => { const o = {}; for (const w of WAL) { const v = r2(L?.[w]); if (v) o[w] = v } return o };
const sameL = (a, b) => { a = clean(a); b = clean(b); return WAL.every(w => (a[w] || 0) === (b[w] || 0)) };
const negL = L => Object.fromEntries(Object.entries(clean(L)).map(([k, v]) => [k, -v]));
const addL = (a, b) => { const o = { ...a }; for (const [k, v] of Object.entries(clean(b))) o[k] = r2((o[k] || 0) + v); return clean(o) };
const balanced = L => { L = clean(L); return Math.abs((L.bank || 0) - WAL.slice(1).reduce((s, w) => s + (L[w] || 0), 0)) < 0.005 };
/* ค่าอุทยานของกลุ่มที่ลูกค้าไม่มา/ยกเลิก: ค่าเข้า + ค่ารถ "รอถามอุทยาน" ก่อน (b.phold: 'park' นำส่งตามปกติ · 'fund' ไม่ต้องนำส่ง → กองทุน) */
const holdAmt = b => ['noshow', 'paidcancel'].includes(b.trip) ? (+b.entryTotal || 0) + (+b.vehicleTotal || 0) : 0;
const parkWait = b => holdAmt(b) > 0 && !b.phold;
const parkDue = b => r2((+b.split?.park || 0) + (b.phold === 'fund' ? 0 : (+b.entryTotal || 0) + (+b.vehicleTotal || 0)));
const parkOpen = b => b.status === 'paid' && isDone(b) && !!b.lk?.done && !b.ppay; // จบงานหลังเปิดใช้สมุด และยังไม่นำส่ง
/* ครั้งเดียว (6 ธ.ค. 69 ผู้ใช้ขอ): แยก "สำรองภาษี" ฿100 ออกจากค่าอุทยาน ฿400 → อุทยาน ฿300 + สำรองภาษี ฿100
   ทั้งค่าตั้งต้นและการจองเดิมทุกสถานะ (รวมงานที่จบแล้ว) · ยกเว้นงานที่นำส่งเงินอุทยานไปแล้ว (b.ppay — เงินออกไปแล้วตามยอดเดิม) */
/* แก้กรณีที่ผ่านมา (11 ธ.ค. · ครั้งเดียว ธง urgReschedV1):
   ① งานที่จองแบบเร่งด่วนแล้วลูกค้าเลื่อนวันไป (ไม่เร่งด่วนแล้ว) แต่ยังผูกกับไกด์เร่งด่วนเดิม/ล็อกไว้ → ปลดแล้วจับคู่คิวไกด์ปกติใหม่
   ② จักพันธ์ถูกย้ายท้ายคิวเพราะบันทึกลูกค้าไม่มางานเร่งด่วน PG1173 → คืนลำดับเดิม ต่อจากพนาพร (ผู้ใช้เลือก) */
/* ส่วนกลางหมู่บ้านจากค่ารถรับส่ง (18 ธ.ค. · ครั้งเดียว ธง shVilV1): ผู้ใช้เลือกใช้ย้อนหลังตั้งแต่เริ่มเก็บค่ารถรับส่ง
   ทุกการจองที่มีค่ารถรับส่ง → คนละ ฿5 (ไม่เกินค่ารถ) ไปส่วนกลางหมู่บ้าน คนขับได้ส่วนที่เหลือ · ยกเว้นงานที่จ่ายค่ารถหรือโอนหมู่บ้านไปแล้ว (คงยอดเดิม) */
/* พิกัดจากลิงก์ Google Maps / ข้อความพิกัด (ทศนิยม หรือ องศา-ลิปดา-ฟิลิปดา) */
export function parseLatLng(s) {
  let t = String(s || ''); try { t = decodeURIComponent(t.replace(/\+/g, ' ')) } catch { }
  const ok = (a, b) => { const lat = +a, lng = +b; return Number.isFinite(lat) && Number.isFinite(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180 && (lat || lng) ? { lat: +lat.toFixed(6), lng: +lng.toFixed(6) } : null };
  const N = '(-?\\d{1,3}(?:\\.\\d+)?)';
  const dms = t.match(/(\d{1,2})°\s*(\d{1,2})['′]\s*([\d.]+)["″]?\s*([NS])[\s,]+(\d{1,3})°\s*(\d{1,2})['′]\s*([\d.]+)["″]?\s*([EW])/i);
  if (dms) { const d = (a, b, c, h) => (+a + b / 60 + c / 3600) * (/[SW]/i.test(h) ? -1 : 1); const r = ok(d(dms[1], dms[2], dms[3], dms[4]), d(dms[5], dms[6], dms[7], dms[8])); if (r) return r }
  for (const re of [new RegExp(`!3d${N}!4d${N}`), new RegExp(`[?&](?:q|query|ll|destination|daddr|center|sll)=(?:loc:)?\\s*${N}\\s*,\\s*${N}`), new RegExp(`/(?:search|place|dir)/(?:[^/]*?/)?${N},\\s*${N}`), new RegExp(`@${N},${N}`), new RegExp(`^\\s*\\(?\\s*${N}\\s*[,\\s]\\s*${N}\\s*\\)?\\s*$`)]) {
    const m = t.match(re); if (m) { const r = ok(m[1], m[2]); if (r) return r }
  }
  return null;
}
async function resolveMapLink(url) { // ลิงก์สั้น maps.app.goo.gl → ตามการเปลี่ยนทางไปหาลิงก์เต็มที่มีพิกัด
  let u = url;
  for (let i = 0; i < 5; i++) {
    const ac = new AbortController(), tm = setTimeout(() => ac.abort(), 6000); let r;
    try { r = await fetch(u, { redirect: 'manual', signal: ac.signal, headers: { 'user-agent': 'Mozilla/5.0' } }) } catch { return u === url ? null : u } finally { clearTimeout(tm) }
    const loc = r.headers.get('location'); if (!loc) return u; u = new URL(loc, u).href; if (parseLatLng(u)) return u;
  }
  return u;
}
export function migrateShuttleVil(db) {
  const s = db.settings; if (s.shVilV1) return null; s.shVilV1 = true; if (s.shuttleVil == null) s.shuttleVil = 5;
  const rate = Math.max(0, +s.shuttleVil || 0); let n = 0, ppl = 0, amt = 0; const skip = [];
  for (const b of db.bookings) {
    if (!(+b.shuttleFee > 0) || !(+b.shuttleTotal > 0) || b.shuttleVilFee != null) continue;
    if (b.spay?.paid || b.vpay?.paid) { skip.push(b.code); continue }
    const f = Math.min(+b.shuttleFee, rate); b.shuttleVilFee = f; b.shuttleVil = r2((+b.people || 0) * f); n++; ppl += +b.people || 0; amt += b.shuttleVil;
  }
  if (n || skip.length) log(db, 'settings', `ส่วนกลางหมู่บ้านจากค่ารถรับส่ง คนละ ${baht(rate)} (หักจากค่ารถ): ใช้กับการจองเดิม ${n} กลุ่ม ${ppl} คน = ${baht(r2(amt))}${skip.length ? ` · ไม่เปลี่ยน ${skip.length} กลุ่มที่จ่ายค่ารถ/โอนหมู่บ้านแล้ว (${skip.slice(0, 10).join(', ')}${skip.length > 10 ? ' …' : ''})` : ''}`);
  return { n, ppl, amt: r2(amt), skip: skip.length };
}
export function migrateUrgResched(db) {
  const s = db.settings; if (s.urgReschedV1) return null; s.urgReschedV1 = true; const t = today(), out = [];
  const orig = b => { const r = (b.resched || [])[0]; if (r?.from) { const [d, tm] = r.from.split(' '); return { d, tm } } const o = (b.reopen || [])[0]; return o ? { d: o.date, tm: o.time } : null };
  let k0 = null;
  for (const b of db.bookings) {
    if (b.status !== 'paid' || b.promo || b.date < t || !['assigned', 'unassigned'].includes(b.trip) || b.startedAt) continue;
    const o = orig(b); if (!o || !b.createdAt || !isUrgentAt(db, o.d, o.tm, Date.parse(b.createdAt))) continue; // เดิมเป็นงานเร่งด่วน
    const lastAt = Date.parse((b.resched || []).slice(-1)[0]?.at || (b.reopen || []).slice(-1)[0]?.at || b.createdAt);
    if (isUrgentAt(db, b.date, b.time, lastAt)) continue; // เลื่อนแล้วยังเร่งด่วนอยู่ → ใช้กติกาเร่งด่วน
    if (!(b.urgent || b.manual || b.uack || (b.declined || []).some(x => x.urgent))) continue; // จับคู่คิวปกติอยู่แล้ว
    const was = gNames(db, b); delete b.urgent; b.manual = false; delete b.uack; if (b.declined) { b.declined = b.declined.filter(x => !x.urgent); if (!b.declined.length) delete b.declined }
    out.push(`${b.code} (${fmtDateS(b.date)} ${b.time} · เดิม ${was || '-'})`); const k = qKey(b); if (!k0 || k < k0) k0 = k;
  }
  let ch = []; if (k0) ch = rerunFrom(db, k0);
  const G = db.guides.filter(g => !g.reserve && g.active).sort((a, b) => a.priority - b.priority), jk = G.filter(g => g.firstName === 'จักพันธ์'), pn = G.filter(g => g.firstName === 'พนาพร');
  let pos = '';
  if (jk.length === 1 && pn.length === 1 && G.indexOf(jk[0]) > G.indexOf(pn[0]) + 1) { /* ยังไม่ได้คืนลำดับ (ถ้าแอดมินแก้เองแล้วจะไม่ยุ่ง) */ const M = G.filter(g => g !== jk[0]); M.splice(M.indexOf(pn[0]) + 1, 0, jk[0]); M.forEach((g, i) => g.priority = i + 1); normalizePriorities(db, null); pos = `คืนลำดับคิว ${jk[0].firstName} ${jk[0].lastName} → #${jk[0].priority} ต่อจาก${pn[0].firstName}` }
  if (out.length || pos) log(db, 'assign', `แก้กรณีงานเร่งด่วนที่ลูกค้าเลื่อนวัน: ${out.length ? `จับคู่คิวไกด์ปกติใหม่ ${out.join(', ')}${ch.length ? ` (จัดคิวใหม่ ${ch.length} งาน)` : ''}` : 'ไม่มีงานที่ต้องจับคู่ใหม่'}${pos ? ' · ' + pos : ''}`);
  return { n: out.length, pos };
}
export function migrateTaxSplit(db) {
  const s = db.settings; if (s.taxSplitV1) return null;
  s.taxSplitV1 = true; const sp = s.split || {};
  const conv = sp.tax == null && +sp.park === 400; s.split = conv ? { ...sp, park: 300, tax: 100 } : { ...sp, tax: +sp.tax || 0 };
  let n = 0, skip = 0;
  if (conv) for (const b of db.bookings) {
    if (!b.split || b.split.tax != null || +b.split.park !== 400 || b.promo) continue;
    if (b.ppay) { skip++; continue }
    b.split = { ...b.split, park: 300, tax: 100 }; if (b.status === 'paid') n++;
  }
  log(db, 'settings', conv ? `แยกสำรองภาษี ฿100 ออกจากค่าอุทยาน ฿400 → อุทยาน ฿300 + สำรองภาษี ฿100 (ค่าตั้งต้น + การจองเดิม · ชำระแล้ว ${n} รายการ${skip ? ` · ไม่แตะ ${skip} รายการที่นำส่งอุทยานแล้ว` : ''})` : `เพิ่มช่องสำรองภาษีในการแบ่งสัดส่วน (ค่าอุทยานเดิม ${baht(+sp.park || 0)} ไม่ใช่ ฿400 — ไม่ได้แยกอัตโนมัติ)`);
  return { conv, n, skip };
}
/* ค่ารถรับส่ง: ค้างจ่ายเมื่อจบงาน (รวมลูกค้าไม่มา/ยกเลิกแบบไม่คืนเงิน — จ่ายค่ารถตามปกติ) · ยกเลิกแล้วคืนเงิน = ไม่มีค่ารถรับส่ง */
export const rfLeft = r => r ? r2((+r.amt || 0) - (+r.mv?.amt || 0)) : 0; // ยอดที่ต้องโอนคืนจริง (หักส่วนที่ย้ายไปการจองใหม่)
export const shVil = b => r2(Math.min(+b.shuttleVil || 0, +b.shuttleTotal || 0)); // ส่วนกลางหมู่บ้านจากค่ารถรับส่ง (โอนรวมกับส่วนกลางหมู่บ้าน)
export const shutDue = b => !b.refund && b.status === 'paid' && isDone(b) ? r2((+b.shuttleTotal || 0) - shVil(b)) : 0; // ส่วนคนขับ = ค่ารถรับส่ง − ส่วนหมู่บ้าน
const vilDue = b => b.refund ? (b.refund.keep === 'vil' ? r2(b.refund.keepAmt) : 0) : (b.status === 'paid' && isDone(b) ? r2((+b.split?.village || 0) + shVil(b)) : 0); // ส่วนกลางหมู่บ้านที่ต้องโอน
function factsOf(b) {
  const F = {}, P0 = partSum(b);
  if (b.status === 'pending' && P0 && !b.refund) { F.pay = { bank: P0, dep: P0 }; return F } // ชำระบางส่วน: เงินเข้าแล้ว รอลูกค้าโอนเพิ่ม (ครบแล้วกลับรายการนี้ ลงยอดเต็มแทน)
  if ((b.status !== 'paid' && !b.refund) || (b.promo && !b.refund)) return F; // โปรโมชั่นเดินฟรี = ไม่มีเงินเข้า-ออก (ยกเว้นการจองเดิมที่จ่ายแล้ว → รับชำระ + คืนเงินเต็มจำนวน)
  const T = b.refund?.base != null ? r2(b.refund.base) : +b.total || 0, O = r2(+b.overpay?.amt || 0);
  const X = r2(+b.adjX || 0), K = r2(+b.adjK || 0), T0 = r2(T - X + K); // แก้จำนวนคน/รถหลังชำระ: X = ส่วนต่างที่เก็บเพิ่ม · K = ส่วนต่างที่ลดแล้วไม่คืน (เข้ากองทุน) · T0 = ยอดที่ชำระตอนแรก
  F.pay = O ? { bank: r2(T0 + O), dep: T0, ref: O } : { bank: T0, dep: T0 }; // โอนเกิน → ส่วนเกินค้างคืนลูกค้า
  if (X) F.adx = { bank: X, dep: X };
  if (K) F.adk = { dep: -K, fund: K };
  if (O && b.overpay.st === 'paid') F.ovp = { ref: -O, bank: -O }; else if (O && b.overpay.st === 'fund') F.ovp = { ref: -O, fund: O };
  if (b.refund) { // ยกเลิกและคืนเงิน: รับล่วงหน้า → ค้างคืนลูกค้า (+ ส่วนที่ไม่คืน → หมู่บ้าน/กองทุน) · โอนคืนแล้ว → ธนาคารลด
    const R = r2(b.refund.amt), M = r2(+b.refund.mv?.amt || 0), K = r2(T - R), kw = b.refund.keep === 'vil' ? 'vil' : 'fund';
    F.rfa = { dep: -T, ref: R, [kw]: K };
    if (M) F.rfm = { ref: -M, bank: -M }; // ย้ายยอดไปการจองใหม่ = เงินก้อนนี้ไปเป็นค่าชำระของการจองใหม่ (ซึ่งลงรับชำระไว้แล้ว) — ไม่ได้โอนคืนจริง
    if (b.refund.st === 'paid') F.rfp = { ref: -r2(R - M), bank: -r2(R - M) };
    if (kw === 'vil' && K && b.vpay?.paid) F.vil = { vil: -K, bank: -K };
    return F;
  }
  if (!isDone(b)) return F;
  const g1 = b.guideId ? +b.split?.guide || 0 : 0, g2 = needG(b) > 1 && b.guide2Id ? +b.split?.guide2 || 0 : 0; // ตำแหน่งไกด์ที่ไม่มีคน → กองทุน
  const V = r2((+b.split?.village || 0) + shVil(b)), P = (+b.split?.park || 0) + (+b.entryTotal || 0) + (+b.vehicleTotal || 0), S = r2((+b.shuttleTotal || 0) - shVil(b)), TX = r2(+b.split?.tax || 0);
  F.done = { dep: -T, gd: g1 + g2, vil: V, park: P, shut: S, tax: TX, fund: r2(T - g1 - g2 - V - P - S - TX) };
  if (b.payout?.paid && g1) F.g1 = { gd: -g1, bank: -g1 };
  if (b.payout2?.paid && g2) F.g2 = { gd: -g2, bank: -g2 };
  if (b.vpay?.paid && V) F.vil = { vil: -V, bank: -V };
  if (b.spay?.paid && S) F.sh = { shut: -S, bank: -S };
  const h = holdAmt(b); if (b.phold === 'fund' && h) F.hfund = { park: -h, fund: h };
  return F;
}
const KLAB = { adx: 'รับเงินส่วนต่าง', adk: 'ส่วนต่างเข้ากองทุน', ovp: 'เงินโอนเกิน', pay: 'รับชำระ', done: 'จบงาน', g1: 'จ่ายไกด์', g2: 'จ่ายไกด์คนที่ 2', vil: 'โอนหมู่บ้าน', sh: 'จ่ายค่ารถรับส่ง', hfund: 'ค่าอุทยานเข้ากองทุน', rfa: 'อนุมัติคืนเงิน', rfp: 'โอนคืนเงิน', rfm: 'ย้ายยอดไปการจองใหม่' };
const KTYPE = { adx: 'pay', adk: 'adj', ovp: 'rfp', pay: 'pay', done: 'done', g1: 'gpay', g2: 'gpay', vil: 'vpay', sh: 'spay', hfund: 'hold', rfa: 'rfa', rfp: 'rfp', rfm: 'rfm' };
export const ymNow = () => today().slice(0, 7);
/* ยอดสิ้นเดือน (ตามวันที่ของรายการ) ของทุกกระเป๋า — จาก acct.mon (ผลรวมการเปลี่ยนแปลงรายเดือน) */
export const walEnd = (A, ym) => { const o = Object.fromEntries(WAL.map(w => [w, 0])); for (const [m, d] of Object.entries(A?.mon || {})) if (m <= ym) WAL.forEach(w => o[w] = r2(o[w] + (d[w] || 0))); return o };
const CH_LAB = { bank: 'โอนบัญชี', promptpay: 'พร้อมเพย์', paypal: 'PayPal', alipay: 'Alipay', truemoney: 'TrueMoney' };
function post(db, e) {
  const A = db.acct, L = clean(e.lines); if (!Object.keys(L).length) return null;
  if (!balanced(L)) throw new Error('ledger unbalanced ' + JSON.stringify(L));
  const date = e.date || today(), ym = ymOf(date), mk = date.slice(0, 7);
  if (A.per?.[mk]?.closed) throw new UserError(`งวด ${mk} ปิดแล้ว — บันทึกเป็นรายการปรับปรุงในเดือนปัจจุบันแทน`);
  A.seq[ym] = (A.seq[ym] || 0) + 1; A.n = (A.n || 0) + 1;
  const a = db.$actor || {};
  const row = { no: `JV-${ym}-${String(A.seq[ym]).padStart(4, '0')}`, date, at: nowISO(), type: e.type, desc: e.desc || '', ref: e.ref || '', bids: e.bids || [], lines: L, by: a.name || 'ระบบ', byId: a.id || '-', auto: !!e.auto };
  for (const k of ['proof', 'note', 'cat', 'party', 'revOf', 'of', 'meta']) if (e[k] != null && e[k] !== '') row[k] = e[k];
  for (const w of WAL) A.bal[w] = r2((A.bal[w] || 0) + (L[w] || 0));
  const M = ((A.mon ||= {})[mk] ||= {}); for (const w of Object.keys(L)) M[w] = r2((M[w] || 0) + L[w]);
  (db.$ledger ||= []).push(row); return row;
}
function factEntry(db, k, b, g) {
  const how = { completed: 'จบงาน', noshow: 'ลูกค้าไม่มา', paidcancel: 'ลูกค้ายกเลิก (ไม่คืนเงิน)' }[b.trip] || 'จบงาน', l = g.lines;
  if (k === 'pay') return { type: 'pay', ref: b.code, proof: b.slip || '', desc: `${b.status === 'pending' ? `รับชำระบางส่วน ${baht(l.bank)} จาก ${baht(b.total)} ·` : 'รับชำระ'} ${b.code} · ${b.people} คน · เดิน ${fmtDateS(b.date)} ${b.time}${b.payChannel ? ' · ' + (CH_LAB[b.payChannel] || b.payChannel) : ''}${b.partial?.length && b.status !== 'pending' ? ` · ${b.partial.length + 1} สลิป` : ''}${l.ref ? ` · โอนเกิน ${baht(l.ref)} (ค้างคืน)` : ''}` };
  if (k === 'adx' || k === 'adk') { const a = (b.adj || []).filter(x => x.how === (k === 'adx' ? 'collect' : 'fund')), z = a[a.length - 1]; return { type: KTYPE[k], ref: b.code, note: z ? `${z.from.people} → ${z.to.people} คน · โดย ${z.by}` : '', desc: k === 'adx' ? `รับเงินส่วนต่าง (แก้จำนวนคน/รถ) ${b.code} (${b.name}) ${baht(l.bank)}` : `ส่วนต่างที่ลดจำนวนคน/รถ ${b.code} (${b.name}) ${baht(l.fund)} ไม่คืน → กองทุนดำเนินงาน` } }
  if (k === 'ovp') { const O = b.overpay || {}; return { type: 'rfp', ref: b.code, proof: O.proof || '', note: [O.date ? 'โอนวันที่ ' + fmtDate(O.date) : '', O.ref ? 'อ้างอิง ' + O.ref : ''].filter(Boolean).join(' · '), desc: O.st === 'fund' ? `เงินที่ลูกค้าโอนเกิน ${b.code} (${b.name}) ${baht(O.amt)} → กองทุนดำเนินงาน` : `คืนเงินที่ลูกค้าโอนเกิน ${b.code} (${b.name}) ${baht(O.amt)}` } }
  if (k === 'done') return { type: 'done', ref: b.code, desc: `${how} ${b.code} → ไกด์ ${baht(l.gd || 0)} · หมู่บ้าน ${baht(l.vil || 0)} · อุทยาน ${baht(l.park || 0)}${l.shut ? ` · รถรับส่ง ${baht(l.shut)}` : ''}${l.tax ? ` · สำรองภาษี ${baht(l.tax)}` : ''}${l.fund ? ` · กองทุน ${baht(l.fund)}` : ''}` };
  if (k === 'g1' || k === 'g2') { const po = k === 'g1' ? b.payout : b.payout2; return { type: 'gpay', ref: b.code, note: po?.ref ? 'อ้างอิงการโอน ' + po.ref : '', desc: `จ่ายค่าไกด์ ${gName(db, k === 'g1' ? b.guideId : b.guide2Id)} · ${b.code}${k === 'g2' ? ' (ไกด์คนที่ 2)' : ''}` } }
  if (k === 'vil') return { type: 'vpay', ref: b.vpay?.ref || '', desc: `โอนส่วนกลางหมู่บ้าน ${g.codes.length} กลุ่ม (${g.codes.slice(0, 6).join(', ')}${g.codes.length > 6 ? ' …' : ''})`, meta: { codes: g.codes.slice(0, 300) } };
  if (k === 'sh') { const sa = db.settings.shuttleAcct || {}; return { type: 'spay', ref: b.spay?.ref || '', party: sa.accountName || '', desc: `จ่ายค่ารถรับส่ง ${g.codes.length} กลุ่ม (${g.codes.slice(0, 6).join(', ')}${g.codes.length > 6 ? ' …' : ''})`, meta: { codes: g.codes.slice(0, 300) } } }
  if (k === 'rfa') { const K = r2((+b.total || 0) - r2(b.refund.amt)); return { type: 'rfa', ref: b.code, note: b.refund.reason || '', desc: `ยกเลิกและคืนเงิน ${b.code} (${b.name}) — คืน ${baht(b.refund.amt)}${K ? ` · ส่วนที่ไม่คืน ${baht(K)} → ${b.refund.keep === 'vil' ? 'ส่วนกลางหมู่บ้าน' : 'กองทุนดำเนินงาน'}` : ''}` } }
  if (k === 'rfm') { const m = b.refund.mv || {}; return { type: 'rfm', ref: b.code, note: m.note || '', desc: `ย้ายยอดรอคืน ${b.code} (${b.name}) ${baht(m.amt)} → ชำระการจองใหม่ ${m.to} (ไม่ได้โอนคืน · ยอดนี้ลงรับชำระไว้ที่การจองใหม่แล้ว)` } }
  if (k === 'rfp') return { type: 'rfp', ref: b.code, proof: b.refund.proof || '', note: [b.refund.date ? 'โอนวันที่ ' + fmtDate(b.refund.date) : '', b.refund.ref ? 'อ้างอิง ' + b.refund.ref : ''].filter(Boolean).join(' · '), desc: `โอนคืนเงินลูกค้า ${b.code} (${b.name})` };
  return { type: 'hold', ref: b.code, desc: `ค่าเข้า/ค่ารถอุทยานที่ไม่ต้องนำส่ง ${b.code} → กองทุนดำเนินงาน` };
}
/* ลงรายการอัตโนมัติจากสถานะการจอง (เรียกหลังทุกคำสั่งใน engine.run) */
export function ledgerSync(db) {
  const A = db.acct; if (!A?.on) return 0;
  const G = new Map(), add = (key, o, b, k, l) => { let g = G.get(key); if (!g) G.set(key, g = { ...o, lines: {}, bids: [], codes: [], marks: [] }); g.lines = addL(g.lines, l); g.bids.push(b.id); g.codes.push(b.code); g.marks.push([b, k, clean(l)]) };
  for (const b of db.bookings) {
    const F = factsOf(b), lk = b.lk || {};
    for (const [k, v] of Object.entries(lk)) if (!F[k] || !sameL(F[k], v.l)) add(`r:${v.no}:${k}`, { rev: true, k, revOf: v.no }, b, k, negL(v.l));
    for (const [k, l] of Object.entries(F)) if ((!lk[k] || !sameL(l, lk[k].l)) && Object.keys(clean(l)).length) add(k === 'vil' ? `vil:${b.vpay.batch || b.id}` : k === 'sh' ? `sh:${b.spay.batch || b.id}` : `${k}:${b.id}`, { k }, b, k, l);
  }
  const L = [...G.values()].filter(g => balanced(g.lines) || (console.error('ledgerSync unbalanced', g.k, g.codes), false)).sort((x, y) => (y.rev ? 1 : 0) - (x.rev ? 1 : 0)); // กลับรายการก่อน
  for (const g of L) {
    const b0 = g.marks[0][0];
    const e = g.rev ? { type: 'rev', revOf: g.revOf, of: KTYPE[g.k] || '', ref: g.codes.length === 1 ? b0.code : '', desc: `กลับรายการ ${KLAB[g.k] || g.k} ${g.codes.slice(0, 6).join(', ')}${g.codes.length > 6 ? ' …' : ''} (ของ ${g.revOf}) — ยกเลิกการยืนยัน/ข้อมูลการจองเปลี่ยน` } : factEntry(db, g.k, b0, g);
    const row = post(db, { ...e, lines: g.lines, bids: g.bids, auto: true }); if (!row) continue;
    for (const [b, k, l] of g.marks) { b.lk = b.lk || {}; if (g.rev) { if (b.lk[k]?.no === g.revOf) delete b.lk[k] } else b.lk[k] = { no: row.no, l } }
    if (g.rev && g.revOf !== A.openNo) (db.$ledgerUpd ||= []).push({ no: g.revOf, revBy: row.no });
  }
  return L.length;
}
/* ตัวอย่างยอดยกมา (คำนวณจากสถานะการจองตอนนี้) */
export function openPreview(db) {
  const o = { dep: 0, gd: 0, vil: 0, shut: 0, tax: 0, ref: 0, parkAll: 0, paid: 0, done: 0 };
  for (const b of db.bookings) {
    const F = factsOf(b); if (!F.pay) continue; o.paid++; if (F.done) o.done++;
    for (const l of Object.values(F)) { o.dep += l.dep || 0; o.gd += l.gd || 0; o.vil += l.vil || 0; o.shut += l.shut || 0; o.tax += l.tax || 0; o.ref += l.ref || 0; o.parkAll += l.park || 0 }
  }
  for (const k of Object.keys(o)) o[k] = r2(o[k]); return o;
}
const acctOn = db => db.acct?.on || fail('ยังไม่ได้เปิดใช้สมุดบัญชี — ไปที่ บัญชี → ภาพรวมการเงิน');
const acctDate = (db, d) => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(d || '')) fail('กรุณาเลือกวันที่'); if (d > today()) fail('บันทึกวันที่ล่วงหน้าไม่ได้');
  if (d < db.acct.start) fail(`วันที่ต้องไม่ก่อนวันเริ่มใช้สมุดบัญชี (${fmtDate(db.acct.start)})`);
  if (db.acct.per?.[d.slice(0, 7)]?.closed) fail(`งวด ${d.slice(0, 7)} ปิดแล้ว — เลือกวันที่ในเดือนที่ยังไม่ปิด`); return d;
};
const proofOk = v => { const u = String(v || '').trim().slice(0, 200); if (u && !/^\/img\/acct\/[\w.-]+$/.test(u)) fail('ไฟล์หลักฐานไม่ถูกต้อง'); return u };

/* ===== คำสั่งหลังบ้าน (ต้องเข้าสู่ระบบ + ตรวจสิทธิ์) ===== */
const ownTrip = (db, b) => db.$actor.role === 'guide' && hasGuide(b, db.$actor.guideId);
const str = (v, n = 200) => String(v ?? '').trim().slice(0, n);
export const adminActions = {
  confirmPay(db, p) {
    need(db.$actor, 'confirmPay'); const b = byId(db, p.id);
    if (b.status !== 'pending') fail('รายการนี้ไม่อยู่ในสถานะรอชำระ');
    const url = str(p.slip, 200), hash = String(p.hash || '').replace(/[^0-9a-f]/g, '').slice(0, 64); // เจ้าหน้าที่แนบรูปสลิปแทนลูกค้า (ไม่บังคับ)
    if (url) {
      if (!/^\/img\/slips\/staff-[\w-]+\.(jpg|png|webp)$/.test(url)) fail('รูปสลิปไม่ถูกต้อง');
      const dup = hash && db.bookings.find(x => x !== b && slipHit(x, '', '', hash)); if (dup) fail(`รูปสลิปนี้เคยแนบกับการจอง ${dup.code} แล้ว`);
      b.staffSlip = { url, hash: hash || null, at: nowISO(), byName: db.$actor.name };
      if (!b.slip) { b.slip = url; b.slipHash = hash || null; b.slipAt = nowISO() }
    }
    if (!b.paidAmount) b.paidAmount = b.total;
    const g = confirmPayment(db, b, url ? 'ยืนยันรับเงิน (แมนนวล + แนบสลิปโดยเจ้าหน้าที่)' : 'ยืนยันรับเงิน (แมนนวล)');
    return { msg: g ? `ยืนยันแล้ว → ไกด์ ${gNames(db, b)}${missingG(b) ? ` (ยังขาดไกด์ ${missingG(b)} คน)` : ''}` : 'ยืนยันแล้ว แต่ยังไม่มีไกด์ว่าง' };
  },
  cancelBooking(db, p) {
    need(db.$actor, 'cancel'); const b = byId(db, p.id), fr = !!b.promo && b.status === 'paid' && b.trip === 'free'; // โปรโมชั่นเดินฟรี ยกเลิกได้ทันที (คืนที่ว่าง)
    if (b.status !== 'pending' && !fr) fail('ยกเลิกได้เฉพาะรายการที่ยังไม่ชำระ (รายการที่ชำระแล้วใช้ “ลูกค้ายกเลิก”)');
    const P = b.status === 'pending' && !b.refund ? partSum(b) : 0; // ยกเลิกระหว่างชำระบางส่วน → คืนเงินที่ลูกค้าโอนมาแล้ว
    if (P) b.refund = { amt: P, base: P, keep: 'fund', keepAmt: 0, reason: 'ยกเลิกระหว่างชำระบางส่วน — คืนเงินที่ลูกค้าโอนมาแล้ว', to: '', st: 'pending', at: nowISO(), by: db.$actor.id, byName: db.$actor.name, auto: true };
    b.status = 'cancelled'; b.cancelReason = 'ยกเลิกโดยเจ้าหน้าที่'; log(db, 'cancel', `ยกเลิก ${b.code}${fr ? ` (โปรโมชั่นเดินฟรี "${b.promo.name}")` : ''}${P ? ` · ลูกค้าโอนมาแล้ว ${baht(P)} → รอคืนเงิน` : ''}`); if (P) notifyCustomer(db, b, 'refund_ok');
    return { msg: P ? `ยกเลิกแล้ว — ลูกค้าโอนมาแล้ว ${baht(P)} เข้ารายการคืนเงิน (บัญชี → คืนเงิน)` : 'ยกเลิกแล้ว' };
  },
  checkIn(db, p) { // เจ้าหน้าที่กด "ผ่านการตรวจ" เมื่อถึงวันเดินป่า → บันทึกว่าใครกด เวลาใด
    need(db.$actor, 'checkin'); const b = byId(db, p.id);
    if (b.status !== 'paid') fail('กดผ่านการตรวจได้เฉพาะการจองที่ชำระแล้ว/ยืนยันแล้ว');
    if (['noshow', 'paidcancel'].includes(b.trip)) fail('การจองนี้บันทึกว่าลูกค้าไม่มา/ยกเลิกแล้ว');
    if (b.date > today()) fail(`ยังไม่ถึงวันเดินป่า (${fmtDateS(b.date)}) — กดผ่านการตรวจได้ตั้งแต่วันเดินป่า`);
    if (b.checked) fail(`ผ่านการตรวจแล้ว — โดย ${b.checked.byName} เวลา ${hhmm(b.checked.at)} น.`);
    b.checked = { at: nowISO(), by: db.$actor.id, byName: db.$actor.name, role: db.$actor.role };
    log(db, 'checkin', `ผ่านการตรวจ ${b.code} · ${b.name} · ${b.people} คน · เดิน ${fmtDateS(b.date)} ${b.time}${b.promo ? ' (เดินฟรี)' : b.guideId ? ' · ไกด์ ' + gNames(db, b) : ''}${b.date < today() ? ' — บันทึกย้อนหลัง' : ''}`);
    return { msg: `${b.code} ผ่านการตรวจแล้ว` };
  },
  checkUndo(db, p) {
    need(db.$actor, 'checkinUndo'); const b = byId(db, p.id), c = b.checked; if (!c) fail('รายการนี้ยังไม่ได้กดผ่านการตรวจ');
    const why = str(p.reason, 200); if (!why) fail('กรุณาใส่เหตุผลที่ยกเลิก');
    (b.checkLog ||= []).push({ ...c, undoAt: nowISO(), undoBy: db.$actor.name, why }); b.checked = null;
    log(db, 'checkin', `ยกเลิกผ่านการตรวจ ${b.code} (เดิมกดโดย ${c.byName} ${hhmm(c.at)} น.) — ${why}`);
    return { msg: 'ยกเลิกการผ่านการตรวจแล้ว' };
  },
  noshow(db, p) {
    const b = byId(db, p.id); if (!(can(db.$actor, 'tripAdmin') || ownTrip(db, b))) need(db.$actor, 'tripAdmin');
    if (b.checked) fail(`กลุ่มนี้ผ่านการตรวจแล้ว (โดย ${b.checked.byName} ${hhmm(b.checked.at)} น.) — ถ้ากดผิดให้ผู้ดูแลระบบยกเลิกการตรวจก่อน`);
    if (b.status !== 'paid' || b.trip !== 'assigned' || !b.guideId) fail('บันทึกลูกค้าไม่มาได้เฉพาะงานที่ชำระแล้วและยังไม่เริ่มเดินทาง');
    if (b.date > today()) fail('บันทึกลูกค้าไม่มาได้ตั้งแต่วันเดินป่าเป็นต้นไป');
    b.trip = 'noshow'; b.endedAt = nowISO(); b.closeNote = 'แจ้งโดย ' + db.$actor.name; if (!b.urgent) gIds(b).forEach(id => moveToLast(db, id)); // งานเร่งด่วนไม่ใช่คิวปกติ → ไม่ย้ายท้ายคิว (11 ธ.ค.)
    log(db, 'noshow', `ลูกค้าไม่มา ${b.code} — ไกด์ ${gNames(db, b)} ได้ค่าไกด์ตามปกติ · ${b.urgent ? 'งานเร่งด่วน: คงลำดับคิวปกติเดิม' : 'ย้ายไปลำดับสุดท้าย'}`); dayDoneCheck(db, b.date);
    return { msg: b.urgent ? 'บันทึกแล้ว — ส่งค่าไกด์ไปหน้าเบิกจ่าย (งานเร่งด่วน: ไกด์คงลำดับคิวเดิม)' : 'บันทึกแล้ว — ส่งค่าไกด์ไปหน้าเบิกจ่าย และย้ายไกด์ไปต่อท้ายคิว' };
  },
  paidcancel(db, p) {
    need(db.$actor, 'cancel'); const b = byId(db, p.id); if (b.promo) fail('การจองโปรโมชั่นเดินฟรี ใช้ปุ่ม “ยกเลิก”');
    if (b.status !== 'paid' || isLocked({ ...b, manual: false })) fail('รายการนี้ยกเลิกไม่ได้');
    const G = gIds(b).map(id => gObj(db, id)).filter(Boolean); b.trip = 'paidcancel'; b.endedAt = nowISO(); b.closeNote = 'แจ้งโดย ' + db.$actor.name;
    G.forEach(g => { notifyGuide(db, g, b, 'paidcancel'); if (!b.urgent) moveToLast(db, g.id) }); dayDoneCheck(db, b.date);
    log(db, 'paidcancel', `ลูกค้ายกเลิก ${b.code} (ไม่คืนเงิน) — ${G.length ? 'ไกด์ ' + gNames(db, b) + ' ได้ค่าไกด์ตามปกติ · ' + (b.urgent ? 'งานเร่งด่วน: คงลำดับคิวปกติเดิม' : 'ย้ายไปลำดับสุดท้าย') : 'ไม่มีไกด์ได้รับมอบหมาย'}`);
    return { msg: 'บันทึกการยกเลิกแล้ว' };
  },
  reschedOpts(db, p) { // รอบเวลาที่ว่างของวันใหม่ (ไม่นับการจองนี้เอง) — ใช้ในหน้าต่างเปลี่ยนวันเดินป่า
    need(db.$actor, 'cancel'); const b = byId(db, p.id);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(p.date || '')) fail('วันที่ไม่ถูกต้อง');
    const n = Math.floor(+p.people || 0); return { av: availWithout(db, b, p.date, n >= 1 && n <= 50 ? n : b.people), promo: !!promoOn(db, p.date) };
  },
  reschedule(db, p) { // แก้ไขการจอง: วัน/เวลา + จำนวนคน/รถ — รอชำระเงิน หรือ ชำระแล้วที่ยังไม่เริ่มเดินทาง
    need(db.$actor, 'cancel'); const b = byId(db, p.id), s = db.settings; if (b.promo) fail('การจองโปรโมชั่นเดินฟรีเลื่อนวันไม่ได้ — ยกเลิกแล้วให้ลูกค้าจองใหม่');
    if (promoOn(db, p.date)) fail('วันที่เลือกเป็นวันโปรโมชั่นเดินฟรี (ไม่มีไกด์) — เลื่อนการจองปกติมาวันนี้ไม่ได้');
    const pend = b.status === 'pending', was = b.trip, wasU = !!b.urgent;
    /* เลื่อนวันเดินหลังบันทึก "ลูกค้าไม่มา" / "ลูกค้ายกเลิก (ไม่คืนเงิน)" (10 ธ.ค.) → เปิดงานใหม่ในวันใหม่ · ไกด์เดิมพาเดินถ้าว่าง (ใช้คิวกับงานนี้แล้ว) ไม่งั้นจัดตามคิว
       ค่าไกด์/หมู่บ้าน/รถรับส่ง/อุทยานของวันเดิมยกเลิก (ยังไม่จ่าย) → จ่ายเมื่อเดินจริงวันใหม่ */
    const re = b.status === 'paid' && ['noshow', 'paidcancel'].includes(was);
    if (re) {
      if (!(p.reopen === true || p.reopen === '1')) fail('การจองนี้บันทึกว่าลูกค้าไม่มา/ยกเลิกแล้ว — ใช้ปุ่ม “เลื่อนวันเดิน”');
      if (b.payout?.paid || b.payout2?.paid) fail('จ่ายค่าไกด์ของงานนี้ไปแล้ว — ยกเลิกการจ่ายในหน้าเบิกจ่ายไกด์ก่อน แล้วค่อยเลื่อนวัน');
      if (b.vpay?.paid) fail('โอนส่วนกลางหมู่บ้านของงานนี้ไปแล้ว — ยกเลิกการโอนก่อน แล้วค่อยเลื่อนวัน');
      if (b.spay?.paid) fail('จ่ายค่ารถรับส่งของงานนี้ไปแล้ว — ยกเลิกการจ่ายก่อน แล้วค่อยเลื่อนวัน');
      if (b.ppay) fail('นำส่งค่าอุทยานของงานนี้ไปแล้ว — เลื่อนวันไม่ได้');
      if (p.date === b.date && p.time === b.time) fail('กรุณาเลือกวันหรือเวลาเดินใหม่');
    }
    if (!pend && (b.status !== 'paid' || isLocked({ ...b, manual: false, ...(re ? { trip: 'assigned' } : {}) }))) fail('แก้ไขได้เฉพาะการจองที่รอชำระเงิน หรือชำระแล้วและยังไม่เริ่มเดินทาง');
    if (!/^\d{4}-\d{2}-\d{2}$/.test(p.date || '') || !slotList(db).includes(p.time)) fail('กรุณาเลือกวันและเวลา');
    const od = b.date, ot = b.time, moved = p.date !== od || p.time !== ot;
    if (moved && p.date < today()) fail('เลื่อนไปวันที่ผ่านมาแล้วไม่ได้');
    /* จำนวนคน/รถ (ไม่ส่งมา = เท่าเดิม) · กลุ่มละไม่เกิน maxGroup คน ต่อไกด์ (จำนวนไกด์ต้องเท่าเดิม) · รถรวมไม่เกินจำนวนคน */
    const int = (v, d) => v == null || v === '' ? d : +v, op = { ...(b.pax || {}) }, pax = { ...op, ta: int(p.pax?.ta, +op.ta || 0), fa: int(p.pax?.fa, +op.fa || 0) };
    const vehicles = int(p.vehicles, +b.vehicles || 0), motos = int(p.motos, +b.motos || 0), people = paxCount(pax), gn = needG(b) || 1, mg = Math.max(1, +s.maxGroup || 6);
    if ([pax.ta, pax.fa, vehicles, motos].some(v => !Number.isInteger(v) || v < 0)) fail('จำนวนไม่ถูกต้อง');
    if (people < 1) fail('ต้องมีผู้เดินป่าอย่างน้อย 1 คน');
    if (people > mg * gn) fail(`กลุ่มละไม่เกิน ${mg * gn} คน — ถ้ามีมากกว่านี้ให้จองกลุ่มใหม่`);
    if (gn > 1 && people <= mg * (gn - 1)) fail(`การจองนี้ใช้ไกด์ ${gn} คน ต้องมีมากกว่า ${mg * (gn - 1)} คน — ถ้าลดเหลือเท่านี้ให้ยกเลิกแล้วจองใหม่`);
    if (vehicles > 10 || motos > 10) fail('รถแต่ละประเภทไม่เกิน 10 คัน');
    if (vehicles + motos > people) fail(`จำนวนรถยนต์และรถจักรยานยนต์รวมกันต้องไม่เกินจำนวนผู้เดินป่า (${people} คน)`);
    const ent = entryOf(pax, b.entryRates || s.entryRates), veh = vehicles * +(b.vehicleFee ?? s.vehicleFee ?? 30) + motos * +(b.motoFee ?? s.motoFee ?? 20);
    const shu = people * +(b.shuttleFee || 0); // ค่ารถรับส่งตามอัตราที่บันทึกในการจอง (การจองก่อนมีค่ารถรับส่ง = 0)
    const diff = r2(ent - (+b.entryTotal || 0) + veh - (+b.vehicleTotal || 0) + shu - (+b.shuttleTotal || 0)), oT = +b.total || 0, nT = r2(oT + diff);
    const sized = people !== b.people || pax.ta !== (+op.ta || 0) || pax.fa !== (+op.fa || 0) || vehicles !== (+b.vehicles || 0) || motos !== (+b.motos || 0);
    if (!moved && !sized) return { msg: 'ไม่มีการเปลี่ยนแปลง' };
    if (pend && partSum(b) && partSum(b) >= nT) fail(`ลูกค้าโอนมาแล้ว ${baht(partSum(b))} ครบยอดใหม่ ${baht(nT)} — กด "ยืนยันรับเงิน" ก่อน แล้วค่อยแก้ไข`);
    if (!pend && diff > 0 && !(p.collected === true || p.collected === '1')) fail(`ยอดเพิ่มขึ้น ${baht(diff)} — เก็บเงินส่วนต่างจากลูกค้า แล้วติ๊ก "รับเงินส่วนต่างแล้ว" ก่อนบันทึก`);
    const force = p.force === true || p.force === '1', av = availWithout(db, b, p.date, people), sl = av.slots.find(x => x.t === p.time);
    if (moved && av.closed) fail(`วันที่ ${fmtDateS(p.date)} อยู่ในช่วงปิดรับจอง (${av.closed.name})`);
    const full = moved && (!sl || sl.free <= 0), cap = !moved && sl && sl.free <= 0 && /เหลือ|เต็มวัน/.test(sl.reason || ''); // ไม่ย้ายรอบ: ตรวจแค่จำนวนคนสูงสุดต่อวัน
    if (cap && !force) fail(`วันนี้รับคนได้ไม่พอ (${sl.reason}) — ถ้าจะรับเกิน ติ๊ก "เลือกรอบที่เต็มได้"`);
    if (full && !force) fail(av.tooFar ? `เกินระยะจองล่วงหน้า ${s.bookAheadDays} วัน` : av.noGuide ? 'วันนั้นไม่มีไกด์ว่าง' : sl?.reason === 'lead' ? 'รอบนี้เลยเวลาจองแล้ว' : `เวลารอบนี้เต็ม กรุณาเลือกช่วงเวลาอื่น${sl?.reason && !/^(เต็ม|lead)$/.test(sl.reason) ? ` (${sl.reason})` : ''}`);
    const parts = [];
    if (sized) {
      const from = { people: b.people, ta: +op.ta || 0, fa: +op.fa || 0, vehicles: +b.vehicles || 0, motos: +b.motos || 0, total: oT };
      if (!pend && !b.paidAmount) b.paidAmount = oT; // ยอดที่ลูกค้าโอนจริง (ใช้เทียบสลิป) คงเดิม
      Object.assign(b, { pax, people, entryTotal: ent, vehicles, motos, vehicleTotal: veh, ...(b.shuttleFee ? { shuttleTotal: shu, ...(b.shuttleVilFee ? { shuttleVil: people * +b.shuttleVilFee } : {}) } : {}), total: nT });
      const how = pend || !diff ? '' : diff > 0 ? 'collect' : 'fund';
      if (how === 'collect') b.adjX = r2((+b.adjX || 0) + diff); else if (how === 'fund') b.adjK = r2((+b.adjK || 0) - diff);
      (b.adj ||= []).push({ at: nowISO(), by: db.$actor.name, from, to: { people, ta: pax.ta, fa: pax.fa, vehicles, motos, total: nT }, diff, how: how || undefined });
      const vt = (v, m) => [v ? `รถยนต์ ${v}` : '', m ? `จักรยานยนต์ ${m}` : ''].filter(Boolean).join(' ') || 'ไม่มีรถ';
      parts.push(`${from.people !== people ? `จำนวนคน ${from.people} → ${people}` : `คนไทย/ต่างชาติ ${from.ta}/${from.fa} → ${pax.ta}/${pax.fa}`}${from.vehicles !== vehicles || from.motos !== motos ? ` · ${vt(from.vehicles, from.motos)} → ${vt(vehicles, motos)}` : ''} · ยอด ${baht(oT)} → ${baht(nT)}${how === 'collect' ? ` (รับเงินส่วนต่าง ${baht(diff)} แล้ว)` : how === 'fund' ? ` (ส่วนต่าง ${baht(-diff)} ไม่คืน → กองทุนดำเนินงาน)` : ''}`);
      b.$chg = { people: from.people !== people ? [from.people, people] : null, veh: from.vehicles !== vehicles || from.motos !== motos ? [vt(from.vehicles, from.motos), vt(vehicles, motos)] : null, diff, how, oT };
    }
    let ch = [], oldNames = gNames(db, b);
    if (re) { // เปิดงานใหม่: กลับเป็น "มอบหมายแล้ว" · ล็อกไกด์เดิมไว้ (ถ้าวันใหม่ไม่ว่าง ด้านล่างปลดล็อกแล้วจัดตามคิว) · ล้างการตอบรับ/ปฏิเสธงานเร่งด่วนของวันเดิม
      (b.reopen ||= []).push({ at: nowISO(), by: db.$actor.name, was, date: od, time: ot, note: b.closeNote || '' });
      b.trip = 'assigned'; delete b.endedAt; delete b.closeNote; delete b.uack; delete b.declined; if (gIds(b).length && !wasU) b.manual = true; // งานเร่งด่วน → ไม่ล็อกไกด์เดิม (จับคู่คิวใหม่)
      parts.push(`เปิดงานใหม่ (เดิมบันทึก${was === 'noshow' ? 'ลูกค้าไม่มา' : 'ลูกค้ายกเลิก ไม่คืนเงิน'})`);
    }
    if (moved) {
      const oldKey = qKey(b), oldIds = gIds(b); b.date = p.date; b.time = p.time; b.urgent = isUrgentAt(db, b.date, b.time) || undefined; // ย้ายมาเดินภายใน 12 ชม. = งานเร่งด่วน
      if (b.manual && oldIds.some(id => guideBlocked(db, id, b.date, b.time, b.id, b))) b.manual = false;
      /* งานเร่งด่วนที่ลูกค้าเลื่อนวัน (11 ธ.ค.): ไม่เร่งด่วนแล้ว/ย้ายวัน → จับคู่คิวใหม่ (ปกติหรือเร่งด่วนของวันใหม่) · ไกด์เร่งด่วนเดิมไม่ย้ายตามลูกค้า ยังเป็นคนถัดไปของคิวเร่งด่วนเหมือนเดิม */
      if (wasU && (!b.urgent || b.date !== od)) { b.manual = false; delete b.uack; if (b.declined) { b.declined = b.declined.filter(x => !x.urgent); if (!b.declined.length) delete b.declined } if (b.rlock) b.rlock = b.rlock.filter(id => gObj(db, id)?.reserve); parts.push(b.urgent ? 'จับคู่คิวเร่งด่วนของวันใหม่' : 'ไม่เร่งด่วนแล้ว → จับคู่คิวไกด์ปกติ') }
      ch = rerunFrom(db, [oldKey, qKey(b)].sort()[0]); const mine = ch.find(c => c.b === b);
      oldIds.filter(id => hasGuide(b, id) && !(mine && !mine.old.includes(id))).forEach(id => { const g = gObj(db, id); if (g) notifyGuide(db, g, b, 'new') }); // ไกด์เดิม → แจ้งวันใหม่
      (b.resched ||= []).push({ at: nowISO(), by: db.$actor.name, from: `${od} ${ot}`, to: `${b.date} ${b.time}`, force: full || undefined });
      parts.unshift(`${fmtDateS(od)} ${ot} → ${fmtDateS(b.date)} ${b.time}${pend ? ' (รอชำระเงิน)' : ` · ไกด์ ${oldNames || '-'} → ${b.guideId ? gNames(db, b) : 'รอมอบหมาย'}`}${full ? ' · ⚠ ซ้อนรอบที่เต็ม (เจ้าหน้าที่ยืนยัน)' : ''}`);
    }
    const mail = p.notify !== false && p.notify !== '0' && !!b.email;
    if (mail) { b.$old = moved ? `${fmtDate(od)} เวลา ${ot} น.` : null; notifyCustomer(db, b, 'resched'); }
    delete b.$old; delete b.$chg;
    log(db, 'reschedule', `${moved ? 'เลื่อน' : 'แก้ไขการจอง'} ${b.code} ${parts.join(' · ')}${mail ? ' · แจ้งลูกค้าทางอีเมล' : ''}${ch.length > 1 ? ` (จัดคิวใหม่อีก ${ch.length - 1} งาน)` : ''}`);
    return { msg: `${moved ? `เปลี่ยนวันเดินป่าเป็น ${fmtDateS(b.date)} ${b.time} น.` : 'แก้ไขการจอง'}${sized ? `${moved ? ' · ' : ' '}${b.people} คน · ยอด ${baht(b.total)}` : ''} แล้ว${mail ? ' · ส่งอีเมลแจ้งลูกค้าแล้ว' : ''}` };
  },
  tripStart(db, p) {
    const b = byId(db, p.id); if (!(can(db.$actor, 'tripAdmin') || ownTrip(db, b))) need(db.$actor, 'tripAdmin');
    if (b.status !== 'paid' || b.trip !== 'assigned') fail('เริ่มเดินทางได้เฉพาะงานที่ชำระแล้วและได้รับมอบหมาย');
    const photo = str(p.photo, 200); if (photo && !/^\/img\/trips\//.test(photo)) fail('รูปไม่ถูกต้อง');
    if (db.$actor.role === 'guide' && !photo) fail('กรุณาถ่ายรูปกลุ่มก่อนเริ่มเดินทาง');
    if (photo) b.startPhoto = photo;
    b.trip = 'started'; b.startedAt = nowISO(); b.startedBy = db.$actor.name; for (const x of Object.values(b.uack || {})) if (x.st === 'wait') { x.st = 'ok'; x.endAt = nowISO(); x.auto = true } log(db, 'trip_start', `เริ่มเดินทาง ${b.code} (ไกด์ ${gNames(db, b)})`);
    return { msg: 'บันทึกเวลาเริ่มเดินทางแล้ว' };
  },
  tripEnd(db, p) {
    const b = byId(db, p.id); if (!(can(db.$actor, 'tripAdmin') || ownTrip(db, b))) need(db.$actor, 'tripAdmin');
    if (b.trip !== 'started') fail('ต้องเริ่มการเดินทางก่อน');
    const photo = str(p.photo, 200); if (photo && !/^\/img\/trips\//.test(photo)) fail('รูปไม่ถูกต้อง');
    if (db.$actor.role === 'guide' && !photo) fail('กรุณาถ่ายรูปกลุ่มก่อนสิ้นสุดการเดินทาง');
    if (photo) b.endPhoto = photo;
    b.trip = 'completed'; b.endedAt = nowISO(); log(db, 'trip_end', `สิ้นสุดเดินทาง ${b.code} (ไกด์ ${gNames(db, b)})`); dayDoneCheck(db, b.date);
    return { msg: 'สิ้นสุดการเดินทางแล้ว' };
  },
  payGuide(db, p) { // slot 1 = ไกด์หลัก (split.guide) · slot 2 = ไกด์คนที่ 2 (split.guide2)
    need(db.$actor, 'payoutGuide'); const b = byId(db, p.id), two = +p.slot === 2, g = gObj(db, two ? b.guide2Id : b.guideId) || fail('ไม่พบไกด์'), pk = two ? 'payout2' : 'payout', amt = two ? +b.split.guide2 || 0 : b.split.guide;
    if (b.status !== 'paid' || !isDone(b)) fail('จ่ายได้เมื่อจบงานแล้วเท่านั้น'); if (b[pk]?.paid) fail('รายการนี้จ่ายแล้ว');
    if (!g.accountNo) fail('ไกด์ยังไม่มีเลขบัญชี — ให้ผู้จัดการไกด์เพิ่มก่อน');
    const ref = str(p.ref, 80); b[pk] = { paid: true, paidAt: nowISO(), paidBy: db.$actor.id, paidByName: db.$actor.name, ref };
    log(db, 'payout_confirm', `ยืนยันจ่ายค่าไกด์ ${g.firstName} ${g.lastName} ${baht(amt)} (${b.code}${two ? ' · ไกด์คนที่ 2' : ''}) บัญชี ${g.accountNo}${ref ? ' อ้างอิง ' + ref : ''}`);
    return { msg: 'บันทึกการจ่ายเงินแล้ว' };
  },
  /* ----- บัญชีหมู่บ้าน (รับส่วนกลางหมู่บ้าน) ----- */
  villageAcctSave(db, p) {
    need(db.$actor, 'payments');
    const v = { bankName: str(p.bankName, 80), accountName: str(p.accountName, 120), accountNo: str(p.accountNo, 40) };
    if (v.accountNo && !/^[0-9][0-9\- ]{5,29}$/.test(v.accountNo)) fail('เลขที่บัญชีต้องเป็นตัวเลข (ใส่ - หรือเว้นวรรคได้)');
    if (v.accountNo && (!v.accountName || !v.bankName)) fail('กรุณากรอกชื่อธนาคารและชื่อบัญชีให้ครบ');
    db.settings.villageAcct = v; log(db, 'settings', `แก้ไขบัญชีหมู่บ้าน: ${[v.bankName, v.accountName, v.accountNo].filter(Boolean).join(' ') || '(ล้างข้อมูล)'}`);
    return { msg: 'บันทึกบัญชีหมู่บ้านแล้ว' };
  },
  payVillage(db, p) {
    need(db.$actor, 'payout'); const v = db.settings.villageAcct || {};
    if (!v.accountNo) fail('ยังไม่ได้ตั้งค่าบัญชีหมู่บ้าน — ไปที่ บัญชี → บัญชีหมู่บ้าน');
    const want = Array.isArray(p.ids) ? new Set(p.ids) : null;
    const L = db.bookings.filter(b => vilDue(b) > 0 && !b.vpay?.paid && (!want || want.has(b.id))); // งานที่จบแล้ว + ส่วนที่ไม่คืนจากการคืนเงิน (เลือกเข้าหมู่บ้าน)
    if (!L.length) fail('ไม่มียอดค้างโอนให้หมู่บ้าน');
    const ref = str(p.ref, 80), tot = r2(L.reduce((a, b) => a + vilDue(b), 0)), vp = { paid: true, paidAt: nowISO(), paidBy: db.$actor.id, paidByName: db.$actor.name, ref, batch: uid() };
    L.forEach(b => { b.vpay = { ...vp } });
    const codes = L.map(b => b.code); log(db, 'payout_village', `ยืนยันโอนส่วนกลางหมู่บ้าน ${baht(tot)} (${L.length} กลุ่ม: ${codes.slice(0, 30).join(', ')}${codes.length > 30 ? ' …' : ''}) บัญชี ${v.bankName} ${v.accountNo}${ref ? ' อ้างอิง ' + ref : ''}`);
    return { msg: `บันทึกการโอนให้หมู่บ้าน ${baht(tot)} แล้ว` };
  },
  payVillageUndo(db, p) {
    need(db.$actor, 'payoutUndo'); const L = db.bookings.filter(b => b.vpay?.paid && b.vpay.batch === p.batch); if (!L.length) fail('ไม่พบรายการ');
    log(db, 'payout_undo', `ยกเลิกยืนยันโอนส่วนกลางหมู่บ้าน ${baht(L.reduce((a, b) => a + vilDue(b), 0))} (${L.length} กลุ่ม · เดิมยืนยันโดย ${L[0].vpay.paidByName})`);
    L.forEach(b => { delete b.vpay }); return { msg: 'ยกเลิกการยืนยันแล้ว' };
  },
  /* ----- บัญชีอุทยาน (ปลายทางนำส่งเงินอุทยาน · 18 ธ.ค.) ----- */
  parkAcctSave(db, p) {
    need(db.$actor, 'payments');
    const v = { bankName: str(p.bankName, 80), accountName: str(p.accountName, 120), accountNo: str(p.accountNo, 40) };
    if (v.accountNo && !/^[0-9][0-9\- ]{5,29}$/.test(v.accountNo)) fail('เลขที่บัญชีต้องเป็นตัวเลข (ใส่ - หรือเว้นวรรคได้)');
    if (v.accountNo && (!v.accountName || !v.bankName)) fail('กรุณากรอกชื่อธนาคารและชื่อบัญชีให้ครบ');
    db.settings.parkAcct = v; log(db, 'settings', `แก้ไขบัญชีอุทยาน: ${[v.bankName, v.accountName, v.accountNo].filter(Boolean).join(' ') || '(ล้างข้อมูล)'}`);
    return { msg: 'บันทึกบัญชีอุทยานแล้ว' };
  },
  /* ----- ค่ารถรับส่ง: บัญชีผู้รับเงิน + ยืนยันจ่ายเป็นรอบ (เหมือนโอนส่วนกลางหมู่บ้าน) ----- */
  shuttleAcctSave(db, p) {
    need(db.$actor, 'payments');
    const v = { bankName: str(p.bankName, 80), accountName: str(p.accountName, 120), accountNo: str(p.accountNo, 40) };
    if (v.accountNo && !/^[0-9][0-9\- ]{5,29}$/.test(v.accountNo)) fail('เลขที่บัญชีต้องเป็นตัวเลข (ใส่ - หรือเว้นวรรคได้)');
    if (v.accountNo && (!v.accountName || !v.bankName)) fail('กรุณากรอกชื่อธนาคารและชื่อบัญชีให้ครบ');
    db.settings.shuttleAcct = v; log(db, 'settings', `แก้ไขบัญชีผู้รับค่ารถรับส่ง: ${[v.bankName, v.accountName, v.accountNo].filter(Boolean).join(' ') || '(ล้างข้อมูล)'}`);
    return { msg: 'บันทึกบัญชีผู้รับค่ารถรับส่งแล้ว' };
  },
  payShuttle(db, p) {
    need(db.$actor, 'payout'); const v = db.settings.shuttleAcct || {};
    const want = Array.isArray(p.ids) ? new Set(p.ids) : null;
    const L = db.bookings.filter(b => shutDue(b) > 0 && !b.spay?.paid && (!want || want.has(b.id)));
    if (!L.length) fail('ไม่มียอดค้างจ่ายค่ารถรับส่ง');
    const ref = str(p.ref, 80), tot = r2(L.reduce((a, b) => a + shutDue(b), 0)), sp = { paid: true, paidAt: nowISO(), paidBy: db.$actor.id, paidByName: db.$actor.name, ref, batch: uid() };
    if (p.total != null && r2(p.total) !== tot) fail(`ยอดเปลี่ยนไประหว่างทำรายการ (ล่าสุด ${baht(tot)}) — กรุณาตรวจอีกครั้ง`);
    L.forEach(b => { b.spay = { ...sp } });
    const codes = L.map(b => b.code); log(db, 'payout_shuttle', `ยืนยันจ่ายค่ารถรับส่ง ${baht(tot)} (${L.length} กลุ่ม · ${L.reduce((a, b) => a + (+b.people || 0), 0)} คน: ${codes.slice(0, 30).join(', ')}${codes.length > 30 ? ' …' : ''})${v.accountNo ? ` บัญชี ${v.bankName} ${v.accountNo}` : ''}${ref ? ' อ้างอิง ' + ref : ''}`);
    return { msg: `บันทึกการจ่ายค่ารถรับส่ง ${baht(tot)} แล้ว` };
  },
  payShuttleUndo(db, p) {
    need(db.$actor, 'payoutUndo'); const L = db.bookings.filter(b => b.spay?.paid && b.spay.batch === p.batch); if (!L.length) fail('ไม่พบรายการ');
    log(db, 'payout_undo', `ยกเลิกยืนยันจ่ายค่ารถรับส่ง ${baht(L.reduce((a, b) => a + shutDue(b), 0))} (${L.length} กลุ่ม · เดิมยืนยันโดย ${L[0].spay.paidByName})`);
    L.forEach(b => { delete b.spay }); return { msg: 'ยกเลิกการยืนยันแล้ว' };
  },
  payUndo(db, p) {
    need(db.$actor, 'payoutUndo'); const b = byId(db, p.id), pk = +p.slot === 2 ? 'payout2' : 'payout'; if (!b[pk]?.paid) fail('รายการนี้ยังไม่ได้จ่าย');
    log(db, 'payout_undo', `ยกเลิกยืนยันจ่าย ${b.code}${pk === 'payout2' ? ' (ไกด์คนที่ 2)' : ''} (เดิมยืนยันโดย ${b[pk].paidByName})`); b[pk] = { paid: false }; return { msg: 'ยกเลิกการยืนยันแล้ว' };
  },
  lineLinkSave(db, p) {
    need(db.$actor, 'markUnavail'); const s = db.settings;
    s.lineLinkBy = ['phone', 'name', 'both'].includes(p.lineLinkBy) ? p.lineLinkBy : 'both';
    s.lineOa = str(p.lineOa, 200);
    log(db, 'settings', `ตั้งค่าการผูก LINE ของไกด์: ${{ phone: 'เบอร์โทร', name: 'ชื่อ-นามสกุล', both: 'เบอร์โทร หรือ ชื่อ-นามสกุล' }[s.lineLinkBy]}`);
    return { msg: 'บันทึกการตั้งค่าผูก LINE แล้ว' };
  },
  lineUnlink(db, p) {
    need(db.$actor, 'markUnavail'); const g = gObj(db, p.id) || fail('ไม่พบไกด์'); g.lineUserId = '';
    log(db, 'guide', `ยกเลิกการผูก LINE ของไกด์ ${g.firstName} ${g.lastName}`); return { msg: 'ยกเลิกการผูก LINE แล้ว' };
  },
  reassign(db, p) {
    need(db.$actor, 'assign'); const b = byId(db, p.id), two = +p.slot === 2, key = two ? 'guide2Id' : 'guideId', gid = p.guideId || '', old = gObj(db, b[key]);
    if (b.status !== 'paid' || b.qn == null) fail('มอบหมายได้หลังชำระเงินแล้ว'); if (b.trip === 'started' || isDone(b)) fail('งานนี้เริ่มหรือจบแล้ว');
    if (two && needG(b) < 2) fail('งานนี้ใช้ไกด์ 1 คน');
    if (!gid) { b.manual = false; log(db, 'assign', `${b.code} กลับไปใช้คิวอัตโนมัติ`); rerunFrom(db, qKey(b)); return { msg: 'กลับไปใช้คิวอัตโนมัติแล้ว' } }
    const ng = gObj(db, gid) || fail('ไม่พบไกด์');
    if (gid === (two ? b.guideId : b.guide2Id)) fail('ไกด์คนนี้อยู่ในกลุ่มนี้แล้ว — เลือกคนอื่น');
    if (guideBlocked(db, gid, b.date, b.time, b.id)) fail(unavailOn(db, gid, b.date) ? 'ไกด์คนนี้แจ้งไม่ว่างในวันดังกล่าว' : 'ไกด์คนนี้ติดงานหรือรับงานครบแล้วในวันนั้น');
    if (old && old.id !== gid) notifyGuide(db, old, b, 'cancel');
    b[key] = gid; b.trip = 'assigned'; b.manual = true; notifyGuide(db, ng, b, 'new');
    log(db, 'assign', `กำหนดไกด์เอง ${b.code}${two ? ' (ไกด์คนที่ 2)' : ''} → ${gName(db, gid)} (เดิม ${old ? old.firstName : '-'})`);
    return { msg: 'มอบหมายและแจ้งเตือนไกด์แล้ว' };
  },
  autoAll(db) {
    need(db.$actor, 'assign');
    const un = db.bookings.filter(b => b.status === 'paid' && b.qn != null && ['unassigned', 'assigned'].includes(b.trip) && missingG(b) > 0 && b.date >= today());
    const n = un.length ? rerunFrom(db, un.map(qKey).sort()[0]).length : 0; return { msg: `จัดคิวใหม่ ${n} งาน` };
  },
  urgentAck(db, p) { // ไกด์กด "รับงาน" งานเร่งด่วน
    const b = byId(db, p.id), gid = db.$actor.guideId, x = b.uack?.[gid];
    if (!gid || !hasGuide(b, gid) || !x) fail('งานนี้ไม่ได้อยู่กับคุณแล้ว');
    if (x.st === 'ok') return { msg: 'รับงานแล้ว' }; if (x.st !== 'wait') fail('หมดเวลาตอบรับ — งานถูกส่งให้ไกด์คนถัดไปแล้ว');
    Object.assign(x, { st: 'ok', endAt: nowISO() }); const g = gObj(db, gid);
    log(db, 'assign', `✅ ${g.firstName} ${g.lastName} รับงานเร่งด่วน ${b.code} (${fmtDateS(b.date)} ${b.time} น.)`);
    notifyManagers(db, '✅ ไกด์รับงานเร่งด่วนแล้ว', `${g.firstName} ${g.lastName} · ${b.code} · ${fmtDateS(b.date)} ${b.time} น. · ${b.people} คน`, b.id);
    return { msg: 'รับงานแล้ว — ไปพบลูกค้าที่จุดนัดพบด่วนที่สุด' };
  },
  urgentDecline(db, p) { // ไกด์กด "ไม่รับงาน" → ไกด์คิวถัดไป · ย้ายไปท้ายคิวเร่งด่วนวันนั้น
    const b = byId(db, p.id), gid = db.$actor.guideId, x = b.uack?.[gid];
    if (!gid || !hasGuide(b, gid) || !x) fail('งานนี้ไม่ได้อยู่กับคุณแล้ว'); if (x.st !== 'wait') fail(x.st === 'ok' ? 'คุณกดรับงานนี้แล้ว — ถ้าไปไม่ได้ให้ติดต่อผู้จัดการไกด์' : 'หมดเวลาตอบรับแล้ว');
    urgentRelease(db, b, gid, 'no'); return { msg: 'ไม่รับงาน — ส่งงานให้ไกด์คนถัดไปแล้ว' };
  },
  decline(db, p) {
    const b = byId(db, p.id); if (!ownTrip(db, b)) fail('ไม่ใช่งานของคุณ');
    const reason = str(p.reason, 300); if (!reason) fail('กรุณาระบุเหตุผล'); if (b.trip !== 'assigned') fail('งานนี้เริ่มเดินทางแล้ว แจ้งไม่ว่างไม่ได้');
    const me = db.$actor.guideId, res = p.wholeDay ? markGuideUnavailable(db, me, b.date, reason) : markGuideUnavailable(db, me, b.date, reason, b.id);
    return { msg: `แจ้งไม่ว่างแล้ว — จัดไกด์ใหม่ ${res.length} งาน` };
  },
  unavail(db, p) {
    need(db.$actor, 'markUnavail'); const reason = str(p.reason, 300); if (!reason) fail('กรุณาระบุเหตุผล');
    if (!/^\d{4}-\d{2}-\d{2}$/.test(p.date || '')) fail('กรุณาเลือกวันที่'); if (unavailOn(db, p.guideId, p.date)) fail('ไกด์คนนี้ถูกแจ้งไม่ว่างวันนั้นแล้ว');
    const res = markGuideUnavailable(db, p.guideId, p.date, reason);
    return { msg: `ย้ายคิวไปลำดับสุดท้าย และจัดไกด์ใหม่ ${res.length} งาน${res.some(c => c.short) ? ' (บางงานยังไม่มีไกด์ว่าง)' : ''}` };
  },
  unavailDel(db, p) {
    need(db.$actor, 'markUnavail'); const u = db.unavail.find(x => x.id === p.id) || fail('ไม่พบรายการ');
    db.unavail = db.unavail.filter(x => x !== u); log(db, 'unavail', `ลบวันไม่ว่าง ${gName(db, u.guideId)} ${fmtDate(u.date)}`); return { msg: 'ลบแล้ว' };
  },
  async guideSave(db, p, ctx) {
    need(db.$actor, 'editGuides');
    if (!str(p.firstName) || !str(p.lastName) || !str(p.phone)) fail('กรุณากรอกชื่อ นามสกุล และเบอร์โทรศัพท์');
    let g = p.id && gObj(db, p.id); const isNew = !g;
    const acc = g && db.users.find(u => u.guideId === g.id && u.role === 'guide'), uname = str(p.acctUser, 40) || str(p.phone).replace(/\D/g, ''), pw = String(p.acctPass || '').trim();
    if (!acc && p.createAcct) { if (pw.length < 8) fail('รหัสผ่านบัญชีไกด์ต้องมีอย่างน้อย 8 ตัว'); if (db.users.some(u => u.username === uname)) fail(`ชื่อผู้ใช้ "${uname}" มีคนใช้แล้ว`) }
    if (acc && pw && pw.length < 8) fail('รหัสผ่านต้องมีอย่างน้อย 8 ตัว');
    if (isNew) { g = { id: 'g' + uid(), lineUserId: '' }; db.guides.push(g) }
    const wasRes = !!g.reserve, res = 'reserve' in p ? !!p.reserve : wasRes;
    Object.assign(g, { firstName: str(p.firstName, 60), lastName: str(p.lastName, 60), bankName: str(p.bankName, 60), accountNo: str(p.accountNo, 40), email: str(p.email, 120), phone: str(p.phone, 20), line: str(p.line, 60), active: !!p.active, reserve: res });
    if (res) g.rOrder = +p.rOrder || (wasRes ? g.rOrder : 0) || 999; else g.priority = +p.priority || (wasRes || isNew ? 999 : g.priority);
    if ('lineUserId' in p && can(db.$actor, 'markUnavail')) g.lineUserId = str(p.lineUserId, 64);
    normalizePriorities(db, g.id); log(db, 'guide', `${isNew ? 'เพิ่ม' : 'แก้ไข'}${res ? 'ไกด์สำรอง' : 'ไกด์'} ${g.firstName} ${g.lastName} (ลำดับ ${res ? 'S' + g.rOrder : g.priority})${!isNew && wasRes !== res ? ` · เปลี่ยนเป็น${res ? 'ไกด์สำรอง' : 'ไกด์หลัก'}` : ''}`);
    if (!isNew && wasRes !== res) reruns(db, db.bookings.filter(b => hasGuide(b, g.id) && b.date >= today() && !(b.rlock || []).includes(g.id)));
    let msg = 'บันทึกแล้ว';
    if (!acc && p.createAcct) { db.users.push({ id: 'u' + uid(), username: uname, pw: await ctx.hash(pw), name: g.firstName + ' ' + g.lastName, role: 'guide', guideId: g.id, active: true }); log(db, 'user', `สร้างบัญชีไกด์ ${uname} ให้ ${g.firstName} ${g.lastName}`); msg = `บันทึกแล้ว · ไกด์เข้าระบบด้วย ${uname}` }
    if (acc && pw) { acc.pw = await ctx.hash(pw); log(db, 'user', `ตั้งรหัสผ่านใหม่ให้บัญชีไกด์ ${acc.username}`) }
    return { msg };
  },
  guideToggle(db, p) { need(db.$actor, 'editGuides'); const g = gObj(db, p.id) || fail('ไม่พบไกด์'); g.active = !g.active; normalizePriorities(db, null); log(db, 'guide', `${g.active ? 'เปิด' : 'ปิด'}ใช้งานไกด์ ${g.firstName}`); return {} },
  guideSetPos(db, p) { // ย้ายไกด์ไปลำดับที่ N (11 ธ.ค.)
    need(db.$actor, 'editGuides'); const me = gObj(db, p.id) || fail('ไม่พบไกด์'), k = me.reserve ? 'rOrder' : 'priority';
    const L = db.guides.filter(g => !!g.reserve === !!me.reserve && g.active).sort((a, b) => (a[k] || 0) - (b[k] || 0)), n = Math.round(+p.pos);
    if (!me.active) fail('ไกด์คนนี้ปิดใช้งานอยู่'); if (!(n >= 1 && n <= L.length)) fail(`ลำดับต้องอยู่ระหว่าง 1–${L.length}`);
    const from = L.indexOf(me) + 1; if (from === n) return { msg: 'อยู่ลำดับนี้แล้ว' };
    const M = L.filter(g => g !== me); M.splice(n - 1, 0, me); M.forEach((g, i) => g[k] = i + 1); normalizePriorities(db, null);
    log(db, 'guide', `ย้ายลำดับ${me.reserve ? 'ไกด์สำรอง' : 'คิว'} ${me.firstName} ${me.lastName} #${from} → #${n}${p.note ? ' — ' + str(p.note, 120) : ''}`);
    return { msg: `ย้าย ${me.firstName} ไปลำดับที่ ${n} แล้ว` };
  },
  guideMove(db, p) {
    need(db.$actor, 'editGuides'); const me = gObj(db, p.id) || fail('ไม่พบไกด์'), k = me.reserve ? 'rOrder' : 'priority';
    const L = db.guides.filter(g => !!g.reserve === !!me.reserve).sort((a, b) => (a[k] || 0) - (b[k] || 0)), i = L.indexOf(me), j = i + (+p.d);
    if (i < 0 || j < 0 || j >= L.length) return {}; [L[i][k], L[j][k]] = [L[j][k], L[i][k]]; normalizePriorities(db, null);
    log(db, 'guide', `ปรับลำดับ${me.reserve ? 'ไกด์สำรอง' : ''} ${L[i].firstName} ↔ ${L[j].firstName}`); return {};
  },
  guideType(db, p) { // ย้ายเป็นไกด์หลัก ↔ ไกด์สำรอง (ต่อท้ายลำดับ)
    need(db.$actor, 'editGuides'); const g = gObj(db, p.id) || fail('ไม่พบไกด์'), res = !!p.reserve; if (!!g.reserve === res) return {};
    g.reserve = res; if (res) g.rOrder = 999; else { g.priority = 999; g.pre = [] } normalizePriorities(db, null);
    log(db, 'guide', `${g.firstName} ${g.lastName} → ${res ? 'ไกด์สำรอง (S' + g.rOrder + ')' : 'ไกด์หลัก (ลำดับ ' + g.priority + ')'}`);
    reruns(db, db.bookings.filter(b => hasGuide(b, g.id) && b.date >= today() && !(b.rlock || []).includes(g.id)));
    return { msg: res ? `ย้ายเป็นไกด์สำรอง S${g.rOrder} แล้ว` : `ย้ายเป็นไกด์หลักลำดับ ${g.priority} แล้ว` };
  },
  /* ----- ไกด์สำรอง ----- */
  reserveSettings(db, p) {
    need(db.$actor, 'markUnavail'); const n = (v, lo, hi, d) => { const x = Math.round(+v); return Number.isFinite(x) ? Math.min(hi, Math.max(lo, x)) : d };
    db.settings.reserve = { mode: p.mode === 'manual' ? 'manual' : 'auto', waitMin: n(p.waitMin, 5, 1440, 180), nearHours: n(p.nearHours, 0, 72, 12), nearWaitMin: n(p.nearWaitMin, 5, 600, 30), rotate: !!p.rotate, countPre: !!p.countPre, notifyEmpty: !!p.notifyEmpty };
    const r = db.settings.reserve; log(db, 'settings', `ตั้งค่าไกด์สำรอง: ${r.mode === 'auto' ? 'อัตโนมัติ' : 'แอดมินกดเอง'} · รอตอบ ${r.waitMin} นาที (ใกล้เวลา ${r.nearWaitMin} นาที เมื่อเหลือ <${r.nearHours} ชม.) · หมุนลำดับ ${r.rotate ? 'เปิด' : 'ปิด'} · นับที่ว่างวันเปิดล่วงหน้า ${r.countPre ? 'เปิด' : 'ปิด'}`);
    return { msg: 'บันทึกการตั้งค่าไกด์สำรองแล้ว' };
  },
  reserveAsk(db, p) { // ส่งคำขอถึงสำรองคนถัดไป (หรือคนที่เลือก)
    need(db.$actor, 'assign'); const b = byId(db, p.id); if (!needsReserve(b)) fail('งานนี้ไม่ได้ขาดไกด์แล้ว');
    if (pendReq(b).length >= missingG(b)) fail('กำลังรอคำตอบจากไกด์สำรองอยู่ — กด "ข้ามไปคนถัดไป" ก่อน');
    let g;
    if (p.guideId) { g = gObj(db, p.guideId) || fail('ไม่พบไกด์'); if (!g.reserve || !g.active) fail('ไกด์คนนี้ไม่ใช่ไกด์สำรอง'); if (hasGuide(b, g.id) || guideBlocked(db, g.id, b.date, b.time, b.id, b) || reqBusy(db, g.id, b)) fail('ไกด์สำรองคนนี้ไม่ว่างในรอบนั้น') }
    else g = nextReserve(db, b) || fail('ไม่มีไกด์สำรองที่ว่างและยังไม่เคยถามสำหรับงานนี้');
    askReserve(db, b, g); return { msg: `ส่งคำขอถึง ${g.firstName} แล้ว` };
  },
  reserveSkip(db, p) {
    need(db.$actor, 'assign'); const b = byId(db, p.id), L = pendReq(b); if (!L.length) fail('ไม่มีคำขอที่รอตอบ');
    L.forEach(r => { r.st = 'skipped'; r.endAt = nowISO(); r.by = db.$actor.name });
    log(db, 'reserve', `ข้ามไกด์สำรอง ${L.map(r => gName(db, r.gid)).join(', ')} — ${b.code}`);
    return { msg: RS(db).mode === 'auto' ? 'ข้ามแล้ว — ส่งคำขอถึงคนถัดไป' : 'ข้ามแล้ว' };
  },
  reservePre(db, p) { // เปิดใช้สำรองล่วงหน้า (รายวัน) — นับเป็นไกด์ของวันนั้นต่อจากไกด์หลัก
    need(db.$actor, 'editGuides'); const g = gObj(db, p.id) || fail('ไม่พบไกด์'); if (!g.reserve) fail('ไกด์คนนี้ไม่ใช่ไกด์สำรอง');
    const D = /^\d{4}-\d{2}-\d{2}$/; if (!D.test(p.from || '') || !D.test(p.to || p.from)) fail('กรุณาเลือกวันที่'); const to = p.to || p.from;
    if (to < p.from) fail('วันที่สิ้นสุดต้องไม่ก่อนวันเริ่ม'); const days = []; for (let d = p.from; d <= to && days.length < 62; d = addDays(d, 1)) if (d >= today()) days.push(d);
    if (!days.length) fail('เลือกได้เฉพาะวันนี้เป็นต้นไป');
    g.pre = [...new Set([...(g.pre || []).filter(d => d >= today()), ...days])].sort();
    const txt = days.length > 1 ? `${fmtDateS(days[0])} – ${fmtDateS(days[days.length - 1])}` : fmtDate(days[0]);
    const msg = `[ผาแง่ม] 📅 คุณถูกเปิดใช้เป็นไกด์สำรองล่วงหน้า
วันที่ ${txt}
วันดังกล่าวคุณจะได้รับงานต่อจากไกด์หลัก ถ้าไม่สะดวกวันไหน กด "แจ้งไม่ว่าง" ในแอปได้

${SITE_URL}/#admin-today`;
    const base = { at: nowISO(), guideId: g.id, bookingId: '', kind: 'reserve', message: msg, status: 'pending' };
    db.$notify.push({ ...base, id: uid(), channel: 'line', to: g.lineUserId || '', toLabel: g.line || '' });
    if (g.email) db.$notify.push({ ...base, id: uid(), channel: 'email', to: g.email, toLabel: g.email, subject: `[ผาแง่ม] เปิดใช้ไกด์สำรองล่วงหน้า ${txt}` });
    db.$notify.push({ ...base, id: uid(), channel: 'push', to: 'guide:' + g.id, toLabel: 'แอป', title: '📅 เปิดใช้ไกด์สำรองล่วงหน้า', body: txt, url: '/#admin-today' });
    log(db, 'reserve', `เปิดใช้ไกด์สำรองล่วงหน้า ${g.firstName} ${g.lastName}: ${txt}`);
    reruns(db, db.bookings.filter(b => days.includes(b.date) && missingG(b) > 0));
    return { msg: `เปิดใช้ ${g.firstName} ล่วงหน้า ${days.length} วันแล้ว` };
  },
  reservePreDel(db, p) {
    need(db.$actor, 'editGuides'); const g = gObj(db, p.id) || fail('ไม่พบไกด์'); g.pre = (g.pre || []).filter(d => d !== p.date);
    log(db, 'reserve', `ยกเลิกเปิดใช้ล่วงหน้า ${g.firstName} ${g.lastName} วันที่ ${fmtDate(p.date)}`);
    reruns(db, db.bookings.filter(b => b.date === p.date && hasGuide(b, g.id) && !(b.rlock || []).includes(g.id)));
    return { msg: 'ยกเลิกแล้ว' };
  },
  reserveAccept(db, p) { // ไกด์สำรองกดรับงาน
    const me = db.$actor.guideId; if (db.$actor.role !== 'guide' || !me) fail('สำหรับไกด์เท่านั้น');
    const b = byId(db, p.id), r = pendReq(b).find(x => x.gid === me) || fail('คำขอนี้หมดเวลาหรือถูกยกเลิกแล้ว'), g = gObj(db, me);
    if (!needsReserve(b)) { r.st = 'cancelled'; r.endAt = nowISO(); return { msg: 'งานนี้ได้ไกด์ครบแล้ว ขอบคุณครับ' } }
    if (guideBlocked(db, me, b.date, b.time, b.id, b)) fail('คุณติดงานอื่นในช่วงเวลานี้');
    if (!b.guideId) b.guideId = me; else b.guide2Id = me;
    b.rlock = [...new Set([...(b.rlock || []), me])]; r.st = 'accepted'; r.endAt = nowISO(); b.trip = 'assigned'; b.rempty = false;
    if (RS(db).rotate) moveToLast(db, me);
    notifyGuide(db, g, b, 'new');
    notifyManagers(db, '✅ ไกด์สำรองรับงานแล้ว', `${g.firstName} ${g.lastName} · ${b.code} · ${fmtDateS(b.date)} ${b.time} น.${missingG(b) ? ` · ยังขาดอีก ${missingG(b)} คน` : ''}`, b.id);
    log(db, 'reserve', `ไกด์สำรอง ${g.firstName} ${g.lastName} รับงาน ${b.code} (${fmtDateS(b.date)} ${b.time} น.)${RS(db).rotate ? ` · ย้ายไปลำดับ S${g.rOrder}` : ''}`);
    return { msg: 'รับงานแล้ว — งานนี้เป็นของคุณ' };
  },
  myUnavail(db, p) { // ไกด์แจ้งวันที่ไม่สะดวกเอง (ใช้กับไกด์สำรองที่ยังไม่มีงาน)
    const me = db.$actor.guideId; if (db.$actor.role !== 'guide' || !me) fail('สำหรับไกด์เท่านั้น');
    const reason = str(p.reason, 300); if (!reason) fail('กรุณาระบุเหตุผล');
    if (!/^\d{4}-\d{2}-\d{2}$/.test(p.date || '') || p.date < today()) fail('กรุณาเลือกวันที่ตั้งแต่วันนี้');
    if (unavailOn(db, me, p.date)) fail('คุณแจ้งไม่สะดวกวันนั้นไว้แล้ว');
    const res = markGuideUnavailable(db, me, p.date, reason);
    return { msg: `แจ้งไม่สะดวก ${fmtDate(p.date)} แล้ว${res.length ? ` — จัดไกด์ใหม่ ${res.length} งาน` : ''}` };
  },
  reserveDecline(db, p) {
    const me = db.$actor.guideId; if (db.$actor.role !== 'guide' || !me) fail('สำหรับไกด์เท่านั้น');
    const b = byId(db, p.id), r = pendReq(b).find(x => x.gid === me) || fail('คำขอนี้หมดเวลาหรือถูกยกเลิกแล้ว'), g = gObj(db, me);
    r.st = 'declined'; r.reason = str(p.reason, 300); r.endAt = nowISO();
    notifyManagers(db, '🙅 ไกด์สำรองไม่สะดวก', `${g.firstName} ${g.lastName} · ${b.code} · ${fmtDateS(b.date)} ${b.time} น.${r.reason ? ' — ' + r.reason : ''}`, b.id);
    log(db, 'reserve', `ไกด์สำรอง ${g.firstName} ${g.lastName} ไม่สะดวก ${b.code}${r.reason ? ' — ' + r.reason : ''}`);
    return { msg: 'แจ้งไม่สะดวกแล้ว — ระบบส่งต่อให้ไกด์สำรองคนถัดไป' };
  },
  notifyJobs(db, p) {
    need(db.$actor, 'assign'); const ids = new Set(Array.isArray(p.ids) ? p.ids : []);
    const L = db.bookings.filter(b => ids.has(b.id) && b.status === 'paid' && b.guideId && b.date >= today() && !isDone(b));
    if (!L.length) fail('ไม่มีงานที่แจ้งได้');
    const noCh = new Set();
    L.forEach(b => gIds(b).forEach(id => { const g = gObj(db, id); if (!g) return; notifyGuide(db, g, b, 'job'); if (!g.lineUserId && !g.email) noCh.add(g.firstName) }));
    log(db, 'notify', `แจ้งงานไกด์ ${L.length} งาน: ${L.map(b => `${b.code}→${gNames(db, b)}`).join(', ')}`);
    return { msg: `ส่งแจ้งเตือน ${L.length} งานแล้ว${noCh.size ? ` · ⚠ ${[...noCh].join(', ')} ยังไม่ผูก LINE และไม่มีอีเมล` : ''}` };
  },
  guideMessage(db, p) {
    need(db.$actor, 'editGuides'); const text = String(p.text || '').trim().slice(0, 1000); if (!text) fail('กรุณาพิมพ์ข้อความ');
    const ids = p.all ? null : new Set(Array.isArray(p.ids) ? p.ids : []);
    const G = db.guides.filter(g => g.active !== false && (!ids || ids.has(g.id))); if (!G.length) fail('กรุณาเลือกไกด์อย่างน้อย 1 คน');
    const from = db.$actor.name, head = `📢 ข้อความจาก ${from}`;
    G.forEach(g => {
      const base = { at: nowISO(), guideId: g.id, bookingId: '', kind: 'msg', fromName: from, message: `[ผาแง่ม] ${head}\n\n${text}\n\nเปิดแอป: ${SITE_URL}/#admin-inbox`, status: 'pending' };
      db.$notify.push({ ...base, id: uid(), channel: 'line', to: g.lineUserId || '', toLabel: g.line || '' });
      if (g.email) db.$notify.push({ ...base, id: uid(), channel: 'email', to: g.email, toLabel: g.email, subject: `[ผาแง่ม] ${head}` });
      db.$notify.push({ ...base, id: uid(), channel: 'push', to: 'guide:' + g.id, toLabel: 'แอป', title: head, body: text.slice(0, 180), url: '/#admin-inbox' });
    });
    log(db, 'notify', `ส่งข้อความถึงไกด์ ${G.length} คน (${G.map(g => g.firstName).join(', ')}): ${text.slice(0, 80)}`);
    return { msg: `ส่งข้อความถึงไกด์ ${G.length} คนแล้ว (LINE · อีเมล · แอป)` };
  },
  notifSeen(db) { const u = db.users.find(x => x.id === db.$actor.id); if (u) u.notifSeenAt = nowISO(); return {} },
  guideTestAll(db) {
    need(db.$actor, 'editGuides'); const G = db.guides.filter(g => g.active !== false); if (!G.length) fail('ยังไม่มีไกด์ที่เปิดใช้งาน');
    G.forEach(g => notifyGuide(db, g, { code: 'TEST', date: today(), time: '06:00', name: 'ทดสอบระบบ', people: 0, phone: '-' }, 'test'));
    log(db, 'notify', `ทดสอบแจ้งเตือนไกด์ทั้งหมด ${G.length} คน (LINE · อีเมล · แอป)`);
    const ln = G.filter(g => g.lineUserId).length, em = G.filter(g => g.email).length;
    return { msg: `ส่งทดสอบถึงไกด์ ${G.length} คนแล้ว · LINE ผูกแล้ว ${ln}/${G.length} · มีอีเมล ${em}/${G.length} · ดูผลที่เมนูการแจ้งเตือน` };
  },
  guideTest(db, p) { need(db.$actor, 'editGuides'); const g = gObj(db, p.id) || fail('ไม่พบไกด์'); notifyGuide(db, g, { code: 'TEST', date: today(), time: '06:00', name: 'ทดสอบระบบ', people: 0, phone: '-' }, 'test'); return { msg: 'ส่งแจ้งเตือนทดสอบแล้ว ดูผลที่เมนูการแจ้งเตือน' } },
  async userSave(db, p, ctx) {
    need(db.$actor, 'users'); const username = str(p.username, 40), name = str(p.name, 80), pw = String(p.password || '');
    if (!username || !name) fail('กรุณากรอกข้อมูลให้ครบ'); if (!ROLES[p.role]) fail('ตำแหน่งไม่ถูกต้อง');
    const email = str(p.email, 120), phone = str(p.phone, 20);
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) fail('อีเมลไม่ถูกต้อง');
    if (phone && !/^[0-9+\-\s()]{8,20}$/.test(phone)) fail('เบอร์โทรศัพท์ไม่ถูกต้อง');
    let u = p.id && db.users.find(x => x.id === p.id);
    if (db.users.some(x => x.username === username && x !== u)) fail('ชื่อผู้ใช้นี้มีแล้ว');
    if (!u && pw.length < 8) fail('รหัสผ่านต้องมีอย่างน้อย 8 ตัว'); if (u && pw && pw.length < 8) fail('รหัสผ่านต้องมีอย่างน้อย 8 ตัว');
    if (u && u.id === db.$actor.id && (p.role !== 'superadmin' || !p.active)) fail('ไม่สามารถลดสิทธิ์/ระงับบัญชีตัวเองได้');
    const isNew = !u; if (isNew) { u = { id: 'u' + uid() }; db.users.push(u) }
    const wasOn = !isNew && u.active;
    Object.assign(u, { username, name, email, phone, role: p.role, guideId: p.role === 'guide' ? p.guideId || null : null, active: !!p.active }); if (pw) u.pw = await ctx.hash(pw);
    if (wasOn && !u.active) { u.offAt = nowISO(); u.offBy = db.$actor.name; (db.$dropUsers ||= []).push(u.id) } else if (u.active) { delete u.offAt; delete u.offBy }
    log(db, 'user', `${isNew ? 'เพิ่ม' : 'แก้ไข'}ผู้ใช้ ${u.username} (${ROLES[u.role].label})`); return { msg: 'บันทึกแล้ว' };
  },
  /* หยุดใช้งานชั่วคราว / เปิดใช้งาน / ลบผู้ใช้ (11 ธ.ค.) — หยุดใช้งาน: เข้าระบบไม่ได้ + ออกจากระบบทุกเครื่องทันที · ข้อมูลเดิมอยู่ครบ */
  userActive(db, p) {
    need(db.$actor, 'users'); const u = db.users.find(x => x.id === p.id) || fail('ไม่พบผู้ใช้'), on = !!p.active;
    if (u.id === db.$actor.id) fail('ไม่สามารถหยุดใช้งานบัญชีตัวเองได้');
    if (!on && u.role === 'superadmin' && !db.users.some(x => x !== u && x.active && x.role === 'superadmin')) fail('ต้องมีผู้ดูแลระบบสูงสุดที่ใช้งานอยู่อย่างน้อย 1 คน');
    if (u.active === on) return { msg: on ? 'บัญชีนี้ใช้งานอยู่แล้ว' : 'บัญชีนี้หยุดใช้งานอยู่แล้ว' };
    u.active = on; if (on) { delete u.offAt; delete u.offBy } else { u.offAt = nowISO(); u.offBy = db.$actor.name; (db.$dropUsers ||= []).push(u.id) }
    log(db, 'user', `${on ? 'เปิดใช้งาน' : 'หยุดใช้งานชั่วคราว'}ผู้ใช้ ${u.username} (${u.name} · ${ROLES[u.role]?.label || u.role})`);
    return { msg: on ? `เปิดใช้งาน ${u.name} แล้ว` : `หยุดใช้งาน ${u.name} ชั่วคราวแล้ว — ออกจากระบบทุกเครื่อง` };
  },
  userDelete(db, p) {
    need(db.$actor, 'users'); const u = db.users.find(x => x.id === p.id) || fail('ไม่พบผู้ใช้');
    if (u.id === db.$actor.id) fail('ไม่สามารถลบบัญชีตัวเองได้');
    if (u.role === 'superadmin' && !db.users.some(x => x !== u && x.active && x.role === 'superadmin')) fail('ต้องมีผู้ดูแลระบบสูงสุดที่ใช้งานอยู่อย่างน้อย 1 คน');
    db.users = db.users.filter(x => x !== u); (db.$dropUsers ||= []).push(u.id);
    log(db, 'user', `ลบผู้ใช้ ${u.username} (${u.name} · ${ROLES[u.role]?.label || u.role}${u.guideId ? ' · ผูกกับไกด์ ' + gName(db, u.guideId) : ''})`);
    return { msg: `ลบผู้ใช้ ${u.name} แล้ว` };
  },
  async changePassword(db, p, ctx) {
    const u = db.users.find(x => x.id === db.$actor.id); if (!await ctx.verify(String(p.old || ''), u.pw)) fail('รหัสผ่านเดิมไม่ถูกต้อง');
    if (String(p.new || '').length < 8) fail('รหัสผ่านใหม่ต้องมีอย่างน้อย 8 ตัว'); u.pw = await ctx.hash(String(p.new)); log(db, 'user', 'เปลี่ยนรหัสผ่านตัวเอง'); return { msg: 'เปลี่ยนรหัสผ่านแล้ว' };
  },
  settingsSave(db, p) {
    need(db.$actor, 'settings'); const s = db.settings, n = k => Math.max(0, +p[k] || 0);
    const split = { guide: n('sp_guide'), village: n('sp_village'), park: n('sp_park'), tax: p.sp_tax != null && p.sp_tax !== '' ? n('sp_tax') : +(s.split?.tax || 0) }, groupFee = n('groupFee'), spSum = split.guide + split.village + split.park + split.tax;
    if (spSum !== groupFee) fail(`ผลรวมสัดส่วน (${baht(spSum)}) ต้องเท่ากับค่าบริการต่อกลุ่ม (${baht(groupFee)})`);
    if (!/^\d\d:\d\d$/.test(p.slotStart || '') || !/^\d\d:\d\d$/.test(p.slotEnd || '') || toMin(p.slotEnd) < toMin(p.slotStart)) fail('รอบเวลาไม่ถูกต้อง');
    if (+p.slotStep && (+p.slotStep < 5 || +p.slotStep > 240)) fail('ระยะห่างแต่ละรอบต้องอยู่ระหว่าง 5–240 นาที');
    const oShu = +(s.shuttleFee ?? 40), shuttleFee = p.shuttleFee != null && p.shuttleFee !== '' ? Math.min(10000, n('shuttleFee')) : oShu; // ค่ารถรับส่ง (บาท/คน) — มีผลกับการจองใหม่เท่านั้น
    const shuttleVil = p.shuttleVil != null && p.shuttleVil !== '' ? n('shuttleVil') : +(s.shuttleVil ?? 5); // ส่วนกลางหมู่บ้านจากค่ารถรับส่ง (บาท/คน · หักจากค่ารถ)
    if (shuttleVil > shuttleFee) fail(`ส่วนกลางหมู่บ้านจากค่ารถรับส่ง (${baht(shuttleVil)}) ต้องไม่เกินค่ารถรับส่ง (${baht(shuttleFee)} ต่อคน)`);
    Object.assign(s, {
      groupFee, split, maxGroup: Math.max(1, n('maxGroup')), slotStep: Math.min(240, Math.max(5, n('slotStep') || 15)), slotV2: true, tripHours: n('tripHours'), bookAheadDays: Math.max(1, n('bookAheadDays')),
      payDeadlineMin: Math.max(5, n('payDeadlineMin')), maxPeoplePerDay: n('maxPeoplePerDay'), maxGroupsPerSlot: n('maxGroupsPerSlot'), maxGroupsPerGuideDay: n('maxGroupsPerGuideDay'),
      rules: String(p.rules ?? s.rules ?? '').replace(/\r/g, '').slice(0, 5000), slotStart: p.slotStart, slotEnd: p.slotEnd, minLead: { v: n('minLead_v'), u: ['min', 'h', 'd', 'm'].includes(p.minLead_u) ? p.minLead_u : 'h' },
      entryRates: Object.fromEntries(PAX.map(([k]) => [k, n('er_' + k)])), vehicleFee: n('vehicleFee'), motoFee: n('motoFee'), shuttleFee, shuttleVil, extraGuideFee: p.extraGuideFee != null && p.extraGuideFee !== '' ? n('extraGuideFee') : +(s.extraGuideFee ?? 700),
      bigGroup: p.bigGroup != null && p.bigGroup !== '' ? String(p.bigGroup) === '1' : !!s.bigGroup, // รับกลุ่มเกิน maxGroup คน (ไกด์ 2 คน)
    });
    log(db, 'settings', `ปรับตั้งค่า: กลุ่ม ${baht(groupFee)}, ค่าเข้า ${PAX.map(([k]) => s.entryRates[k]).join('/')}, รอบ ${s.slotStart}–${s.slotEnd} ทุก ${s.slotStep} นาที, ไกด์ ${split.guide}/หมู่บ้าน ${split.village}/อุทยาน ${split.park}/สำรองภาษี ${split.tax}, สูงสุด ${s.maxGroup} คน, ชำระใน ${s.payDeadlineMin} นาที, จองล่วงหน้า ≥ ${s.minLead.v}${s.minLead.u} ≤ ${s.bookAheadDays} วัน, ค่ารถรับส่ง ${baht(shuttleFee)}/คน${shuttleFee !== oShu ? ` (เดิม ${baht(oShu)})` : ''}`);
    return { msg: 'บันทึกการตั้งค่าแล้ว' };
  },
  seasonSave(db, p) {
    need(db.$actor, 'settings'); const name = str(p.name, 100); if (!name) fail('กรุณาใส่ชื่อ/เหตุผล');
    const k = p.kind === 'date' ? 'date' : 'month', from = String(p.from || ''), to = String(p.to || '');
    if (k === 'date' && (!/^\d{4}-\d{2}-\d{2}$/.test(from) || !/^\d{4}-\d{2}-\d{2}$/.test(to) || to < from)) fail('วันที่สิ้นสุดต้องไม่ก่อนวันที่เริ่ม');
    if (k === 'month' && !(+from >= 1 && +from <= 12 && +to >= 1 && +to <= 12)) fail('เดือนไม่ถูกต้อง');
    const S = db.settings.seasons = db.settings.seasons || []; let x = S.find(y => y.id === p.id); const isNew = !x; if (isNew) { x = { id: 's' + uid() }; S.push(x) }
    Object.assign(x, { name, kind: k, from, to, active: !!p.active }); log(db, 'settings', `${isNew ? 'เพิ่ม' : 'แก้ไข'}ช่วงปิดรับจอง "${name}" (${seasonText(x)})${x.active ? '' : ' — ไม่ใช้งาน'}`); return { msg: 'บันทึกแล้ว' };
  },
  seasonToggle(db, p) { need(db.$actor, 'settings'); const x = (db.settings.seasons || []).find(y => y.id === p.id) || fail('ไม่พบ'); x.active = !x.active; log(db, 'settings', `${x.active ? 'เปิดใช้' : 'ปิดใช้'}ช่วงปิดรับจอง "${x.name}"`); return {} },
  seasonDel(db, p) { need(db.$actor, 'settings'); const x = (db.settings.seasons || []).find(y => y.id === p.id) || fail('ไม่พบ'); db.settings.seasons = db.settings.seasons.filter(y => y !== x); log(db, 'settings', `ลบช่วงปิดรับจอง "${x.name}"`); return {} },
  promoSave(db, p) {
    need(db.$actor, 'settings'); const name = str(p.name, 100); if (!name) fail('กรุณาใส่ชื่อโปรโมชั่น');
    const from = String(p.from || ''), to = String(p.to || '') || from;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(from) || !/^\d{4}-\d{2}-\d{2}$/.test(to) || to < from) fail('วันที่สิ้นสุดต้องไม่ก่อนวันที่เริ่ม');
    const cap = Math.floor(+p.cap || 0); if (!(cap >= 0 && cap <= 5000)) fail('จำนวนคนต่อวันต้องอยู่ระหว่าง 0–5000 (0 = ไม่จำกัด)');
    const P = db.settings.promos = db.settings.promos || []; let x = P.find(y => y.id === p.id); const isNew = !x;
    if (p.active && P.some(y => y !== x && y.active && !(to < y.from || from > y.to))) fail('ช่วงวันที่ซ้อนกับโปรโมชั่นอื่นที่เปิดใช้อยู่');
    const hit = p.active ? promoHit(db, { from, to }) : [];
    if (hit.length && !p.confirm) return { confirm: hitView(db, hit) }; // ถามยืนยันก่อนเปลี่ยนการจองเดิม
    if (isNew) { x = { id: 'p' + uid(), at: nowISO() }; P.push(x) }
    Object.assign(x, { name, from, to, cap, note: str(p.note, 300), active: !!p.active });
    log(db, 'settings', `${isNew ? 'เพิ่ม' : 'แก้ไข'}โปรโมชั่นเดินฟรี "${name}" ${fmtDateS(from)}${to !== from ? ' – ' + fmtDateS(to) : ''} · ${cap ? `ไม่เกิน ${cap} คน/วัน` : 'ไม่จำกัดจำนวน'}${x.active ? '' : ' — ไม่ใช้งาน'}`);
    const r = x.active ? promoConvert(db, x) : null;
    return { msg: 'บันทึกแล้ว' + convMsg(r) };
  },
  promoToggle(db, p) {
    need(db.$actor, 'settings'); const P = db.settings.promos || [], x = P.find(y => y.id === p.id) || fail('ไม่พบ');
    if (!x.active && P.some(y => y !== x && y.active && !(x.to < y.from || x.from > y.to))) fail('ช่วงวันที่ซ้อนกับโปรโมชั่นอื่นที่เปิดใช้อยู่');
    if (!x.active) { const hit = promoHit(db, x); if (hit.length && !p.confirm) return { confirm: hitView(db, hit) } }
    x.active = !x.active; log(db, 'settings', `${x.active ? 'เปิดใช้' : 'ปิดใช้'}โปรโมชั่นเดินฟรี "${x.name}"`);
    const r = x.active ? promoConvert(db, x) : null; return { msg: (x.active ? 'เปิดใช้แล้ว' : 'ปิดใช้แล้ว') + convMsg(r) };
  },
  promoDel(db, p) { need(db.$actor, 'settings'); const x = (db.settings.promos || []).find(y => y.id === p.id) || fail('ไม่พบ'); db.settings.promos = db.settings.promos.filter(y => y !== x); log(db, 'settings', `ลบโปรโมชั่นเดินฟรี "${x.name}" (การจองที่ลงทะเบียนแล้วยังอยู่)`); return {} },
  paymentsSave(db, p) {
    need(db.$actor, 'payments'); const c = db.settings.channels, g = (k, n) => str(p[k + '_' + n]), md = k => p[k + '_mode'] === 'auto' ? 'auto' : 'manual', img = (k) => (p[k + '_image'] !== undefined ? str(p[k + '_image'], 300) : c[k].image);
    const nc = {
      bank: { on: !!p.bank_on, mode: md('bank'), bankName: g('bank', 'bankName'), accountName: g('bank', 'accountName'), accountNo: g('bank', 'accountNo') },
      promptpay: { on: !!p.promptpay_on, mode: md('promptpay'), id: g('promptpay', 'id').replace(/\D/g, ''), name: g('promptpay', 'name') },
      paypal: { on: !!p.paypal_on, mode: md('paypal'), passFee: !!p.paypal_passFee, feePct: Math.max(0, Math.min(20, +g('paypal', 'feePct') || 0)), feeFixed: Math.max(0, +g('paypal', 'feeFixed') || 0), email: g('paypal', 'email'), me: g('paypal', 'me').replace(/^.*paypal\.me\//i, '').replace(/\/.*$/, '') },
      alipay: { on: !!p.alipay_on, mode: md('alipay'), accountId: g('alipay', 'accountId'), name: g('alipay', 'name'), image: img('alipay') },
      truemoney: { on: !!p.truemoney_on, mode: md('truemoney'), phone: g('truemoney', 'phone'), name: g('truemoney', 'name'), image: img('truemoney') },
    };
    const chk = { bank: x => !!(x.accountNo && x.accountName) || 'ใส่ชื่อบัญชีและเลขที่บัญชี', promptpay: x => [10, 13, 15].includes(x.id.length) || 'หมายเลขพร้อมเพย์ต้องเป็น 10 หรือ 13 หลัก', paypal: x => !!(x.email || x.me) || 'ใส่อีเมลหรือชื่อ PayPal.Me', alipay: x => !!(x.image || x.accountId) || 'ใส่ Alipay ID หรืออัปโหลด QR', truemoney: x => !!(x.phone || x.image) || 'ใส่เบอร์หรืออัปโหลด QR' };
    const names = { bank: 'บัญชีธนาคาร', promptpay: 'พร้อมเพย์', paypal: 'PayPal', alipay: 'Alipay', truemoney: 'TrueMoney' };
    for (const k in nc) if (nc[k].on) { const r = chk[k](nc[k]); if (r !== true) fail(`${names[k]}: ${r}`) }
    if ('slipPolicy' in p) db.settings.slipPolicy = ['reject', 'review'].includes(p.slipPolicy) ? p.slipPolicy : 'mixed';
    db.settings.channels = nc; log(db, 'settings', `ปรับช่องทางรับชำระเงิน: ${Object.keys(nc).filter(k => nc[k].on).map(k => `${names[k]} (${nc[k].mode === 'auto' ? 'ออโต้' : 'แมนนวล'})`).join(', ')} · สลิปตรวจไม่ผ่าน: ${{ mixed: 'ไม่ใช่สลิป/ซ้ำ ปฏิเสธ · ตรวจธนาคารไม่ผ่าน รอตรวจ', reject: 'ปฏิเสธทุกกรณี', review: 'รับไว้ทุกกรณี' }[slipPol(db)]}`);
    return { msg: Object.values(nc).some(x => x.on) ? 'บันทึกช่องทางรับชำระเงินแล้ว' : 'บันทึกแล้ว — แต่ยังไม่ได้ติ๊ก "เปิดให้ลูกค้าใช้" ลูกค้าจะยังชำระเงินไม่ได้' };
  },
  /* ----- เนื้อหาเว็บไซต์ ----- */
  receiptSave(db, p) {
    need(db.$actor, 'settings'); const img = str(p.image, 300); if (img && !/^\/img\//.test(img)) fail('รูปไม่ถูกต้อง');
    db.settings.receipt = { name: str(p.name, 150), address: String(p.address || '').trim().slice(0, 400), taxId: str(p.taxId, 30), phone: str(p.phone, 60), email: str(p.email, 120), note: String(p.note || '').trim().slice(0, 400), image: img };
    log(db, 'settings', 'แก้ไขหัวใบเสร็จ'); return { msg: 'บันทึกหัวใบเสร็จแล้ว' };
  },
  logoSave(db, p) { need(db.$actor, 'content'); const u = str(p.logo, 300); if (u && !/^\/img\//.test(u)) fail('ไฟล์โลโก้ไม่ถูกต้อง'); db.site.logo = u; log(db, 'content', u ? 'อัปโหลด/เปลี่ยนโลโก้' : 'ลบโลโก้'); return { msg: u ? 'บันทึกโลโก้แล้ว' : 'ลบโลโก้แล้ว' } },
  homeSave(db, p) { need(db.$actor, 'content'); const h = db.site.home; Object.assign(h, { title: str(p.title, 120) || 'ผาแง่ม', subtitle: str(p.subtitle, 300), intro: String(p.intro || '').slice(0, 3000) }); if (p.hero !== undefined) h.hero = str(p.hero, 300); log(db, 'content', 'แก้ไขหน้าหลัก'); return { msg: 'บันทึกหน้าหลักแล้ว' } },
  /* แผนที่จุดจอดรถเดินผาแง่มหลวง (22 ธ.ค.): วางลิงก์ Google Maps หรือพิกัด → หน้าหลักแสดงแผนที่ + ปุ่มนำทาง */
  async parkMapSave(db, p) {
    need(db.$actor, 'content'); const h = db.site.home, loc = str(p.loc, 2000);
    if (!loc) { if (h.park) { delete h.park; log(db, 'content', 'ลบแผนที่จุดจอดรถจากหน้าหลัก') } return { msg: 'ลบแผนที่ออกจากหน้าหลักแล้ว' } }
    let ll = parseLatLng(loc);
    if (!ll && /^https?:\/\/(maps\.app\.goo\.gl|goo\.gl\/maps|g\.co\/kgs|maps\.google\.|www\.google\.[a-z.]+\/maps)/i.test(loc)) { const u = await resolveMapLink(loc); if (u) ll = parseLatLng(u) }
    if (!ll) fail('อ่านพิกัดจากลิงก์นี้ไม่ได้ — ใน Google Maps กดค้างที่จุดจอดรถจนมีหมุด แล้วแตะตัวเลขพิกัดด้านบนเพื่อคัดลอก (เช่น 18.6612, 98.5203) แล้ววางในช่องนี้');
    h.park = { name: str(p.name, 120) || 'จุดจอดรถเดินผาแง่มหลวง', note: String(p.note || '').replace(/\r/g, '').slice(0, 1000), lat: ll.lat, lng: ll.lng, src: loc.slice(0, 500), at: nowISO() };
    log(db, 'content', `ตั้งแผนที่ "${h.park.name}" ที่พิกัด ${ll.lat}, ${ll.lng}`);
    return { msg: `บันทึกแผนที่แล้ว (พิกัด ${ll.lat}, ${ll.lng})`, lat: ll.lat, lng: ll.lng };
  },
  aboutSave(db, p) { need(db.$actor, 'content'); Object.assign(db.site.about, { title: str(p.title, 120) || 'เกี่ยวกับเรา', body: String(p.body || '').slice(0, 10000) }); log(db, 'content', 'แก้ไขเนื้อหาเกี่ยวกับเรา'); return { msg: 'บันทึกแล้ว' } },
  gcatSave(db, p) { need(db.$actor, 'content'); const name = str(p.name, 80); if (!name) fail('กรุณาใส่ชื่อหมวดหมู่'); const G = db.site.gallery; let id = p.id; if (id) (G.cats.find(c => c.id === id) || fail('ไม่พบหมวด')).name = name; else { id = 'c' + uid(); G.cats.push({ id, name }) } log(db, 'content', `หมวดรูป "${name}"`); return { id } },
  gcatDel(db, p) { need(db.$actor, 'content'); const G = db.site.gallery, c = G.cats.find(x => x.id === p.id) || fail('ไม่พบหมวด'), n = G.imgs.filter(g => g.cat === c.id).length; G.cats = G.cats.filter(x => x !== c); G.imgs = G.imgs.filter(g => g.cat !== c.id); log(db, 'content', `ลบหมวดรูป "${c.name}" (${n} รูป)`); return {} },
  galleryAdd(db, p) { need(db.$actor, 'content'); const G = db.site.gallery; if (!G.cats.some(c => c.id === p.cat)) fail('ไม่พบหมวด'); const urls = (p.urls || []).filter(u => /^\/img\//.test(u)).slice(0, 50); urls.forEach(src => G.imgs.push({ id: uid(), cat: p.cat, src, caption: '', at: nowISO() })); log(db, 'content', `เพิ่ม ${urls.length} รูปในหมวด "${G.cats.find(c => c.id === p.cat).name}"`); return { msg: `เพิ่มแล้ว ${urls.length} รูป` } },
  gimgDel(db, p) { need(db.$actor, 'content'); const G = db.site.gallery; G.imgs = G.imgs.filter(g => g.id !== p.id); log(db, 'content', 'ลบรูปจากรวมภาพ'); return {} },
  gimgCap(db, p) { need(db.$actor, 'content'); const g = db.site.gallery.imgs.find(x => x.id === p.id) || fail('ไม่พบรูป'); g.caption = str(p.caption, 200); return {} },
  staySave(db, p) {
    need(db.$actor, 'content'); if (!str(p.name)) fail('กรุณาใส่ชื่อบ้านพัก'); let link = str(p.link, 500); if (link && !/^https?:\/\//i.test(link)) link = 'https://' + link;
    let x = db.site.stays.find(y => y.id === p.id); const isNew = !x; if (isNew) { x = { id: 'st' + uid() }; db.site.stays.push(x) }
    Object.assign(x, { name: str(p.name, 120), desc: String(p.desc || '').slice(0, 3000), price: str(p.price, 120), phone: str(p.phone, 40), link, imgs: (p.imgs || []).map(u => str(u, 300)).slice(0, 20) });
    log(db, 'content', `${isNew ? 'เพิ่ม' : 'แก้ไข'}บ้านพัก "${x.name}" (${x.imgs.length} รูป)`); return { msg: 'บันทึกแล้ว' };
  },
  stayDel(db, p) { need(db.$actor, 'content'); const x = db.site.stays.find(y => y.id === p.id) || fail('ไม่พบ'); db.site.stays = db.site.stays.filter(y => y !== x); log(db, 'content', `ลบบ้านพัก "${x.name}"`); return {} },
  stayMove(db, p) { need(db.$actor, 'content'); const L = db.site.stays, i = +p.i, j = i + (+p.d); if (i >= 0 && j >= 0 && i < L.length && j < L.length) [L[i], L[j]] = [L[j], L[i]]; return {} },
  orgSave(db, p) {
    need(db.$actor, 'content'); if (!str(p.name) || !str(p.pos)) fail('กรุณาใส่ชื่อและตำแหน่ง'); const S = db.site;
    let o = S.org.find(y => y.id === p.id); const isNew = !o; if (isNew) { o = { id: 'o' + uid() }; S.org.push(o) }
    const desc = id => { const out = [id]; S.org.filter(x => x.parent === id).forEach(x => out.push(...desc(x.id))); return out };
    if (p.parent && desc(o.id).includes(p.parent)) fail('ตั้งให้อยู่ภายใต้ลูกทีมของตัวเองไม่ได้');
    Object.assign(o, { name: str(p.name, 80), pos: str(p.pos, 80), parent: p.parent || '', order: +p.order || 1, photo: p.photo !== undefined ? str(p.photo, 300) : (o.photo || '') });
    log(db, 'content', `${isNew ? 'เพิ่ม' : 'แก้ไข'}ผังผู้บริหาร: ${o.pos} ${o.name}`); return { msg: 'บันทึกแล้ว' };
  },
  orgDel(db, p) { need(db.$actor, 'content'); const S = db.site, o = S.org.find(x => x.id === p.id) || fail('ไม่พบ'); S.org.filter(x => x.parent === o.id).forEach(k => k.parent = o.parent || ''); S.org = S.org.filter(x => x !== o); log(db, 'content', `ลบ "${o.pos}" ออกจากผังผู้บริหาร`); return {} },
  /* ----- บัญชี: สมุดรายวัน ----- */
  acctSettings(db, p) {
    need(db.$actor, 'acctSetup'); const cur = AS(db);
    const list = (v, d) => { const L = String(v ?? '').split(/\n/).map(x => str(x, 60)).filter(Boolean).slice(0, 40); return L.length ? [...new Set(L)] : d };
    const start = db.acct?.on ? cur.start : /^\d{4}-\d{2}-\d{2}$/.test(p.start || '') ? p.start : cur.start;
    db.settings.acct = { start, bankLabel: str(p.bankLabel, 120), cats: list(p.cats, cur.cats), icats: list(p.icats, cur.icats),
      signers: SIGN_ROLES.map((role, i) => ({ role, name: str(p['sg' + i], 80), pos: str(p['sp' + i], 80) })) };
    log(db, 'acct', `ตั้งค่าบัญชี: วันเริ่ม ${fmtDate(start)} · หมวดรายจ่าย ${db.settings.acct.cats.length} · ผู้ลงชื่อ ${db.settings.acct.signers.map(x => x.name || '-').join(' / ')}`);
    return { msg: 'บันทึกการตั้งค่าบัญชีแล้ว' };
  },
  acctOpen(db, p) { // เปิดใช้สมุดบัญชี: ยอดยกมา = ยอดธนาคารที่กรอก + สถานะการจองปัจจุบัน
    need(db.$actor, 'acctSetup'); if (db.acct?.on) fail('เปิดใช้สมุดบัญชีแล้ว');
    const S = AS(db); if (today() < S.start) fail(`เปิดใช้ได้ตั้งแต่ ${fmtDate(S.start)} (เปลี่ยนวันเริ่มได้ที่ ⚙️ ตั้งค่าบัญชี)`);
    if (p.bank === '' || p.bank == null || !Number.isFinite(+p.bank)) fail('กรุณากรอกยอดเงินในบัญชีธนาคาร');
    const B = r2(p.bank), P = r2(p.park || 0); if (P < 0) fail('ค่าอุทยานค้างนำส่งต้องไม่ติดลบ');
    const pv = openPreview(db);
    db.acct = { on: true, start: today(), openAt: nowISO(), bal: Object.fromEntries(WAL.map(w => [w, 0])), seq: {}, n: 0, openPark: P, pr: [], mon: {}, per: {} };
    const lines = { bank: B, dep: pv.dep, gd: pv.gd, vil: pv.vil, shut: pv.shut, tax: pv.tax, ref: pv.ref, park: P, fund: r2(B - pv.dep - pv.gd - pv.vil - pv.shut - pv.tax - pv.ref - P) };
    const row = post(db, { type: 'open', desc: `ยอดยกมา — เปิดใช้สมุดบัญชี (การจองที่ชำระแล้ว ${pv.paid} รายการ · จบงานแล้ว ${pv.done})`, lines, note: str(p.note, 300), meta: { ...pv, bank: B, park: P } });
    db.acct.openNo = row.no;
    for (const b of db.bookings) {
      const F = factsOf(b); if (!F.pay) continue;
      b.lk = Object.fromEntries(Object.entries(F).map(([k, l]) => [k, { no: row.no, l: clean(l) }]));
      if (isDone(b) && !b.ppay) b.ppay = { paid: true, opening: true }; // งานที่จบก่อนเปิดใช้: ค่าอุทยานรวมอยู่ในยอดยกมา
    }
    log(db, 'acct', `เปิดใช้สมุดบัญชี ${row.no}: ธนาคาร ${baht(B)} · รับล่วงหน้า ${baht(pv.dep)} · ค้างจ่ายไกด์ ${baht(pv.gd)} · ค้างโอนหมู่บ้าน ${baht(pv.vil)}${pv.shut ? ` · ค้างจ่ายค่ารถรับส่ง ${baht(pv.shut)}` : ''}${pv.tax ? ` · สำรองภาษี ${baht(pv.tax)}` : ''}${pv.ref ? ` · ค้างคืนลูกค้า ${baht(pv.ref)}` : ''} · ค้างนำส่งอุทยาน ${baht(P)} · กองทุน ${baht(lines.fund)}`);
    return { msg: `เปิดใช้สมุดบัญชีแล้ว (${row.no})` };
  },
  acctReset(db, p) { // ล้างสมุดบัญชีทั้งหมด (ใช้ช่วงทดลองก่อนใช้งานจริง)
    need(db.$actor, 'acctRev'); if (!db.acct?.on) fail('ยังไม่ได้เปิดใช้สมุดบัญชี');
    if (String(p.confirm || '').trim() !== 'ล้างสมุดบัญชี') fail('พิมพ์คำว่า “ล้างสมุดบัญชี” เพื่อยืนยัน');
    const n = db.acct.n || 0; db.acct = null; db.$ledgerReset = true; db.$ledger = []; db.$ledgerUpd = [];
    db.bookings.forEach(b => { delete b.lk; delete b.ppay });
    log(db, 'acct', `ล้างสมุดบัญชี (ลบ ${n} รายการ) — ต้องเปิดใช้ใหม่พร้อมยอดยกมา`); return { msg: 'ล้างสมุดบัญชีแล้ว' };
  },
  acctEntry(db, p) { // รายจ่ายอื่น (จ่ายจากกองทุน/ส่วนกลางหมู่บ้าน) · รายรับอื่น (เข้ากองทุน)
    need(db.$actor, 'acctPost'); acctOn(db); const A = db.acct, exp = p.kind === 'exp';
    const amt = r2(p.amt); if (!(amt > 0) || amt > 1e7) fail('กรุณากรอกจำนวนเงินให้ถูกต้อง');
    const date = acctDate(db, p.date), cat = str(p.cat, 60) || 'อื่นๆ', party = str(p.party, 120), note = str(p.note, 300), proof = proofOk(p.proof);
    let row;
    if (exp) {
      const from = ['vil', 'tax'].includes(p.from) ? p.from : 'fund';
      if (from === 'vil' && amt > r2(A.bal.vil)) fail(`ยอดค้างโอนหมู่บ้านมี ${baht(A.bal.vil)} — จ่ายจากส่วนกลางหมู่บ้านเกินยอดไม่ได้`);
      if (from === 'tax' && amt > r2(A.bal.tax || 0)) fail(`ยอดสำรองภาษีมี ${baht(A.bal.tax || 0)} — จ่ายจากสำรองภาษีเกินยอดไม่ได้ (ส่วนที่เกินให้จ่ายจากกองทุน)`);
      row = post(db, { type: 'exp', date, cat, party, note, proof, desc: `${cat}${party ? ' · ' + party : ''}`, lines: { bank: -amt, [from]: -amt }, meta: { from } });
    } else row = post(db, { type: 'inc', date, cat, party, note, proof, desc: `${cat}${party ? ' · จาก ' + party : ''}`, lines: { bank: amt, fund: amt } });
    log(db, 'acct', `บันทึก${exp ? 'รายจ่าย' : 'รายรับ'} ${row.no} ${baht(amt)} · ${row.desc}`);
    return { msg: `บันทึก${exp ? 'รายจ่าย' : 'รายรับ'}แล้ว (${row.no})`, no: row.no };
  },
  parkOpenAdj(db, p) { // ปรับยอดยกมาค่าอุทยาน = ที่ระบบคิดจากงานที่จบก่อนเปิดสมุด (31 ธ.ค.) — ย้ายส่วนต่างระหว่างกองทุนดำเนินงานกับค้างนำส่งอุทยาน · เงินในธนาคารไม่เปลี่ยน
    need(db.$actor, 'acctSetup'); acctOn(db); const A = db.acct;
    if ((A.pr || []).some(r => !r.rev && +r.open > 0)) fail('นำส่งยอดยกมาไปแล้ว — ปรับยอดยกมาไม่ได้');
    const L = db.bookings.filter(b => b.status === 'paid' && b.ppay?.opening), S = f => r2(L.reduce((s, b) => s + f(b), 0)), fd = b => b.phold === 'fund';
    const X = S(parkDue), O = r2(A.openPark || 0), d = r2(X - O), svc = S(b => +b.split?.park || 0), entry = S(b => fd(b) ? 0 : +b.entryTotal || 0), veh = S(b => fd(b) ? 0 : +b.vehicleTotal || 0);
    if (!L.length || Math.abs(d) < .01) fail('ยอดยกมาตรงกับที่ระบบคิดแล้ว');
    if (p.amt != null && r2(p.amt) !== d) fail(`ยอดเปลี่ยนไประหว่างทำรายการ (ล่าสุด ${baht(d)}) — กรุณาตรวจอีกครั้ง`);
    const row = post(db, { type: 'padj', date: acctDate(db, today()), note: str(p.note, 300), desc: `ปรับยอดยกมาค่าอุทยาน ${baht(O)} → ${baht(X)} (งานที่จบก่อนเปิดสมุด ${L.length} กลุ่ม: ส่วนอุทยาน ${baht(svc)} + ค่าเข้า ${baht(entry)} + ค่ารถ ${baht(veh)})`,
      lines: { park: d, fund: -d }, meta: { open: d, from: O, to: X, n: L.length, svc, entry, veh } });
    A.openPark = X;
    log(db, 'acct', `${row.no} ปรับยอดยกมาค่าอุทยาน ${baht(O)} → ${baht(X)} (${d > 0 ? 'ย้ายจากกองทุนดำเนินงาน' : 'คืนเข้ากองทุนดำเนินงาน'} ${baht(Math.abs(d))})`);
    return { msg: `ปรับยอดยกมาค่าอุทยานเป็น ${baht(X)} แล้ว (${row.no})`, no: row.no };
  },
  parkPay(db, p) { // นำส่งเงินให้อุทยานเป็นรอบ: เลือกช่วงวันเดินป่า (+ ยอดยกมา)
    need(db.$actor, 'acctPost'); acctOn(db); const A = db.acct;
    const from = /^\d{4}-\d{2}-\d{2}$/.test(p.from || '') ? p.from : '0000-01-01', to = /^\d{4}-\d{2}-\d{2}$/.test(p.to || '') ? p.to : '9999-12-31';
    const L = db.bookings.filter(b => parkOpen(b) && !parkWait(b) && b.date >= from && b.date <= to).sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time));
    const lump = p.open ? r2(A.openPark || 0) : 0, amts = L.map(parkDue), tot = r2(amts.reduce((a, x) => a + x, 0) + lump);
    if (!(tot > 0)) fail('ไม่มียอดค้างนำส่งในช่วงนี้');
    if (p.total != null && r2(p.total) !== tot) fail(`ยอดเปลี่ยนไประหว่างทำรายการ (ล่าสุด ${baht(tot)}) — กรุณาตรวจอีกครั้ง`);
    const date = acctDate(db, p.date || today()), ref = str(p.ref, 80), proof = proofOk(p.proof), note = str(p.note, 300);
    const S = f => L.reduce((a, b) => a + f(b), 0), noFee = b => b.phold === 'fund';
    const meta = { n: L.length, from: L[0]?.date || '', to: L.at(-1)?.date || '', ta: S(b => noFee(b) ? 0 : +b.pax?.ta || 0), fa: S(b => noFee(b) ? 0 : +b.pax?.fa || 0), cars: S(b => noFee(b) ? 0 : +b.vehicles || 0), motos: S(b => noFee(b) ? 0 : +b.motos || 0),
      svc: r2(S(b => +b.split?.park || 0)), entry: r2(S(b => noFee(b) ? 0 : +b.entryTotal || 0)), veh: r2(S(b => noFee(b) ? 0 : +b.vehicleTotal || 0)), open: lump };
    const rg = meta.n ? (meta.from === meta.to ? ` (เดิน ${fmtDateS(meta.from)})` : ` (เดิน ${fmtDateS(meta.from)} – ${fmtDateS(meta.to)})`) : '';
    const pa = db.settings.parkAcct || {};
    const row = post(db, { type: 'ppay', date, ref, proof, note, party: pa.accountName || '', desc: `นำส่งอุทยาน ${meta.n} กลุ่ม${rg}${lump ? ` + ยอดยกมา ${baht(lump)}` : ''}`, lines: { park: -tot, bank: -tot }, bids: L.map(b => b.id), meta });
    L.forEach((b, i) => { b.ppay = { paid: true, no: row.no, amt: amts[i], date, at: row.at } });
    A.openPark = r2((A.openPark || 0) - lump);
    A.pr = [{ no: row.no, date, amt: tot, ref, proof, by: row.by, at: row.at, ...meta }, ...(A.pr || [])].slice(0, 300);
    log(db, 'acct', `นำส่งอุทยาน ${row.no} ${baht(tot)} · ${meta.n} กลุ่ม${rg}${ref ? ' · ใบเสร็จ ' + ref : ''}`);
    return { msg: `บันทึกนำส่งอุทยาน ${baht(tot)} แล้ว (${row.no})`, no: row.no };
  },
  parkHold(db, p) { // ลูกค้าไม่มา/ยกเลิก: ค่าเข้า+ค่ารถ → นำส่งอุทยานตามปกติ หรือ ไม่ต้องนำส่ง (เข้ากองทุน)
    need(db.$actor, 'acctPost'); acctOn(db); const b = byId(db, p.id);
    if (!(b.status === 'paid' && isDone(b) && holdAmt(b) > 0)) fail('รายการนี้ไม่มีค่าอุทยานที่รอตัดสินใจ'); if (b.ppay) fail('รายการนี้นำส่งอุทยานแล้ว');
    if (!['park', 'fund'].includes(p.to)) fail('กรุณาเลือกวิธีจัดการ'); if (b.phold) fail('ตัดสินใจรายการนี้ไปแล้ว');
    b.phold = p.to; b.pholdBy = db.$actor.name; b.pholdAt = nowISO();
    log(db, 'acct', `${b.code} ค่าเข้า/ค่ารถอุทยาน ${baht(holdAmt(b))}: ${p.to === 'park' ? 'นำส่งอุทยานตามปกติ' : 'อุทยานไม่เก็บ → เข้ากองทุนดำเนินงาน'}`);
    return { msg: p.to === 'park' ? 'ย้ายไปรายการรอนำส่งแล้ว' : 'ย้ายเข้ากองทุนดำเนินงานแล้ว' };
  },
  parkHoldUndo(db, p) {
    need(db.$actor, 'acctRev'); const b = byId(db, p.id); if (!b.phold) fail('ยังไม่ได้ตัดสินใจรายการนี้'); if (b.ppay) fail('นำส่งอุทยานแล้ว — กลับรายการนำส่งก่อน');
    log(db, 'acct', `${b.code} ยกเลิกการตัดสินใจค่าอุทยาน (เดิม: ${b.phold === 'park' ? 'นำส่ง' : 'เข้ากองทุน'})`); delete b.phold; delete b.pholdBy; delete b.pholdAt;
    return { msg: 'กลับไปสถานะรอถามอุทยานแล้ว' };
  },
  acctReverse(db, p, ctx) { // กลับรายการที่บันทึกเอง (รายจ่าย/รายรับ/นำส่งอุทยาน) — รายการอัตโนมัติให้ยกเลิกที่ต้นทาง
    need(db.$actor, 'acctRev'); acctOn(db); const A = db.acct;
    const e = ctx?.ledgerGet?.(String(p.no || '')) || fail('ไม่พบรายการ');
    if (e.auto) fail('รายการนี้ลงอัตโนมัติจากการจอง — ยกเลิกที่ต้นทาง (เช่น “ยกเลิกการยืนยัน” ในหน้าเบิกจ่าย) แล้วระบบจะกลับรายการให้เอง');
    if (e.type === 'open') fail('ยอดยกมากลับรายการไม่ได้ (ถ้าต้องเริ่มใหม่ ใช้ “ล้างสมุดบัญชี”)'); if (e.type === 'rev') fail('รายการกลับ กลับซ้ำไม่ได้');
    if (e.revBy) fail(`กลับรายการไปแล้ว (${e.revBy})`);
    const reason = str(p.reason, 200) || fail('กรุณาใส่เหตุผล');
    if (e.type === 'padj' && r2((A.openPark || 0) - (+e.meta?.open || 0)) < 0) fail('นำส่งยอดยกมาไปแล้ว — กลับรายการปรับยอดยกมาไม่ได้');
    const row = post(db, { type: 'rev', revOf: e.no, of: e.type, cat: e.cat, ref: e.ref, note: reason, desc: `กลับรายการ ${e.no} (${e.desc}) — ${reason}`, lines: negL(e.lines), bids: e.bids || [] });
    (db.$ledgerUpd ||= []).push({ no: e.no, revBy: row.no, revReason: reason });
    if (e.type === 'ppay') {
      db.bookings.forEach(b => { if (b.ppay?.no === e.no) delete b.ppay });
      A.openPark = r2((A.openPark || 0) + (+e.meta?.open || 0)); const r = (A.pr || []).find(x => x.no === e.no); if (r) r.rev = row.no;
    }
    if (e.type === 'padj') A.openPark = r2((A.openPark || 0) - (+e.meta?.open || 0));
    log(db, 'acct', `กลับรายการ ${e.no} → ${row.no} · ${reason}`); return { msg: `กลับรายการแล้ว (${row.no})` };
  },
  /* ----- คืนเงินลูกค้า: ผู้ดูแลกำหนดยอดคืนเองทุกครั้ง → รอโอนคืน → การเงินโอนแล้วแนบสลิป ----- */
  refundApprove(db, p) {
    need(db.$actor, 'refundApprove'); const b = byId(db, p.id); if (b.promo) fail('การจองโปรโมชั่นเดินฟรีไม่มียอดให้คืน — ใช้ปุ่ม “ยกเลิก”');
    if (b.status !== 'paid' || b.trip === 'started' || isDone(b)) fail('คืนเงินได้เฉพาะการจองที่ชำระแล้วและยังไม่เริ่มเดินทาง');
    const T = +b.total || 0, amt = r2(String(p.amt ?? '').replace(/,/g, ''));
    if (!(amt > 0) || amt > T) fail(`ยอดคืนต้องมากกว่า 0 และไม่เกินยอดชำระ ${baht(T)}`);
    const reason = str(p.reason, 200) || fail('กรุณาใส่เหตุผล'), to = str(p.to, 200) || fail('กรุณาใส่บัญชี/พร้อมเพย์ที่จะโอนคืนลูกค้า');
    const keep = p.keep === 'vil' ? 'vil' : 'fund', keepAmt = r2(T - amt), oldKey = qKey(b), G = gIds(b).map(id => gObj(db, id)).filter(Boolean);
    G.forEach(g => notifyGuide(db, g, b, 'cancel'));
    b.guideId = null; b.guide2Id = null; b.trip = 'unassigned'; b.manual = false; b.rlock = [];
    b.status = 'cancelled'; b.cancelReason = 'ยกเลิกและคืนเงิน'; b.cancelledAt = nowISO();
    b.refund = { amt, keep, keepAmt, reason, to, st: 'pending', at: nowISO(), by: db.$actor.id, byName: db.$actor.name };
    if (b.qn != null) rerunFrom(db, oldKey); // คืนตำแหน่งในคิวไกด์
    notifyCustomer(db, b, 'refund_ok');
    log(db, 'refund', `ยกเลิกและคืนเงิน ${b.code} คืน ${baht(amt)}${keepAmt ? ` · ส่วนที่ไม่คืน ${baht(keepAmt)} → ${keep === 'vil' ? 'ส่วนกลางหมู่บ้าน' : 'กองทุนดำเนินงาน'}` : ''} · ${reason}${G.length ? ` · ยกเลิกงานไกด์ ${G.map(g => g.firstName).join(', ')}` : ''}`);
    return { msg: `ยกเลิกแล้ว — รอโอนคืน ${baht(amt)} (ดูที่ บัญชี → คืนเงิน)` };
  },
  refundPay(db, p) {
    need(db.$actor, 'refundPay'); const b = byId(db, p.id), r = b.refund; if (!r || r.st !== 'pending') fail('รายการนี้ไม่ได้รอโอนคืน');
    if (str(p.to, 200)) r.to = str(p.to, 200); if (!r.to) fail('กรุณาใส่บัญชี/พร้อมเพย์ที่โอนคืนลูกค้า');
    const date = /^\d{4}-\d{2}-\d{2}$/.test(p.date || '') ? p.date : today(); if (date > today()) fail('วันที่โอนต้องไม่เกินวันนี้');
    const proof = proofOk(p.proof) || fail('กรุณาแนบสลิปการโอนคืน');
    Object.assign(r, { st: 'paid', date, ref: str(p.ref, 80), proof, paidAt: nowISO(), paidBy: db.$actor.id, paidByName: db.$actor.name });
    notifyCustomer(db, b, 'refunded'); log(db, 'refund', `โอนคืนเงินแล้ว ${b.code} ${baht(rfLeft(r))}${r.ref ? ' อ้างอิง ' + r.ref : ''}`);
    return { msg: 'บันทึกการโอนคืนแล้ว — ส่งอีเมลแจ้งลูกค้า' };
  },
  overpayDone(db, p) { // โอนคืนส่วนที่ลูกค้าโอนเกินแล้ว
    need(db.$actor, 'refundPay'); const b = byId(db, p.id), o = b.overpay; if (!o || o.st !== 'pending') fail('รายการนี้ไม่มีเงินโอนเกินรอคืน');
    if (str(p.to, 200)) o.to = str(p.to, 200); if (!o.to) fail('กรุณาใส่บัญชี/พร้อมเพย์ที่โอนคืนลูกค้า');
    const d = /^\d{4}-\d{2}-\d{2}$/.test(p.date || '') ? p.date : today();
    Object.assign(o, { st: 'paid', date: d, ref: str(p.ref, 60), proof: str(p.proof, 300), by: db.$actor.id, byName: db.$actor.name, doneAt: nowISO() });
    log(db, 'refund', `คืนเงินที่ลูกค้าโอนเกิน ${b.code} ${baht(o.amt)}`); return { msg: 'บันทึกการคืนส่วนเกินแล้ว' };
  },
  overpayKeep(db, p) { // ลูกค้าไม่รับคืน (เช่น ให้เป็นค่าบำรุง) → เข้ากองทุน
    need(db.$actor, 'refundApprove'); const b = byId(db, p.id), o = b.overpay; if (!o || o.st !== 'pending') fail('รายการนี้ไม่มีเงินโอนเกินรอคืน');
    Object.assign(o, { st: 'fund', note: str(p.note, 200), by: db.$actor.id, byName: db.$actor.name, doneAt: nowISO() });
    log(db, 'refund', `เงินที่ลูกค้าโอนเกิน ${b.code} ${baht(o.amt)} → กองทุนดำเนินงาน${o.note ? ' (' + o.note + ')' : ''}`); return { msg: 'บันทึกเข้ากองทุนแล้ว' };
  },
  refundVoid(db, p) { // คืนเงินอัตโนมัติจากโปรโมชั่น แต่สลิปยังไม่ได้ตรวจ แล้วพบว่าไม่มีเงินเข้า → ไม่ต้องคืน (ยอดเป็น 0)
    need(db.$actor, 'refundApprove'); const b = byId(db, p.id), r = b.refund;
    if (!b.promo?.conv || !r?.chk || r.st !== 'pending') fail('ใช้ได้เฉพาะรายการคืนเงินจากโปรโมชั่นที่สลิปยังไม่ได้ตรวจ');
    b.refund = null; Object.assign(b, { groupFee: 0, entryTotal: 0, vehicleFee: 0, motoFee: 0, vehicleTotal: 0, shuttleFee: 0, shuttleTotal: 0, shuttleVilFee: 0, shuttleVil: 0, extraGuideFee: 0, extraGuideTotal: 0, total: 0, paidAmount: 0, payFee: 0, paidConfirmedBy: 'โปรโมชั่นเดินฟรี', split: Object.fromEntries(Object.keys(b.split || {}).map(k => [k, 0])) });
    b.promo.noMoney = true; log(db, 'refund', `ไม่มีเงินเข้าจริง ${b.code} — ยกเลิกรายการคืนเงิน ${baht(r.amt)} (การจองยังเป็นเดินฟรี)`);
    return { msg: 'ยกเลิกรายการคืนเงินแล้ว — การจองยังเป็นเดินฟรี' };
  },
  /* ลูกค้ายกเลิกวันเดิมแล้วจองวันใหม่ (ยืนยันชำระการจองใหม่ด้วยเงินเดิม ไม่ได้โอนใหม่) → ย้ายยอดรอคืนไปการจองใหม่ ไม่ต้องโอนคืน (8 ธ.ค.) */
  refundMove(db, p) {
    need(db.$actor, 'refundPay'); const b = byId(db, p.id), r = b.refund;
    if (!r || r.st !== 'pending') fail('รายการนี้ไม่ได้รอโอนคืน'); if (r.mv) fail('รายการนี้ย้ายยอดไปแล้ว');
    const code = str(p.code, 20).toUpperCase(), t = p.to ? byId(db, p.to) : db.bookings.find(x => x.code === code) || fail(`ไม่พบการจอง ${code}`);
    if (t.id === b.id) fail('เลือกการจองใหม่ที่ไม่ใช่การจองเดิม');
    if (t.status !== 'paid' || t.promo || t.refund) fail(`การจอง ${t.code} ต้องเป็นการจองที่ยืนยันชำระแล้ว (ยังไม่ชำระ → กดยืนยันชำระการจองใหม่ก่อน)`);
    const used = r2((t.credits || []).reduce((a, c) => a + (+c.amt || 0), 0)), room = r2((+t.total || 0) - used), left = rfLeft(r);
    if (!(room > 0)) fail(`การจอง ${t.code} รับยอดย้ายครบยอดจองแล้ว`);
    const amt = p.amt === '' || p.amt == null ? Math.min(left, room) : r2(String(p.amt).replace(/,/g, ''));
    if (!(amt > 0) || amt > left) fail(`ยอดที่ย้ายต้องมากกว่า 0 และไม่เกินยอดรอคืน ${baht(left)}`);
    if (amt > room) fail(`ยอดที่ย้ายเกินยอดการจอง ${t.code} (${baht(t.total)}${used ? ` · รับยอดย้ายแล้ว ${baht(used)}` : ''})`);
    r.mv = { amt, to: t.code, toId: t.id, at: nowISO(), by: db.$actor.id, byName: db.$actor.name, note: str(p.note, 200) };
    if (amt >= r2(r.amt)) r.st = 'moved';
    (t.credits ||= []).push({ from: b.code, fromId: b.id, amt, at: r.mv.at });
    const rest = rfLeft(r);
    log(db, 'refund', `ย้ายยอดรอคืน ${b.code} (${b.name}) ${baht(amt)} → การจองใหม่ ${t.code} (${t.name} · ${fmtDateS(t.date)}) — ไม่ต้องโอนคืน${r.st === 'pending' ? ` · เหลือรอโอนคืน ${baht(rest)}` : ''}`);
    return { msg: `ย้ายยอด ${baht(amt)} ไปการจอง ${t.code} แล้ว${r.st === 'pending' ? ` · เหลือรอโอนคืน ${baht(rest)}` : ' — ไม่ต้องโอนคืน'}` };
  },
  refundMoveUndo(db, p) {
    need(db.$actor, 'acctRev'); const b = byId(db, p.id), r = b.refund; if (!r?.mv) fail('รายการนี้ไม่ได้ย้ายยอด');
    if (r.st === 'paid') fail('โอนคืนส่วนที่เหลือไปแล้ว — ยกเลิกการยืนยันโอนคืนก่อน');
    const m = r.mv, t = db.bookings.find(x => x.id === m.toId); if (t?.credits) { t.credits = t.credits.filter(c => c.fromId !== b.id); if (!t.credits.length) delete t.credits }
    delete r.mv; r.st = 'pending';
    log(db, 'refund', `ยกเลิกการย้ายยอด ${b.code} ${baht(m.amt)} → ${m.to} (เดิมโดย ${m.byName}) — กลับเป็นรอโอนคืน ${baht(r.amt)}`);
    return { msg: 'ยกเลิกการย้ายยอดแล้ว — กลับเป็นรอโอนคืน' };
  },
  refundPayUndo(db, p) {
    need(db.$actor, 'acctRev'); const b = byId(db, p.id), r = b.refund; if (!r || r.st !== 'paid') fail('รายการนี้ยังไม่ได้โอนคืน');
    log(db, 'refund', `ยกเลิกการยืนยันโอนคืน ${b.code} ${baht(r.amt)} (เดิมโดย ${r.paidByName})`);
    ['date', 'ref', 'proof', 'paidAt', 'paidBy', 'paidByName'].forEach(k => delete r[k]); r.st = 'pending';
    return { msg: 'กลับเป็นรอโอนคืนแล้ว' };
  },
  /* ----- กระทบยอดธนาคาร · ปิดงวดรายเดือน ----- */
  acctRecon(db, p) {
    need(db.$actor, 'acctClose'); acctOn(db); const A = db.acct, ym = String(p.ym || '');
    if (!/^\d{4}-\d{2}$/.test(ym) || ym < A.start.slice(0, 7) || ym > ymNow()) fail('เดือนไม่ถูกต้อง');
    if (A.per?.[ym]?.closed) fail('งวดนี้ปิดแล้ว');
    if (p.stmt === '' || p.stmt == null || !Number.isFinite(+String(p.stmt).replace(/,/g, ''))) fail('กรุณากรอกยอดคงเหลือตาม statement');
    const stmt = r2(String(p.stmt).replace(/,/g, '')), sys = walEnd(A, ym).bank, proof = proofOk(p.proof) || A.per?.[ym]?.proof || '';
    (A.per ||= {})[ym] = { ...(A.per[ym] || {}), stmt, sys, diff: r2(stmt - sys), proof, recAt: nowISO(), recBy: db.$actor.name };
    log(db, 'acct', `กระทบยอดธนาคาร ${ym}: statement ${baht(stmt)} · ตามระบบ ${baht(sys)} · ผลต่าง ${baht(r2(stmt - sys))}`);
    return { msg: Math.abs(stmt - sys) < 0.005 ? 'ยอดตรงกัน ✓ ปิดงวดได้' : `บันทึกแล้ว — ผลต่าง ${baht(r2(stmt - sys))}` };
  },
  acctClose(db, p) {
    need(db.$actor, 'acctClose'); acctOn(db); const A = db.acct, ym = String(p.ym || ''), st = A.start.slice(0, 7);
    if (!/^\d{4}-\d{2}$/.test(ym) || ym < st) fail('เดือนไม่ถูกต้อง'); if (ym >= ymNow()) fail('ปิดงวดได้หลังสิ้นเดือนแล้วเท่านั้น');
    const P = A.per?.[ym]; if (P?.closed) fail('งวดนี้ปิดแล้ว'); if (!P || P.stmt == null) fail('กรุณากระทบยอดกับ statement ธนาคารก่อน');
    for (let m = st; m < ym; m = addDays(m + '-28', 5).slice(0, 7)) if (!A.per?.[m]?.closed) fail(`กรุณาปิดงวด ${m} ก่อน (ปิดเรียงตามเดือน)`);
    const sys = walEnd(A, ym).bank, diff = r2(P.stmt - sys), note = str(p.note, 300);
    if (Math.abs(diff) >= 0.005 && !note) fail(`ยอดยังไม่ตรง (ผลต่าง ${baht(diff)}) — บันทึกรายการที่ขาดก่อน หรืออธิบายผลต่างเพื่อปิดงวด`);
    Object.assign(P, { closed: true, sys, diff, note, wal: walEnd(A, ym), closedAt: nowISO(), closedBy: db.$actor.name });
    log(db, 'acct', `ปิดงวด ${ym}: ธนาคารตามระบบ ${baht(sys)} · statement ${baht(P.stmt)}${diff ? ` · ผลต่าง ${baht(diff)} (${note})` : ''}`);
    return { msg: `ปิดงวด ${ym} แล้ว` };
  },
  acctReopen(db, p) {
    need(db.$actor, 'acctRev'); acctOn(db); const A = db.acct, ym = String(p.ym || ''), P = A.per?.[ym];
    if (!P?.closed) fail('งวดนี้ยังไม่ได้ปิด'); if (Object.entries(A.per).some(([m, x]) => m > ym && x.closed)) fail('ต้องเปิดงวดล่าสุดก่อน (เปิดย้อนเรียงจากเดือนล่าสุด)');
    const reason = str(p.reason, 200) || fail('กรุณาใส่เหตุผล');
    P.closed = false; (P.reopen ||= []).push({ at: nowISO(), by: db.$actor.name, reason });
    log(db, 'acct', `เปิดงวด ${ym} กลับ · ${reason}`); return { msg: `เปิดงวด ${ym} แล้ว` };
  },
  /* ----- ล้างข้อมูลเพื่อเริ่มใหม่ (ผู้ดูแลระบบสูงสุด · ควรดาวน์โหลดไฟล์สำรองก่อน) — การตั้งค่า/เนื้อหาเว็บไม่ถูกล้าง ----- */
  resetData(db, p) {
    if (db.$actor.role !== 'superadmin') fail('เฉพาะผู้ดูแลระบบสูงสุด');
    if (String(p.confirm || '').trim() !== 'ล้างข้อมูล') fail('พิมพ์คำว่า “ล้างข้อมูล” เพื่อยืนยัน');
    const parts = new Set((Array.isArray(p.parts) ? p.parts : []).filter(x => ['bookings', 'logs', 'guides', 'users'].includes(x)));
    if (!parts.size) fail('กรุณาเลือกข้อมูลที่จะล้าง');
    if (parts.has('guides') && !parts.has('bookings')) fail('ล้างรายชื่อไกด์ต้องล้างการจองด้วย (การจองอ้างอิงไกด์อยู่)');
    const sum = [], drop = [];
    if (parts.has('bookings')) {
      sum.push(`การจอง ${db.bookings.length} รายการ`); if (db.acct) sum.push(`สมุดบัญชี ${db.acct.n || 0} รายการ`);
      db.bookings = []; db.seq = 1000; db.rotSeq = 0; db.lastGuideId = null; db.lastReminder = '';
      db.acct = null; db.$ledgerReset = true; db.$r2Wipe = ['slips/', 'trips/', 'acct/']; // สลิป · รูปกลุ่ม · หลักฐานบัญชี
    }
    if (parts.has('guides')) {
      sum.push(`ไกด์ ${db.guides.length} คน`); db.users.filter(u => u.role === 'guide').forEach(u => drop.push(u.id));
      db.guides = []; db.unavail = []; db.users = db.users.filter(u => u.role !== 'guide'); db.rotSeq = 0; db.lastGuideId = null;
    }
    if (parts.has('users')) {
      const L = db.users.filter(u => u.id !== db.$actor.id); sum.push(`ผู้ใช้หลังบ้าน ${L.length} คน`); L.forEach(u => drop.push(u.id));
      db.users = db.users.filter(u => u.id === db.$actor.id);
    }
    if (parts.has('logs')) { sum.push('บันทึกการใช้งาน + แจ้งเตือน'); db.audit = []; db.notifications = []; db.$wipeLogs = true }
    db.$dropUsers = drop;
    log(db, 'reset', `ล้างข้อมูลเพื่อเริ่มใหม่: ${sum.join(' · ')} (เก็บการตั้งค่าและเนื้อหาเว็บไว้)`);
    return { msg: 'ล้างข้อมูลเรียบร้อยแล้ว' };
  },
  /* ----- ผู้ใช้หลังบ้านผูก LINE รับแจ้งเตือน (เมนู ฉัน) ----- */
  lineCode(db) { // รหัสผูก 6 ตัว อายุ 30 นาที → ส่งข้อความ "ผูกหลังบ้าน XXXXXX" ใน LINE OA
    const u = db.users.find(x => x.id === db.$actor.id); if (!u || u.role === 'guide') fail('เมนูนี้สำหรับผู้ใช้หลังบ้าน');
    if (!String(db.settings.lineOa || '').trim().startsWith('@')) fail('ยังไม่ได้ตั้งค่า LINE OA ของชุมชน — ผู้ดูแลระบบตั้งได้ที่ 🧭 มอบหมายงานไกด์ → ผูก LINE');
    u.lineCode = linkCode(); u.lineCodeExp = Date.now() + 30 * 60e3;
    return { code: u.lineCode, oa: String(db.settings.lineOa).trim() };
  },
  lineMeSave(db, p) {
    const u = db.users.find(x => x.id === db.$actor.id) || fail('ไม่พบผู้ใช้');
    u.lineEv = Object.fromEntries(Object.keys(STAFF_EV).map(k => [k, !!p[k]]));
    return { msg: 'บันทึกการแจ้งเตือนแล้ว' };
  },
  lineMeTest(db) {
    const u = db.users.find(x => x.id === db.$actor.id) || fail('ไม่พบผู้ใช้'); if (!u.lineUserId) fail('ยังไม่ได้ผูก LINE');
    db.$notify.push({ id: uid(), at: nowISO(), guideId: null, bookingId: '', channel: 'line', to: u.lineUserId, toLabel: u.name, message: `[ผาแง่ม] 🔔 ทดสอบแจ้งเตือน\nคุณ${u.name} จะได้รับแจ้งเตือนจากระบบหลังบ้านทาง LINE นี้`, status: 'pending' });
    return { msg: 'ส่งข้อความทดสอบแล้ว — ดูใน LINE' };
  },
  lineMeUnlink(db, p) { // ผู้ใช้ยกเลิกเอง หรือผู้ดูแลระบบสูงสุดยกเลิกให้ (p.id)
    const id = p.id && db.$actor.role === 'superadmin' ? p.id : db.$actor.id, u = db.users.find(x => x.id === id) || fail('ไม่พบผู้ใช้');
    u.lineUserId = ''; log(db, 'user', `ยกเลิกการผูก LINE ของ ${u.name}`); return { msg: 'ยกเลิกการผูก LINE แล้ว' };
  },
  /* ----- ผู้รับแจ้งเตือน LINE เพิ่มเติม (เช่น ประธานกลุ่ม เหรัญญิก — ไม่ต้องมีบัญชีหลังบ้าน) · ส่งลิงก์/QR ให้ผู้รับกดผูกเอง (รหัสอายุ 7 วัน) ----- */
  rcptAdd(db, p) {
    need(db.$actor, 'lineRcpt'); const oa = String(db.settings.lineOa || '').trim();
    if (!oa.startsWith('@')) fail('ยังไม่ได้ตั้งค่า LINE OA ของชุมชน — ตั้งได้ที่ 🧭 มอบหมายงานไกด์ → ผูก LINE');
    const L = db.settings.lineRcpt ||= []; if (L.length >= 30) fail('เพิ่มผู้รับได้สูงสุด 30 คน');
    const name = str(p.name, 60) || fail('กรุณาใส่ชื่อผู้รับ');
    const r = { id: 'r' + uid(), name, ev: Object.fromEntries(Object.keys(STAFF_EV).map(k => [k, p[k] !== false && p[k] !== 'false'])), lineUserId: '', code: linkCode(), codeExp: Date.now() + 7 * 864e5, at: nowISO(), by: db.$actor.name };
    L.push(r); log(db, 'user', `เพิ่มผู้รับแจ้งเตือน LINE: ${name}`);
    return { msg: `เพิ่ม ${name} แล้ว — ส่งลิงก์ผูก LINE ให้ผู้รับ`, id: r.id, code: r.code, oa, name };
  },
  rcptCode(db, p) { // สร้างรหัสผูกใหม่ (เช่น รหัสเดิมหมดอายุ หรือเปลี่ยนเครื่อง/บัญชี LINE)
    need(db.$actor, 'lineRcpt'); const r = (db.settings.lineRcpt || []).find(x => x.id === p.id) || fail('ไม่พบผู้รับ');
    r.code = linkCode(); r.codeExp = Date.now() + 7 * 864e5;
    return { id: r.id, code: r.code, oa: String(db.settings.lineOa || '').trim(), name: r.name };
  },
  rcptSave(db, p) {
    need(db.$actor, 'lineRcpt'); const r = (db.settings.lineRcpt || []).find(x => x.id === p.id) || fail('ไม่พบผู้รับ');
    if (p.name != null) r.name = str(p.name, 60) || r.name;
    if (p.ev) r.ev = Object.fromEntries(Object.keys(STAFF_EV).map(k => [k, !!p.ev[k]]));
    return { msg: 'บันทึกแล้ว' };
  },
  rcptTest(db, p) {
    need(db.$actor, 'lineRcpt'); const r = (db.settings.lineRcpt || []).find(x => x.id === p.id) || fail('ไม่พบผู้รับ'); if (!r.lineUserId) fail('ผู้รับยังไม่ได้ผูก LINE');
    db.$notify.push({ id: uid(), at: nowISO(), guideId: null, bookingId: '', channel: 'line', to: r.lineUserId, toLabel: r.name + ' (ผู้รับเพิ่มเติม)', message: `[ผาแง่ม] 🔔 ทดสอบแจ้งเตือน\nคุณ${r.name} จะได้รับแจ้งเตือนจากระบบจองผาแง่มทาง LINE นี้`, status: 'pending' });
    return { msg: `ส่งข้อความทดสอบถึง ${r.name} แล้ว` };
  },
  rcptDel(db, p) {
    need(db.$actor, 'lineRcpt'); const L = db.settings.lineRcpt || [], r = L.find(x => x.id === p.id) || fail('ไม่พบผู้รับ');
    db.settings.lineRcpt = L.filter(x => x !== r); log(db, 'user', `ลบผู้รับแจ้งเตือน LINE: ${r.name}`); return { msg: `ลบ ${r.name} แล้ว` };
  },
};
