# LIGHT UP 2026 – Scoring System

Ứng dụng chấm điểm nội bộ độc lập, chạy trên Cloudflare Workers + Cloudflare D1. Không phụ thuộc WordPress và không lưu video. Mỗi tiết mục chỉ lưu đường dẫn Google Drive; giám khảo mở video ở tab mới.

## Chức năng trong bản 1.1

### Admin
- Một tài khoản Admin duy nhất, được khởi tạo bằng secret; không có đăng ký công khai.
- Tạo/khóa tài khoản giám khảo.
- Thêm, sửa, rút lui tiết mục.
- Nhập danh sách bằng CSV tương thích Excel; xuất danh sách CSV mở bằng Excel.
- Phân công nhiều giám khảo cho một tiết mục; gỡ phân công nếu chưa phát sinh phiếu nộp.
- Xem danh sách phiếu, xem chi tiết điểm, mở lại phiếu với lý do.
- Xem bảng xếp hạng, chỉ công nhận tiết mục đủ phiếu từ tất cả giám khảo được phân công.
- Xem lịch sử hoạt động.

### Giám khảo
- Chỉ xem tiết mục được phân công.
- Mở video qua Google Drive URL.
- Chấm đủ từng tiêu chí; tổng điểm tự tính.
- Xác nhận nộp một lần. Phiếu đã nộp bị khóa.
- Không xem điểm hoặc bảng xếp hạng của giám khảo khác.

### Tiêu chí chấm
Dữ liệu seed trong `migrations/0002_seed_reference_data.sql` bám theo mục “Tiêu chí chấm điểm” công khai tại https://hatinh.lightupfptschools.vn/ (thang 100 điểm cho mỗi hạng mục ở từng vòng). Hát tiếng Anh có trọng số tiêu chí 4–5 thay đổi ở chung kết; hạng mục nhảy giữ nguyên trọng số giữa hai vòng.

## Yêu cầu
- Node.js LTS (khuyến nghị Node 20 trở lên).
- Tài khoản Cloudflare có bật `workers.dev`.
- GitHub repository riêng tư được khuyến nghị.

## Cài đặt lần đầu

Giải nén ZIP, mở Terminal/PowerShell tại thư mục `lightup-scoring`, chạy:

```bash
npm install
npx wrangler login
npx wrangler d1 create lightup-db
```

Lệnh tạo D1 trả về `database_id`. Mở `wrangler.toml`, thay `REPLACE_WITH_D1_DATABASE_ID` bằng ID vừa nhận. Không thay tên binding `DB`.

## Tạo secrets

Tạo hai chuỗi bí mật dài, khác nhau. Có thể tạo chuỗi ngẫu nhiên bằng Node:

```bash
node -e "console.log(require('crypto').randomBytes(48).toString('base64url'))"
```

Chạy riêng từng lệnh và nhập giá trị khi Wrangler hỏi:

```bash
npx wrangler secret put SESSION_SECRET
npx wrangler secret put SETUP_SECRET
```

Không đưa secret vào GitHub, không gửi secret qua tin nhắn và không ghi vào mã nguồn.

## Tạo database và nạp tiêu chí

```bash
npm run db:remote
```

Các migration sẽ tạo bảng người dùng, tiết mục, tiêu chí, phân công, phiếu chấm, lịch sử và bảng giới hạn đăng nhập. Migration cuối bảo đảm chỉ có một tài khoản Admin.

## Build và deploy

```bash
npm run build
npx wrangler deploy
```

Cloudflare sẽ cấp địa chỉ dạng `https://lightup-scoring.<ten-tai-khoan>.workers.dev`. Trong Cloudflare Dashboard, bảo đảm `workers.dev` đã được bật cho tài khoản.

## Khởi tạo tài khoản Admin duy nhất

Sau khi deploy, gọi endpoint `POST https://<worker>.workers.dev/api/setup/admin` với header `x-setup-secret` và JSON body. Ví dụ bằng PowerShell (thay URL và secret bằng giá trị của bạn):

```powershell
$headers = @{ "x-setup-secret" = "GIÁ_TRỊ_SETUP_SECRET_CỦA_BẠN" }
$body = @{ username = "admin"; displayName = "Ban To Chuc"; password = "MAT_KHAU_DAI_NGAU_NHIEN_TREN_12_KY_TU" } | ConvertTo-Json
Invoke-RestMethod -Method Post -Uri "https://<worker>.workers.dev/api/setup/admin" -Headers $headers -ContentType "application/json" -Body $body
```

Ngay khi tạo Admin thành công, xóa secret khởi tạo:

```bash
npx wrangler secret delete SETUP_SECRET
```

Sau đó Admin đăng nhập, tạo tài khoản giám khảo, nhập tiết mục và phân công.

## Chạy local

Tạo file `.dev.vars` từ `.dev.vars.example`, điền hai secret dùng riêng cho local. Không commit `.dev.vars`.

```bash
npm run db:local
npm run dev
```

## Nhập dữ liệu thí sinh

Trong Admin → Thí sinh → Tải mẫu. Mẫu CSV có các cột:

