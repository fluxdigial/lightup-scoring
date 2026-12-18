import { Hono } from 'hono';

type Role = 'admin' | 'judge';
type User = { id: string; username: string; displayName: string; role: Role };
type Env = { DB: D1Database; ASSETS: Fetcher; APP_NAME: string; SESSION_SECRET: string; SETUP_SECRET?: string };
type Vars = { user: User };
const app = new Hono<{ Bindings: Env; Variables: Vars }>();
app.onError((err, c) => {
  const msg = err instanceof Error ? `${err.name}: ${err.message}` : String(err); console.error('API error:', msg);
  if (/no such (column|table)/i.test(msg)) return c.json({ error: 'Cơ sở dữ liệu chưa được nâng cấp lên phiên bản mới. Hãy chạy “npm run db:remote” rồi tải lại trang.' }, 500);
  return c.json({ error: 'Lỗi máy chủ. Vui lòng thử lại sau ít phút.' }, 500);
});
app.use('*', async (c, next) => { await next(); c.header('X-Content-Type-Options', 'nosniff'); c.header('Referrer-Policy', 'strict-origin-when-cross-origin'); c.header('X-Frame-Options', 'DENY'); c.header('Permissions-Policy', 'camera=(), microphone=(), geolocation=()'); c.header('Strict-Transport-Security', 'max-age=31536000; includeSubDomains'); });
const uid = () => crypto.randomUUID();
const enc = new TextEncoder();
const b64 = (b: ArrayBuffer) => btoa(String.fromCharCode(...new Uint8Array(b))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
const unb64 = (s: string) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), x => x.charCodeAt(0));
const fail = (c: any, error: string, status = 400) => c.json({ error }, status);
const validDriveUrl = (value: unknown) => {
  if (!value) return '';
  try { const u = new URL(String(value)); return ['https:', 'http:'].includes(u.protocol) && ['drive.google.com', 'docs.google.com', 'youtube.com', 'www.youtube.com', 'm.youtube.com', 'youtu.be'].includes(u.hostname) ? u.toString() : null; }
  catch { return null; }
};
async function hashPassword(password: string, salt = crypto.getRandomValues(new Uint8Array(16))) {
  const key = await crypto.subtle.importKey('raw', enc.encode(password), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', salt, iterations: 100000, hash: 'SHA-256' }, key, 256);
  return `${b64(salt.buffer as ArrayBuffer)}.${b64(bits)}`;
}
async function verifyPassword(password: string, stored: string) {
  const [salt] = stored.split('.');
  if (!salt) return false;
  return (await hashPassword(password, unb64(salt))) === stored;
}
async function sign(payload: object, secret: string) {
  const body = b64(enc.encode(JSON.stringify(payload)).buffer as ArrayBuffer);
  const key = await crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const signature = await crypto.subtle.sign('HMAC', key, enc.encode(body));
  return `${body}.${b64(signature)}`;
}
async function readSession(token: string, secret: string) {
  try {
    const [body, signature] = token.split('.'); if (!body || !signature) return null;
    const key = await crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['verify']);
    if (!await crypto.subtle.verify('HMAC', key, unb64(signature), enc.encode(body))) return null;
    const data = JSON.parse(new TextDecoder().decode(unb64(body)));
    return data.exp > Date.now() ? data : null;
  } catch { return null; }
}
function cookie(c: any) { return (c.req.header('Cookie') || '').split(';').map((x: string) => x.trim()).find((x: string) => x.startsWith('lu_session='))?.slice('lu_session='.length); }

// Same-origin protection for cookie-authenticated writes.
app.use('/api/*', async (c, next) => {
  if (['POST', 'PUT', 'PATCH', 'DELETE'].includes(c.req.method) && !c.req.path.endsWith('/setup/admin')) {
    const origin = c.req.header('Origin');
    if (origin) {
      try { if (new URL(origin).host !== new URL(c.req.url).host) return fail(c, 'Yêu cầu không hợp lệ.', 403); }
      catch { return fail(c, 'Yêu cầu không hợp lệ.', 403); }
    }
  }
  const token = cookie(c);
  if (token && c.env.SESSION_SECRET) {
    const session = await readSession(token, c.env.SESSION_SECRET);
    if (session?.user?.id) {
      const row = await c.env.DB.prepare('SELECT id, username, display_name, role, active FROM users WHERE id=?').bind(session.user.id).first<any>();
      if (row?.active) c.set('user', { id: row.id, username: row.username, displayName: row.display_name, role: row.role });
    }
  }
  await next();
});
const current = (c: any): User | undefined => c.get('user');
const requireRole = (role: Role | 'any') => async (c: any, next: any) => {
  const user = current(c);
  if (!user) return fail(c, 'Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.', 401);
  if (role !== 'any' && user.role !== role) return fail(c, 'Bạn không có quyền thực hiện thao tác này.', 403);
  await next();
};
const audit = async (db: D1Database, actor: string, action: string, targetType: string, targetId: string, details: unknown) => {
  await db.prepare('INSERT INTO audit_logs(id,actor_id,action,target_type,target_id,details) VALUES(?,?,?,?,?,?)')
    .bind(uid(), actor, action, targetType, targetId, JSON.stringify(details ?? {})).run();
};

