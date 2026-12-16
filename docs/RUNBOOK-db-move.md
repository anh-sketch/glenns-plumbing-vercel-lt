# Runbook: chuyển DB Glenn's Plumbing sang project Supabase iHousing

**Mục tiêu.** glennph.com đọc/ghi dữ liệu trong schema `glenns` của project Supabase **iHousing**, qua role `glenns_app` chỉ chạm được schema đó. Project cũ **glenns-plumbing-prod** hết traffic, sau 7 ngày yên thì xoá (tiết kiệm ~$10/tháng, ước tính theo giá list của 1 compute Micro; chỉ bắt đầu tiết kiệm khi xoá).

**Ai làm gì.** Mọi bước ghi vào database và mọi thay đổi Vercel là **Anh** làm. Repo chỉ chứa script và tài liệu; merge PR không đổi gì lúc chạy (Vercel deploy `main` chỉ đổi comment/docs).

**Không làm.** Không gửi form báo giá thật để test (production và Preview dùng chung `DATABASE_URL`, một lead sẽ bắn SMS Twilio + email cho khách/admin). Không lưu mật khẩu, connection string, ref project vào repo hay file nào. **Không reset mật khẩu database của project cũ**: site đang chạy bằng mật khẩu đó, reset là site mất DB tới khi đổi env và redeploy.

## Placeholder

| Placeholder | Lấy ở đâu |
|---|---|
| `<IHOUSING_REF>` | Supabase → project iHousing → Project Settings → General → Reference ID |
| `<GLENNS_APP_PASSWORD>` | mật khẩu mới Anh tự sinh ở bước 2 (32+ ký tự, **chỉ chữ và số** để khỏi phải URL-encode) |
| `<GLENNS_SOURCE_CONN>` | `DATABASE_URL` cũ đã lưu ở bước 0, đổi cổng `6543` thành `5432` (cùng host, đó là Session pooler), cuối chuỗi thêm `?sslmode=require` (nếu chuỗi đã có `?…` thì thêm `&sslmode=require`) |
| `<CUTOFF_UTC>` | cột `copy_started_at` trong kết quả bước 5 |

Placeholder chỉ điền **trong SQL editor**. Chạy xong thì xoá snippet đó (SQL editor tự lưu snippet).

**Hộp cảnh báo của SQL editor.** 01, 02, 03 có `DROP POLICY` / `DROP TABLE` / `DROP EXTENSION` (chỉ trên chính đồ của script). Nếu editor hiện cảnh báo "destructive operation" thì bấm chạy tiếp. (Chưa kiểm chứng trên dashboard thật.)

## Các bước

Nên làm vào giờ vắng (tối muộn giờ New York). Bước 5 → 10 mất khoảng 15 phút.

0. **Anh: giữ đường lùi.** Vercel → project `glenns-plumbing-vercel-lt-sg2y` → Settings → Environment Variables → `DATABASE_URL` → xem giá trị hiện tại, copy vào password manager với tên "Glenn's DATABASE_URL cũ". Dùng để rollback và để làm `<GLENNS_SOURCE_CONN>`.
1. **Anh: tạo schema + role.** Supabase → project **iHousing** → SQL Editor → New query → dán toàn bộ `db/migrations/2026-12-16_01_glenns_schema_on_ihousing.sql` → Run. Mong đợi: "Success. No rows returned". Chạy lại lần 2 cũng không sao.
2. **Anh: đặt mật khẩu cho role app.** Cùng SQL Editor chạy `alter role glenns_app password '<GLENNS_APP_PASSWORD>';`. Lưu mật khẩu vào password manager. Xoá snippet này. (Project iHousing ghi log mọi câu DDL, nên câu này nằm trong Postgres logs của Supabase; giống tiền lệ uni-web. Nếu lộ thì đặt lại mật khẩu mới.)
3. **Anh: kiểm tra role.** Chạy `select rolname, rolcanlogin, rolinherit, rolbypassrls, rolconfig from pg_roles where rolname like 'glenns%';`. Mong đợi 2 dòng: `glenns_owner` (f, …, f) và `glenns_app` (t, f, f, `{search_path=glenns}`).
4. **Anh (hoặc Claude qua Remote Control): thử đăng nhập như site sẽ đăng nhập, TRƯỚC khi đụng Vercel.** Project iHousing → nút **Connect** → **Transaction pooler** → copy host (dạng `aws-…pooler.supabase.com`). Trên Mac chạy:
   `psql "postgresql://glenns_app.<IHOUSING_REF>:<GLENNS_APP_PASSWORD>@<host>:6543/postgres?sslmode=require" -c "show search_path" -c "select count(*) from leads"`
   Mong đợi `glenns` và `0`. Qua được là đã chứng minh mật khẩu, pooler, `search_path` và quyền. Mac chưa có `psql`: `brew install libpq` rồi dùng `$(brew --prefix libpq)/bin/psql`. Lỗi thì dừng, báo Claude.