| Cột | Bắt buộc | Giá trị |
|---|---|---|
| Mã tiết mục | Có | Không trùng nhau |
| Tên tiết mục | Không | Thiếu vẫn nhập, được báo để bổ sung |
| Hình thức dự thi | Không | `Cá nhân` hoặc `Nhóm` (để trống = Cá nhân) |
| Tên thí sinh/nhóm | Có | Tên cá nhân hoặc tên nhóm |
| SĐT người đại diện | Không | Chỉ admin xem được |
| Email người đại diện | Không | Chỉ admin xem được |
| Trường | Không | |
| Hạng mục | Có | `singing` hoặc `dance` (cũng nhận Hát / Nhảy) |
| Vòng thi | Không | `preliminary` hoặc `final` (để trống = sơ loại) |
| Bảng thi | Có | `A` (Tiểu học), `B` (THCS), `C` (THPT) |
| Link Google Drive | Không | Google Drive hoặc YouTube |

**Quy chế nhập:** mỗi dòng được kiểm tra độc lập. Dòng thiếu hoặc sai dữ liệu sẽ bị **bỏ qua**, các dòng hợp lệ vẫn được nhập.

- Dòng bị bỏ qua khi: thiếu Mã tiết mục, Tên thí sinh/nhóm, Hạng mục hoặc Bảng thi; mã bị trùng trong file hoặc đã có trong hệ thống; hoặc có điền nhưng sai Vòng thi, Hình thức dự thi, Email, Link video.
- Thiếu Tên tiết mục, SĐT hoặc Email thì dòng **vẫn được nhập** nhưng được liệt kê trong mục “Đã nhập, cần bổ sung thông tin”. Trường và Link video có thể để trống, bổ sung sau.
- Sau khi nhập, màn hình hiện kết quả: số tiết mục đã nhập, danh sách dòng bị bỏ qua kèm số dòng trong file và lý do. Nút **Tải các dòng bị bỏ qua** xuất file CSV chứa đúng các dòng lỗi (kèm cột lý do) để sửa rồi nhập lại.

Mỗi lần nhập tối đa 500 dòng. File phải là CSV UTF-8; Excel có thể mở và lưu dưới định dạng CSV UTF-8. Bản này chưa đọc trực tiếp định dạng `.xlsx`.

Link video chỉ chấp nhận host `drive.google.com` hoặc `docs.google.com`. Chủ sở hữu Drive phải cấp quyền xem phù hợp cho các giám khảo; ứng dụng không thể tự cấp quyền Google Drive.

## Quy tắc và bảo mật

- Mật khẩu được băm PBKDF2-SHA256; phiên đăng nhập ký HMAC, lưu trong cookie HttpOnly, Secure, SameSite=Strict, thời hạn 8 giờ.
- Có giới hạn đăng nhập sai theo tên đăng nhập + IP; tối đa 8 lần trong cửa sổ 15 phút.
- API kiểm tra vai trò ở máy chủ; dữ liệu của giám khảo không được trả về cho tài khoản giám khảo khác.
- Điểm được kiểm tra lại ở máy chủ theo từng tiêu chí và thang điểm tối đa.
- Nộp phiếu là thao tác khóa; Admin mở lại phải ghi lý do. Bản điểm trước đó được lưu trong audit log trước khi giám khảo nộp lại.
- Không cho đổi hạng mục/vòng thi khi đã có phiếu chấm.
- Không lưu video, không upload video lên Cloudflare; chỉ lưu URL.
- Bảng xếp hạng chỉ coi là chính thức khi đủ phiếu: 3 phiếu ở vòng Sơ loại, 5 phiếu ở vòng Chung kết (từ 5 phiếu trở lên bỏ 1 phiếu cao nhất và 1 phiếu thấp nhất).
- Giám khảo chỉ thấy và chấm các tiết mục được Admin phân công trong vòng thi đang kích hoạt.

## Kiểm thử trước khi dùng thật

1. Tạo ít nhất 2 tài khoản giám khảo thử nghiệm.
2. Tạo tiết mục mẫu cho cả hai hạng mục và vòng thi.
3. Phân công giám khảo khác nhau và xác nhận mỗi giám khảo chỉ thấy tiết mục được giao.
4. Thử mở link Drive bằng tài khoản giám khảo để xác nhận quyền xem.
5. Thử nhập điểm ngoài thang, thiếu tiêu chí, nộp hai lần và truy cập API trái quyền.
6. Thử Admin mở lại phiếu, kiểm tra audit log và nộp lại.
7. Đối chiếu bảng xếp hạng với phép tính thủ công.
8. Sao lưu D1 trước và sau đợt chấm.

## Lưu ý triển khai

Bản mã nguồn này đã có các luồng chức năng chính, nhưng cần cài dependencies, build, deploy thử và kiểm thử trên tài khoản Cloudflare thực tế trước khi dùng cho chấm thi chính thức. Gói Free có hạn mức; không có cam kết mọi mức sử dụng đều miễn phí. Cần sao lưu dữ liệu định kỳ.