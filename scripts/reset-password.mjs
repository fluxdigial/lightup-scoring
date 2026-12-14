// Dùng: node scripts/reset-password.mjs <tên_đăng_nhập> <mật_khẩu_mới> [--remote]
// Mặc định đặt lại trong D1 LOCAL. Thêm --remote để đặt lại trên Cloudflare thật.
import { webcrypto as crypto } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { writeFileSync, unlinkSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const [username, password, flag] = process.argv.slice(2);
if (!username || !password || password.length < 12) {
  console.error('Cách dùng: node scripts/reset-password.mjs <username> <mật khẩu ≥ 12 ký tự> [--remote]');
  process.exit(1);
}
if (!/^[A-Za-z0-9._@-]+$/.test(username)) { console.error('Tên đăng nhập chứa ký tự không hợp lệ.'); process.exit(1); }

const b64 = buf => Buffer.from(buf).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
const salt = crypto.getRandomValues(new Uint8Array(16));
const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveBits']);
const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', salt, iterations: 100000, hash: 'SHA-256' }, key, 256);
const hash = `${b64(salt)}.${b64(bits)}`;

const wrangler = resolve('node_modules', 'wrangler', 'bin', 'wrangler.js');
if (!existsSync(wrangler)) { console.error('Chưa có wrangler. Hãy chạy "npm install" trong thư mục project trước.'); process.exit(1); }

const file = join(tmpdir(), `lightup-reset-${Date.now()}.sql`);
writeFileSync(file, `UPDATE users SET password_hash='${hash}', active=1 WHERE username='${username}';\nDELETE FROM login_attempts;\n`);
// Gọi wrangler trực tiếp bằng node (không qua shell) để tránh lỗi tách đối số trên Windows.
const r = spawnSync(process.execPath, [wrangler, 'd1', 'execute', 'lightup-db', flag === '--remote' ? '--remote' : '--local', '--file', file], { stdio: 'inherit' });
try { unlinkSync(file); } catch {}
if (r.status === 0) console.log(`\nĐã đặt lại mật khẩu cho "${username}" (nếu tài khoản tồn tại).`);
process.exit(r.status ?? 1);