5. **Anh: copy toàn bộ dữ liệu.** New query → dán `db/migrations/2026-12-16_02_copy_from_glenns_prod.sql` → thay `<GLENNS_SOURCE_CONN>` → Run. Mong đợi 7 dòng, cột `match` = `true` hết. **Ghi lại `copy_started_at`.** Xoá snippet. Nếu lỗi: script chạy trong 1 transaction, không có gì được ghi; báo Claude kèm dòng lỗi (lỗi kết nối thường là sai cổng: phải là 5432).
6. **Anh: so số.** Trên **project cũ** chạy `select (select count(*) from leads) leads, (select count(*) from lead_events) lead_events, (select count(*) from workers) workers, (select count(*) from admin_users) admin_users;` → phải bằng `source_rows` ở bước 5 (analytics có thể đã tăng thêm vài dòng, bình thường). Lệch thì dừng, báo Claude.
7. **Anh: đổi `DATABASE_URL` trên Vercel.** Vercel → project Glenn's → Environment Variables → `DATABASE_URL` → Edit, áp cho **Production và Preview**, đúng chuỗi đã thử ở bước 4 (bỏ `?sslmode=require` cũng được, backend tự bật SSL):
   `postgresql://glenns_app.<IHOUSING_REF>:<GLENNS_APP_PASSWORD>@<host>:6543/postgres`
   Không đổi biến nào khác.
8. **Anh: Redeploy production.** Vercel → Deployments → deployment Production mới nhất → ⋯ → Redeploy. Env mới chỉ có hiệu lực ở deployment mới. Ghi lại giờ bấm (giờ chuyển).
9. **Anh: kiểm tra site.** (a) `https://glennph.com/health` → `{"ok":true}` (chỉ chứng minh site lên, KHÔNG chạm DB). (b) vào `/admin`, đăng nhập bằng tài khoản cũ → được: đây mới là phép thử DB thật. (c) danh sách lead hiện đủ lead cũ. (d) mở trang chủ vài lần trên điện thoại, rồi chạy trên iHousing `select count(*), max(created_at) from glenns.analytics_events;` → `max` là vài phút trước. **Không** gửi form báo giá. Hỏng bước nào → **Rollback** ngay.
10. **Anh: chép phần chênh.** New query → dán `db/migrations/2026-12-16_03_delta_copy.sql` → thay `<GLENNS_SOURCE_CONN>` và `<CUTOFF_UTC>` → Run. Xoá snippet. 03 chỉ THÊM dòng còn thiếu, không bao giờ sửa hay xoá dòng đã có ở chỗ mới, nên chạy lại bất cứ lúc nào cũng an toàn. Đọc kết quả:
    - `differs: …` (lead, thợ, setting, username): hai bên khác nhau. Xem giá trị cũ bằng SQL trên project cũ (ví dụ `select key, value from admin_settings;`, `select id, status, notes from leads where id = '<id>';`) rồi tự sửa trong `/admin` mới nếu cần. Riêng `notification_phone` / `notification_email`: kiểm tra kỹ, đó là số/email nhận báo lead.
    - `workers only here`: thợ đã bị xoá ở admin cũ trong lúc chuyển → xoá lại trong `/admin` mới nếu đúng.
    - `agent_memory older here` / `id clash`: báo Claude.
    - Các dòng `zz check … only in old project` phải là `-`.
