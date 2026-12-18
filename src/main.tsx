import React, { ReactNode, useEffect, useMemo, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import './style.css';

type User = { id: string; username: string; displayName: string; role: 'admin' | 'judge' };
type Entry = { my_score?: number | null; my_submitted_at?: string | null; id: string; entry_code: string; title: string; contestant_name: string; school: string; category_id: string; round_id: string; category_name: string; round_name: string; level: string; video_url: string; representative_phone?: string; representative_email?: string; entry_type?: string; status: string; score_status?: string; board?: string; penalty?: number; source_entry_id?: string | null; round_locked?: boolean; assigned?: number; can_score?: boolean };
type Judge = { id: string; username: string; display_name: string; active: number };
type Criterion = { id: string; name: string; max_score: number; sort_order: number };
const api = async (path: string, opts: RequestInit = {}): Promise<any> => {
  const headers = new Headers(opts.headers); if (opts.body && !headers.has('Content-Type')) headers.set('Content-Type', 'application/json');
  const response = await fetch(`/api${path}`, { credentials: 'same-origin', ...opts, headers });
  const data: any = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || 'Có lỗi xảy ra.');
  return data;
};
const BOARD_NAMES: Record<string, string> = { A: 'Bảng A · Tiểu học', B: 'Bảng B · THCS', C: 'Bảng C · THPT' };
const normBoardClient = (value: unknown, level: unknown): string => {
  const flat = (x: unknown) => String(x ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/gi, 'd').toLowerCase().trim();
  const v = flat(value); const m = v.match(/^(?:bang\s*)?([abc])$/) || v.match(/bang\s*([abc])\b/); if (m) return m[1].toUpperCase();
  const t = `${v} ${flat(level)}`; if (/thcs|trung hoc co so|co so/.test(t)) return 'B'; if (/thpt|pho thong/.test(t)) return 'C'; if (/tieu hoc|tieu|(^|\s)th(\s|$)/.test(t)) return 'A'; return '';
};
function parseScope(v: string) { if (v.startsWith('__cat:')) return { categoryId: v.slice(6), roundId: '' }; if (v.startsWith('__rnd:')) { const [r, c] = v.slice(6).split(':'); return { categoryId: c || '', roundId: r }; } return { categoryId: '', roundId: '' }; }
const post = (path: string, body: unknown) => api(path, { method: 'POST', body: JSON.stringify(body) });
const fmt = (v: unknown) => Number(v || 0).toLocaleString('vi-VN', { maximumFractionDigits: 2 });
const csvCell = (v: unknown) => `"${String(v ?? '').replace(/"/g, '""')}"`;
function download(name: string, content: string) {
  const blob = new Blob(['\ufeff', content], { type: 'text/csv;charset=utf-8' }); const url = URL.createObjectURL(blob);
  const a = document.createElement('a'); a.href = url; a.download = name; a.click(); URL.revokeObjectURL(url);
}
function parseCSV(text: string, delim = ',') {
  const rows: string[][] & { lines?: number[] } = []; const lines: number[] = []; let row: string[] = []; let cell = ''; let quoted = false;
  const input = text.replace(/^\ufeff/, ''); let line = 1; let startLine = 1;
  for (let i = 0; i < input.length; i++) { const ch = input[i];
    if (quoted) { if (ch === '"' && input[i + 1] === '"') { cell += '"'; i++; } else if (ch === '"') quoted = false; else { if (ch === '\n') line++; cell += ch; } }
    else if (ch === '"') quoted = true; else if (ch === delim) { row.push(cell); cell = ''; }
    else if (ch === '\n') { row.push(cell.replace(/\r$/, '')); if (row.some(x => x.trim())) { rows.push(row); lines.push(startLine); } row = []; cell = ''; line++; startLine = line; }
    else cell += ch;
  }
  row.push(cell.replace(/\r$/, '')); if (row.some(x => x.trim())) { rows.push(row); lines.push(startLine); }
  rows.lines = lines; return rows;
}
/* ───────── UI primitives ───────── */
const vnTime = (v?: string | null) => { if (!v) return '—'; const d = new Date(/Z|[+-]\d\d:?\d\d$/.test(v) ? v : v.replace(' ', 'T') + 'Z'); return isNaN(d.getTime()) ? v : d.toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh', hour12: false, day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }); };
const ICONS: Record<string, string> = {
  list: 'M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01',
  grid: 'M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z',
  users: 'M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8M22 21v-2a4 4 0 0 0-3-3.9M16 3.1a4 4 0 0 1 0 7.8',
  edit: 'M12 20h9M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z',
  history: 'M3 12a9 9 0 1 0 3-6.7L3 8M3 3v5h5M12 7v5l3 2',
  trophy: 'M8 21h8M12 17v4M7 4h10v5a5 5 0 0 1-10 0zM17 5h3v2a3 3 0 0 1-3 3M7 5H4v2a3 3 0 0 0 3 3',
  lock: 'M5 11h14v10H5zM8 11V7a4 4 0 0 1 8 0v4',
  check: 'M20 6 9 17l-5-5',
  clock: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18M12 7v5l3 2',
  search: 'M11 19a8 8 0 1 0 0-16 8 8 0 0 0 0 16M21 21l-4.3-4.3',
  logout: 'M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9',
  play: 'M6 4l14 8-14 8z',
  shield: 'M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10',
  left: 'M15 18l-6-6 6-6',
  right: 'M9 18l6-6-6-6',
  plus: 'M12 5v14M5 12h14',
  download: 'M12 3v12M7 10l5 5 5-5M5 21h14',
  upload: 'M12 15V3M7 8l5-5 5 5M5 21h14',
  eye: 'M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6',
  arrow: 'M5 12h14M13 6l6 6-6 6',
  external: 'M14 3h7v7M10 14 21 3M19 14v5a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2h5',
  alert: 'M12 9v4M12 17h.01M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0',
  user: 'M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2M12 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8',
  bell: 'M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9M13.7 21a2 2 0 0 1-3.4 0',
  key: 'M21 2l-2 2m-7.6 7.6a5.5 5.5 0 1 1-7.8 7.8 5.5 5.5 0 0 1 7.8-7.8m0 0L15.5 7.5m0 0 3 3L22 7l-3-3'
};
const Icon = ({ n, fill = false }: { n: string; fill?: boolean }) => <svg className={fill ? 'icon fill' : 'icon'} viewBox="0 0 24 24" aria-hidden="true"><path d={ICONS[n]} /></svg>;
const Logo = ({ dark = false }: { dark?: boolean }) => {
  const [ok, setOk] = useState(true);
  return ok ? <img className="logo-img" src="/logo.png" alt="Light Up Hà Tĩnh" onError={() => setOk(false)} /> : <span className={dark ? 'logo dark' : 'logo'}><b>Light</b><i>up</i></span>;
};
const initials = (name: string) => name.split(/\s+/).filter(Boolean).slice(-2).map(w => w[0]).join('').toUpperCase() || 'LU';
const typeChip = (e: { entry_type?: string }) => <span className={`chip type-${e.entry_type === 'group' ? 'group' : 'individual'}`}>{e.entry_type === 'group' ? 'Nhóm' : 'Cá nhân'}</span>;
const catChip = (e: { category_id: string; category_name: string }) => <span className={`chip ${e.category_id === 'singing' ? 'singing' : 'dance'}`}>{e.category_name}</span>;
function StatusPill({ status }: { status?: string }) {
  if (status === 'submitted') return <span className="status locked"><Icon n="lock" />Đã nộp</span>;
  if (status === 'reopened') return <span className="status warn"><Icon n="alert" />Được mở lại</span>;
  return <span className="status todo"><Icon n="clock" />Chưa chấm</span>;
}
function Dialog({ title, intro, onClose, children, wide = false }: { title: string; intro?: string; onClose: () => void; children: ReactNode; wide?: boolean }) {
  useEffect(() => { const k = (e: KeyboardEvent) => e.key === 'Escape' && onClose(); window.addEventListener('keydown', k); return () => window.removeEventListener('keydown', k); }, [onClose]);
  return <div className="overlay" onClick={onClose}><div className={wide ? 'dialog wide' : 'dialog'} role="dialog" aria-modal="true" aria-label={title} onClick={e => e.stopPropagation()}><h2>{title}</h2>{intro && <p>{intro}</p>}{children}</div></div>;
}
function Alert({ kind, children, onClose }: { kind: string; children: ReactNode; onClose?: () => void }) {
  return <div className={`alert ${kind}`} role={kind === 'error' ? 'alert' : 'status'}><span>{children}</span>{onClose && <button aria-label="Đóng thông báo" onClick={onClose}>×</button>}</div>;
}
function ToastItem({ n, onClose, onOpen }: { n: any; onClose: () => void; onOpen: () => void }) {
  const [hover, setHover] = useState(false); const done = n.type === 'entry_complete';
  useEffect(() => { if (hover) return; const t = setTimeout(onClose, 8000); return () => clearTimeout(t); }, [hover]);
  return <div className={done ? 'toast ok' : 'toast'} role="status" onMouseEnter={() => setHover(true)} onMouseLeave={() => setHover(false)}>
    <button className="toast-body" onClick={() => { onOpen(); onClose(); }}><b>{done ? 'Đã đủ phiếu' : 'Phiếu mới'}</b>{n.message}</button>
    <button className="toast-x" aria-label="Đóng thông báo" onClick={onClose}>×</button></div>;
}
function Bell({ onOpen }: { onOpen: () => void }) {
  const [items, setItems] = useState<any[]>([]); const [unread, setUnread] = useState(0); const [open, setOpen] = useState(false); const [toasts, setToasts] = useState<any[]>([]);
  const seen = useRef<Set<string> | null>(null); const lastRefresh = useRef(0); const pendingRefresh = useRef<any>(null);
  useEffect(() => {
    let stop = false;
    const poll = async () => {
      if (document.visibilityState === 'hidden') return;
      try {
        const d = await api('/notifications'); if (stop) return;
        const fresh = seen.current ? d.items.filter((n: any) => !seen.current!.has(n.id)).slice(0, 3) : [];
        seen.current = new Set(d.items.map((n: any) => n.id)); setItems(d.items); setUnread(d.unread);
        if (fresh.length) { setToasts(t => [...t, ...fresh]); const wait = 30000 - (Date.now() - lastRefresh.current); const fire = () => { lastRefresh.current = Date.now(); window.dispatchEvent(new Event('lightup-refresh')); }; if (wait <= 0) fire(); else if (!pendingRefresh.current) pendingRefresh.current = setTimeout(() => { pendingRefresh.current = null; fire(); }, wait + 300); }
      } catch { /* mất mạng tạm thời: bỏ qua, lần sau thử lại */ }
    };
    poll(); const timer = setInterval(poll, 20000); const vis = () => { if (document.visibilityState === 'visible') poll(); };
    document.addEventListener('visibilitychange', vis);
    return () => { stop = true; clearInterval(timer); clearTimeout(pendingRefresh.current); document.removeEventListener('visibilitychange', vis); };
  }, []);
  useEffect(() => { document.title = `${unread ? `(${unread}) ` : ''}Light Up Hà Tĩnh 2026 | Hệ thống chấm điểm`; }, [unread]);
  const markRead = async () => { try { await post('/notifications/read', {}); setUnread(0); setItems(i => i.map(n => ({ ...n, read_at: n.read_at || 'x' }))); } catch { /* bỏ qua */ } };
  return <div className="notif-wrap">
    <button className="bell" aria-label={`Thông báo${unread ? `, ${unread} chưa đọc` : ''}`} aria-expanded={open} onClick={() => setOpen(!open)}><Icon n="bell" />{unread > 0 && <span className="badge">{unread > 99 ? '99+' : unread}</span>}</button>
    {open && <><div className="notif-backdrop" onClick={() => setOpen(false)} /><div className="notif-panel" role="dialog" aria-label="Thông báo">
      <div className="notif-head"><b>Thông báo</b><button className="link-btn" disabled={!unread} onClick={markRead}>Đánh dấu đã đọc</button></div>
      <div className="notif-list">{items.map(n => <button key={n.id} className={n.read_at ? 'notif-item' : 'notif-item unread'} onClick={() => { setOpen(false); onOpen(); }}><span className={`dot ${n.type === 'entry_complete' ? 'ok' : ''}`} aria-hidden="true" /><span><span className="msg">{n.message}</span><small>{vnTime(n.created_at)}</small></span></button>)}
        {!items.length && <div className="empty" style={{ padding: 28 }}>Chưa có thông báo nào.</div>}</div></div></>}
    <div className="toasts" aria-live="polite">{toasts.map(n => <ToastItem key={n.id} n={n} onClose={() => setToasts(t => t.filter(x => x.id !== n.id))} onOpen={onOpen} />)}</div></div>;
}
function RoundModeControl({ activeRound, onChange, editable = false, disabled = false }: { activeRound: 'preliminary' | 'final'; onChange?: (round: 'preliminary' | 'final') => void; editable?: boolean; disabled?: boolean }) {
  const label = activeRound === 'final' ? 'Chung kết' : 'Sơ loại';
  return <div className="round-mode-control" style={{ display: 'flex', alignItems: 'center', gap: 7, padding: '5px 9px', border: '1px solid var(--line)', borderRadius: 10, background: '#fff', whiteSpace: 'nowrap' }}>
    <span style={{ fontSize: 11, color: 'var(--muted)', fontWeight: 700 }}>VÒNG THI</span>
    {editable ? <select aria-label="Chọn vòng thi đang hiển thị" disabled={disabled} value={activeRound} onChange={e => onChange?.(e.target.value as 'preliminary' | 'final')} style={{ border: 0, background: 'transparent', color: 'var(--navy)', fontWeight: 800, padding: '4px 18px 4px 2px', minWidth: 105 }}><option value="preliminary">Sơ loại</option><option value="final">Chung kết</option></select> : <b style={{ color: 'var(--navy)', fontSize: 13 }}>{label}</b>}
  </div>;
}

function Shell({ user, nav, page, setPage, title, subtitle, foot, logout, extra, children }: { user: User; nav: [string, string, string][]; page: string; setPage: (p: string) => void; title: string; subtitle: string; foot: ReactNode; logout: () => void; extra?: ReactNode; children: ReactNode }) {
  return <div className="shell">
    <aside className="side"><div className="side-brand"><Logo /><small>FPT School Hà Tĩnh · {user.role === 'admin' ? 'Ban Tổ chức' : 'Giám khảo'}</small></div>
      <nav className="nav" aria-label="Điều hướng chính">{nav.map(([id, label, icon]) => <button key={id} className={page === id ? 'active' : ''} aria-current={page === id ? 'page' : undefined} onClick={() => setPage(id)}><Icon n={icon} />{label}</button>)}</nav>
      <div className="side-foot">{foot}</div></aside>
    <div className="main-col"><header className="topbar"><div><h1>{title}</h1><p>{subtitle}</p></div>
      <div className="user">{extra}<div className="user-info"><b>{user.displayName}</b><span>{user.role === 'admin' ? 'Admin duy nhất' : 'Giám khảo'}</span></div><span className="avatar" aria-hidden="true">{initials(user.displayName)}</span><button className="btn line sm" onClick={logout}><Icon n="logout" />Đăng xuất</button></div></header>
      <main className="page">{children}</main>
      <footer className="page-foot">© 2026 Light Up Hà Tĩnh · Tỉnh đoàn – Hội đồng Đội tỉnh Hà Tĩnh · FPT School Hà Tĩnh</footer></div></div>;
}

/* ───────── Login ───────── */
function Login({ onLogin, error }: { onLogin: (e: React.FormEvent<HTMLFormElement>) => void; error: string }) {
  const [show, setShow] = useState(false);
  return <main className="login-wrap"><div className="login-card">
    <section className="login-hero"><div><Logo /></div><div><h1>Hệ thống Chấm điểm &amp; Điều hành Cuộc thi Tài năng Tiếng Anh</h1></div>
      <p>Nền tảng đánh giá trực tuyến dành riêng cho Hội đồng Giám khảo và Ban Tổ chức Light Up Hà Tĩnh 2026. Do Tỉnh đoàn, Hội đồng Đội tỉnh Hà Tĩnh phối hợp cùng FPT School Hà Tĩnh tổ chức.</p>
      <div className="hero-meta"><span>Hát &amp; Nhảy tiếng Anh</span><span>Chung kết 09/01/2027</span></div></section>
    <form className="login-form" onSubmit={onLogin}><span className="pill-soft">Đăng nhập một cổng duy nhất</span><div><h2>Đăng nhập hệ thống</h2><p className="sub">Hệ thống tự động điều hướng theo vai trò tài khoản: Admin vào trang quản trị, Giám khảo vào trang chấm điểm.</p></div>
      <label className="field"><span>Tên đăng nhập</span><div className="input-icon"><Icon n="user" /><input name="username" autoComplete="username" required /></div></label>
      <label className="field"><span>Mật khẩu</span><div className="input-icon"><Icon n="key" /><input name="password" type={show ? 'text' : 'password'} autoComplete="current-password" required /><button type="button" className="eye" aria-label={show ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'} onClick={() => setShow(!show)}><Icon n="eye" /></button></div></label>
      {error && <Alert kind="error">{error}</Alert>}
      <button className="btn navy block">Đăng nhập hệ thống <Icon n="arrow" /></button>
      <div className="login-foot"><span>Tài khoản do Ban Tổ chức cấp, không tự đăng ký.</span><b>Hotline 0239 730 0239</b></div></form></div></main>;
}

/* ───────── App ───────── */
function App() {
  const [user, setUser] = useState<User | null>(null); const [page, setPage] = useState('home'); const [error, setError] = useState(''); const [notice, setNotice] = useState('');
  const [activeRound, setActiveRound] = useState<'preliminary' | 'final'>('preliminary'); const [roundBusy, setRoundBusy] = useState(false);
  const [entries, setEntries] = useState<Entry[]>([]); const [historyEntries, setHistoryEntries] = useState<Entry[]>([]); const [selected, setSelected] = useState<Entry | null>(null); const [criteria, setCriteria] = useState<Criterion[]>([]);
  const [view, setViewState] = useState<'table' | 'grid'>(() => { try { return localStorage.getItem('lu_judge_view') === 'grid' ? 'grid' : 'table'; } catch { return 'table'; } }); const setView = (v: 'table' | 'grid') => { setViewState(v); try { localStorage.setItem('lu_judge_view', v); } catch { /* bỏ qua */ } };
  const [scores, setScores] = useState<Record<string, string>>({}); const [comment, setComment] = useState(''); const [submission, setSubmission] = useState<any>(null); const [busy, setBusy] = useState(false);
  useEffect(() => { api('/me').then(d => setUser(d.user)).catch(() => {}); }, []);
  useEffect(() => { if (!user) return; let stopped = false; const sync = async () => { try { const d = await api('/round-mode'); const next = d.activeRound === 'final' ? 'final' : 'preliminary'; if (!stopped) { setActiveRound(next); } } catch { /* retry next cycle */ } }; sync(); const timer = window.setInterval(sync, 20000); const focus = () => { if (document.visibilityState === 'visible') sync(); }; document.addEventListener('visibilitychange', focus); return () => { stopped = true; window.clearInterval(timer); document.removeEventListener('visibilitychange', focus); }; }, [user]);
  async function changeRoundMode(next: 'preliminary' | 'final') { if (roundBusy || next === activeRound) return; setRoundBusy(true); setError(''); try { await api('/round-mode', { method: 'PUT', body: JSON.stringify({ activeRound: next }) }); setActiveRound(next); await loadEntries(); window.dispatchEvent(new Event('lightup-refresh')); setNotice(`Đã chuyển chế độ hiển thị sang vòng ${next === 'final' ? 'Chung kết' : 'Sơ loại'}.`); } catch (e: any) { setError(e.message); } finally { setRoundBusy(false); } }
  const loadEntries = async () => { const rows = await api('/entries'); setEntries(rows); };
  const loadHistory = async () => { const rows = await api('/judge/history'); setHistoryEntries(rows); };
  useEffect(() => { if (user) loadEntries().catch(e => setError(e.message)); }, [user]);
  useEffect(() => { if (user?.role === 'judge') { setSelected(null); if (page === 'score') setPage('home'); loadEntries().catch(() => {}); if (page === 'history') loadHistory().catch(() => {}); } }, [activeRound]);
  useEffect(() => { if (user?.role !== 'judge') return; const refreshOnFocus = () => { if (document.visibilityState === 'visible') loadEntries().catch(() => {}); }; window.addEventListener('focus', refreshOnFocus); document.addEventListener('visibilitychange', refreshOnFocus); return () => { window.removeEventListener('focus', refreshOnFocus); document.removeEventListener('visibilitychange', refreshOnFocus); }; }, [user]);
  useEffect(() => { if (user?.role === 'judge' && page === 'history') loadHistory().catch(e => setError(e.message)); }, [user, page]);
  async function login(e: React.FormEvent<HTMLFormElement>) { e.preventDefault(); setError(''); const f = new FormData(e.currentTarget); try { const d = await post('/login', { username: f.get('username'), password: f.get('password') }); setUser(d.user); setPage(d.user.role === 'admin' ? 'overview' : 'home'); } catch (e: any) { setError(e.message); } }
  async function logout() { try { await api('/logout', { method: 'POST' }); } finally { setUser(null); setPage('home'); setEntries([]); setHistoryEntries([]); setSelected(null); setNotice(''); setError(''); } }
  useEffect(() => { if (user?.role === 'admin' && page === 'home') setPage('overview'); }, [user]);
  async function openEntry(entry: Entry) { setError(''); try { const d = await api(`/entries/${entry.id}/criteria`); setSelected({ ...entry, ...d.entry }); setCriteria(d.criteria); setSubmission(d.submission); setScores(Object.fromEntries((d.submission?.details || []).map((x: any) => [x.criterion_id, String(x.score)]))); setComment(d.submission?.comment || ''); setPage('score'); window.scrollTo({ top: 0 }); } catch (e: any) { setError(e.message); } }
  async function submitScore() { if (!selected) return false; setBusy(true); setError(''); try { const d = await post(`/submissions/${selected.id}`, { scores: criteria.map(c => ({ criterionId: c.id, score: Number(scores[c.id]) })), comment }); setNotice(`Đã nộp phiếu ${selected.entry_code}. Tổng điểm: ${fmt(d.total)}/${fmt(criteria.reduce((s, c) => s + c.max_score, 0))}.`); setPage('list'); setSelected(null); await loadEntries(); return true; } catch (e: any) { setError(e.message); return false; } finally { setBusy(false); } }
  if (!user) return <Login onLogin={login} error={error} />;
  const alerts = <>{error && <Alert kind="error" onClose={() => setError('')}>{error}</Alert>}{notice && <Alert kind="success" onClose={() => setNotice('')}>{notice}</Alert>}</>;
  if (user.role === 'admin') {
    const titles: Record<string, [string, string]> = { overview: ['Tổng quan', 'Quản lý thí sinh, tài khoản giám khảo, điểm số và xếp hạng'], manage: ['Quản lý điểm & Thí sinh', 'Quản lý tiết mục, phân công, mở lại phiếu và nhật ký hoạt động'], ranking: ['Bảng xếp hạng', 'Sơ loại cần 3 giám khảo, Chung kết cần 4 giám khảo'] };
    const [t, s] = titles[page] || titles.overview;
    return <Shell user={user} page={page} setPage={setPage} logout={logout} extra={<><RoundModeControl activeRound={activeRound} editable disabled={roundBusy} onChange={changeRoundMode} /><Bell onOpen={() => setPage('manage')} /></>} title={`LIGHT UP HÀ TĨNH 2026 — ${t}`} subtitle={s} nav={[['overview', 'Tổng quan', 'grid'], ['manage', 'Quản lý điểm & Thí sinh', 'edit'], ['ranking', 'Bảng xếp hạng', 'trophy']]} foot={<><b>Phát triển bởi Phòng Tuyển sinh</b>FPT School Hà Tĩnh</>}>{alerts}<Admin page={page} setPage={setPage} entries={entries} refresh={loadEntries} setNotice={setNotice} activeRound={activeRound} /></Shell>;
  }
  const activeAssigned = entries.filter(e => !e.round_locked && e.can_score !== false); const done = activeAssigned.filter(e => e.score_status === 'submitted').length;
  const titles: Record<string, [string, string]> = { home: ['Tổng quan', 'Cổng chấm điểm Giám khảo'], list: ['Danh sách thí sinh', 'Các tiết mục được Ban Tổ chức phân công'], score: ['Chấm điểm', selected ? `Phiếu chấm chi tiết · ${selected.category_name}` : 'Chọn một tiết mục để chấm'], history: ['Lịch sử chấm điểm', 'Các phiếu bạn đã nộp'] };
  const [t, s] = titles[page] || titles.home;
  const goScore = () => { const next = entries.find(e => !e.round_locked && e.can_score !== false && e.score_status !== 'submitted'); if (selected) setPage('score'); else if (next) openEntry(next); else setPage('list'); };
  return <Shell user={user} page={page} setPage={p => p === 'score' ? goScore() : setPage(p)} logout={logout} extra={<RoundModeControl activeRound={activeRound} />} title={`LIGHT UP HÀ TĨNH 2026 — ${t}`} subtitle={s} nav={[['home', 'Tổng quan', 'grid'], ['list', 'Danh sách thí sinh', 'users'], ['score', 'Chấm điểm', 'edit'], ['history', 'Lịch sử chấm điểm', 'history']]} foot={<><b>Tiến độ chấm điểm</b>{done}/{activeAssigned.length} phiếu đã nộp<div className="foot-credit"><b>Phát triển bởi Phòng Tuyển sinh</b>FPT School Hà Tĩnh</div></>}>
    {alerts}
    {page === 'score' && selected ? <ScorePage entry={selected} entries={entries} criteria={criteria} scores={scores} setScores={setScores} comment={comment} setComment={setComment} submission={submission} busy={busy} onSubmit={submitScore} openEntry={openEntry} back={() => setPage('list')} />
      : page === 'score' ? <div className="card"><div className="empty">Chưa chọn tiết mục. <button className="link-btn" onClick={() => setPage('list')}>Mở danh sách thí sinh</button></div></div>
      : page === 'history' ? <JudgeHistory entries={historyEntries} openEntry={openEntry} user={user} />
      : page === 'list' ? <JudgeList entries={entries} openEntry={openEntry} view={view} setView={setView} />
      : <JudgeHome entries={entries} openEntry={openEntry} view={view} setView={setView} />}
  </Shell>;
}

/* ───────── Judge ───────── */
function EntryFilters({ q, setQ, cat, setCat, st, setSt }: any) {
  return <div className="toolbar"><div className="input-icon"><Icon n="search" /><input aria-label="Tìm tiết mục" placeholder="Tìm theo tên hoặc mã thí sinh..." value={q} onChange={e => setQ(e.target.value)} /></div>
    <select aria-label="Lọc hạng mục" value={cat} onChange={e => setCat(e.target.value)}><option value="all">Tất cả hạng mục</option><option value="singing">Hát tiếng Anh</option><option value="dance">Nhảy tiếng Anh</option></select>
    <select aria-label="Lọc trạng thái" value={st} onChange={e => setSt(e.target.value)}><option value="all">Tất cả trạng thái</option><option value="todo">Chưa nộp</option><option value="done">Đã nộp</option></select></div>;
}
const useEntryFilter = (entries: Entry[]) => {
  const [q, setQ] = useState(''); const [cat, setCat] = useState('all'); const [st, setSt] = useState('all');
  const list = entries.filter(e => (cat === 'all' || e.category_id === cat) && (st === 'all' || (st === 'done' ? e.score_status === 'submitted' : e.score_status !== 'submitted')) && `${e.entry_code} ${e.title} ${e.contestant_name} ${e.school}`.toLowerCase().includes(q.toLowerCase()));
  return { list, bar: <EntryFilters {...{ q, setQ, cat, setCat, st, setSt }} /> };
};
type ViewMode = 'table' | 'grid';
function ViewToggle({ view, setView }: { view: ViewMode; setView: (v: ViewMode) => void }) {
  return <div className="view-toggle" role="group" aria-label="Chế độ hiển thị">
    <button aria-pressed={view === 'table'} className={view === 'table' ? 'active' : ''} onClick={() => setView('table')}><Icon n="list" />Danh sách</button>
    <button aria-pressed={view === 'grid'} className={view === 'grid' ? 'active' : ''} onClick={() => setView('grid')}><Icon n="grid" />Thẻ</button></div>;
}
function JudgeEntries({ entries, openEntry, view, setView, title, subtitle }: { entries: Entry[]; openEntry: (e: Entry) => void; view: ViewMode; setView: (v: ViewMode) => void; title: string; subtitle: string }) {
  const { list, bar } = useEntryFilter(entries);
  return <section className="card flush"><div className="card-head"><div><h2>{title}</h2><p>{subtitle}</p></div><ViewToggle view={view} setView={setView} /></div><div className="head-tools">{bar}</div>
    {view === 'table' ? <div className="table-wrap"><table><thead><tr><th>Mã</th><th>Thí sinh / nhóm</th><th>Trường</th><th>Hạng mục</th><th>Tiết mục</th><th>Trạng thái</th><th className="num">Thao tác</th></tr></thead><tbody>{list.map(e => <tr key={e.id}><td><span className="chip code">{e.entry_code}</span></td><td><b>{e.contestant_name}</b><small>{e.entry_type === 'group' ? 'Nhóm' : 'Cá nhân'}</small></td><td>{e.school || '—'}</td><td>{catChip(e)}<small>{e.board ? BOARD_NAMES[e.board] : 'Chưa có bảng'}</small></td><td>{e.title || <span className="muted">Chưa cập nhật</span>}</td><td>{e.round_locked || e.can_score === false ? <span className="status locked"><Icon n="lock" />{e.round_locked ? 'Đã khóa lượt cũ' : 'Chỉ xem · chưa phân công'}</span> : <StatusPill status={e.score_status} />}{e.score_status === 'submitted' && e.my_score != null && <small>{fmt(e.my_score)} điểm</small>}</td><td className="num"><button className={e.score_status === 'submitted' || e.round_locked || e.can_score === false ? 'btn line sm' : 'btn primary sm'} onClick={() => openEntry(e)}>{e.round_locked || e.can_score === false ? 'Chỉ xem' : e.score_status === 'submitted' ? 'Xem lại' : 'Chấm điểm'}</button></td></tr>)}</tbody></table></div>
      : <div className="entry-grid" style={{ padding: '14px 22px 22px' }}>{list.map(e => { const sub = e.score_status === 'submitted'; return <article className="entry-card" key={e.id}>
        <div className="row"><span className="chip code">{e.entry_code}</span>{e.round_locked || e.can_score === false ? <span className="status locked"><Icon n="lock" />Chỉ xem</span> : <StatusPill status={e.score_status} />}</div>
        <div><h3>{e.contestant_name}</h3><div className="school">{e.school || 'Chưa cập nhật trường'}</div></div>
        <div className="chips">{typeChip(e)}{catChip(e)}{e.board && <span className="chip round">Bảng {e.board}</span>}</div><div className="piece">Tiết mục: {e.title || 'Chưa cập nhật'}</div>
        <div className="foot">{sub ? <span className="total">{fmt(e.my_score)} điểm</span> : <span className="hint">{e.round_locked ? 'Lượt chấm đã khóa' : e.can_score === false ? 'Chưa được phân công' : 'Chưa có điểm'}</span>}<button className={sub || e.round_locked || e.can_score === false ? 'btn line sm' : 'btn primary sm'} onClick={() => openEntry(e)}>{e.round_locked || e.can_score === false ? 'Chỉ xem' : sub ? 'Xem chi tiết' : 'Chấm điểm'}</button></div></article>; })}</div>}
    {!list.length && <div className="empty">Không có tiết mục phù hợp.</div>}</section>;
}
function JudgeHome({ entries, openEntry, view, setView }: { entries: Entry[]; openEntry: (e: Entry) => void; view: ViewMode; setView: (v: ViewMode) => void }) {
  const activeEntries = entries.filter(e => !e.round_locked && e.can_score !== false); const done = activeEntries.filter(e => e.score_status === 'submitted').length; const todo = activeEntries.length - done; const pct = activeEntries.length ? Math.round(done * 100 / activeEntries.length) : 0;
  const singing = entries.filter(e => e.category_id === 'singing').length;
  return <>
    <div className="stats"><div className="stat"><div className="stat-top">Thí sinh trong vòng thi<Icon n="users" /></div><b>{entries.length}</b><small>{singing} Singing · {entries.length - singing} Dancing</small></div>
      <div className="stat green"><div className="stat-top">Đã hoàn thành chấm<Icon n="check" /></div><b>{done}</b><small>Đã nộp điểm chính thức</small></div>
      <div className="stat amber"><div className="stat-top">Đang chờ chấm<Icon n="clock" /></div><b>{todo}</b><small>{todo} thí sinh chưa chấm</small></div>
      <div className="stat"><div className="stat-top">Tiến độ hoàn thành<span>{pct}%</span></div><div className="bar" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}><i style={{ width: `${pct}%` }} /></div><small>{todo ? `Còn ${todo} tiết mục cần hoàn tất` : 'Đã chấm xong tất cả tiết mục'}</small></div></div>
    <JudgeEntries entries={entries} openEntry={openEntry} view={view} setView={setView} title="Danh sách thí sinh trong vòng đang mở" subtitle="Chỉ giám khảo được phân công mới có quyền chấm điểm; các thí sinh khác ở chế độ chỉ xem." /></>;
}
function JudgeList({ entries, openEntry, view, setView }: { entries: Entry[]; openEntry: (e: Entry) => void; view: ViewMode; setView: (v: ViewMode) => void }) {
  return <JudgeEntries entries={entries} openEntry={openEntry} view={view} setView={setView} title={`Danh sách thí sinh (${entries.length} tiết mục)`} subtitle="Chỉ hiển thị các tiết mục thuộc vòng thi Admin đang kích hoạt mà bạn được phân công chấm." />;
}
function JudgeHistory({ entries, openEntry, user }: { entries: Entry[]; openEntry: (e: Entry) => void; user: User }) {
  const rows = entries.filter(e => e.score_status === 'submitted').sort((a, b) => String(b.my_submitted_at || '').localeCompare(String(a.my_submitted_at || '')));
  return <section className="card flush"><div className="card-head"><div><h2>Lịch sử chấm điểm chính thức</h2><p>Nhật ký các phiếu điểm đã xác nhận của giám khảo {user.displayName}. Phiếu đã nộp bị khóa, chỉ Ban Tổ chức mới mở lại được.</p></div><span className="status locked"><Icon n="lock" />{rows.length} đã nộp</span></div>
    <div className="table-wrap"><table><thead><tr><th>Thời gian gửi</th><th>Mã</th><th>Thí sinh / nhóm</th><th>Hạng mục</th><th className="num">Tổng điểm</th><th>Trạng thái</th><th className="num">Chi tiết</th></tr></thead><tbody>{rows.map(e => <tr key={e.id}><td style={{ whiteSpace: 'nowrap' }}>{vnTime(e.my_submitted_at)}</td><td><span className="chip code">{e.entry_code}</span></td><td><b>{e.contestant_name}</b></td><td>{catChip(e)}</td><td className="num score-num">{fmt(e.my_score)}</td><td><StatusPill status="submitted" /></td><td className="num"><button className="btn line sm" onClick={() => openEntry(e)}>Xem phiếu</button></td></tr>)}</tbody></table>{!rows.length && <div className="empty">Bạn chưa nộp phiếu nào.</div>}</div></section>;
}
function ScorePage({ entry, entries, criteria, scores, setScores, comment, setComment, submission, busy, onSubmit, openEntry, back }: any) {
  const [confirm, setConfirm] = useState(false);
  const locked = submission?.status === 'submitted' || !!entry.round_locked || entry.can_score === false;
  const valid = (c: Criterion) => scores[c.id] !== undefined && scores[c.id] !== '' && Number.isFinite(Number(scores[c.id])) && Number.isInteger(Number(scores[c.id])) && Number(scores[c.id]) >= 0 && Number(scores[c.id]) <= c.max_score;
  const total = criteria.reduce((s: number, c: Criterion) => s + (Number(scores[c.id]) || 0), 0); const max = criteria.reduce((s: number, c: Criterion) => s + c.max_score, 0);
  const filled = criteria.filter(valid).length; const complete = criteria.length > 0 && filled === criteria.length;
  const idx = entries.findIndex((e: Entry) => e.id === entry.id); const prev = entries[idx - 1]; const next = entries[idx + 1];
  return <>
    <section className="card"><div className="score-head"><div>
      <div className="chips"><span className="chip code">{entry.entry_code}</span>{catChip(entry)}<span className="chip round">{entry.round_name}</span>{entry.board && <span className="chip round">Bảng {entry.board}</span>}<StatusPill status={submission?.status} /></div>
      <h2>{entry.contestant_name}</h2><div className="meta">{entry.entry_type === 'group' ? 'Nhóm' : 'Cá nhân'} · {entry.school || 'Chưa cập nhật trường'} · Tiết mục: <b>{entry.title ? `“${entry.title}”` : 'Chưa cập nhật'}</b></div>
      <div className="pager"><button className="btn line sm" onClick={back}><Icon n="left" />Danh sách</button><button className="btn line sm" disabled={!prev} onClick={() => prev && openEntry(prev)}>Thí sinh trước</button><button className="btn line sm" disabled={!next} onClick={() => next && openEntry(next)}>Thí sinh tiếp<Icon n="right" /></button></div></div>
      {entry.video_url ? <a className="video-box" href={entry.video_url} target="_blank" rel="noopener noreferrer"><span className="play"><Icon n="play" fill /></span>Xem video phần thi<span style={{ fontSize: 11, opacity: .7 }}>Mở Google Drive ở tab mới</span></a> : <div className="video-box none">Chưa có video</div>}</div>
      <div className="notice-bar"><Icon n="shield" />CHẤM ĐIỂM ĐỘC LẬP · XÁC NHẬN MỘT LẦN · KHÓA ĐIỂM MINH BẠCH</div></section>
    {entry.round_locked && <Alert kind="warning">Lượt Sơ loại đã khóa sau khi thí sinh được chuyển vào Chung kết. Bạn chỉ có thể xem dữ liệu cũ.</Alert>}
    {!entry.round_locked && entry.can_score === false && <Alert kind="info">Thí sinh đang thuộc vòng thi được kích hoạt nhưng chưa được Admin phân công cho bạn. Bạn chỉ có quyền xem, chưa thể chấm điểm.</Alert>}
    {!entry.round_locked && submission?.status === 'submitted' && <Alert kind="success">Phiếu đã nộp lúc {vnTime(submission.submitted_at)}. Phiếu đang khóa, không thể tự chỉnh sửa.</Alert>}
    {submission?.status === 'reopened' && <Alert kind="warning">Ban Tổ chức đã mở lại phiếu này. Lý do: {submission.reopen_reason}</Alert>}
    <div className="score-layout"><div>{criteria.map((c: Criterion, i: number) => { const bad = scores[c.id] !== undefined && scores[c.id] !== '' && !valid(c); return <div className={bad ? 'criterion bad' : 'criterion'} key={c.id}>
      <div><h3>{i + 1}. {c.name}</h3><span className="max">Tối đa {fmt(c.max_score)} điểm</span>{bad && <div className="tiny" style={{ color: 'var(--red)', fontSize: 12, marginTop: 6 }}>Điểm phải là số nguyên từ 0 đến {fmt(c.max_score)}.</div>}</div>
      <div className="score-input"><input disabled={locked} aria-label={`Điểm ${c.name}`} type="number" inputMode="numeric" min="0" max={c.max_score} step="1" value={scores[c.id] ?? ''} onChange={e => setScores({ ...scores, [c.id]: e.target.value })} placeholder="0" /><span>/ {fmt(c.max_score)}</span></div></div>; })}</div>
      <aside className="sticky-col"><div className="total-card"><div className="lbl">TỔNG ĐIỂM TỰ ĐỘNG<em>Thang {fmt(max)}</em></div><div className="big">{fmt(total)} <small>/ {fmt(max)}</small></div><div className="bar"><i style={{ width: `${max ? Math.min(100, total * 100 / max) : 0}%` }} /></div><div className="prog"><span>Tiến độ nhập điểm</span><b>{filled} / {criteria.length} tiêu chí</b></div></div>
        <div className="side-card"><h3>Nhận xét của giám khảo (không bắt buộc)</h3><textarea disabled={locked} value={comment} onChange={e => setComment(e.target.value)} maxLength={2000} placeholder="Ghi chú ngắn về phần thi..." />
          {!locked && <><p className="note">Điểm nhập chỉ là tạm thời và chỉ được ghi nhận chính thức sau khi xác nhận gửi.</p><button className="btn primary block" disabled={!complete || busy} onClick={() => setConfirm(true)}><Icon n="check" />Kiểm tra và xác nhận</button>{!complete && <p className="note" style={{ margin: '10px 0 0' }}>Nhập đủ điểm cho {criteria.length} tiêu chí để nộp phiếu.</p>}</>}</div></aside></div>
    {confirm && <Dialog title="Xác nhận nộp phiếu" intro="Sau khi nộp, phiếu bị khóa và bạn không thể tự chỉnh sửa. Hãy kiểm tra lại điểm trước khi gửi." onClose={() => setConfirm(false)}>
      {criteria.map((c: Criterion, i: number) => <div className="detail-line" key={c.id}><span>{i + 1}. {c.name}<small>Tối đa {fmt(c.max_score)}</small></span><b>{fmt(scores[c.id])}</b></div>)}
      <div className="detail-total"><span>{entry.entry_code} · Tổng điểm</span><b>{fmt(total)} / {fmt(max)}</b></div>
      <div className="dialog-actions"><button className="btn line" onClick={() => setConfirm(false)}>Quay lại chỉnh sửa</button><button className="btn primary" disabled={busy} onClick={async () => { const ok = await onSubmit(); if (!ok) setConfirm(false); }}>{busy ? 'Đang nộp...' : 'Xác nhận và nộp điểm'}</button></div></Dialog>}
  </>;
}

/* ───────── Admin ───────── */
function Admin({ page, setPage, entries, refresh, setNotice, activeRound }: { page: string; setPage: (p: string) => void; entries: Entry[]; refresh: () => Promise<void>; setNotice: (s: string) => void; activeRound: 'preliminary' | 'final' }) {
  const [sub, setSub] = useState('progress'); const [judges, setJudges] = useState<Judge[]>([]); const [assignments, setAssignments] = useState<any[]>([]); const [submissions, setSubmissions] = useState<any[]>([]); const [ranking, setRanking] = useState<any[]>([]); const [audit, setAudit] = useState<any[]>([]); const [message, setMessage] = useState(''); const [importReport, setImportReport] = useState<any>(null); const [busy, setBusy] = useState(false); const [editing, setEditing] = useState<Entry | null>(null); const [formOpen, setFormOpen] = useState(false); const [judgeForm, setJudgeForm] = useState(false); const [editingJudge, setEditingJudge] = useState<Judge | null>(null); const [deletingJudge, setDeletingJudge] = useState<Judge | null>(null); const [deletingEntries, setDeletingEntries] = useState<Entry[] | null>(null); const [trash, setTrash] = useState<{ entries: any[]; scores: any[] }>({ entries: [], scores: [] }); const [rankError, setRankError] = useState(''); const [loadedAt, setLoadedAt] = useState<Date | null>(null); const [refreshing, setRefreshing] = useState(false); const [lockingJudge, setLockingJudge] = useState<Judge | null>(null);
  const reload = async () => {
    await refresh(); const [j, a, s, r, t] = await Promise.allSettled([api('/users/judges'), api('/assignments'), api('/admin/submissions'), api('/ranking'), api('/entries/trash')]);
    if (j.status === 'fulfilled') setJudges(j.value); if (a.status === 'fulfilled') setAssignments(a.value); if (s.status === 'fulfilled') setSubmissions(s.value); if (t.status === 'fulfilled') setTrash(t.value);
    if (r.status === 'fulfilled') { setRanking(r.value); setRankError(''); setLoadedAt(new Date()); } else setRankError(r.reason?.message || 'Không tải được bảng xếp hạng.');
    const bad = [j, a, s].find(x => x.status === 'rejected') as PromiseRejectedResult | undefined; if (bad) throw bad.reason;
  };
  const manualRefresh = async () => { setRefreshing(true); try { await reload(); } catch (e: any) { setMessage(e.message); } finally { setRefreshing(false); } };
  useEffect(() => { if (page !== 'ranking') return; const t = setInterval(() => { if (document.visibilityState === 'visible') reload().catch(() => {}); }, 15000); return () => clearInterval(t); }, [page]);
  useEffect(() => { reload().catch(e => setMessage(e.message)); }, []);
  useEffect(() => { const h = () => { reload().catch(() => {}); }; window.addEventListener('lightup-refresh', h); return () => window.removeEventListener('lightup-refresh', h); }, []);
  useEffect(() => { if (page === 'manage' && sub === 'audit') api('/audit').then(setAudit).catch(e => setMessage(e.message)); }, [page, sub]);
  async function action(fn: () => Promise<any>, success: string | ((r: any) => string)) { setBusy(true); setMessage(''); try { const r = await fn(); await reload(); if (sub === 'audit') setAudit(await api('/audit')); setNotice(typeof success === 'function' ? success(r) : success); return true; } catch (e: any) { setMessage(e.message); return false; } finally { setBusy(false); } }
  const roundEntries = entries.filter(e => e.round_id === activeRound); const roundIds = new Set(roundEntries.map(e => e.id));
  const roundAssignments = assignments.filter(a => roundIds.has(a.entry_id)); const roundSubmissions = submissions.filter(s => roundIds.has(s.entry_id)); const roundRanking = ranking.filter(r => r.round_id === activeRound);
  function exportEntries() { const head = ['Mã tiết mục', 'Tên tiết mục', 'Hình thức dự thi', 'Tên thí sinh/nhóm', 'SĐT người đại diện', 'Email người đại diện', 'Trường', 'Hạng mục', 'Vòng thi', 'Bảng thi', 'Link Google Drive']; const rows = roundEntries.map(e => [e.entry_code, e.title, e.entry_type === 'group' ? 'Nhóm' : 'Cá nhân', e.contestant_name, e.representative_phone || '', e.representative_email || '', e.school, e.category_id, e.round_id, e.board || '', e.video_url]); download(`lightup-thi-sinh-${activeRound}.csv`, [head, ...rows].map(r => r.map(csvCell).join(',')).join('\r\n')); }
  async function importFile(file?: File) {
    if (!file) return;
    try {
      const buf = await file.arrayBuffer(); let text: string;
      try { text = new TextDecoder('utf-8', { fatal: true }).decode(buf); } catch { text = new TextDecoder('windows-1258').decode(buf); }
      const firstLine = text.replace(/^\ufeff/, '').split(/\r?\n/)[0] || '';
      const delim = ['\t', ';', ','].map(d => [d, firstLine.split(d).length] as const).sort((a, b) => b[1] - a[1])[0][0];
      const rows = parseCSV(text, delim);
      if (rows.length < 2) throw new Error('File không có dữ liệu.');
      const garbled = rows.slice(1).filter(r => r.some(c => !/^https?:/i.test(c) && /\p{L}\?\p{L}/u.test(c))).length;
      if (text.includes('\ufffd') || garbled >= 2) throw new Error('File bị mất dấu tiếng Việt (chữ có dấu đã bị thay bằng dấu ?). Hãy xuất lại từ Excel hoặc Google Sheets bằng định dạng “CSV UTF-8” rồi nhập lại.');
      const norm = (x: string) => x.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/gi, 'd').trim().toLowerCase();
      const headers = rows[0].map(norm);
      const col = (...keys: string[]) => headers.findIndex(h => keys.includes(h));
      const idx = { code: col('ma tiet muc', 'entrycode', 'ma'), title: col('ten tiet muc', 'title'), type: col('hinh thuc du thi', 'hinh thuc', 'loai du thi', 'entrytype'), name: col('ten thi sinh/nhom', 'contestantname', 'ten thi sinh', 'ten nhom'), phone: col('sđt nguoi dai dien', 'sdt nguoi dai dien', 'so dien thoai nguoi dai dien', 'dien thoai nguoi dai dien', 'representativephone'), email: col('email nguoi dai dien', 'representativeemail'), school: col('truong', 'school'), cat: col('hang muc', 'categoryid'), round: col('vong thi', 'roundid'), board: col('bang thi', 'bang', 'board'), level: col('cap hoc', 'level'), url: col('link google drive', 'videourl', 'link video', 'link') };
      if (idx.code < 0 || idx.name < 0 || idx.cat < 0) throw new Error('Không nhận ra dòng tiêu đề. File cần có tối thiểu các cột: Mã tiết mục, Tên thí sinh/nhóm, Hạng mục (Hát/Nhảy), Bảng thi (A/B/C). Bạn có thể bấm “Tải mẫu” để lấy file chuẩn.');
      const cell = (r: string[], i: number) => (i < 0 ? '' : (r[i] || '').trim());
      const hosts = ['drive.google.com', 'docs.google.com', 'youtube.com', 'www.youtube.com', 'm.youtube.com', 'youtu.be'];
      // Quy chế nhập: dòng thiếu/sai dữ liệu bắt buộc bị bỏ qua, dòng hợp lệ vẫn được nhập.
      // Bắt buộc: Mã tiết mục, Tên thí sinh/nhóm, Hạng mục, Bảng thi (A/B/C). Nếu có điền thì Vòng thi, Hình thức dự thi, Link video phải hợp lệ.
      // Thiếu Tên tiết mục, SĐT, Email: vẫn nhập nhưng đưa vào danh sách "cần bổ sung".
      const fileLines: number[] = (rows as any).lines || [];
      const payload: any[] = []; const warnings: { line: number; code: string; reason: string; raw: string[] }[] = []; const skipped: { line: number; code: string; reason: string; raw: string[] }[] = []; const seen = new Set<string>(); const rawByLine = new Map<number, string[]>();
      rows.slice(1).forEach((r, i) => {
        const line = fileLines[i + 1] || i + 2; rawByLine.set(line, r);
        const cat = norm(cell(r, idx.cat)); const rnd = norm(cell(r, idx.round)); const url = cell(r, idx.url); const code = cell(r, idx.code);
        const categoryId = /nhay|dance/.test(cat) ? 'dance' : /hat|sing/.test(cat) ? 'singing' : '';
        const roundId = !rnd || /so loai|prelim/.test(rnd) ? 'preliminary' : /chung|final/.test(rnd) ? 'final' : '';
        const rawType = cell(r, idx.type); const tnorm = norm(rawType);
        const entryType = !tnorm || /^(ca nhan|individual|solo)$/.test(tnorm) ? 'individual' : /^(nhom|doi|tap the|group|team)$/.test(tnorm) ? 'group' : '';
        const board = normBoardClient(cell(r, idx.board), cell(r, idx.level));
        const why: string[] = [];
        if (!code) why.push('thiếu mã tiết mục'); if (!cell(r, idx.name)) why.push('thiếu tên thí sinh/nhóm');
        if (!categoryId) why.push(cell(r, idx.cat) ? `hạng mục “${cell(r, idx.cat)}” không hợp lệ (dùng Hát hoặc Nhảy)` : 'thiếu hạng mục');
        if (!roundId) why.push(`vòng thi “${cell(r, idx.round)}” không hợp lệ (dùng Sơ loại hoặc Chung kết)`);
        if (!entryType) why.push(`hình thức dự thi “${rawType}” không hợp lệ (dùng Cá nhân hoặc Nhóm)`);
        if (!board) why.push('thiếu hoặc sai bảng thi (ghi A, B hoặc C)');
        if (url) { try { if (!hosts.includes(new URL(url).hostname)) throw new Error(); } catch { why.push('link video phải là Google Drive hoặc YouTube'); } }
        if (code && seen.has(code.toUpperCase())) why.push('mã tiết mục bị trùng trong file');
        if (why.length) { skipped.push({ line, code, reason: why.join('; '), raw: r }); return; }
        seen.add(code.toUpperCase());
        const missing: string[] = []; if (!cell(r, idx.title)) missing.push('tên tiết mục'); if (!cell(r, idx.phone)) missing.push('SĐT'); if (!cell(r, idx.email)) missing.push('email');
        if (missing.length) warnings.push({ line, code, reason: `thiếu ${missing.join(', ')}`, raw: r });
        payload.push({ line, entryCode: code, title: cell(r, idx.title), contestantName: cell(r, idx.name), entryType, representativePhone: cell(r, idx.phone), representativeEmail: cell(r, idx.email), school: cell(r, idx.school), categoryId, roundId, board, videoUrl: url });
      });
      const header = rows[0];
      if (!payload.length) { setImportReport({ imported: 0, skipped, warnings: [], header }); setMessage('Không có dòng nào hợp lệ để nhập. Xem lý do ở bảng kết quả bên dưới.'); return; }
      if (payload.length > 500) throw new Error(`File có ${payload.length} dòng hợp lệ, vượt giới hạn 500 dòng mỗi lần. Hãy chia nhỏ file.`);
      await action(() => post('/entries/import', { entries: payload }), (res: any) => {
        const serverSkipped = ((res.skipped || []) as { line: number; code: string; reason: string }[]).map(x => ({ ...x, raw: rawByLine.get(x.line) || [] }));
        const all = [...skipped, ...serverSkipped].sort((x, y) => x.line - y.line);
        const skippedLines = new Set(serverSkipped.map(x => x.line)); const warn = warnings.filter(w => !skippedLines.has(w.line));
        setImportReport({ imported: res.imported, skipped: all, warnings: warn, header });
        return `Đã nhập ${res.imported} tiết mục${all.length ? `, bỏ qua ${all.length} dòng lỗi` : ''}${warn.length ? `, ${warn.length} tiết mục còn thiếu thông tin cần bổ sung` : ''}.`;
      });
    } catch (e: any) { setMessage(e.message); }
  }
  const msg = message && <Alert kind="info" onClose={() => setMessage('')}>{message}</Alert>;
  const downloadRows = (list: any[], colName: string, file: string) => { const r = importReport; if (!r) return; const head = [...(r.header || []), 'Dòng trong file', colName]; download(file, [head, ...list.map((x: any) => [...(r.header || []).map((_: any, k: number) => x.raw?.[k] ?? ''), x.line, x.reason])].map(row => row.map(csvCell).join(',')).join('\r\n')); };
  const reportTable = (list: any[], colName: string) => <div className="table-wrap"><table><thead><tr><th style={{ width: 70 }}>Dòng</th><th style={{ width: 130 }}>Mã</th><th>{colName}</th></tr></thead><tbody>{list.slice(0, 50).map((x: any, k: number) => <tr key={k}><td>{x.line}</td><td>{x.code || '—'}</td><td>{x.reason}</td></tr>)}</tbody></table>{list.length > 50 && <div className="empty">… và {list.length - 50} dòng khác (xem đầy đủ trong file tải về).</div>}</div>;
  const report = importReport && <section className="card" style={{ marginBottom: 16 }}><div className="card-head"><div><h2>Kết quả nhập file</h2><p>Đã nhập <b>{importReport.imported}</b> tiết mục · Bỏ qua <b>{importReport.skipped.length}</b> dòng lỗi · <b>{(importReport.warnings || []).length}</b> tiết mục đã nhập nhưng còn thiếu thông tin.</p></div><div className="row-actions"><button className="btn line sm" onClick={() => setImportReport(null)}>Đóng</button></div></div>
    {importReport.skipped.length > 0 && <><div className="card-head" style={{ borderTop: '1px solid var(--line)' }}><div><h3>Dòng bị bỏ qua (chưa nhập)</h3><p>Sửa các dòng này rồi nhập lại file tải về.</p></div><button className="btn line sm" onClick={() => downloadRows(importReport.skipped, 'Lý do bỏ qua', 'dong-bi-bo-qua.csv')}><Icon n="download" />Tải danh sách</button></div>{reportTable(importReport.skipped, 'Lý do bỏ qua')}</>}
    {(importReport.warnings || []).length > 0 && <><div className="card-head" style={{ borderTop: '1px solid var(--line)' }}><div><h3>Đã nhập, cần bổ sung thông tin</h3><p>Bổ sung bằng nút Sửa ở bảng bên dưới. Bật “Chỉ hiện tiết mục thiếu thông tin” để lọc nhanh.</p></div><button className="btn line sm" onClick={() => downloadRows(importReport.warnings, 'Thông tin còn thiếu', 'tiet-muc-can-bo-sung.csv')}><Icon n="download" />Tải danh sách</button></div>{reportTable(importReport.warnings, 'Thông tin còn thiếu')}</>}</section>;
  const roundLabel = activeRound === 'final' ? 'Chung kết' : 'Sơ loại';
  useEffect(() => { if (activeRound === 'final' && sub === 'promote') setSub('progress'); }, [activeRound, sub]);
  if (page === 'ranking') return <>{msg}<RankingPanel rows={roundRanking} activeRound={activeRound} error={rankError} loadedAt={loadedAt} refreshing={refreshing} onRefresh={manualRefresh} /></>;
  if (page === 'manage') return <>{msg}
    <div className="subtabs" role="tablist">{[['progress', 'Tiến độ chấm'], ['entries', 'Thí sinh'], ['trash', `Thùng rác${trash.entries.length ? ` (${trash.entries.length})` : ''}`], ['assign', 'Phân công'], ...(activeRound === 'preliminary' ? [['promote', 'Vào chung kết']] : []), ['submissions', 'Phiếu điểm'], ['audit', 'Nhật ký']].map(([id, label]) => <button key={id} role="tab" aria-selected={sub === id} className={sub === id ? 'active' : ''} onClick={() => setSub(id)}>{label}</button>)}</div>
    {sub === 'progress' && <ProgressPanel entries={roundEntries.filter(e => e.status === 'active')} assignments={roundAssignments} submissions={roundSubmissions} activeRound={activeRound} goAssign={() => setSub('assign')} />}
    {sub === 'entries' && report}
    {sub === 'entries' && <EntriesPanel entries={roundEntries} roundLabel={roundLabel} onDelete={(list: Entry[]) => setDeletingEntries(list)} onEdit={(e: Entry | null) => { setEditing(e); setFormOpen(true); }} onImport={importFile} onExport={exportEntries} />}
    {sub === 'trash' && <TrashPanel trash={trash} busy={busy}
      onRestore={(ids: string[]) => action(() => post('/entries/restore', { ids }), (r: any) => `Đã khôi phục ${r.restored} tiết mục.${r.blocked?.length ? ` Không khôi phục được: ${r.blocked.map((b: any) => `${b.code} (${b.reason})`).join('; ')}.` : ''}`)}
      onPurge={(ids: string[]) => action(() => post('/entries/purge', { ids }), (r: any) => `Đã xóa vĩnh viễn ${r.purged} tiết mục.${r.blocked?.length ? ` Giữ lại ${r.blocked.length} tiết mục đã có phiếu chấm.` : ''}`)} />}
    {sub === 'assign' && <AssignmentsPanel entries={roundEntries.filter(e => e.status === 'active')} judges={judges.filter(j => j.active)} assignments={roundAssignments} busy={busy} onAssign={(b: any) => b.entryId.startsWith('__') ? action(() => post('/assignments/bulk', { judgeId: b.judgeId, ...parseScope(b.entryId) }), (r: any) => r.added ? `Đã phân công thêm ${r.added} tiết mục.` : 'Giám khảo đã được phân công tất cả tiết mục này từ trước.') : action(() => post('/assignments', b), 'Đã phân công giám khảo.')} onRemove={(id: string) => action(() => api(`/assignments/${id}`, { method: 'DELETE' }), 'Đã gỡ phân công.')} />}
    {sub === 'promote' && activeRound === 'preliminary' && <PromotionPanel ranking={ranking} entries={entries} busy={busy} onPromote={(ids: string[]) => action(() => post('/entries/promote', { entryIds: ids }), (r: any) => `Đã tạo ${r.promoted} tiết mục vòng Chung kết. Hãy phân công giám khảo cho vòng này.`)} />}
    {sub === 'submissions' && <SubmissionsPanel submissions={roundSubmissions} busy={busy} onReopen={(id: string, reason: string) => action(() => post(`/submissions/${id}/reopen`, { reason }), 'Đã mở lại phiếu.')} />}
    {sub === 'audit' && <AuditPanel rows={audit} />}
    {deletingEntries && <DeleteEntriesDialog list={deletingEntries} all={entries} submissions={submissions} busy={busy} onClose={() => setDeletingEntries(null)} onConfirm={async () => { const t = deletingEntries; setDeletingEntries(null); await action(() => post('/entries/bulk-delete', { ids: t.map(e => e.id) }), (r: any) => `Đã chuyển ${r.deleted} tiết mục vào Thùng rác${r.withScores ? ` (giữ nguyên điểm của ${r.withScores} tiết mục)` : ''}.${r.blocked?.length ? ` Chưa xóa được: ${r.blocked.map((b: any) => `${b.code} (${b.reason})`).join('; ')}.` : ''}`); }} />}
    {formOpen && <EntryForm editing={editing} defaultRound={activeRound} busy={busy} onClose={() => { setFormOpen(false); setEditing(null); }} onSave={async (body: any, id?: string) => { const ok = await action(() => id ? api(`/entries/${id}`, { method: 'PUT', body: JSON.stringify(body) }) : post('/entries', body), id ? 'Đã cập nhật tiết mục.' : 'Đã thêm tiết mục.'); if (ok) { setFormOpen(false); setEditing(null); } }} />}</>;
  /* overview */
  const active = roundEntries.filter(e => e.status === 'active'); const singing = active.filter(e => e.category_id === 'singing').length;
  const submitted = roundSubmissions.filter(s => s.status === 'submitted').length; const waiting = Math.max(0, roundAssignments.length - submitted); const official = roundRanking.filter(r => r.official).length;
  const missing = roundRanking.filter(r => r.assigned_count > 0 && !r.official);
  return <>{msg}<div className="round-context" style={{ marginBottom: 14, color: 'var(--muted)', fontSize: 13 }}>Đang hiển thị dữ liệu vòng <b style={{ color: 'var(--navy)' }}>{roundLabel}</b>. Dùng bộ chọn trên thanh đầu trang để đổi vòng thi.</div>
    <div className="stats"><div className="stat"><div className="stat-top">Tổng thí sinh<Icon n="users" /></div><b>{active.length}</b><small>{singing} Singing · {active.length - singing} Dancing</small></div>
      <div className="stat"><div className="stat-top">Tài khoản GK<Icon n="shield" /></div><b>{judges.length}</b><small>{judges.filter(j => j.active).length} hoạt động{judges.some(j => !j.active) ? <b style={{ color: 'var(--red)', marginLeft: 6 }}>· {judges.filter(j => !j.active).length} đã khóa</b> : ''}</small></div>
      <div className="stat green"><div className="stat-top">Phiếu đã gửi<Icon n="check" /></div><b>{submitted}</b><small>Trên tổng {roundAssignments.filter(a => judges.some(j => j.id === a.judge_id && j.active)).length} lượt phân công của giám khảo đang hoạt động</small></div>
      <div className="stat amber"><div className="stat-top">Phiếu đang chờ<Icon n="clock" /></div><b>{waiting}</b><small>{missing.length} tiết mục chưa đủ {activeRound === 'final' ? '4' : '3'} phiếu</small></div>
      <div className="stat"><div className="stat-top">Đã xếp hạng<Icon n="trophy" /></div><b>{official}</b><small>{activeRound === 'final' ? 'Cần đủ 4 giám khảo' : 'Cần đủ 3 giám khảo'}</small></div></div>
    <div className="two-col">
      <section className="card"><div className="card-head"><div><h2>Quản lý tài khoản Giám khảo</h2><p>Admin tạo và quản lý tài khoản giám khảo chấm thi độc lập.</p></div><button className="btn primary sm" onClick={() => setJudgeForm(true)}><Icon n="plus" />Thêm giám khảo</button></div>
        {judges.map(j => <div className="list-row" key={j.id} style={j.active ? undefined : { opacity: .72, background: 'var(--red-soft)', borderRadius: 10, padding: '12px 10px' }}><div><b>{j.display_name}</b><small>{j.username} · Đã chấm {roundSubmissions.filter(s => s.judge_id === j.id && s.status === 'submitted').length}/{roundAssignments.filter(a => a.judge_id === j.id).length} tiết mục</small></div><div className="row-actions"><span className={`status ${j.active ? 'done' : 'off'}`}>{j.active ? <><Icon n="check" />Hoạt động</> : <><Icon n="lock" />Đã khóa</>}</span><button className={j.active ? 'link-btn danger' : 'link-btn'} disabled={busy} onClick={() => j.active ? setLockingJudge(j) : action(() => api(`/users/judges/${j.id}`, { method: 'PATCH', body: JSON.stringify({ active: true }) }), `Đã mở khóa tài khoản ${j.display_name}.`)}>{j.active ? 'Khóa' : 'Mở khóa'}</button><button className="link-btn" disabled={busy} onClick={() => setEditingJudge(j)}>Sửa</button><button className="link-btn danger" disabled={busy} onClick={() => setDeletingJudge(j)}>Xóa</button></div></div>)}
        {!judges.length && <div className="empty">Chưa có giám khảo. Hãy thêm tài khoản đầu tiên.</div>}</section>
      <section className="card"><div className="card-head"><div><h2>Giám sát nộp điểm &amp; thao tác nhanh</h2><p>Chỉ phiếu đã xác nhận gửi mới được tính vào bảng xếp hạng. Tiết mục thiếu phiếu sẽ bị loại trừ.</p></div></div>
        {missing.slice(0, 5).map(r => <div className="alert-row" key={r.id}><b>{r.entry_code} · {r.contestant_name}</b><small>Còn thiếu {r.assigned_count - r.submitted_count} phiếu ({r.submitted_count}/{r.assigned_count})</small></div>)}
        {!missing.length && <div className="empty" style={{ padding: 20 }}>Không có tiết mục nào đang thiếu phiếu.</div>}
        <div className="actions-row"><button className="btn navy" onClick={() => { setSub('progress'); setPage('manage'); }}><Icon n="eye" />Tiến độ chấm</button><button className="btn primary" onClick={() => setPage('ranking')}><Icon n="trophy" />Bảng xếp hạng</button></div></section></div>
    {judgeForm && <JudgeForm busy={busy} onClose={() => setJudgeForm(false)} onCreate={async (b: any) => { if (await action(() => post('/users/judges', b), 'Đã tạo tài khoản giám khảo.')) setJudgeForm(false); }} />}
    {editingJudge && <JudgeForm editing={editingJudge} busy={busy} onClose={() => setEditingJudge(null)} onCreate={async (b: any) => { if (await action(() => api(`/users/judges/${editingJudge.id}`, { method: 'PUT', body: JSON.stringify(b) }), 'Đã cập nhật tài khoản giám khảo.')) setEditingJudge(null); }} />}
    {lockingJudge && (() => { const pend = assignments.filter(a => a.judge_id === lockingJudge.id).length - submissions.filter(x => x.judge_id === lockingJudge.id && x.status === 'submitted').length; return <Dialog title="Khóa tài khoản giám khảo?" intro={`Giám khảo ${lockingJudge.display_name} sẽ bị đăng xuất và không đăng nhập được cho đến khi bạn mở khóa. Các phiếu đã nộp vẫn được giữ nguyên.`} onClose={() => setLockingJudge(null)}>{pend > 0 && <Alert kind="warning">Giám khảo này còn {pend} tiết mục chưa nộp phiếu. Các tiết mục đó sẽ chưa đủ phiếu và chưa vào bảng xếp hạng chính thức cho đến khi bạn mở khóa hoặc gỡ phân công.</Alert>}<div className="dialog-actions"><button className="btn line" onClick={() => setLockingJudge(null)}>Hủy</button><button className="btn danger" disabled={busy} onClick={async () => { const t = lockingJudge; setLockingJudge(null); await action(() => api(`/users/judges/${t.id}`, { method: 'PATCH', body: JSON.stringify({ active: false }) }), `Đã khóa tài khoản ${t.display_name}.`); }}>Khóa tài khoản</button></div></Dialog>; })()}
    {deletingJudge && <DeleteDialog title="Xóa tài khoản giám khảo?" name={`${deletingJudge.display_name} (${deletingJudge.username})`} scored={submissions.filter(s => s.judge_id === deletingJudge.id).length} scoredHint="Giám khảo này đã có phiếu chấm nên không thể xóa để bảo toàn dữ liệu điểm. Hãy dùng chức năng “Khóa” thay thế." intro={`Tài khoản và ${assignments.filter(a => a.judge_id === deletingJudge.id).length} phân công chưa chấm của giám khảo này sẽ bị xóa vĩnh viễn. Thao tác không thể hoàn tác.`} busy={busy} onClose={() => setDeletingJudge(null)} onConfirm={async () => { const t = deletingJudge; setDeletingJudge(null); await action(() => api(`/users/judges/${t.id}`, { method: 'DELETE' }), `Đã xóa tài khoản giám khảo ${t.display_name}.`); }} />}</>;
}
function JudgeForm({ busy, onClose, onCreate, editing }: any) {
  const [f, setF] = useState({ displayName: editing?.display_name || '', username: editing?.username || '', password: '' });
  return <Dialog title={editing ? 'Sửa tài khoản giám khảo' : 'Thêm giám khảo'} intro={editing ? 'Để trống mật khẩu nếu không muốn đổi. Giám khảo đang đăng nhập vẫn dùng được phiên hiện tại đến khi hết hạn.' : 'Admin tạo tài khoản; hệ thống không cho đăng ký tự do.'} onClose={onClose}><form onSubmit={e => { e.preventDefault(); onCreate(f); }} style={{ display: 'grid', gap: 14 }}>
    <label className="field"><span>Họ tên giám khảo</span><input required value={f.displayName} onChange={e => setF({ ...f, displayName: e.target.value })} /></label>
    <label className="field"><span>Tên đăng nhập</span><input required autoComplete="off" value={f.username} onChange={e => setF({ ...f, username: e.target.value })} /></label>
    <label className="field"><span>{editing ? 'Mật khẩu mới (tối thiểu 12 ký tự, để trống nếu không đổi)' : 'Mật khẩu (tối thiểu 12 ký tự)'}</span><input type="password" required={!editing} minLength={12} autoComplete="new-password" value={f.password} onChange={e => setF({ ...f, password: e.target.value })} /></label>
    <div className="dialog-actions"><button type="button" className="btn line" onClick={onClose}>Hủy</button><button className="btn primary" disabled={busy}>{editing ? 'Lưu thay đổi' : 'Tạo tài khoản'}</button></div></form></Dialog>;
}
function DeleteDialog({ title, name, intro, scored, scoredHint, busy, onClose, onConfirm }: { title: string; name: string; intro: string; scored: number; scoredHint: string; busy: boolean; onClose: () => void; onConfirm: () => void }) {
  const blocked = scored > 0;
  return <Dialog title={title} intro={blocked ? undefined : intro} onClose={onClose}>
    <div className="detail-total" style={{ marginBottom: 12 }}><span>Đối tượng</span><b>{name}</b></div>
    {blocked && <Alert kind="warning">{scoredHint} (Hiện có {scored} phiếu chấm.)</Alert>}
    <div className="dialog-actions"><button className="btn line" onClick={onClose}>{blocked ? 'Đóng' : 'Hủy'}</button>{!blocked && <button className="btn danger" disabled={busy} onClick={onConfirm}>Xóa vĩnh viễn</button>}</div></Dialog>;
}
function EntryForm({ editing, defaultRound = 'preliminary', busy, onClose, onSave }: any) {
  const [form, setForm] = useState<any>(editing ? { entryCode: editing.entry_code, title: editing.title, contestantName: editing.contestant_name, entryType: editing.entry_type || 'individual', school: editing.school, categoryId: editing.category_id, roundId: editing.round_id, videoUrl: editing.video_url, representativePhone: editing.representative_phone || '', representativeEmail: editing.representative_email || '', board: editing.board || '', penalty: String(editing.penalty ?? 0), status: editing.status || 'active' } : { entryCode: '', title: '', contestantName: '', entryType: 'individual', school: '', categoryId: 'singing', roundId: defaultRound, videoUrl: '', representativePhone: '', representativeEmail: '', board: '', penalty: '0', status: 'active' });
  const set = (k: string, v: string) => setForm((f: any) => ({ ...f, [k]: v }));
  return <Dialog wide title={editing ? 'Cập nhật tiết mục' : 'Thêm tiết mục mới'} intro="Video lưu bằng link Google Drive hoặc YouTube công khai; cần cấp quyền xem cho giám khảo." onClose={onClose}><form className="form-grid" onSubmit={e => { e.preventDefault(); onSave(form, editing?.id); }}>
    <label className="field"><span>Mã tiết mục</span><input required value={form.entryCode} onChange={e => set('entryCode', e.target.value)} /></label>
    <label className="field"><span>Tên tiết mục</span><input value={form.title} onChange={e => set('title', e.target.value)} /></label>
    <label className="field"><span>Hình thức dự thi</span><select value={form.entryType} onChange={e => set('entryType', e.target.value)}><option value="individual">Cá nhân</option><option value="group">Nhóm</option></select></label>
    <label className="field"><span>{form.entryType === 'group' ? 'Tên nhóm' : 'Tên thí sinh'}</span><input required value={form.contestantName} onChange={e => set('contestantName', e.target.value)} /></label>
    <label className="field"><span>SĐT người đại diện</span><input type="tel" autoComplete="tel" value={form.representativePhone} onChange={e => set('representativePhone', e.target.value)} placeholder="Nhập số điện thoại" /></label>
    <label className="field"><span>Email người đại diện</span><input type="email" autoComplete="email" value={form.representativeEmail} onChange={e => set('representativeEmail', e.target.value)} placeholder="example@gmail.com" /></label>
    <label className="field"><span>Trường</span><input value={form.school} onChange={e => set('school', e.target.value)} /></label>
    <label className="field"><span>Hạng mục</span><select value={form.categoryId} onChange={e => set('categoryId', e.target.value)}><option value="singing">Hát tiếng Anh</option><option value="dance">Nhảy tiếng Anh</option></select></label>
    <label className="field"><span>Vòng thi</span><select value={form.roundId} onChange={e => set('roundId', e.target.value)}><option value="preliminary">Sơ loại</option><option value="final">Chung kết</option></select></label>
    <label className="field"><span>Bảng thi</span><select required value={form.board} onChange={e => set('board', e.target.value)}><option value="">Chọn bảng...</option><option value="A">Bảng A · Tiểu học</option><option value="B">Bảng B · THCS</option><option value="C">Bảng C · THPT</option></select></label>
    {editing ? <><label className="field"><span>Trạng thái</span><select value={form.status} onChange={e => set('status', e.target.value)}><option value="active">Đang dự thi</option><option value="withdrawn">Rút lui</option></select></label>
    <label className="field"><span>Điểm trừ vượt thời lượng (0–5)</span><input type="number" min="0" max="5" step="1" value={form.penalty} onChange={e => set('penalty', e.target.value)} /></label></> : <span />}
    <label className="field span-2"><span>Link video (Google Drive / YouTube)</span><input type="url" placeholder="https://drive.google.com/... hoặc https://youtu.be/..." value={form.videoUrl} onChange={e => set('videoUrl', e.target.value)} /></label>
    <div className="dialog-actions span-2"><button type="button" className="btn line" onClick={onClose}>Hủy</button><button className="btn primary" disabled={busy}>Lưu tiết mục</button></div></form></Dialog>;
}
function DeleteEntriesDialog({ list, all, submissions, busy, onClose, onConfirm }: { list: Entry[]; all: Entry[]; submissions: any[]; busy: boolean; onClose: () => void; onConfirm: () => void }) {
  const ids = new Set(list.map(e => e.id)); const votes = (id: string) => submissions.filter(x => x.entry_id === id).length;
  const scored = list.filter(e => votes(e.id) > 0); const totalVotes = scored.reduce((t, e) => t + votes(e.id), 0);
  const blocked = list.filter(e => all.some(x => x.source_entry_id === e.id && !ids.has(x.id)));
  const single = list.length === 1;
  return <Dialog title={single ? 'Xóa thí sinh / tiết mục?' : `Xóa ${list.length} tiết mục đã chọn?`} intro="Tiết mục sẽ được chuyển vào Thùng rác: biến mất khỏi danh sách, phân công của giám khảo và bảng xếp hạng. Bạn có thể khôi phục bất kỳ lúc nào." onClose={onClose}>
    <div className="detail-total" style={{ marginBottom: 12, display: 'block' }}>{list.slice(0, 8).map(e => <div key={e.id} style={{ display: 'flex', justifyContent: 'space-between', gap: 12, padding: '3px 0' }}><span><b>{e.entry_code}</b> · {e.contestant_name}{e.title ? ` — ${e.title}` : ''}</span>{votes(e.id) > 0 && <span className="status done">{votes(e.id)} phiếu</span>}</div>)}{list.length > 8 && <div style={{ paddingTop: 4, color: '#6b7699' }}>… và {list.length - 8} tiết mục khác</div>}</div>
    {scored.length > 0 && <Alert kind="info">{scored.length} tiết mục đã có phiếu chấm ({totalVotes} phiếu). Điểm của các tiết mục này được <b>giữ nguyên</b> trong Thùng rác, không bị xóa, và sẽ trở lại khi khôi phục.</Alert>}
    {blocked.length > 0 && <Alert kind="warning">{blocked.map(e => e.entry_code).join(', ')} đã có bản ở vòng Chung kết nên chưa thể xóa. Hãy chọn cả bản chung kết hoặc xóa bản chung kết trước.</Alert>}
    <div className="dialog-actions"><button className="btn line" onClick={onClose}>Hủy</button><button className="btn danger" disabled={busy} onClick={onConfirm}>Chuyển vào Thùng rác</button></div></Dialog>;
}
function TrashPanel({ trash, busy, onRestore, onPurge }: { trash: { entries: any[]; scores: any[] }; busy: boolean; onRestore: (ids: string[]) => void; onPurge: (ids: string[]) => void }) {
  const [sel, setSel] = useState<Set<string>>(new Set()); const [purging, setPurging] = useState<any[] | null>(null);
  const items = trash.entries; useEffect(() => { setSel(prev => { const next = new Set(Array.from(prev).filter(id => items.some(e => e.id === id))); return next.size === prev.size ? prev : next; }); }, [items]);
  const picked = items.filter(e => sel.has(e.id)); const purgeable = picked.filter(e => Number(e.submission_count) === 0);
  const toggle = (id: string) => setSel(prev => { const n = new Set(prev); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const exportScores = () => { const by = new Map(items.map(e => [e.id, e])); const head = ['Mã tiết mục (gốc)', 'Tên tiết mục', 'Thí sinh/nhóm', 'Vòng', 'Bảng', 'Giám khảo', 'Tổng điểm', 'Trạng thái phiếu', 'Thời gian nộp'];
    const rows = trash.scores.map(x => { const e: any = by.get(x.entry_id) || {}; return [e.original_code, e.title, e.contestant_name, e.round_name, e.board, x.judge_name, x.total_score, x.status === 'submitted' ? 'Đã nộp' : 'Đã mở lại', x.submitted_at]; });
    download('lightup-diem-trong-thung-rac.csv', [head, ...rows].map(r => r.map(csvCell).join(',')).join('\r\n')); };
  return <section className="card flush"><div className="card-head"><div><h2>Thùng rác</h2><p>Tiết mục đã xóa không hiện với giám khảo và không tính vào xếp hạng, nhưng phiếu chấm và điểm vẫn được lưu nguyên vẹn. Tiết mục đã có phiếu chấm chỉ có thể khôi phục; chỉ tiết mục chưa có phiếu mới được xóa vĩnh viễn.</p></div>
      <div className="chips"><button className="btn line sm" disabled={!trash.scores.length} onClick={exportScores}><Icon n="download" />Xuất điểm đã lưu</button></div></div>
    {sel.size > 0 && <div style={{ display: 'flex', gap: 12, alignItems: 'center', flexWrap: 'wrap', padding: '10px 22px', background: '#f1f4fb', borderTop: '1px solid var(--line)' }}><b>Đã chọn {sel.size} tiết mục</b><button className="btn primary sm" disabled={busy} onClick={() => onRestore(picked.map(e => e.id))}>Khôi phục</button><button className="btn danger sm" disabled={busy || !purgeable.length} onClick={() => setPurging(purgeable)} title={purgeable.length ? undefined : 'Các tiết mục đã chọn đều có phiếu chấm nên được giữ lại'}>Xóa vĩnh viễn ({purgeable.length})</button><button className="link-btn" onClick={() => setSel(new Set())}>Bỏ chọn</button></div>}
    <div className="table-wrap"><table><thead><tr><th style={{ width: 40 }}><input type="checkbox" aria-label="Chọn tất cả" checked={items.length > 0 && items.every(e => sel.has(e.id))} onChange={ev => setSel(ev.target.checked ? new Set(items.map(e => e.id)) : new Set())} /></th><th>Mã gốc</th><th>Tiết mục / Thí sinh</th><th>Vòng · Bảng</th><th>Điểm đã lưu</th><th>Xóa lúc</th><th className="num">Thao tác</th></tr></thead><tbody>
      {items.map(e => <tr key={e.id}><td><input type="checkbox" aria-label={`Chọn ${e.original_code}`} checked={sel.has(e.id)} onChange={() => toggle(e.id)} /></td><td><span className="chip code">{e.original_code}</span></td><td><b>{e.title}</b><small>{e.contestant_name}{e.school ? ` · ${e.school}` : ''}</small></td><td>{e.round_name}<small>{e.board ? `Bảng ${e.board}` : '—'} · {e.category_name}</small></td>
        <td>{Number(e.submission_count) > 0 ? <><span className="status done">{e.submission_count} phiếu</span>{e.avg_score != null && <small>Trung bình {fmt(e.avg_score)}</small>}</> : <span className="status off">Chưa có phiếu</span>}</td><td>{vnTime(e.deleted_at)}</td>
        <td className="num"><div className="row-actions"><button className="link-btn" disabled={busy} onClick={() => onRestore([e.id])}>Khôi phục</button>{Number(e.submission_count) === 0 && <button className="link-btn danger" disabled={busy} onClick={() => setPurging([e])}>Xóa vĩnh viễn</button>}</div></td></tr>)}</tbody></table>
      {!items.length && <div className="empty">Thùng rác trống.</div>}</div>
    {purging && <Dialog title="Xóa vĩnh viễn?" intro={`${purging.length} tiết mục chưa có phiếu chấm sẽ bị xóa hẳn khỏi hệ thống. Thao tác này không thể hoàn tác.`} onClose={() => setPurging(null)}><div className="dialog-actions"><button className="btn line" onClick={() => setPurging(null)}>Hủy</button><button className="btn danger" disabled={busy} onClick={() => { const ids = purging.map(e => e.id); setPurging(null); onPurge(ids); }}>Xóa vĩnh viễn</button></div></Dialog>}</section>;
}
function EntriesPanel({ entries, roundLabel, onEdit, onDelete, onImport, onExport }: any) {
  const [q, setQ] = useState(''); const [cat, setCat] = useState('all'); const [bd, setBd] = useState('all'); const [missingOnly, setMissingOnly] = useState(false); const [sel, setSel] = useState<Set<string>>(new Set());
  useEffect(() => { setSel(prev => { const next = new Set(Array.from(prev).filter(id => entries.some((e: Entry) => e.id === id))); return next.size === prev.size ? prev : next; }); }, [entries]);
  const textOf = (e: Entry) => `${e.entry_code} ${e.title} ${e.contestant_name} ${e.school} ${e.representative_phone || ''} ${e.representative_email || ''}`.toLowerCase();
  const isMissing = (e: Entry) => !e.title || !e.representative_phone || !e.representative_email;
  const match = (e: Entry, skip?: 'cat' | 'bd') => (skip === 'cat' || cat === 'all' || e.category_id === cat) && (skip === 'bd' || bd === 'all' || e.board === bd) && (!missingOnly || isMissing(e)) && textOf(e).includes(q.toLowerCase());
  const list = entries.filter((e: Entry) => match(e));
  const catCount = (v: string) => entries.filter((e: Entry) => match(e, 'cat') && (v === 'all' || e.category_id === v)).length;
  const bdCount = (v: string) => entries.filter((e: Entry) => match(e, 'bd') && (v === 'all' || e.board === v)).length;
  const filtered = cat !== 'all' || bd !== 'all' || missingOnly || q.trim() !== '';
  const n = (fn: (e: Entry) => boolean) => list.filter(fn).length;
  const tpl = () => download('mau-import-lightup.csv', ['Mã tiết mục,Tên tiết mục,Hình thức dự thi,Tên thí sinh/nhóm,SĐT người đại diện,Email người đại diện,Trường,Hạng mục,Vòng thi,Bảng thi,Link Google Drive', 'LU001,Tên tiết mục,Cá nhân,Tên thí sinh hoặc tên nhóm,0900000000,example@gmail.com,Tên trường,singing,preliminary,A,https://drive.google.com/file/d/ID/view'].join('\r\n'));
  return <section className="card flush"><div className="card-head"><div><h2>Quản lý tiết mục dự thi <span className="count-badge" title={`Tiết mục vòng ${roundLabel}`}>{filtered ? `${list.length} / ${entries.length}` : entries.length}</span></h2><div className="stat-row"><span className="chip round">Vòng {roundLabel}: {entries.length} tiết mục{filtered ? ` · đang hiển thị ${list.length}` : ''}</span><span className="chip singing">Hát {n(e => e.category_id === 'singing')}</span><span className="chip dance">Nhảy {n(e => e.category_id === 'dance')}</span><span className="chip round">Bảng A {n(e => e.board === 'A')} · B {n(e => e.board === 'B')} · C {n(e => e.board === 'C')}</span><span className="chip round">Cá nhân {n(e => e.entry_type !== 'group')} · Nhóm {n(e => e.entry_type === 'group')}</span>{n(isMissing) > 0 && <span className="chip" style={{ background: 'var(--amber-soft)', color: 'var(--amber)' }}>Thiếu thông tin {n(isMissing)}</span>}</div><p>Mỗi tiết mục là một đối tượng chấm điểm độc lập. Video lưu bằng link Google Drive hoặc YouTube. Nhập CSV: bắt buộc có Mã tiết mục, Tên thí sinh/nhóm, Hạng mục, Bảng thi (A/B/C), dòng thiếu hoặc sai sẽ bị bỏ qua. Thiếu Tên tiết mục, SĐT hoặc Email vẫn được nhập và được báo để bổ sung sau.</p></div><button className="btn primary sm" onClick={() => onEdit(null)}><Icon n="plus" />Thêm tiết mục</button></div>
    <div className="head-tools"><div className="toolbar"><div className="input-icon"><Icon n="search" /><input aria-label="Tìm tiết mục" placeholder="Tìm mã, tên tiết mục, thí sinh, trường..." value={q} onChange={e => setQ(e.target.value)} /></div>
      <select aria-label="Lọc hạng mục" value={cat} onChange={e => setCat(e.target.value)}><option value="all">{`Tất cả hạng mục (${catCount('all')})`}</option><option value="singing">{`Hát tiếng Anh (${catCount('singing')})`}</option><option value="dance">{`Nhảy tiếng Anh (${catCount('dance')})`}</option></select>
      <select aria-label="Lọc bảng thi" value={bd} onChange={e => setBd(e.target.value)}><option value="all">{`Tất cả bảng (${bdCount('all')})`}</option><option value="A">{`Bảng A (${bdCount('A')})`}</option><option value="B">{`Bảng B (${bdCount('B')})`}</option><option value="C">{`Bảng C (${bdCount('C')})`}</option></select>
      <label className="inline-check" style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 13, whiteSpace: 'nowrap' }}><input type="checkbox" checked={missingOnly} onChange={ev => setMissingOnly(ev.target.checked)} />Chỉ hiện tiết mục thiếu thông tin ({entries.filter((e: Entry) => !e.title || !e.representative_phone || !e.representative_email).length})</label><button className="btn line sm" onClick={onExport}><Icon n="download" />Xuất CSV/Excel</button><label className="btn line sm file-btn"><Icon n="upload" />Nhập CSV<input type="file" accept=".csv,text/csv" onChange={e => { onImport(e.target.files?.[0]); e.target.value = ''; }} /></label><button className="link-btn" onClick={tpl}>Tải mẫu</button></div></div>
    {sel.size > 0 && <div style={{ display: 'flex', gap: 12, alignItems: 'center', flexWrap: 'wrap', padding: '10px 22px', background: 'var(--red-soft)', borderTop: '1px solid var(--line)' }}><b>Đã chọn {sel.size} tiết mục</b><button className="btn danger sm" onClick={() => onDelete(entries.filter((e: Entry) => sel.has(e.id)))}>Xóa đã chọn</button><button className="link-btn" onClick={() => setSel(new Set())}>Bỏ chọn</button></div>}
    <div className="table-wrap"><table><thead><tr><th style={{ width: 40 }}><input type="checkbox" aria-label="Chọn tất cả tiết mục đang hiển thị" checked={list.length > 0 && list.every((e: Entry) => sel.has(e.id))} onChange={ev => setSel(prev => { const n = new Set(prev); list.forEach((e: Entry) => ev.target.checked ? n.add(e.id) : n.delete(e.id)); return n; })} /></th><th>Mã</th><th>Tiết mục / Thí sinh</th><th>Liên hệ đại diện</th><th>Hạng mục</th><th>Bảng</th><th>Video</th><th>Trạng thái</th><th className="num">Thao tác</th></tr></thead><tbody>{list.map((e: Entry) => <tr key={e.id}><td><input type="checkbox" aria-label={`Chọn ${e.entry_code}`} checked={sel.has(e.id)} onChange={() => setSel(prev => { const n = new Set(prev); if (n.has(e.id)) n.delete(e.id); else n.add(e.id); return n; })} /></td><td><span className="chip code">{e.entry_code}</span></td><td><b>{e.title || <span className="muted">Chưa có tên tiết mục</span>}</b><small>{e.entry_type === 'group' ? 'Nhóm' : 'Cá nhân'}: {e.contestant_name}{e.school ? ` · ${e.school}` : ''}{e.penalty ? ` · trừ ${e.penalty} điểm vượt giờ` : ''}</small></td><td className="contact-cell"><div>{e.representative_phone || <span className="muted">Chưa có SĐT</span>}</div><small>{e.representative_email || 'Chưa có email'}</small></td><td>{catChip(e)}</td><td style={{ whiteSpace: 'nowrap' }}>{e.board ? BOARD_NAMES[e.board] : 'Chưa có bảng'}</td><td>{e.video_url ? <a href={e.video_url} target="_blank" rel="noreferrer">Mở link</a> : <span className="status warn">Chưa có</span>}</td><td><span className={`status ${e.status === 'active' ? 'done' : 'off'}`}>{e.status === 'active' ? 'Đang dự thi' : 'Rút lui'}</span></td><td className="num"><div className="row-actions"><button className="link-btn" onClick={() => onEdit(e)}>Sửa</button><button className="link-btn danger" onClick={() => onDelete([e])}>Xóa</button></div></td></tr>)}</tbody></table>{!list.length && <div className="empty">Chưa có tiết mục phù hợp.</div>}</div></section>;
}
function AssignmentsPanel({ entries, judges, assignments, busy, onAssign, onRemove }: any) {
  const [judgeId, setJudgeId] = useState(''); const [entryId, setEntryId] = useState(''); const [rm, setRm] = useState<any>(null); const [bulk, setBulk] = useState(false);
  useEffect(() => { if (!judgeId && judges[0]) setJudgeId(judges[0].id); if (!entries.some((e: Entry) => e.id === entryId)) setEntryId(entries[0]?.id || ''); }, [judges, entries, entryId]);
  const isBulk = entryId.startsWith('__');
  const sc = parseScope(entryId); const scope = entries.filter((e: Entry) => (!sc.categoryId || e.category_id === sc.categoryId) && (!sc.roundId || e.round_id === sc.roundId));
  const already = new Set(assignments.filter((a: any) => a.judge_id === judgeId).map((a: any) => a.entry_id));
  const toAdd = scope.filter((e: Entry) => !already.has(e.id)).length;
  const judgeName = judges.find((j: Judge) => j.id === judgeId)?.display_name || '';
  const scopeLabel = `tất cả tiết mục${sc.categoryId === 'singing' ? ' Hát' : sc.categoryId === 'dance' ? ' Nhảy' : ''}${sc.roundId === 'final' ? ' vòng Chung kết' : sc.roundId === 'preliminary' ? ' vòng Sơ loại' : ''}`;
  const submit = () => isBulk ? setBulk(true) : onAssign({ judgeId, entryId });
  return <section className="card flush"><div className="card-head"><div><h2>Phân công giám khảo</h2><p>Một tiết mục có thể được chấm bởi nhiều giám khảo. Chọn “Tất cả” để phân công hàng loạt; tiết mục đã phân công trước đó sẽ được bỏ qua. Chỉ gỡ được khi chưa phát sinh phiếu nộp.</p></div></div>
    <div className="head-tools"><div className="toolbar"><select aria-label="Giám khảo" value={judgeId} onChange={e => setJudgeId(e.target.value)} style={{ flex: 1 }}><option value="">Chọn giám khảo</option>{judges.map((j: Judge) => <option key={j.id} value={j.id}>{j.display_name}</option>)}</select>
      <select aria-label="Tiết mục" value={entryId} onChange={e => setEntryId(e.target.value)} style={{ flex: 1.4 }}><option value="">Chọn tiết mục</option>
        <optgroup label="Phân công hàng loạt"><option value="__all__">Tất cả tiết mục ({entries.length})</option><option value="__cat:singing">Tất cả tiết mục Hát ({entries.filter((e: Entry) => e.category_id === 'singing').length})</option><option value="__cat:dance">Tất cả tiết mục Nhảy ({entries.filter((e: Entry) => e.category_id === 'dance').length})</option>
</optgroup>
        <optgroup label="Từng tiết mục">{entries.map((e: Entry) => <option key={e.id} value={e.id}>{e.entry_code} · {e.title}</option>)}</optgroup></select>
      <button className="btn primary" disabled={busy || !judgeId || !entryId || (isBulk && toAdd === 0)} onClick={submit}>Phân công</button></div>
      {isBulk && judgeId && <p className="fine" style={{ padding: '10px 0 0' }}>{toAdd > 0 ? `Sẽ thêm ${toAdd} tiết mục mới cho giám khảo này` : 'Giám khảo này đã được phân công tất cả tiết mục trong nhóm này'}{scope.length - toAdd > 0 && toAdd > 0 ? `, bỏ qua ${scope.length - toAdd} tiết mục đã có.` : '.'}</p>}</div>
    <div className="table-wrap"><table><thead><tr><th>Mã tiết mục</th><th>Tên tiết mục</th><th>Giám khảo</th><th /></tr></thead><tbody>{assignments.map((a: any) => <tr key={a.id}><td><span className="chip code">{a.entry_code}</span></td><td>{a.title}</td><td>{a.judge_name}</td><td className="num"><button className="link-btn danger" onClick={() => setRm(a)}>Gỡ</button></td></tr>)}</tbody></table>{!assignments.length && <div className="empty">Chưa có phân công.</div>}</div>
    {bulk && <Dialog title="Phân công hàng loạt?" intro={`Giám khảo ${judgeName} sẽ được phân công thêm ${toAdd} tiết mục (${scopeLabel}).${scope.length - toAdd > 0 ? ` ${scope.length - toAdd} tiết mục đã phân công trước đó sẽ được bỏ qua.` : ''} Bạn có thể gỡ từng phân công sau, miễn là chưa có phiếu nộp.`} onClose={() => setBulk(false)}><div className="dialog-actions"><button className="btn line" onClick={() => setBulk(false)}>Hủy</button><button className="btn primary" disabled={busy} onClick={() => { onAssign({ judgeId, entryId }); setBulk(false); }}>Phân công {toAdd} tiết mục</button></div></Dialog>}
    {rm && <Dialog title="Gỡ phân công?" intro={`Giám khảo ${rm.judge_name} sẽ không còn thấy tiết mục ${rm.entry_code} · ${rm.title}.`} onClose={() => setRm(null)}><div className="dialog-actions"><button className="btn line" onClick={() => setRm(null)}>Giữ lại</button><button className="btn danger" onClick={() => { onRemove(rm.id); setRm(null); }}>Gỡ phân công</button></div></Dialog>}</section>;
}
function SubmissionsPanel({ submissions, busy, onReopen }: any) {
  const [detail, setDetail] = useState<any>(null); const [reopen, setReopen] = useState<any>(null); const [reason, setReason] = useState(''); const [err, setErr] = useState('');
  async function inspect(id: string) { setErr(''); try { setDetail(await api(`/admin/submissions/${id}`)); } catch (e: any) { setErr(e.message); } }
  return <section className="card flush"><div className="card-head"><div><h2>Quản lý phiếu chấm</h2><p>Chỉ Admin được xem điểm của các giám khảo. Khi mở lại, hệ thống ghi lý do và giữ bản điểm cũ trong nhật ký.</p></div></div>{err && <div style={{ padding: '0 22px' }}><Alert kind="error" onClose={() => setErr('')}>{err}</Alert></div>}
    <div className="table-wrap"><table><thead><tr><th>Tiết mục</th><th>Giám khảo</th><th className="num">Điểm</th><th>Trạng thái</th><th>Thời gian</th><th className="num">Thao tác</th></tr></thead><tbody>{submissions.map((s: any) => <tr key={s.id}><td><b>{s.entry_code} · {s.title}</b><small>{s.contestant_name}</small></td><td>{s.judge_name}</td><td className="num score-num">{fmt(s.total_score)}</td><td><StatusPill status={s.status} /></td><td style={{ fontSize: 12, whiteSpace: 'nowrap' }}>{vnTime(s.submitted_at)}</td><td className="num"><div className="row-actions"><button className="link-btn" onClick={() => inspect(s.id)}>Chi tiết</button>{s.status === 'submitted' && <button className="link-btn danger" onClick={() => { setReopen(s); setReason(''); }}>Mở lại</button>}</div></td></tr>)}</tbody></table>{!submissions.length && <div className="empty">Chưa có phiếu điểm nào.</div>}</div>
    {detail && <Dialog title={`${detail.entry_code} · ${detail.title}`} intro={`Giám khảo: ${detail.judge_name}`} onClose={() => setDetail(null)}>{detail.details?.map((d: any, i: number) => <div className="detail-line" key={d.criterion_id}><span>{i + 1}. {d.name}<small>Tối đa {fmt(d.max_score)} điểm</small></span><b>{fmt(d.score)}</b></div>)}<div className="detail-total"><span>Tổng điểm</span><b>{fmt(detail.total_score)}</b></div>{detail.comment && <p style={{ fontSize: 13, color: 'var(--muted)', lineHeight: 1.6 }}>Nhận xét: {detail.comment}</p>}<div className="dialog-actions"><button className="btn line" onClick={() => setDetail(null)}>Đóng</button></div></Dialog>}
    {reopen && <Dialog title="Mở lại phiếu chấm" intro={`${reopen.entry_code} · ${reopen.title} — giám khảo ${reopen.judge_name} sẽ có thể sửa và nộp lại. Lý do được ghi vào nhật ký.`} onClose={() => setReopen(null)}><label className="field"><span>Lý do mở lại</span><textarea rows={3} autoFocus value={reason} onChange={e => setReason(e.target.value)} /></label><div className="dialog-actions"><button className="btn line" onClick={() => setReopen(null)}>Hủy</button><button className="btn danger" disabled={busy || !reason.trim()} onClick={async () => { await onReopen(reopen.id, reason.trim()); setReopen(null); }}>Mở lại phiếu</button></div></Dialog>}</section>;
}
function RankingPanel({ rows, activeRound, error, loadedAt, refreshing, onRefresh }: { rows: any[]; activeRound: 'preliminary' | 'final'; error: string; loadedAt: Date | null; refreshing: boolean; onRefresh: () => void }) {
  const [cat, setCat] = useState('singing');
  const selectedRound = activeRound;
  const selectedCat = rows.some(r => r.category_id === cat) ? cat : (rows.some(r => r.category_id === 'singing') ? 'singing' : 'dance');
  const categoryLabel = selectedCat === 'singing' ? 'Hát tiếng Anh' : 'Nhảy trên nền nhạc tiếng Anh';
  const roundLabel = selectedRound === 'final' ? 'Chung kết' : 'Sơ loại';
  const group = rows.filter(r => r.category_id === selectedCat && r.round_id === selectedRound);
  const byName = (a: any, b: any) => a.contestant_name.localeCompare(b.contestant_name, 'vi', { sensitivity: 'base' });
  const official = group.filter(r => r.official).sort((a, b) => Number(a.rank || 999999) - Number(b.rank || 999999) || byName(a, b));
  const pending = group.filter(r => !r.official).sort((a, b) => b.submitted_count - a.submitted_count || byName(a, b));
  const podium = official.slice(0, 3);
  const rest = [...official.slice(3), ...pending];
  const ties = official.filter(r => r.tie).length;
  const resolveTie = async (r: any) => { const members = official.filter(x => x.tie_group_key === r.tie_group_key); const suggested = members.map(x => x.entry_code).join(', '); const answer = window.prompt(`Nhập thứ tự ưu tiên từ cao xuống thấp, phân cách bằng dấu phẩy. Các mã phải gồm đủ ${members.length} tiết mục:\n${members.map(x => `${x.entry_code} — ${x.contestant_name}`).join('\n')}`, suggested); if (!answer) return; const codes = answer.split(',').map((x: string) => x.trim()).filter(Boolean); const ids = codes.map((code: string) => members.find(x => x.entry_code.toLowerCase() === code.toLowerCase())?.id); if (ids.length !== members.length || ids.some((x: any) => !x) || new Set(ids).size !== members.length) { alert('Thứ tự không hợp lệ. Hãy nhập đủ mã tiết mục, mỗi mã một lần.'); return; } try { await api('/ranking/decision', { method: 'POST', body: JSON.stringify({ groupKey: r.tie_group_key, orderedEntryIds: ids, note: 'Ban tổ chức xác nhận thứ tự phân định' }) }); onRefresh(); } catch (e: any) { alert(e.message || 'Không thể lưu kết quả phân định.'); } };
  const medal = (k: number) => k === 1 ? '🥇' : k === 2 ? '🥈' : '🥉';
  const exportRanking = () => download(`lightup-bang-xep-hang-${selectedCat}-${selectedRound}.csv`, [['Hạng', 'Mã', 'Tiết mục', 'Thí sinh/nhóm', 'Trường', 'Bảng', 'Hạng mục', 'Vòng', 'Điểm trung bình', 'Điểm trừ vượt giờ', 'Số phiếu', 'Trạng thái'], ...[...official, ...pending].map(r => [r.official ? r.rank : '', r.entry_code, r.title, r.contestant_name, r.school || '', r.board || '', r.category_name, r.round_name, r.official ? r.average_score : '', r.penalty || '', `${r.submitted_count}/${r.assigned_count}`, r.official ? (r.tie ? 'Đủ phiếu - chờ phân định' : 'Đủ phiếu') : 'Chưa đủ'])].map(row => row.map(csvCell).join(',')).join('\r\n'));
  return <>
    <div className="board-head ranking-toolbar"><div><small>FPT SCHOOLS HÀ TĨNH · LIVE LEADERBOARD</small><h2>Bảng xếp hạng Light Up Hà Tĩnh 2026</h2></div>
      <div className="ranking-controls">
        <div className="segmented ranking-category-tabs" role="tablist" aria-label="Hạng mục">
          <button role="tab" aria-selected={selectedCat === 'singing'} className={selectedCat === 'singing' ? 'active' : ''} onClick={() => setCat('singing')}>Hát</button>
          <button role="tab" aria-selected={selectedCat === 'dance'} className={selectedCat === 'dance' ? 'active' : ''} onClick={() => setCat('dance')}>Nhảy</button>
        </div>
      </div>
    </div>
    <section className="card flush ranking-card">
      <div className="card-head ranking-card-head"><div><h2>{categoryLabel} · {roundLabel}</h2><p>Xếp hạng chung toàn hạng mục, không chia theo bảng. {selectedRound === 'final' ? 'Cần đủ 4/4 giám khảo' : 'Cần đủ 3/3 giám khảo'} nộp phiếu để có thứ hạng; các trường hợp chưa đủ phiếu vẫn được liệt kê ở cuối danh sách.</p></div>
        <div className="chips"><span className="status done">Đủ phiếu: {official.length}/{group.length}</span>{loadedAt && <small style={{ color: '#6b7699' }}>Cập nhật lúc {loadedAt.toLocaleTimeString('vi-VN')}</small>}<button className="btn line sm" disabled={refreshing} onClick={onRefresh}>{refreshing ? 'Đang tải…' : 'Làm mới'}</button><button className="btn line sm" onClick={exportRanking}><Icon n="download" />Xuất bảng điểm</button></div>
      </div>
      {error && <div style={{ padding: '0 22px' }}><Alert kind="error">Không tải được bảng xếp hạng: {error}</Alert></div>}
      {ties > 0 && <div style={{ padding: '0 22px' }}><Alert kind="warning">{ties} tiết mục còn bằng điểm sau khi xét tiêu chí phụ. Admin cần nhập thứ tự phân định theo quyết định của Ban Giám khảo để chốt đúng 3 giải.</Alert></div>}
      {podium.length > 0 && <div className="podium">{podium.map((r, i) => { const k = Number(r.rank || i + 1); return <div key={r.id} className={`podium-card p${i + 1}`}>
        <div className="podium-medal">{medal(i + 1)}</div>
        <span className="podium-rank">Hạng {k}</span>
        <b className="podium-name">{r.contestant_name}</b>
        <small className="podium-piece">{r.title}</small>
        <small className="podium-school">{r.school || '—'}{r.board ? ` · Bảng ${r.board}` : ''}</small>
        <div className="podium-score">{fmt(r.average_score)}<small>điểm</small></div>
        <span className="chip code">{r.entry_code}</span>
        {r.tie && <button className="btn line sm" onClick={() => resolveTie(r)}>Phân định</button>}
        {r.manually_resolved && <small className="status done">Đã phân định</small>}
        {(r.penalty > 0 || r.trimmed > 0) && <small className="podium-note">{r.penalty > 0 ? `đã trừ ${r.penalty} (vượt giờ)` : ''}{r.penalty > 0 && r.trimmed > 0 ? ' · ' : ''}{r.trimmed > 0 ? `bỏ ${r.trimmed} phiếu cao/thấp nhất` : ''}</small>}
      </div>; })}</div>}
      <div className="table-wrap"><table className="ranking-table"><thead><tr><th>Hạng</th><th>Thí sinh / nhóm</th><th>Mã tiết mục</th><th>Trường</th><th>Bảng</th><th>Tiến độ phiếu</th><th>Trạng thái</th><th className="num">Điểm trung bình</th><th>Phân định</th></tr></thead><tbody>{rest.map(r => { const k = r.official ? Number(r.rank || 0) : 0; const rankClass = k >= 1 && k <= 3 ? `rank-row-${k}` : ''; return <tr key={r.id} className={rankClass}>
        <td>{r.official ? <span className={`rank-badge r${k <= 3 ? k : ''}`}>{`#${k}`}</span> : '—'}</td>
        <td><b>{r.contestant_name}</b><small>{r.title}</small></td><td><span className="chip code">{r.entry_code}</span></td><td>{r.school || '—'}</td><td>{r.board ? `Bảng ${r.board}` : '—'}</td>
        <td>{r.submitted_count}/{r.assigned_count}{!r.official && <small className="ranking-vote-note">Cần đủ {r.required_judges} phiếu</small>}</td>
        <td><span className={`status ${r.official ? (r.tie ? 'warn' : 'done') : r.assigned_count ? 'warn' : 'off'}`}>{r.official ? (r.tie ? 'Bằng điểm – chờ phân định' : 'Đủ phiếu') : r.assigned_count ? `Chưa đủ ${r.required_judges} phiếu` : 'Chưa phân công'}</span></td>
        <td className="num score-num">{r.official ? fmt(r.average_score) : '—'}{r.official && (r.penalty > 0 || r.trimmed > 0) && <small>{r.penalty > 0 ? `đã trừ ${r.penalty} (vượt giờ)` : ''}{r.penalty > 0 && r.trimmed > 0 ? ' · ' : ''}{r.trimmed > 0 ? `bỏ ${r.trimmed} phiếu cao/thấp nhất` : ''}</small>}</td><td>{r.tie && <button className="btn line sm" onClick={() => resolveTie(r)}>Phân định thứ hạng</button>}{r.manually_resolved && <span className="status done">Đã phân định</span>}</td>
      </tr>; })}</tbody></table>{!group.length && <div className="empty">Chưa có thí sinh trong {categoryLabel.toLowerCase()} · {roundLabel.toLowerCase()}.</div>}{group.length > 0 && !rest.length && <div className="empty">Chưa có thêm thí sinh ngoài top 3.</div>}</div>
    </section>
  </>;
}
function PromotionPanel({ ranking, entries, busy, onPromote }: { ranking: any[]; entries: Entry[]; busy: boolean; onPromote: (ids: string[]) => Promise<any> }) {
  const QUOTA = 3; const promoted = useMemo(() => new Set(entries.filter(e => e.source_entry_id).map(e => e.source_entry_id as string)), [entries]);
  const prelim = ranking.filter(r => r.round_id === 'preliminary');
  const groups = useMemo(() => (([['singing', 'Hát tiếng Anh'], ['dance', 'Nhảy trên nền nhạc tiếng Anh']] as [string, string][]).flatMap(([cid, cname]) => ['A', 'B', 'C'].map(b => {
    const rows = prelim.filter(r => r.category_id === cid && r.board === b);
    const official = rows.filter(r => r.official).sort((x, y) => x.rank_board - y.rank_board || x.contestant_name.localeCompare(y.contestant_name, 'vi'));
    const pending = rows.filter(r => !r.official);
    const cutoffTie = official.length > QUOTA && official[QUOTA - 1].rank_board === official[QUOTA].rank_board;
    const suggested = official.slice(0, QUOTA).filter(r => !promoted.has(r.id) && !(cutoffTie && r.rank_board === official[QUOTA - 1].rank_board));
    return { key: `${cid}-${b}`, cid, cname, b, official, pending, cutoffTie, suggested, done: official.filter(r => promoted.has(r.id)).length };
  }))), [ranking, promoted]);
  const [sel, setSel] = useState<Set<string>>(new Set()); const [inited, setInited] = useState(false); const [tab, setTab] = useState<'singing' | 'dance'>('singing'); const [confirm, setConfirm] = useState(false);
  useEffect(() => { if (!inited && prelim.length) { setSel(new Set(groups.flatMap(g => g.suggested.map(r => r.id)))); setInited(true); } }, [prelim.length, inited]);
  const resetSuggest = () => setSel(new Set(groups.flatMap(g => g.suggested.map(r => r.id))));
  const toggle = (id: string) => setSel(prev => { const n = new Set(prev); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const chosen = Array.from(sel).filter(id => prelim.some(r => r.id === id) && !promoted.has(id));
  const noBoard = prelim.filter(r => !['A', 'B', 'C'].includes(r.board)).length;
  const counted = (g: any) => g.official.filter((r: any) => sel.has(r.id) && !promoted.has(r.id)).length + g.done;
  return <section className="card flush"><div className="card-head"><div><h2>Chọn tiết mục vào vòng Chung kết</h2><p>Theo thể lệ: mỗi bảng (A, B, C) của từng hạng mục lấy {QUOTA} tiết mục điểm cao nhất, tổng cộng {QUOTA * 3} tiết mục Hát và {QUOTA * 3} tiết mục Nhảy. Không chuyển suất giữa các bảng. Mỗi tiết mục vào chung kết được tạo thành một bản mới với phiếu chấm trống; điểm sơ loại được giữ nguyên.</p></div>
      <button className="btn line sm" onClick={resetSuggest}>Chọn lại theo top {QUOTA}</button></div>
    <div style={{ padding: '0 22px' }}>{noBoard > 0 && <Alert kind="warning">{noBoard} tiết mục sơ loại chưa có bảng thi nên không nằm trong danh sách dưới đây. Hãy mở Thí sinh → Sửa để chọn bảng.</Alert>}</div>
    <div style={{ padding: '4px 22px 12px' }}><div className="view-toggle" role="tablist" aria-label="Hạng mục">{([['singing', 'Hát tiếng Anh'], ['dance', 'Nhảy trên nền nhạc tiếng Anh']] as ['singing' | 'dance', string][]).map(([cid, label]) => <button key={cid} role="tab" aria-selected={tab === cid} className={tab === cid ? 'active' : ''} onClick={() => setTab(cid)}>{label} · {groups.filter(g => g.cid === cid).reduce((t, g) => t + counted(g), 0)}/{QUOTA * 3}</button>)}</div></div>
    <div style={{ padding: '0 22px 8px', display: 'grid', gap: 16 }}>{groups.filter(g => g.cid === tab).map(g => { const picked = g.official.filter(r => sel.has(r.id) && !promoted.has(r.id)).length; return <div key={g.key} style={{ border: '1px solid var(--line)', borderRadius: 12, overflow: 'hidden' }}>
      <div style={{ display: 'flex', gap: 10, alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', padding: '12px 16px', background: '#f8f9fc' }}><b>{BOARD_NAMES[g.b]}</b><div className="chips">
        {g.done > 0 && <span className="status locked"><Icon n="lock" />Đã vào chung kết: {g.done}</span>}
        <span className={`status ${picked + g.done >= QUOTA ? 'done' : 'todo'}`}>Đã chọn {picked + g.done}/{QUOTA}</span>
        {g.cutoffTie && <span className="status warn"><Icon n="alert" />Bằng điểm ở suất cuối – BGK quyết định, hãy tick tay</span>}
        {g.official.length < QUOTA && <span className="status warn">Mới có {g.official.length} tiết mục đủ phiếu</span>}</div></div>
      <div className="table-wrap" style={{ maxHeight: 300, overflowY: 'auto' }}><table><thead><tr><th style={{ width: 44 }} /><th>Hạng</th><th>Thí sinh / tiết mục</th><th className="num">Điểm</th><th>Trạng thái</th></tr></thead><tbody>
        {g.official.map(r => { const done = promoted.has(r.id); return <tr key={r.id}><td><input type="checkbox" aria-label={`Chọn ${r.contestant_name}`} disabled={done || busy} checked={done || sel.has(r.id)} onChange={() => toggle(r.id)} /></td><td><span className={`rank-badge r${r.rank_board <= 3 ? r.rank_board : ''}`}>#{r.rank_board}{r.tie_board ? '=' : ''}</span></td><td><b>{r.contestant_name}</b><small>{r.entry_code} · {r.title}{r.school ? ` · ${r.school}` : ''}</small></td><td className="num score-num">{fmt(r.average_score)}</td><td>{done ? <span className="status locked"><Icon n="lock" />Đã vào chung kết</span> : r.tie_board ? <span className="status warn">Bằng điểm</span> : <span className="status done">Đủ phiếu</span>}</td></tr>; })}
        {g.pending.map(r => <tr key={r.id} style={{ opacity: .6 }}><td><input type="checkbox" disabled aria-label={`${r.contestant_name} chưa đủ phiếu`} /></td><td>—</td><td><b>{r.contestant_name}</b><small>{r.entry_code} · {r.title}</small></td><td className="num">—</td><td><span className="status warn">Chưa đủ phiếu ({r.submitted_count}/{r.assigned_count})</span></td></tr>)}</tbody></table>
        {!g.official.length && !g.pending.length && <div className="empty">Chưa có tiết mục trong bảng này.</div>}</div></div>; })}</div>
    <div style={{ padding: '8px 22px 22px', display: 'flex', gap: 14, alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap' }}>
      <p className="note">Giám khảo Sơ loại vẫn xem được lượt chấm cũ nhưng không thể thao tác sau khi chuyển vòng. Vòng Chung kết không tự kế thừa phân công; Admin cần phân công giám khảo riêng cho lượt mới.</p>
      <button className="btn primary" disabled={busy || !chosen.length} onClick={() => setConfirm(true)}><Icon n="arrow" />Đưa {chosen.length} tiết mục vào chung kết</button></div>
    {confirm && <Dialog title="Đưa vào vòng Chung kết?" intro={`Hệ thống sẽ tạo ${chosen.length} tiết mục mới ở vòng Chung kết (mã thêm hậu tố -CK). Phiếu chấm chung kết bắt đầu trống và dùng tiêu chí của vòng chung kết; điểm sơ loại không bị thay đổi. Giám khảo không được tự động phân công lại; Admin sẽ phân công riêng cho vòng Chung kết.`} onClose={() => setConfirm(false)}>
      <div className="dialog-actions"><button className="btn line" onClick={() => setConfirm(false)}>Hủy</button><button className="btn primary" disabled={busy} onClick={async () => { setConfirm(false); await onPromote(chosen); }}>Xác nhận</button></div></Dialog>}</section>;
}
function ProgressPanel({ entries, assignments, submissions, activeRound = 'preliminary', goAssign }: any) {
  const [q, setQ] = useState(''); const [cat, setCat] = useState('all'); const [st, setSt] = useState('all'); const [sort, setSort] = useState('votes');
  const rows = useMemo(() => entries.map((e: Entry) => {
    const judges = assignments.filter((a: any) => a.entry_id === e.id).map((a: any) => {
      const sub = submissions.find((x: any) => x.entry_id === e.id && x.judge_id === a.judge_id);
      return { name: a.judge_name, locked: !a.judge_active, status: sub?.status === 'submitted' ? 'done' : sub?.status === 'reopened' ? 'reopen' : 'wait' };
    });
    const total = judges.length; const done = judges.filter((j: any) => j.status === 'done').length;
    const state = total === 0 ? 'none' : done === total ? 'full' : done === 0 ? 'zero' : 'partial';
    return { e, judges, total, done, state };
  }), [entries, assignments, submissions]);
  const count = (k: string) => rows.filter((r: any) => r.state === k).length;
  const byName = (a: any, b: any) => a.e.contestant_name.localeCompare(b.e.contestant_name, 'vi', { sensitivity: 'base' }) || a.e.entry_code.localeCompare(b.e.entry_code, 'vi', { numeric: true });
  const sorters: Record<string, (a: any, b: any) => number> = { votes: (a, b) => b.done - a.done || byName(a, b), missing: (a, b) => (b.total - b.done) - (a.total - a.done) || byName(a, b), code: (a, b) => a.e.entry_code.localeCompare(b.e.entry_code, 'vi', { numeric: true }) };
  const shown = rows.filter((r: any) => (cat === 'all' || r.e.category_id === cat) && (st === 'all' || (st === 'full' ? r.state === 'full' : st === 'missing' ? r.state === 'partial' || r.state === 'zero' : r.state === st)) && `${r.e.entry_code} ${r.e.title} ${r.e.contestant_name} ${r.judges.map((j: any) => j.name).join(' ')}`.toLowerCase().includes(q.toLowerCase())).sort(sorters[sort]);
  const label: Record<string, [string, string]> = { full: ['done', 'Đủ phiếu'], partial: ['warn', 'Thiếu phiếu'], zero: ['todo', 'Chưa có phiếu'], none: ['off', 'Chưa phân công'] };
  const exportProgress = () => download(`lightup-tien-do-cham-${activeRound}.csv`, [['Mã', 'Tiết mục', 'Thí sinh/nhóm', 'Hạng mục', 'Vòng', 'Số GK được phân công', 'Số phiếu đã nộp', 'GK đã nộp', 'GK chưa nộp', 'Trạng thái'], ...shown.map((r: any) => [r.e.entry_code, r.e.title, r.e.contestant_name, r.e.category_name, r.e.round_name, r.total, r.done, r.judges.filter((j: any) => j.status === 'done').map((j: any) => j.name).join('; '), r.judges.filter((j: any) => j.status !== 'done').map((j: any) => j.name).join('; '), label[r.state][1]])].map(row => row.map(csvCell).join(',')).join('\r\n'));
  return <>
    <div className="stats"><div className="stat green"><div className="stat-top">Đủ phiếu<Icon n="check" /></div><b>{count('full')}</b><small>Đã vào bảng xếp hạng</small></div>
      <div className="stat amber"><div className="stat-top">Thiếu phiếu<Icon n="clock" /></div><b>{count('partial')}</b><small>Mới có một phần giám khảo nộp</small></div>
      <div className="stat"><div className="stat-top">Chưa có phiếu nào<Icon n="edit" /></div><b>{count('zero')}</b><small>Đã phân công, chưa ai nộp</small></div>
      <div className="stat"><div className="stat-top">Chưa phân công<Icon n="alert" /></div><b>{count('none')}</b><small>{count('none') ? <button className="link-btn" style={{ padding: 0 }} onClick={goAssign}>Đi tới Phân công</button> : 'Tất cả đã có giám khảo'}</small></div></div>
    <section className="card flush"><div className="card-head"><div><h2>Tiến độ chấm theo từng thí sinh</h2><p>Mỗi tiết mục được phân công cho bao nhiêu giám khảo và ai đã nộp phiếu. Mặc định xếp theo số phiếu đã nộp từ nhiều đến ít; bằng nhau thì xếp theo tên A–Z.</p></div><button className="btn line sm" onClick={exportProgress}><Icon n="download" />Xuất CSV</button></div>
      <div className="head-tools"><div className="toolbar"><div className="input-icon"><Icon n="search" /><input aria-label="Tìm" placeholder="Tìm mã, thí sinh, tiết mục hoặc giám khảo..." value={q} onChange={e => setQ(e.target.value)} /></div>
        <select aria-label="Lọc hạng mục" value={cat} onChange={e => setCat(e.target.value)}><option value="all">Tất cả hạng mục</option><option value="singing">Hát tiếng Anh</option><option value="dance">Nhảy tiếng Anh</option></select>
        <select aria-label="Lọc trạng thái" value={st} onChange={e => setSt(e.target.value)}><option value="all">Tất cả trạng thái</option><option value="missing">Chưa đủ phiếu</option><option value="full">Đủ phiếu</option><option value="zero">Chưa có phiếu nào</option><option value="none">Chưa phân công</option></select>
        <select aria-label="Sắp xếp" value={sort} onChange={e => setSort(e.target.value)}><option value="votes">Nhiều phiếu nhất trước</option><option value="missing">Còn thiếu nhiều phiếu trước</option><option value="code">Theo mã tiết mục</option></select></div></div>
      <div className="table-wrap"><table><thead><tr><th>Mã</th><th>Thí sinh / tiết mục</th><th>Hạng mục</th><th>Tiến độ</th><th>Giám khảo</th><th>Trạng thái</th></tr></thead><tbody>{shown.map((r: any) => { const [cls, text] = label[r.state]; return <tr key={r.e.id}>
        <td><span className="chip code">{r.e.entry_code}</span></td>
        <td><b>{r.e.contestant_name}</b><small>{r.e.title}</small></td>
        <td>{catChip(r.e)}<small>{r.e.board ? BOARD_NAMES[r.e.board] : 'Chưa có bảng'}</small></td>
        <td style={{ minWidth: 120 }}><b>{r.done}/{r.total}</b> phiếu<div className="bar" role="progressbar" aria-valuenow={r.done} aria-valuemin={0} aria-valuemax={r.total}><i style={{ width: `${r.total ? r.done * 100 / r.total : 0}%` }} /></div></td>
        <td><div className="chips">{r.judges.map((j: any, i: number) => <span key={i} className={`chip judge-${j.status}`} title={j.status === 'done' ? 'Đã nộp phiếu' : j.status === 'reopen' ? 'Phiếu được mở lại, chờ nộp lại' : 'Chưa nộp phiếu'}>{j.status === 'done' ? '✓' : j.status === 'reopen' ? '↺' : '…'} {j.name}{j.locked && j.status !== 'done' ? ' 🔒 (đã khóa)' : ''}</span>)}{!r.judges.length && <span style={{ color: 'var(--muted)', fontSize: 12 }}>Chưa có</span>}</div></td>
        <td><span className={`status ${cls}`}>{text}{r.state === 'partial' ? ` (còn ${r.total - r.done})` : ''}</span></td></tr>; })}</tbody></table>{!shown.length && <div className="empty">Không có tiết mục phù hợp.</div>}</div></section></>;
}
function AuditPanel({ rows }: { rows: any[] }) {
  return <section className="card flush"><div className="card-head"><div><h2>Nhật ký hoạt động (Audit log)</h2><p>Lưu vết các thao tác quan trọng, gồm mở lại phiếu và thay đổi phân công. Không thể xóa. Hiển thị tối đa 200 dòng mới nhất, giờ Việt Nam.</p></div></div><div className="table-wrap"><table><thead><tr><th>Thời gian</th><th>Người thực hiện</th><th>Mô tả</th><th>Thao tác</th><th>Chi tiết kỹ thuật</th></tr></thead><tbody>{rows.map(r => <tr key={r.id}><td style={{ whiteSpace: 'nowrap', fontSize: 12 }}>{vnTime(r.created_at)}</td><td>{r.actor_name}</td><td style={{ minWidth: 280 }}>{r.description || '—'}</td><td><span className="chip code">{r.action}</span></td><td className="audit-detail">{r.details}</td></tr>)}</tbody></table>{!rows.length && <div className="empty">Chưa có lịch sử.</div>}</div></section>;
}

createRoot(document.getElementById('root')!).render(<App />);