app.get('/api/health', c => c.json({ ok: true, app: c.env.APP_NAME || 'LIGHT UP Scoring' }));
app.get('/api/round-mode', requireRole('any'), async c => {
  const row = await c.env.DB.prepare("SELECT value FROM app_settings WHERE key='active_round'").first<any>();
  return c.json({ activeRound: row?.value === 'final' ? 'final' : 'preliminary' });
});
app.put('/api/round-mode', requireRole('admin'), async c => {
  const b = await c.req.json<any>(); const activeRound = String(b.activeRound || '');
  if (!['preliminary', 'final'].includes(activeRound)) return fail(c, 'Chế độ vòng thi không hợp lệ.');
  await c.env.DB.prepare("INSERT INTO app_settings(key,value,updated_at) VALUES('active_round',?,CURRENT_TIMESTAMP) ON CONFLICT(key) DO UPDATE SET value=excluded.value,updated_at=CURRENT_TIMESTAMP").bind(activeRound).run();
  await audit(c.env.DB, current(c)!.id, 'set_active_round', 'setting', 'active_round', { activeRound });
  return c.json({ ok: true, activeRound });
});
app.post('/api/setup/admin', async c => {
    const configuredSecret = c.env.SETUP_SECRET;
  const suppliedSecret = c.req.header('x-setup-secret');

  if (!configuredSecret || suppliedSecret !== configuredSecret)
    return fail(c, 'Không được phép.', 403);
  if (!c.env.SETUP_SECRET || c.req.header('x-setup-secret') !== c.env.SETUP_SECRET) return fail(c, 'Không được phép.', 403);
  const b = await c.req.json<any>();
  const username = String(b.username || '').trim().toLowerCase();
  const displayName = String(b.displayName || '').trim();
  const password = String(b.password || '');
  if (!/^[a-z0-9._-]{3,40}$/.test(username) || !displayName || password.length < 12) return fail(c, 'Tên đăng nhập 3–40 ký tự; mật khẩu tối thiểu 12 ký tự.');
  const count = await c.env.DB.prepare("SELECT COUNT(*) AS n FROM users WHERE role='admin'").first<any>();
  if (Number(count?.n) > 0) return fail(c, 'Tài khoản Admin đã được khởi tạo.', 409);
  await c.env.DB.prepare('INSERT INTO users(id,username,display_name,password_hash,role) VALUES(?,?,?,?,?)')
    .bind(uid(), username, displayName, await hashPassword(password), 'admin').run();
  return c.json({ ok: true, message: 'Đã tạo Admin. Hãy xóa SETUP_SECRET ngay sau đó.' }, 201);
});
app.post('/api/login', async c => {
  const b = await c.req.json<any>();
  const username = String(b.username || '').trim().toLowerCase();
  const ip = c.req.header('CF-Connecting-IP') || 'unknown';
  const attemptKey = `${username}:${ip}`;
  await c.env.DB.prepare("DELETE FROM login_attempts WHERE window_started < datetime('now','-30 days')").run();
  const attempt = await c.env.DB.prepare('SELECT failures, window_started FROM login_attempts WHERE attempt_key=?').bind(attemptKey).first<any>();
  if (attempt && Number(attempt.failures) >= 8 && Date.now() - Date.parse(attempt.window_started + ' UTC') < 15 * 60 * 1000) return fail(c, 'Bạn đã đăng nhập sai quá nhiều lần. Vui lòng thử lại sau 15 phút.', 429);
  const row = await c.env.DB.prepare('SELECT id,username,display_name,password_hash,role,active FROM users WHERE username=?').bind(username).first<any>();
  const ok = !!row && !!row.active && await verifyPassword(String(b.password || ''), row.password_hash);
  if (!ok) {
    await c.env.DB.prepare(`INSERT INTO login_attempts(attempt_key,failures,window_started) VALUES(?,1,CURRENT_TIMESTAMP)
      ON CONFLICT(attempt_key) DO UPDATE SET failures=CASE WHEN (julianday('now')-julianday(window_started))*86400>900 THEN 1 ELSE failures+1 END,
      window_started=CASE WHEN (julianday('now')-julianday(window_started))*86400>900 THEN CURRENT_TIMESTAMP ELSE window_started END`).bind(attemptKey).run();
    return fail(c, 'Tên đăng nhập hoặc mật khẩu không đúng.', 401);
  }
  await c.env.DB.prepare('DELETE FROM login_attempts WHERE attempt_key=?').bind(attemptKey).run();
  const user: User = { id: row.id, username: row.username, displayName: row.display_name, role: row.role };
  const token = await sign({ user, exp: Date.now() + 8 * 60 * 60 * 1000 }, c.env.SESSION_SECRET);
  c.header('Set-Cookie', `lu_session=${token}; HttpOnly; Secure; SameSite=Strict; Path=/; Max-Age=28800`);
  return c.json({ user });
});
app.post('/api/logout', c => { c.header('Set-Cookie', 'lu_session=; HttpOnly; Secure; SameSite=Strict; Path=/; Max-Age=0'); return c.json({ ok: true }); });
app.get('/api/me', requireRole('any'), c => c.json({ user: current(c) }));
app.get('/api/notifications', requireRole('admin'), async c => {
  const [items, unread] = await Promise.all([
    c.env.DB.prepare('SELECT id,type,message,created_at,read_at FROM notifications ORDER BY created_at DESC,id DESC LIMIT 30').all<any>(),
    c.env.DB.prepare('SELECT COUNT(*) AS n FROM notifications WHERE read_at IS NULL').first<any>()
  ]);
  return c.json({ items: items.results, unread: Number(unread?.n || 0) });
});
app.post('/api/notifications/read', requireRole('admin'), async c => {
  await c.env.DB.prepare('UPDATE notifications SET read_at=CURRENT_TIMESTAMP WHERE read_at IS NULL').run();
  return c.json({ ok: true });
});
app.get('/api/reference', requireRole('any'), async c => {
  const [categories, rounds] = await Promise.all([c.env.DB.prepare('SELECT * FROM categories ORDER BY name').all(), c.env.DB.prepare('SELECT * FROM rounds ORDER BY name').all()]);
  return c.json({ categories: categories.results, rounds: rounds.results });
});
app.get('/api/entries', requireRole('any'), async c => {
  const u = current(c)!;
  if (u.role === 'admin') {
    const result = await c.env.DB.prepare('SELECT e.*,c.name category_name,r.name round_name FROM entries e JOIN categories c ON c.id=e.category_id JOIN rounds r ON r.id=e.round_id WHERE e.deleted_at IS NULL ORDER BY e.entry_code').all();
    return c.json(result.results);
  }
  const mode = await c.env.DB.prepare("SELECT value FROM app_settings WHERE key='active_round'").first<any>();
  const activeRound = mode?.value === 'final' ? 'final' : 'preliminary';
  const result = await c.env.DB.prepare(`SELECT e.*,c.name category_name,r.name round_name,
    COALESCE(s.status,'not_started') score_status,s.total_score my_score,s.submitted_at my_submitted_at,
    CASE WHEN a.id IS NULL THEN 0 ELSE 1 END assigned,
    CASE WHEN EXISTS(SELECT 1 FROM entries f WHERE f.source_entry_id=e.id AND f.round_id='final') THEN 1 ELSE 0 END round_locked
    FROM entries e JOIN categories c ON c.id=e.category_id JOIN rounds r ON r.id=e.round_id
    LEFT JOIN assignments a ON a.entry_id=e.id AND a.judge_id=?
    LEFT JOIN submissions s ON s.entry_id=e.id AND s.judge_id=?
    WHERE e.status='active' AND e.deleted_at IS NULL AND e.round_id=? AND a.id IS NOT NULL ORDER BY e.entry_code`).bind(u.id, u.id, activeRound).all<any>();
  const hide = ({ penalty, source_entry_id, representative_phone, representative_email, ...rest }: any) => ({ ...rest, can_score: Number(rest.assigned) === 1 && Number(rest.round_locked) !== 1 });
  return c.json(result.results.map(hide));
});
app.get('/api/judge/history', requireRole('judge'), async c => {
  const u = current(c)!;
  const mode = await c.env.DB.prepare("SELECT value FROM app_settings WHERE key='active_round'").first<any>();
  const activeRound = mode?.value === 'final' ? 'final' : 'preliminary';
  const result = await c.env.DB.prepare(`SELECT e.id,e.entry_code,e.title,e.contestant_name,e.school,e.category_id,e.round_id,e.level,e.video_url,e.status,e.board,e.entry_type,
    cat.name category_name,r.name round_name,s.status score_status,s.total_score my_score,s.submitted_at my_submitted_at,
    CASE WHEN EXISTS(SELECT 1 FROM entries f WHERE f.source_entry_id=e.id AND f.round_id='final') THEN 1 ELSE 0 END round_locked,
    1 assigned,0 can_score
    FROM entries e JOIN categories cat ON cat.id=e.category_id JOIN rounds r ON r.id=e.round_id
    JOIN assignments a ON a.entry_id=e.id AND a.judge_id=?
    JOIN submissions s ON s.entry_id=e.id AND s.judge_id=a.judge_id AND s.status='submitted'
    WHERE e.deleted_at IS NULL AND e.round_id=? ORDER BY s.submitted_at DESC`).bind(u.id, activeRound).all();
  return c.json(result.results);
});
app.get('/api/entries/:id/criteria', requireRole('any'), async c => {
  const e = await c.env.DB.prepare('SELECT * FROM entries WHERE id=?').bind(c.req.param('id')).first<any>();
  if (!e || (e.deleted_at && current(c)!.role !== 'admin')) return fail(c, 'Không tìm thấy tiết mục.', 404);
  const u = current(c)!;
  let assigned = false; let activeRound = 'preliminary';
  if (u.role === 'judge') {
    const [a, mode] = await Promise.all([
      c.env.DB.prepare('SELECT id FROM assignments WHERE judge_id=? AND entry_id=?').bind(u.id, e.id).first(),
      c.env.DB.prepare("SELECT value FROM app_settings WHERE key='active_round'").first<any>()
    ]);
    assigned = !!a; activeRound = mode?.value === 'final' ? 'final' : 'preliminary';
    if (!assigned) return fail(c, 'Bạn chưa được phân công tiết mục này.', 403);
  }
  const [criteria, submission] = await Promise.all([
    c.env.DB.prepare('SELECT * FROM criteria WHERE category_id=? AND round_id=? ORDER BY sort_order').bind(e.category_id, e.round_id).all(),
    c.env.DB.prepare('SELECT * FROM submissions WHERE entry_id=? AND judge_id=?').bind(e.id, u.id).first<any>()
  ]);
  let details: any[] = [];
  if (submission) { const d = await c.env.DB.prepare('SELECT criterion_id,score FROM score_details WHERE submission_id=?').bind(submission.id).all(); details = d.results as any[]; }
  const { penalty: _p, source_entry_id: _s, representative_phone: _rp, representative_email: _re, ...entryPublic } = e;
  const roundLocked = u.role === 'judge' ? !!(await c.env.DB.prepare("SELECT 1 AS locked FROM entries WHERE source_entry_id=? AND round_id='final' LIMIT 1").bind(e.id).first()) : false;
  const canScore = assigned && e.round_id === activeRound && !roundLocked;
  return c.json({ entry: u.role === 'admin' ? e : { ...entryPublic, round_locked: roundLocked, assigned, can_score: canScore }, canScore: u.role === 'judge' && canScore, criteria: criteria.results, submission: submission ? { ...submission, details } : null });
});
const BOARDS = ['A', 'B', 'C'];
const normBoard = (value: unknown, level: unknown): string => {
  const flat = (x: unknown) => String(x ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/gi, 'd').toLowerCase().trim();
  const v = flat(value); const m = v.match(/^(?:bang\s*)?([abc])$/) || v.match(/bang\s*([abc])\b/);
  if (m) return m[1].toUpperCase();
  const t = `${v} ${flat(level)}`;
  if (/thcs|trung hoc co so|co so/.test(t)) return 'B';
  if (/thpt|pho thong/.test(t)) return 'C';
  if (/tieu hoc|tieu|(^|\s)th(\s|$)/.test(t)) return 'A';
  return '';
};
const round2 = (x: number) => Math.round((x + Number.EPSILON) * 100) / 100;
const INPUT_ERRORS = ['Link video', 'bảng thi', 'Điểm trừ', 'Email người đại diện', 'Hình thức dự thi'];
const normEntryType = (value: unknown): string => {
  const v = String(value ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/gi, 'd').toLowerCase().trim();
  if (!v) return 'individual';
  if (/^(nhom|doi|tap the|group|team)$/.test(v)) return 'group';
  if (/^(ca nhan|individual|solo)$/.test(v)) return 'individual';
  throw new Error('Hình thức dự thi chỉ nhận “Cá nhân” hoặc “Nhóm”.');
};
const dbFail = (err: any, fallback: string) => {
  const m = String(err?.message || '');
  if (/no such column/i.test(m) && /entry_type/i.test(m)) return 'Database chưa được cập nhật: cần chạy migration 0011_entry_type.sql (npm run db:remote cho Cloudflare, npm run db:local cho máy local) rồi thử lại.';
  return m ? `${fallback} (${m.replace(/^D1_ERROR:\s*/i, '').slice(0, 200)})` : fallback;
};
const isInputError = (err: any) => INPUT_ERRORS.some(k => String(err?.message || '').includes(k));
async function validateEntry(db: D1Database, b: any) {
  const entryCode = String(b.entryCode || '').trim().toUpperCase();
  const title = String(b.title || '').trim();
  const contestantName = String(b.contestantName || '').trim();
  const categoryId = String(b.categoryId || '');
  const roundId = String(b.roundId || '');
  const videoUrl = validDriveUrl(b.videoUrl);
  const representativePhone = String(b.representativePhone || '').trim();
  const representativeEmail = String(b.representativeEmail || '').trim().toLowerCase();
  const entryType = normEntryType(b.entryType);
  if (representativeEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(representativeEmail)) throw new Error('Email người đại diện không hợp lệ.');
  if (!entryCode || !contestantName || !['singing', 'dance'].includes(categoryId) || !['preliminary', 'final'].includes(roundId)) throw new Error('Thiếu hoặc sai thông tin bắt buộc.');
  if (videoUrl === null) throw new Error('Link video phải là đường dẫn Google Drive hoặc YouTube hợp lệ.');
  const board = normBoard(b.board, b.level);
  if (!BOARDS.includes(board)) throw new Error('Chưa xác định được bảng thi. Hãy chọn Bảng A (Tiểu học), B (THCS) hoặc C (THPT).');
  let penalty: number | null = null;
  if (b.penalty !== undefined && b.penalty !== null && b.penalty !== '') { penalty = Number(b.penalty); if (!Number.isFinite(penalty) || penalty < 0 || penalty > 5) throw new Error('Điểm trừ vượt thời lượng phải từ 0 đến 5.'); }
  return { entryCode, title, contestantName, school: String(b.school || '').trim(), categoryId, roundId, level: String(b.level || '').trim(), videoUrl, board, penalty, representativePhone, representativeEmail, entryType };
}
app.post('/api/entries', requireRole('admin'), async c => {
  const b = await c.req.json<any>();
  try {
    const e = await validateEntry(c.env.DB, b); const id = uid();
    await c.env.DB.prepare('INSERT INTO entries(id,entry_code,title,contestant_name,school,category_id,round_id,level,video_url,board,penalty,representative_phone,representative_email,entry_type) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?)')
      .bind(id, e.entryCode, e.title, e.contestantName, e.school, e.categoryId, e.roundId, e.level, e.videoUrl, e.board, e.penalty ?? 0, e.representativePhone, e.representativeEmail, e.entryType).run();
    await audit(c.env.DB, current(c)!.id, 'create_entry', 'entry', id, { entryCode: e.entryCode });
    return c.json({ id, ok: true }, 201);
  } catch (err: any) { return fail(c, isInputError(err) ? err.message : dbFail(err, 'Không thể lưu. Kiểm tra mã tiết mục có bị trùng không.')); }
});
app.put('/api/entries/:id', requireRole('admin'), async c => {
  const b = await c.req.json<any>();
  try {
    const e = await validateEntry(c.env.DB, b);
    const existing = await c.env.DB.prepare('SELECT category_id,round_id,penalty,deleted_at FROM entries WHERE id=?').bind(c.req.param('id')).first<any>();
    if (!existing || existing.deleted_at) return fail(c, 'Không tìm thấy tiết mục.', 404);
    const hasScores = await c.env.DB.prepare('SELECT id FROM submissions WHERE entry_id=? LIMIT 1').bind(c.req.param('id')).first();
    if (hasScores && (existing.category_id !== e.categoryId || existing.round_id !== e.roundId)) return fail(c, 'Không thể đổi hạng mục hoặc vòng thi sau khi đã phát sinh phiếu chấm.');
    await c.env.DB.prepare('UPDATE entries SET entry_code=?,title=?,contestant_name=?,school=?,category_id=?,round_id=?,level=?,video_url=?,board=?,penalty=?,status=?,representative_phone=?,representative_email=?,entry_type=? WHERE id=?')
      .bind(e.entryCode, e.title, e.contestantName, e.school, e.categoryId, e.roundId, e.level, e.videoUrl, e.board, e.penalty ?? Number(existing.penalty || 0), b.status === 'withdrawn' ? 'withdrawn' : 'active', e.representativePhone, e.representativeEmail, e.entryType, c.req.param('id')).run();
    await audit(c.env.DB, current(c)!.id, 'update_entry', 'entry', c.req.param('id'), { entryCode: e.entryCode });
    return c.json({ ok: true });
  } catch (err: any) { return fail(c, isInputError(err) ? err.message : dbFail(err, 'Không thể cập nhật tiết mục.')); }
});
// ───── Xóa mềm (Thùng rác): tiết mục biến mất khỏi mọi danh sách, nhưng phiếu chấm và điểm vẫn được giữ nguyên ─────
const idList = (v: unknown): string[] => (Array.isArray(v) ? Array.from(new Set(v.map(String))) : []);
const inList = (n: number) => Array(n).fill('?').join(',');
async function trashEntries(c: any, ids: string[]) {
  const db = c.env.DB as D1Database;
  const rows = (await db.prepare(`SELECT id,entry_code,title,contestant_name,source_entry_id FROM entries WHERE id IN (${inList(ids.length)}) AND deleted_at IS NULL`).bind(...ids).all<any>()).results as any[];
  if (!rows.length) return fail(c, 'Không tìm thấy tiết mục cần xóa (có thể đã nằm trong Thùng rác).', 404);
  const rowIds = rows.map(r => r.id); const selected = new Set(rowIds);
  const copies = (await db.prepare(`SELECT id,source_entry_id,entry_code FROM entries WHERE source_entry_id IN (${inList(rowIds.length)}) AND deleted_at IS NULL`).bind(...rowIds).all<any>()).results as any[];
  const counts = new Map<string, number>(((await db.prepare(`SELECT entry_id,COUNT(*) n FROM submissions WHERE entry_id IN (${inList(rowIds.length)}) GROUP BY entry_id`).bind(...rowIds).all<any>()).results as any[]).map(x => [x.entry_id, Number(x.n)]));
  const blocked: { code: string; reason: string }[] = []; const deletable: any[] = [];
  for (const r of rows) {
    const copy = copies.find(x => x.source_entry_id === r.id && !selected.has(x.id));
    if (copy) blocked.push({ code: r.entry_code, reason: `đã có bản vòng Chung kết ${copy.entry_code}, hãy xóa bản chung kết trước` }); else deletable.push(r);
  }
  if (!deletable.length) return fail(c, `Không thể xóa: ${blocked.map(b => `${b.code} (${b.reason})`).join('; ')}.`, 409);
  try {
    await db.batch(deletable.map(r => db.prepare('UPDATE entries SET deleted_at=CURRENT_TIMESTAMP,deleted_meta=?,entry_code=?,source_entry_id=NULL WHERE id=? AND deleted_at IS NULL')
      .bind(JSON.stringify({ code: r.entry_code, source: r.source_entry_id || null }), `${r.entry_code}~xoa~${String(r.id).replace(/-/g, '').slice(0, 8)}`, r.id)));
  } catch { return fail(c, 'Không thể xóa tiết mục. Hãy tải lại trang và thử lại.', 409); }
  const withScores = deletable.filter(r => (counts.get(r.id) || 0) > 0).length;
  await audit(db, current(c)!.id, 'delete_entries', 'entries', deletable.length === 1 ? deletable[0].id : 'bulk', { count: deletable.length, withScores, codes: deletable.slice(0, 40).map(r => r.entry_code) });
  return c.json({ ok: true, deleted: deletable.length, withScores, blocked });
}
app.post('/api/entries/bulk-delete', requireRole('admin'), async c => {
  const ids = idList((await c.req.json<any>()).ids);
  if (ids.length < 1 || ids.length > 100) return fail(c, 'Mỗi lần chọn từ 1 đến 100 tiết mục để xóa.');
  return trashEntries(c, ids);
});
app.delete('/api/entries/:id', requireRole('admin'), async c => trashEntries(c, [c.req.param('id')]));
app.get('/api/entries/trash', requireRole('admin'), async c => {
  const rows = await c.env.DB.prepare(`SELECT e.id,e.entry_code,e.title,e.contestant_name,e.school,e.board,e.category_id,e.round_id,e.deleted_at,e.deleted_meta,c.name category_name,r.name round_name,
    (SELECT COUNT(*) FROM submissions s WHERE s.entry_id=e.id) submission_count,
    (SELECT ROUND(AVG(s.total_score),2) FROM submissions s WHERE s.entry_id=e.id AND s.status='submitted') avg_score
    FROM entries e JOIN categories c ON c.id=e.category_id JOIN rounds r ON r.id=e.round_id WHERE e.deleted_at IS NOT NULL ORDER BY e.deleted_at DESC`).all<any>();
  const scores = await c.env.DB.prepare(`SELECT s.entry_id,u.display_name judge_name,s.total_score,s.status,s.submitted_at FROM submissions s JOIN users u ON u.id=s.judge_id JOIN entries e ON e.id=s.entry_id WHERE e.deleted_at IS NOT NULL ORDER BY e.deleted_at DESC,s.submitted_at`).all<any>();
  const entries = (rows.results as any[]).map(({ deleted_meta, ...r }) => ({ ...r, original_code: parseJson(deleted_meta).code || String(r.entry_code).split('~xoa~')[0] }));
  return c.json({ entries, scores: scores.results });
});
app.post('/api/entries/restore', requireRole('admin'), async c => {
  const ids = idList((await c.req.json<any>()).ids);
  if (ids.length < 1 || ids.length > 100) return fail(c, 'Chọn từ 1 đến 100 tiết mục để khôi phục.');
  const db = c.env.DB; const rows = (await db.prepare(`SELECT id,entry_code,deleted_meta FROM entries WHERE id IN (${inList(ids.length)}) AND deleted_at IS NOT NULL`).bind(...ids).all<any>()).results as any[];
  if (!rows.length) return fail(c, 'Không tìm thấy tiết mục trong Thùng rác.', 404);
  const statements: D1PreparedStatement[] = []; const blocked: { code: string; reason: string }[] = []; const restored: string[] = [];
  for (const r of rows) {
    const meta = parseJson(r.deleted_meta); const code = String(meta.code || String(r.entry_code).split('~xoa~')[0]);
    const clash = await db.prepare('SELECT id FROM entries WHERE entry_code=? AND id<>?').bind(code, r.id).first();
    if (clash) { blocked.push({ code, reason: 'mã tiết mục đã được dùng cho tiết mục khác' }); continue; }
    let source: string | null = meta.source || null;
    if (source) { const used = await db.prepare('SELECT id FROM entries WHERE source_entry_id=?').bind(source).first(); if (used) source = null; }
    statements.push(db.prepare('UPDATE entries SET deleted_at=NULL,deleted_meta=NULL,entry_code=?,source_entry_id=? WHERE id=? AND deleted_at IS NOT NULL').bind(code, source, r.id)); restored.push(code);
  }
  if (!statements.length) return fail(c, `Không thể khôi phục: ${blocked.map(b => `${b.code} (${b.reason})`).join('; ')}.`, 409);
  try { await db.batch(statements); } catch { return fail(c, 'Không thể khôi phục. Hãy tải lại trang và thử lại.', 409); }
  await audit(db, current(c)!.id, 'restore_entries', 'entries', restored.length === 1 ? ids[0] : 'bulk', { count: restored.length, codes: restored.slice(0, 40) });
  return c.json({ ok: true, restored: restored.length, blocked });
});
app.post('/api/entries/purge', requireRole('admin'), async c => {
  const ids = idList((await c.req.json<any>()).ids);
  if (ids.length < 1 || ids.length > 100) return fail(c, 'Chọn từ 1 đến 100 tiết mục.');
  const db = c.env.DB; const rows = (await db.prepare(`SELECT id,entry_code,deleted_meta,(SELECT COUNT(*) FROM submissions s WHERE s.entry_id=entries.id) n FROM entries WHERE id IN (${inList(ids.length)}) AND deleted_at IS NOT NULL`).bind(...ids).all<any>()).results as any[];
  if (!rows.length) return fail(c, 'Không tìm thấy tiết mục trong Thùng rác.', 404);
  const ok = rows.filter(r => Number(r.n) === 0); const blocked = rows.filter(r => Number(r.n) > 0).map(r => ({ code: parseJson(r.deleted_meta).code || r.entry_code, reason: 'đã có phiếu chấm, dữ liệu điểm được giữ lại' }));
  if (!ok.length) return fail(c, 'Các tiết mục đã chọn đều có phiếu chấm nên được giữ lại trong Thùng rác để bảo toàn điểm. Bạn chỉ có thể khôi phục chúng.', 409);
  try { await db.batch(ok.flatMap(r => [db.prepare('DELETE FROM assignments WHERE entry_id=?').bind(r.id), db.prepare('DELETE FROM entries WHERE id=? AND deleted_at IS NOT NULL').bind(r.id)])); }
  catch { return fail(c, 'Không thể xóa vĩnh viễn. Hãy tải lại trang và thử lại.', 409); }
  await audit(db, current(c)!.id, 'purge_entries', 'entries', 'bulk', { count: ok.length, codes: ok.slice(0, 40).map(r => parseJson(r.deleted_meta).code || r.entry_code) });
  return c.json({ ok: true, purged: ok.length, blocked });
});
app.post('/api/entries/import', requireRole('admin'), async c => {
  const b = await c.req.json<any>();
  if (!Array.isArray(b.entries) || b.entries.length < 1 || b.entries.length > 500) return fail(c, 'Mỗi lần nhập từ 1 đến 500 tiết mục.');
  // Quy chế nhập: kiểm tra từng dòng độc lập. Dòng thiếu/sai dữ liệu bắt buộc bị bỏ qua, các dòng hợp lệ vẫn được nhập.
  const skipped: { line: number; code: string; reason: string }[] = [];
  const valid: any[] = [];
  const existing = new Set<string>(((await c.env.DB.prepare('SELECT entry_code FROM entries').all<any>()).results as any[]).map(x => String(x.entry_code).toUpperCase()));
  const seen = new Set<string>();
  for (const item of b.entries) {
    const line = Number(item?.line) || 0; const code = String(item?.entryCode || '').trim();
    try {
      const e = await validateEntry(c.env.DB, item);
      if (seen.has(e.entryCode)) skipped.push({ line, code, reason: 'mã tiết mục bị trùng trong file' });
      else if (existing.has(e.entryCode)) skipped.push({ line, code, reason: 'mã tiết mục đã tồn tại trong hệ thống' });
      else { seen.add(e.entryCode); valid.push(e); }
    } catch (err: any) { skipped.push({ line, code, reason: String(err?.message || 'dữ liệu không hợp lệ').replace(/\.$/, '') }); }
  }
  if (valid.length) {
    try {
      const statements = valid.map(e => c.env.DB.prepare('INSERT INTO entries(id,entry_code,title,contestant_name,school,category_id,round_id,level,video_url,board,penalty,representative_phone,representative_email,entry_type) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?)')
        .bind(uid(), e.entryCode, e.title, e.contestantName, e.school, e.categoryId, e.roundId, e.level, e.videoUrl, e.board, e.penalty ?? 0, e.representativePhone, e.representativeEmail, e.entryType));
      await c.env.DB.batch(statements);
    } catch (err: any) { return fail(c, dbFail(err, 'Không nhập được dữ liệu. Chưa nhập dòng nào.')); }
  }
  await audit(c.env.DB, current(c)!.id, 'import_entries', 'entries', 'bulk', { count: valid.length, skipped: skipped.length });
  return c.json({ ok: true, imported: valid.length, skipped }, 201);
});
app.post('/api/users/judges', requireRole('admin'), async c => {
  const b = await c.req.json<any>(); const username = String(b.username || '').trim().toLowerCase(); const displayName = String(b.displayName || '').trim(); const password = String(b.password || '');
  if (!/^[a-z0-9._-]{3,40}$/.test(username) || !displayName || password.length < 12) return fail(c, 'Tên đăng nhập 3–40 ký tự; mật khẩu tối thiểu 12 ký tự.');
  try {
    const id = uid(); await c.env.DB.prepare("INSERT INTO users(id,username,display_name,password_hash,role) VALUES(?,?,?,?, 'judge')").bind(id, username, displayName, await hashPassword(password)).run();
    await audit(c.env.DB, current(c)!.id, 'create_judge', 'user', id, { username, displayName }); return c.json({ id, ok: true }, 201);
  } catch { return fail(c, 'Tên đăng nhập đã tồn tại.'); }
});
app.get('/api/users/judges', requireRole('admin'), async c => { const r = await c.env.DB.prepare("SELECT id,username,display_name,active,created_at FROM users WHERE role='judge' ORDER BY display_name").all(); return c.json(r.results); });
app.patch('/api/users/judges/:id', requireRole('admin'), async c => {
  const b = await c.req.json<any>(); const id = c.req.param('id');
  if (typeof b.active !== 'boolean') return fail(c, 'Thiếu trạng thái tài khoản.');
  const active = b.active ? 1 : 0;
  const judge = await c.env.DB.prepare("SELECT id,display_name FROM users WHERE id=? AND role='judge'").bind(id).first<any>();
  if (!judge) return fail(c, 'Không tìm thấy giám khảo.', 404);
  const pending = await c.env.DB.prepare("SELECT COUNT(*) AS n FROM assignments a LEFT JOIN submissions s ON s.entry_id=a.entry_id AND s.judge_id=a.judge_id AND s.status='submitted' WHERE a.judge_id=? AND s.id IS NULL").bind(id).first<any>();
  await c.env.DB.prepare("UPDATE users SET active=? WHERE id=? AND role='judge'").bind(active, id).run();
  await audit(c.env.DB, current(c)!.id, active ? 'activate_judge' : 'deactivate_judge', 'user', id, { pending: active ? 0 : Number(pending?.n || 0) });
  return c.json({ ok: true, pending: Number(pending?.n || 0) });
});
app.put('/api/users/judges/:id', requireRole('admin'), async c => {
  const id = c.req.param('id'); const b = await c.req.json<any>();
  const judge = await c.env.DB.prepare("SELECT id,username,display_name FROM users WHERE id=? AND role='judge'").bind(id).first<any>();
  if (!judge) return fail(c, 'Không tìm thấy giám khảo.', 404);
  const username = String(b.username || '').trim().toLowerCase(); const displayName = String(b.displayName || '').trim(); const password = String(b.password || '');
  if (!/^[a-z0-9._-]{3,40}$/.test(username) || !displayName) return fail(c, 'Họ tên không được trống; tên đăng nhập 3–40 ký tự (a-z, 0-9, . _ -).');
  if (password && password.length < 12) return fail(c, 'Mật khẩu mới tối thiểu 12 ký tự.');
  try {
    if (password) await c.env.DB.prepare("UPDATE users SET username=?,display_name=?,password_hash=? WHERE id=? AND role='judge'").bind(username, displayName, await hashPassword(password), id).run();
    else await c.env.DB.prepare("UPDATE users SET username=?,display_name=? WHERE id=? AND role='judge'").bind(username, displayName, id).run();
  } catch { return fail(c, 'Tên đăng nhập đã tồn tại.'); }
  await audit(c.env.DB, current(c)!.id, 'update_judge', 'user', id, { username, displayName, previousUsername: judge.username, previousDisplayName: judge.display_name, passwordReset: !!password });
  return c.json({ ok: true });
});
app.delete('/api/users/judges/:id', requireRole('admin'), async c => {
  const id = c.req.param('id');
  const judge = await c.env.DB.prepare("SELECT id,username,display_name FROM users WHERE id=? AND role='judge'").bind(id).first<any>();
  if (!judge) return fail(c, 'Không tìm thấy giám khảo.', 404);
  const sub = await c.env.DB.prepare('SELECT COUNT(*) AS n FROM submissions WHERE judge_id=?').bind(id).first<any>();
  if (Number(sub?.n) > 0) return fail(c, 'Giám khảo đã có phiếu chấm nên không thể xóa để bảo toàn dữ liệu điểm. Hãy dùng chức năng Khóa tài khoản.', 409);
  try {
    await c.env.DB.batch([
      c.env.DB.prepare('DELETE FROM assignments WHERE judge_id=?').bind(id),
      c.env.DB.prepare("DELETE FROM users WHERE id=? AND role='judge'").bind(id)
    ]);
  } catch { return fail(c, 'Không thể xóa giám khảo (có thể vừa phát sinh phiếu chấm). Hãy tải lại trang và thử lại.', 409); }
  await audit(c.env.DB, current(c)!.id, 'delete_judge', 'user', id, { username: judge.username, displayName: judge.display_name });
  return c.json({ ok: true });
});
app.post('/api/assignments', requireRole('admin'), async c => {
  const b = await c.req.json<any>();
  try {
    const judge = await c.env.DB.prepare("SELECT id FROM users WHERE id=? AND role='judge' AND active=1").bind(b.judgeId).first();
    const entry = await c.env.DB.prepare("SELECT id FROM entries WHERE id=? AND status='active' AND deleted_at IS NULL").bind(b.entryId).first();
    if (!judge || !entry) return fail(c, 'Giám khảo hoặc tiết mục không hợp lệ.');
    await c.env.DB.prepare('INSERT INTO assignments(id,judge_id,entry_id) VALUES(?,?,?)').bind(uid(), b.judgeId, b.entryId).run();
    await audit(c.env.DB, current(c)!.id, 'assign_judge', 'entry', b.entryId, { judgeId: b.judgeId }); return c.json({ ok: true }, 201);
  } catch { return fail(c, 'Phân công đã tồn tại hoặc dữ liệu không hợp lệ.'); }
});
app.post('/api/assignments/bulk', requireRole('admin'), async c => {
  const b = await c.req.json<any>(); const categoryId = String(b.categoryId || ''); const roundId = String(b.roundId || '');
  if (categoryId && !['singing', 'dance'].includes(categoryId)) return fail(c, 'Hạng mục không hợp lệ.');
  if (roundId && !['preliminary', 'final'].includes(roundId)) return fail(c, 'Vòng thi không hợp lệ.');
  try {
    const judge = await c.env.DB.prepare("SELECT id FROM users WHERE id=? AND role='judge' AND active=1").bind(b.judgeId).first();
    if (!judge) return fail(c, 'Giám khảo không hợp lệ hoặc đã bị khóa.');
    const args: string[] = [b.judgeId];
    let sql = "INSERT OR IGNORE INTO assignments(id,judge_id,entry_id) SELECT lower(hex(randomblob(16))),?,id FROM entries WHERE status='active' AND deleted_at IS NULL";
    if (categoryId) { sql += ' AND category_id=?'; args.push(categoryId); }
    if (roundId) { sql += ' AND round_id=?'; args.push(roundId); }
    const res = await c.env.DB.prepare(sql).bind(...args).run();
    const added = Number(res.meta?.changes || 0);
    await audit(c.env.DB, current(c)!.id, 'assign_judge_bulk', 'user', b.judgeId, { categoryId: categoryId || 'all', roundId: roundId || 'all', added });
    return c.json({ ok: true, added }, 201);
  } catch { return fail(c, 'Không thể phân công hàng loạt.'); }
});
app.delete('/api/assignments/:id', requireRole('admin'), async c => {
  const a = await c.env.DB.prepare('SELECT id,entry_id,judge_id FROM assignments WHERE id=?').bind(c.req.param('id')).first<any>();
  if (!a) return fail(c, 'Không tìm thấy phân công.', 404);
  const s = await c.env.DB.prepare("SELECT id FROM submissions WHERE entry_id=? AND judge_id=? LIMIT 1").bind(a.entry_id, a.judge_id).first();
  if (s) return fail(c, 'Không thể gỡ phân công đã có phiếu nộp.');
  await c.env.DB.prepare('DELETE FROM assignments WHERE id=?').bind(a.id).run();
  await audit(c.env.DB, current(c)!.id, 'remove_assignment', 'entry', a.entry_id, { judgeId: a.judge_id }); return c.json({ ok: true });
});
app.get('/api/assignments', requireRole('admin'), async c => { const r = await c.env.DB.prepare('SELECT a.id,a.judge_id,a.entry_id,u.display_name judge_name,u.active judge_active,e.entry_code,e.title FROM assignments a JOIN users u ON u.id=a.judge_id JOIN entries e ON e.id=a.entry_id AND e.deleted_at IS NULL ORDER BY e.entry_code,u.display_name').all(); return c.json(r.results); });
app.post('/api/submissions/:entryId', requireRole('judge'), async c => {
  const u = current(c)!; const entryId = c.req.param('entryId'); const b = await c.req.json<any>();
  const assignment = await c.env.DB.prepare("SELECT e.category_id,e.round_id,EXISTS(SELECT 1 FROM entries f WHERE f.source_entry_id=e.id AND f.round_id='final') AS round_locked FROM assignments a JOIN entries e ON e.id=a.entry_id WHERE a.judge_id=? AND a.entry_id=? AND e.status='active' AND e.deleted_at IS NULL").bind(u.id, entryId).first<any>();
  if (!assignment) return fail(c, 'Bạn chưa được phân công tiết mục này.', 403);
  const mode = await c.env.DB.prepare("SELECT value FROM app_settings WHERE key='active_round'").first<any>();
  const activeRound = mode?.value === 'final' ? 'final' : 'preliminary';
  if (assignment.round_id !== activeRound) return fail(c, 'Vòng thi này hiện không được Admin kích hoạt. Bạn chỉ có thể xem dữ liệu.', 403);
  if (Number(assignment.round_locked) === 1) return fail(c, 'Thí sinh đã được Admin chuyển vào vòng Chung kết. Lượt chấm Sơ loại chỉ còn quyền xem.', 403);
  const existing = await c.env.DB.prepare('SELECT id,status FROM submissions WHERE judge_id=? AND entry_id=?').bind(u.id, entryId).first<any>();
  if (existing?.status === 'submitted') return fail(c, 'Phiếu đã nộp và đang bị khóa.', 409);
  const criteria = await c.env.DB.prepare('SELECT id,max_score FROM criteria WHERE category_id=? AND round_id=? ORDER BY sort_order').bind(assignment.category_id, assignment.round_id).all<any>();
  if (!Array.isArray(b.scores) || b.scores.length !== criteria.results.length) return fail(c, 'Vui lòng chấm đủ tất cả tiêu chí.');
  const maxMap = new Map<string, number>(); for (const x of criteria.results as any[]) maxMap.set(String(x.id), Number(x.max_score)); const seen = new Set<string>(); let total = 0;
  for (const item of b.scores) {
    const id = String(item.criterionId || ''); const score = Number(item.score); const max = maxMap.get(id);
    if (max === undefined || seen.has(id) || !Number.isInteger(score) || score < 0 || score > max) return fail(c, 'Có điểm không hợp lệ. Hãy kiểm tra lại từng tiêu chí.');
    seen.add(id); total += score;
  }
  if (seen.size !== criteria.results.length) return fail(c, 'Vui lòng chấm đủ tất cả tiêu chí.');
  const sid = existing?.id || uid(); let previous: any = null;
  if (existing) {
    const old = await c.env.DB.prepare('SELECT total_score,comment,submitted_at FROM submissions WHERE id=?').bind(sid).first<any>();
    const oldDetails = await c.env.DB.prepare('SELECT criterion_id,score FROM score_details WHERE submission_id=?').bind(sid).all(); previous = { ...old, details: oldDetails.results };
  }
  const statements: D1PreparedStatement[] = [];
  if (existing) {
    statements.push(c.env.DB.prepare('DELETE FROM score_details WHERE submission_id=?').bind(sid));
    statements.push(c.env.DB.prepare("UPDATE submissions SET total_score=?,comment=?,status='submitted',submitted_at=CURRENT_TIMESTAMP,reopened_at=NULL,reopen_reason=NULL WHERE id=? AND status='reopened'").bind(total, String(b.comment || '').slice(0, 2000), sid));
  } else {
    statements.push(c.env.DB.prepare("INSERT INTO submissions(id,judge_id,entry_id,total_score,comment,status) VALUES(?,?,?,?,?,'submitted')").bind(sid, u.id, entryId, total, String(b.comment || '').slice(0, 2000)));
  }
  for (const item of b.scores) statements.push(c.env.DB.prepare('INSERT INTO score_details(id,submission_id,criterion_id,score) VALUES(?,?,?,?)').bind(uid(), sid, item.criterionId, Number(item.score)));
  statements.push(c.env.DB.prepare('INSERT INTO audit_logs(id,actor_id,action,target_type,target_id,details) VALUES(?,?,?,?,?,?)').bind(uid(), u.id, existing ? 'resubmit_after_reopen' : 'submit', 'submission', sid, JSON.stringify({ total, previous })));
  try { await c.env.DB.batch(statements); } catch { return fail(c, 'Không thể nộp phiếu. Hãy tải lại trang và liên hệ Ban Tổ chức nếu lỗi tiếp diễn.', 409); }

  // Gửi thông báo cho Admin sau khi phiếu đã được ghi nhận thành công.
  try {
    const info = await c.env.DB.prepare(`SELECT e.entry_code,e.contestant_name,e.title,u.display_name judge_name,
      (SELECT COUNT(*) FROM assignments WHERE entry_id=e.id) assigned_count,
      (SELECT COUNT(*) FROM submissions WHERE entry_id=e.id AND status='submitted') submitted_count
      FROM entries e JOIN users u ON u.id=? WHERE e.id=?`).bind(u.id, entryId).first<any>();
    if (info) {
      const message = `Giám khảo ${info.judge_name} vừa gửi phiếu chấm cho ${info.contestant_name} (${info.entry_code} · ${info.title}).`;
      const notificationStatements = [
        c.env.DB.prepare('INSERT INTO notifications(id,type,message) VALUES(?,?,?)').bind(uid(), 'submission', message)
      ];
      if (Number(info.assigned_count) > 0 && Number(info.assigned_count) === Number(info.submitted_count)) {
        notificationStatements.push(c.env.DB.prepare('INSERT INTO notifications(id,type,message) VALUES(?,?,?)')
          .bind(uid(), 'entry_complete', `Thí sinh ${info.contestant_name} (${info.entry_code}) đã đủ ${info.submitted_count}/${info.assigned_count} phiếu chấm của giám khảo.`));
      }
      await c.env.DB.batch(notificationStatements);
    }
  } catch {
    // Không làm mất phiếu chấm nếu phần thông báo gặp lỗi tạm thời.
  }
  return c.json({ ok: true, total, submittedAt: new Date().toISOString() });
});
app.post('/api/submissions/:id/reopen', requireRole('admin'), async c => {
  const b = await c.req.json<any>(); const reason = String(b.reason || '').trim(); if (!reason) return fail(c, 'Bắt buộc nhập lý do mở lại phiếu.');
  const r = await c.env.DB.prepare("UPDATE submissions SET status='reopened',reopened_at=CURRENT_TIMESTAMP,reopen_reason=? WHERE id=? AND status='submitted'").bind(reason.slice(0, 1000), c.req.param('id')).run();
  if (!r.meta.changes) return fail(c, 'Không tìm thấy phiếu đã nộp.', 404);
  await audit(c.env.DB, current(c)!.id, 'reopen', 'submission', c.req.param('id'), { reason }); return c.json({ ok: true });
});
app.post('/api/entries/promote', requireRole('admin'), async c => {
  const b = await c.req.json<any>();
  const ids: string[] = Array.isArray(b.entryIds) ? Array.from(new Set(b.entryIds.map(String))) : [];
  if (ids.length < 1 || ids.length > 100) return fail(c, 'Chọn từ 1 đến 100 tiết mục để đưa vào chung kết.');
  const marks = ids.map(() => '?').join(',');
  const src = await c.env.DB.prepare(`SELECT * FROM entries WHERE id IN (${marks})`).bind(...ids).all<any>();
  if (src.results.length !== ids.length) return fail(c, 'Có tiết mục không tồn tại.', 404);
  for (const e of src.results as any[]) {
    if (e.deleted_at) return fail(c, `Tiết mục ${parseJson(e.deleted_meta).code || e.entry_code} đang nằm trong Thùng rác.`);
    if (e.round_id !== 'preliminary') return fail(c, `Tiết mục ${e.entry_code} không thuộc vòng sơ loại.`);
    if (e.status !== 'active') return fail(c, `Tiết mục ${e.entry_code} đã rút lui, không thể đưa vào chung kết.`);
    if (!BOARDS.includes(e.board)) return fail(c, `Tiết mục ${e.entry_code} chưa có bảng thi. Hãy cập nhật bảng thi trước.`);
  }
  const already = await c.env.DB.prepare(`SELECT e.entry_code FROM entries e WHERE e.source_entry_id IN (${marks})`).bind(...ids).all<any>();
  if (already.results.length) return fail(c, `Đã đưa vào chung kết trước đó: ${(already.results as any[]).map(x => x.entry_code.replace(/-CK\d*$/, '')).join(', ')}.`, 409);
  const codes = new Set<string>(((await c.env.DB.prepare('SELECT entry_code FROM entries').all<any>()).results as any[]).map(x => x.entry_code));
  const statements: D1PreparedStatement[] = []; const created: { id: string; code: string }[] = [];
  for (const e of src.results as any[]) {
    let code = `${e.entry_code}-CK`; for (let n = 2; codes.has(code); n++) code = `${e.entry_code}-CK${n}`;
    codes.add(code); const nid = uid(); created.push({ id: nid, code });
    statements.push(c.env.DB.prepare("INSERT INTO entries(id,entry_code,title,contestant_name,school,category_id,round_id,level,video_url,board,penalty,source_entry_id,representative_phone,representative_email,entry_type) VALUES(?,?,?,?,?,?,'final',?,?,?,0,?,?,?,?)")
      .bind(nid, code, e.title, e.contestant_name, e.school, e.category_id, e.level, e.video_url, e.board, e.id, e.representative_phone || '', e.representative_email || '', e.entry_type || 'individual'));
  }
  try { await c.env.DB.batch(statements); } catch { return fail(c, 'Không thể tạo tiết mục chung kết. Hãy tải lại trang và thử lại.', 409); }
  await audit(c.env.DB, current(c)!.id, 'promote_entries', 'entries', 'bulk', { count: created.length, codes: created.map(x => x.code), judgesReassigned: false });
  return c.json({ ok: true, promoted: created.length }, 201);
});
app.get('/api/ranking', requireRole('admin'), async c => {
  const db = c.env.DB;
  const [ents, asg, subs, dets, decisions] = await Promise.all([
    db.prepare("SELECT e.id,e.entry_code,e.title,e.contestant_name,e.school,e.status,e.board,e.penalty,e.category_id,e.round_id,e.source_entry_id,c.name category_name,r.name round_name FROM entries e JOIN categories c ON c.id=e.category_id JOIN rounds r ON r.id=e.round_id WHERE e.status='active' AND e.deleted_at IS NULL").all<any>(),
    db.prepare('SELECT a.entry_id,COUNT(DISTINCT a.judge_id) n FROM assignments a JOIN users u ON u.id=a.judge_id WHERE u.active=1 AND u.role=\'judge\' GROUP BY a.entry_id').all<any>(),
    db.prepare("SELECT s.id,s.entry_id,s.total_score FROM submissions s JOIN assignments a ON a.entry_id=s.entry_id AND a.judge_id=s.judge_id WHERE s.status='submitted'").all<any>(),
    db.prepare("SELECT d.submission_id,d.score,cr.sort_order FROM score_details d JOIN criteria cr ON cr.id=d.criterion_id JOIN submissions s ON s.id=d.submission_id WHERE s.status='submitted' AND cr.sort_order<=3").all<any>(),
    db.prepare('SELECT group_key, ordered_entry_ids FROM ranking_decisions').all<any>()
  ]);
  const assigned = new Map<string, number>((asg.results as any[]).map(x => [x.entry_id, Number(x.n)]));
  const subsBy = new Map<string, any[]>(); for (const x of subs.results as any[]) { if (!subsBy.has(x.entry_id)) subsBy.set(x.entry_id, []); subsBy.get(x.entry_id)!.push(x); }
  const detBy = new Map<string, Map<number, number>>(); for (const d of dets.results as any[]) { if (!detBy.has(d.submission_id)) detBy.set(d.submission_id, new Map()); detBy.get(d.submission_id)!.set(Number(d.sort_order), Number(d.score)); }
  // Thể lệ III.5.3: điểm tiết mục = trung bình tổng điểm các giám khảo; từ 5 giám khảo trở lên thì bỏ 1 phiếu cao nhất và 1 phiếu thấp nhất.
  const rows: any[] = (ents.results as any[]).map(e => {
    const mine = subsBy.get(e.id) || []; const assignedCount = assigned.get(e.id) || 0; const submittedCount = mine.length;
    let used = [...mine].sort((a, b) => Number(a.total_score) - Number(b.total_score)); if (used.length >= 5) used = used.slice(1, -1);
    const mean = used.length ? used.reduce((t, x) => t + Number(x.total_score), 0) / used.length : null;
    const tb = [1, 2, 3].map(k => used.length ? round2(used.reduce((t, x) => t + (detBy.get(x.id)?.get(k) ?? 0), 0) / used.length) : 0);
    const penalty = Number(e.penalty || 0); const raw = mean === null ? null : round2(mean);
    return { ...e, penalty, assigned_count: assignedCount, submitted_count: submittedCount, trimmed: mine.length - used.length,
      raw_average: raw, average_score: raw === null ? null : round2(raw - penalty), tiebreak: tb.slice(0, e.category_id === 'dance' ? 3 : 2),
      required_judges: e.round_id === 'final' ? 5 : 3, official: submittedCount >= (e.round_id === 'final' ? 5 : 3), rank: null, tie: false, tie_group_key: null, manually_resolved: false };
  });
  // Thể lệ III.5.3: bằng điểm thì xét lần lượt tiêu chí phân định (Hát: phát âm, nhạc cảm; Nhảy: kỹ thuật, cảm nhạc, sáng tạo).
  const baseCmp = (a: any, b: any) => { const d = Number(b.average_score) - Number(a.average_score); if (d) return d; for (let i = 0; i < a.tiebreak.length; i++) { const t = Number(b.tiebreak[i] || 0) - Number(a.tiebreak[i] || 0); if (t) return t; } return 0; };
  const decisionMap = new Map<string, string[]>((decisions.results as any[]).map(x => [x.group_key, JSON.parse(x.ordered_entry_ids || '[]')]));
  const groupBy = (keyFn: (x: any) => string) => { const m = new Map<string, any[]>(); for (const x of rows) { const k = keyFn(x); if (!m.has(k)) m.set(k, []); m.get(k)!.push(x); } return m; };
  for (const g of groupBy(x => `${x.category_id}|${x.round_id}`).values()) {
    const eligible = g.filter(x => x.official);
    const tieGroups = groupByFor(eligible, x => `${x.category_id}|${x.round_id}|${x.average_score}|${x.tiebreak.join(',')}`);
    for (const [key, members] of tieGroups) if (members.length > 1) {
      const groupKey = key;
      members.forEach(x => x.tie_group_key = groupKey);
      const order = decisionMap.get(groupKey) || [];
      if (members.every(x => order.includes(x.id)) && order.length === members.length) {
        const pos = new Map(order.map((id, i) => [id, i]));
        members.forEach(x => { x.manual_order = pos.get(x.id); x.manually_resolved = true; });
      }
    }
    eligible.sort((a, b) => baseCmp(a, b) || ((a.manual_order ?? 999999) - (b.manual_order ?? 999999)) || a.contestant_name.localeCompare(b.contestant_name, 'vi'));
    eligible.forEach((x, i) => { x.rank = i + 1; x.tie = !!x.tie_group_key && !x.manually_resolved; });
  }
  function groupByFor(list: any[], keyFn: (x: any) => string) { const m = new Map<string, any[]>(); for (const x of list) { const k = keyFn(x); if (!m.has(k)) m.set(k, []); m.get(k)!.push(x); } return m; }
  // Giữ thứ hạng theo bảng riêng cho quy trình chọn tiết mục vào Chung kết; bảng giải thưởng chính vẫn xếp chung toàn hạng mục.
  for (const g of groupByFor(rows.filter(x => x.official), x => `${x.category_id}|${x.round_id}|${x.board}`).values()) {
    const sorted = [...g].sort((a, b) => baseCmp(a, b) || a.contestant_name.localeCompare(b.contestant_name, 'vi'));
    sorted.forEach((x, i) => { if (i > 0 && baseCmp(sorted[i - 1], x) === 0) { x.rank_board = sorted[i - 1].rank_board; x.tie_board = true; sorted[i - 1].tie_board = true; } else { x.rank_board = i + 1; x.tie_board = false; } });
  }
  rows.sort((a, b) => a.category_name.localeCompare(b.category_name, 'vi') || a.round_name.localeCompare(b.round_name, 'vi') || a.entry_code.localeCompare(b.entry_code, 'vi', { numeric: true }));
  return c.json(rows);
});
app.post('/api/ranking/decision', requireRole('admin'), async c => {
  const body = await c.req.json<{ groupKey?: string; orderedEntryIds?: string[]; note?: string }>();
  const groupKey = String(body.groupKey || ''); const ids = Array.isArray(body.orderedEntryIds) ? body.orderedEntryIds.map(String) : [];
  if (!groupKey || ids.length < 2 || new Set(ids).size !== ids.length) return fail(c, 'Dữ liệu phân định không hợp lệ.');
  const rows = await c.env.DB.prepare(`SELECT id,category_id,round_id FROM entries WHERE id IN (${ids.map(() => '?').join(',')}) AND status='active' AND deleted_at IS NULL`).bind(...ids).all<any>();
  if ((rows.results as any[]).length !== ids.length) return fail(c, 'Có tiết mục không hợp lệ hoặc đã bị thay đổi.');
  const first = (rows.results as any[])[0];
  if ((rows.results as any[]).some(x => x.category_id !== first.category_id || x.round_id !== first.round_id)) return fail(c, 'Các tiết mục phải cùng vòng thi và hạng mục.');
  await c.env.DB.prepare(`INSERT INTO ranking_decisions(group_key,category_id,round_id,ordered_entry_ids,note,updated_at) VALUES(?,?,?,?,?,CURRENT_TIMESTAMP) ON CONFLICT(group_key) DO UPDATE SET ordered_entry_ids=excluded.ordered_entry_ids,note=excluded.note,updated_at=CURRENT_TIMESTAMP`).bind(groupKey, first.category_id, first.round_id, JSON.stringify(ids), String(body.note || '')).run();
  await audit(c.env.DB, current(c)!.id, 'ranking_tie_decision', 'ranking', groupKey, { orderedEntryIds: ids, note: String(body.note || '') });
  return c.json({ ok: true });
});
app.get('/api/admin/submissions', requireRole('admin'), async c => {
  const r = await c.env.DB.prepare(`SELECT s.*,u.display_name judge_name,e.entry_code,e.title,e.contestant_name FROM submissions s JOIN users u ON u.id=s.judge_id JOIN entries e ON e.id=s.entry_id WHERE e.deleted_at IS NULL ORDER BY s.submitted_at DESC`).all();
  return c.json(r.results);
});
app.get('/api/admin/submissions/:id', requireRole('admin'), async c => {
  const s = await c.env.DB.prepare('SELECT s.*,u.display_name judge_name,e.entry_code,e.title FROM submissions s JOIN users u ON u.id=s.judge_id JOIN entries e ON e.id=s.entry_id WHERE s.id=?').bind(c.req.param('id')).first<any>();
  if (!s) return fail(c, 'Không tìm thấy phiếu.', 404);
  const details = await c.env.DB.prepare('SELECT d.criterion_id,d.score,c.name,c.max_score FROM score_details d JOIN criteria c ON c.id=d.criterion_id WHERE d.submission_id=? ORDER BY c.sort_order').bind(s.id).all();
  return c.json({ ...s, details: details.results });
});
const parseJson = (s: unknown): any => { try { return JSON.parse(String(s || '{}')); } catch { return {}; } };
app.get('/api/audit', requireRole('admin'), async c => {
  const r = await c.env.DB.prepare('SELECT a.*,u.display_name actor_name FROM audit_logs a JOIN users u ON u.id=a.actor_id ORDER BY a.created_at DESC LIMIT 200').all<any>();
  const [en, us, sb] = await Promise.all([
    c.env.DB.prepare("SELECT id,COALESCE(json_extract(deleted_meta,'$.code'),entry_code) entry_code,title FROM entries").all<any>(),
    c.env.DB.prepare('SELECT id,display_name FROM users').all<any>(),
    c.env.DB.prepare("SELECT s.id,COALESCE(json_extract(e.deleted_meta,'$.code'),e.entry_code) entry_code,e.title,u.display_name judge_name FROM submissions s JOIN entries e ON e.id=s.entry_id JOIN users u ON u.id=s.judge_id").all<any>()]);
  const entries = new Map<string, any>(en.results.map((e: any) => [e.id, e]));
  const users = new Map<string, string>(us.results.map((u: any) => [u.id, u.display_name]));
  const subs = new Map<string, any>(sb.results.map((s: any) => [s.id, s]));
  const entryText = (id: string) => { const e = entries.get(id); return e ? `${e.entry_code} · ${e.title}` : 'một tiết mục không còn tồn tại'; };
  const userText = (id: string) => users.get(id) || 'một tài khoản không còn tồn tại';
  const scopeText = (x: string) => x === 'singing' ? 'tất cả tiết mục Hát' : x === 'dance' ? 'tất cả tiết mục Nhảy' : 'tất cả tiết mục';
  const describe = (a: any): string => {
    const d = parseJson(a.details);
    switch (a.action) {
      case 'create_entry': return `Thêm tiết mục mới ${entryText(a.target_id)}.`;
      case 'update_entry': return `Cập nhật thông tin tiết mục ${entryText(a.target_id)}.`;
      case 'import_entries': return `Nhập ${d.count ?? 0} tiết mục từ file CSV${d.skipped ? ` (bỏ qua ${d.skipped} dòng lỗi)` : ''}.`;
      case 'create_judge': return `Tạo tài khoản giám khảo ${d.displayName || ''} (tên đăng nhập: ${d.username || ''}).`;
      case 'promote_entries': return `Đưa ${d.count ?? 0} tiết mục vào vòng chung kết (chưa phân công giám khảo).`;
      case 'update_judge': return `Cập nhật tài khoản giám khảo ${d.displayName || userText(a.target_id)} (tên đăng nhập: ${d.username || ''})${d.passwordReset ? ', có đặt lại mật khẩu' : ''}.`;
      case 'delete_judge': return `Xóa tài khoản giám khảo ${d.displayName || ''} (tên đăng nhập: ${d.username || ''}).`;
      case 'delete_entries': return `Chuyển ${d.count ?? 0} tiết mục vào Thùng rác${d.withScores ? ` (giữ nguyên điểm của ${d.withScores} tiết mục)` : ''}: ${(d.codes || []).join(', ')}.`;
      case 'restore_entries': return `Khôi phục ${d.count ?? 0} tiết mục từ Thùng rác: ${(d.codes || []).join(', ')}.`;
      case 'purge_entries': return `Xóa vĩnh viễn ${d.count ?? 0} tiết mục khỏi Thùng rác: ${(d.codes || []).join(', ')}.`;
      case 'delete_entry': return `Xóa tiết mục ${d.entryCode || ''} · ${d.title || ''} (thí sinh/nhóm: ${d.contestantName || ''}).`;
      case 'activate_judge': return `Mở khóa tài khoản giám khảo ${userText(a.target_id)}.`;
      case 'deactivate_judge': return `Khóa tài khoản giám khảo ${userText(a.target_id)}${Number(d.pending) > 0 ? ` (còn ${d.pending} tiết mục chưa nộp phiếu)` : ''}.`;
      case 'assign_judge': return `Phân công giám khảo ${userText(d.judgeId)} chấm tiết mục ${entryText(a.target_id)}.`;
      case 'assign_judge_bulk': return Number(d.added) > 0 ? `Phân công hàng loạt: thêm ${d.added} tiết mục (${scopeText(d.categoryId)}${d.roundId === 'final' ? ', vòng Chung kết' : d.roundId === 'preliminary' ? ', vòng Sơ loại' : ''}) cho giám khảo ${userText(a.target_id)}.` : `Phân công hàng loạt cho giám khảo ${userText(a.target_id)}: không có tiết mục mới.`;
      case 'remove_assignment': return `Gỡ phân công giám khảo ${userText(d.judgeId)} khỏi tiết mục ${entryText(a.target_id)}.`;
      case 'submit': { const s = subs.get(a.target_id); return `Giám khảo ${s?.judge_name || a.actor_name} nộp phiếu chấm tiết mục ${s ? `${s.entry_code} · ${s.title}` : 'không xác định'}. Tổng điểm: ${d.total ?? '—'}.`; }
      case 'resubmit_after_reopen': { const s = subs.get(a.target_id); const old = d.previous?.total_score; return `Giám khảo ${s?.judge_name || a.actor_name} nộp lại phiếu chấm tiết mục ${s ? `${s.entry_code} · ${s.title}` : 'không xác định'} sau khi được mở lại. Điểm cũ: ${old ?? '—'} → điểm mới: ${d.total ?? '—'}.`; }
      case 'reopen': { const s = subs.get(a.target_id); return `Mở lại phiếu chấm của giám khảo ${s?.judge_name || 'không xác định'} cho tiết mục ${s ? `${s.entry_code} · ${s.title}` : 'không xác định'}. Lý do: ${d.reason || 'không ghi'}.`; }
      default: return `Thao tác “${a.action}” trên ${a.target_type}.`;
    }
  };
  return c.json(r.results.map((a: any) => ({ ...a, description: describe(a) })));
});
app.get('/api/*', c => fail(c, 'API endpoint không tồn tại.', 404));
app.get('*', c => c.env.ASSETS.fetch(c.req.raw));
export default app;