11. **Anh hoặc Claude: trỏ agent sang chỗ mới.** Chạy 03 một lần nữa ngay trước, rồi mới đổi skill/agent glenns-cofounder sang project iHousing, schema `glenns` (nó ghi `agent_memory` và đọc `analytics_events`). Lưu ý: agent chạy SQL bằng `postgres` trên iHousing là chạm được cả dữ liệu iHousing.
12. **Anh: theo dõi 7 ngày.** Mỗi vài ngày chạy trên **project cũ**: `select max("createdAt") from leads; select max(created_at) from analytics_events;` → phải đứng yên trước giờ chuyển ở bước 8. Có dòng mới → có gì đó còn trỏ vào DB cũ: dừng, báo Claude, chưa xoá.
13. **Anh: chạy 03 lần cuối.** Mọi dòng `zz check … only in old project` phải là `-`, và các dòng `differs` đã được Anh xem xong. Chưa đạt thì dừng, báo Claude.
14. **Anh: backup rồi xoá (KHÔNG hoàn tác được).** Project cũ → Database → Backups → tải bản backup mới nhất về máy (hoặc `pg_dump` từ Mac), cất vào Drive. Rồi Project Settings → General → Delete project. Từ lúc này mới bắt đầu tiết kiệm.

## Huỷ trước khi chuyển (trước bước 7)

Nếu muốn bỏ hết và làm lại từ đầu, trên iHousing chạy:
`drop schema glenns cascade; drop role glenns_app; drop role glenns_owner;`
Chỉ xoá đồ của Glenn's, `public` của iHousing không đổi. Project cũ không bị đụng.

## Rollback sau khi chuyển (dùng được tới trước bước 14)

Vercel → `DATABASE_URL` (Production + Preview) → dán lại giá trị cũ đã lưu ở bước 0 → Redeploy production. Project cũ không bị đụng cho tới bước 14 nên site chạy lại như trước ngay.
Dữ liệu ghi vào DB mới sau giờ chuyển không tự quay về. Xem trên iHousing `select id, "createdAt", status from glenns.leads where "createdAt" > '<giờ chuyển>';` (thường 0–1 lead) rồi nhập lại tay ở admin cũ, hoặc nhờ Claude viết script ngược.

## Ghi chú kỹ thuật

- `glenns_app`: LOGIN, NOINHERIT, NOBYPASSRLS; SELECT/INSERT/UPDATE/DELETE trên 7 bảng `glenns.*`, không có quyền gì trên `public` của iHousing. Mỗi bảng bật RLS với 1 policy cho riêng `glenns_app`. `anon`, `authenticated`, `service_role` không có quyền gì trên schema `glenns` (Data API không đọc được). `glenns_app` vẫn đọc được catalog chung (tên bảng/cột của iHousing) và chiếm connection của project, như mọi role đăng nhập.
- Backend không đổi code: `search_path = glenns` gắn vào role; bước 4 chứng minh pooler áp dụng nó.
- Script `seed-admin` vẫn chạy được: trỏ `DATABASE_URL` về pooler với user `glenns_app.<IHOUSING_REF>`.
- Dữ liệu iHousing và Glenn's giờ chung 1 project: backup, PITR, restore, pause là theo cả project. Function mới trong `public` của iHousing mặc định ai cũng chạy được trừ khi revoke (hôm nay cả 4 đã revoke).
