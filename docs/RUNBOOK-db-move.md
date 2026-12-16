# Runbook: chuyển DB Glenn's Plumbing sang project Supabase iHousing

**Mục tiêu.** glennph.com đọc/ghi dữ liệu trong schema `glenns` của project Supabase **iHousing**, qua role `glenns_app` chỉ chạm được schema đó. Project cũ **glenns-plumbing-prod** hết traffic, sau 7 ngày yên thì xoá (tiết kiệm ~$10/tháng, ước tính theo giá list của 1 compute Micro; chỉ bắt đầu tiết kiệm khi xoá).

**Ai làm gì.** Mọi bước ghi vào database và mọi thay đổi Vercel là **Anh** làm. Repo chỉ chứa script và tài liệu; merge PR không đổi gì lúc chạy (Vercel deploy `main` chỉ đổi comment/docs).

**Không làm.** Không gửi form báo giá thật để test (production và Preview dùng chung `DATABASE_URL`, một lead sẽ bắn SMS Twilio + email cho khách/admin). Không lưu mật khẩu, connection string, ref project vào repo hay file nào.

## Placeholder

| Placeholder | Lấy ở đâu |
|---|---|
| `<IHOUSING_REF>` | Supabase → project iHousing → Project Settings → General → Reference ID |
| `<GLENNS_REF>` | Supabase → project glenns-plumbing-prod → Reference ID |
| `<GLENNS_DB_PASSWORD>` | mật khẩu database của project cũ (password manager; quên thì Reset database password ở project cũ, rồi đổi luôn `DATABASE_URL` cũ trong Vercel cho khớp) |
| `<GLENNS_APP_PASSWORD>` | mật khẩu mới Anh tự sinh ở bước 2 (32+ ký tự, **chỉ chữ và số** để khỏi phải URL-encode) |
| `<GLENNS_SOURCE_CONN>` | project cũ → nút **Connect** → **Session pooler** → URI, điền `<GLENNS_DB_PASSWORD>`, thêm `?sslmode=require` ở cuối |
| `<CUTOFF_UTC>` | cột `copy_started_at` trong kết quả bước 4 |

Placeholder chỉ điền **trong SQL editor**, chạy xong là thôi, không Save snippet có mật khẩu.

## Các bước

Nên làm vào giờ vắng (tối muộn giờ New York). Cả bước 4 → 9 mất khoảng 15 phút.

0. **Anh — giữ đường lùi.** Vercel → project `glenns-plumbing-vercel-lt-sg2y` → Settings → Environment Variables → `DATABASE_URL` → bấm xem giá trị hiện tại, copy vào password manager với tên "Glenn's DATABASE_URL cũ". Đây là thứ dùng để rollback.
1. **Anh — tạo schema + role.** Supabase → project **iHousing** → SQL Editor → New query → dán toàn bộ `db/migrations/2026-12-16_01_glenns_schema_on_ihousing.sql` → Run. Kết quả mong đợi: "Success. No rows returned". Chạy lại lần 2 cũng không sao.
2. **Anh — đặt mật khẩu cho role app.** Cùng SQL Editor, chạy: `alter role glenns_app password '<GLENNS_APP_PASSWORD>';` Lưu mật khẩu vào password manager.
3. **Anh — kiểm tra nhanh.** Chạy: `select rolname, rolcanlogin, rolinherit, rolbypassrls, rolconfig from pg_roles where rolname like 'glenns%';` Mong đợi 2 dòng: `glenns_owner` (f, …, f) và `glenns_app` (t, f, f, `{search_path=glenns}`).
4. **Anh — copy toàn bộ dữ liệu.** New query → dán `db/migrations/2026-12-16_02_copy_from_glenns_prod.sql` → thay `<GLENNS_SOURCE_CONN>` → Run. Mong đợi 7 dòng, cột `match` = `true` hết. **Ghi lại `copy_started_at`** (dùng ở bước 9). Nếu lỗi: script chạy trong 1 transaction, không có gì được ghi; báo Claude kèm dòng lỗi (lỗi kết nối thường là sai mật khẩu hoặc copy nhầm Transaction pooler thay vì Session pooler).
5. **Anh — so số.** Số `source_rows` phải giống số trên project cũ (đo 16/12/2026: leads 14, lead_events 15, admin_users 1, admin_settings 2, workers 2, analytics_events ~523 và đang tăng, agent_memory 55). Lệch chỗ nào thì dừng, báo Claude.
6. **Anh — đổi `DATABASE_URL` trên Vercel.** Project iHousing → nút **Connect** → **Transaction pooler** → copy host (dạng `aws-…pooler.supabase.com`, cổng `6543`). Vercel → project Glenn's → Environment Variables → `DATABASE_URL` → Edit, áp cho **Production và Preview**:
   `postgresql://glenns_app.<IHOUSING_REF>:<GLENNS_APP_PASSWORD>@<host transaction pooler>:6543/postgres`
   Không đổi biến nào khác (`PG_SSL` để trống như cũ).
7. **Anh — Redeploy production.** Vercel → Deployments → deployment Production mới nhất → ⋯ → Redeploy. Env mới chỉ có hiệu lực ở deployment mới. Ghi lại giờ bấm (giờ chuyển).
8. **Anh — kiểm tra site.** (a) mở `https://glennph.com/health` → `{"ok":true}`. (b) vào `/admin`, đăng nhập bằng tài khoản cũ → được. (c) danh sách lead hiện đủ lead cũ. (d) mở trang chủ vài lần trên điện thoại, rồi chạy trên iHousing: `select count(*), max(created_at) from glenns.analytics_events;` → `max` là vài phút trước. **Không** gửi form báo giá để test. Bước nào hỏng → làm **Rollback** ngay.
9. **Anh — chép phần chênh.** New query → dán `db/migrations/2026-12-16_03_delta_copy.sql` → thay `<GLENNS_SOURCE_CONN>` và `<CUTOFF_UTC>` (= `copy_started_at` của bước 4) → Run. Kết quả liệt kê số dòng mỗi bảng. Nếu có dòng `differs: <id>`: lead/thợ đó bị sửa ở admin cũ sau bước 4. Xem giá trị cũ bằng SQL trên project cũ (`select id, status, notes from leads where id = '<id>';`) rồi sửa lại bằng tay trong `/admin`. Chạy 03 lần 2 không gây trùng.
10. **Anh hoặc Claude — trỏ agent sang chỗ mới.** Bảng `agent_memory` (và `analytics_events`, agent đọc để xem funnel) giờ nằm ở `glenns.*` trên project iHousing. Skill/agent glenns-cofounder phải đổi project + schema trước lần chạy tới; nếu agent đã ghi vào project cũ sau bước 4, chạy lại bước 9.
11. **Anh — theo dõi 7 ngày.** Mỗi vài ngày chạy trên **project cũ**: `select max("createdAt") from leads; select max(created_at) from analytics_events;` → phải đứng yên trước giờ chuyển ở bước 7. Có dòng mới → có gì đó còn trỏ vào DB cũ: dừng, báo Claude, chưa xoá.
12. **Anh — sau 7 ngày yên: backup rồi xoá (KHÔNG hoàn tác được).** Project cũ → Database → Backups → tải bản backup mới nhất về máy (hoặc `pg_dump` từ máy Mac), cất vào Drive. Rồi Project Settings → General → Delete project. Từ lúc này mới bắt đầu tiết kiệm.

## Rollback (dùng được tới trước bước 12)

Vercel → `DATABASE_URL` (Production + Preview) → dán lại giá trị cũ đã lưu ở bước 0 → Redeploy production. Project cũ không bị đụng cho tới bước 12 nên site chạy lại như trước ngay.
Dữ liệu ghi vào DB mới sau giờ chuyển không tự quay về. Xem trên iHousing: `select id, "createdAt", status from glenns.leads where "createdAt" > '<giờ chuyển>';` (thường 0–1 lead) rồi nhập lại tay ở admin cũ, hoặc nhờ Claude viết script ngược.

## Ghi chú kỹ thuật

- `glenns_app`: LOGIN, NOINHERIT, NOBYPASSRLS; quyền SELECT/INSERT/UPDATE/DELETE trên 7 bảng `glenns.*`, không có quyền gì trên `public` của iHousing. Mỗi bảng bật RLS với 1 policy cho riêng `glenns_app`. `anon`, `authenticated`, `service_role` không có quyền gì trên schema `glenns` (Data API không đọc được).
- Backend không đổi code: `search_path = glenns` gắn vào role, pooler giữ pool riêng theo user nên luôn áp dụng.
- Script `seed-admin` vẫn chạy được: trỏ `DATABASE_URL` về direct connection hoặc session pooler với user `glenns_app` (`glenns_app.<IHOUSING_REF>` trên pooler).
- Dữ liệu iHousing và Glenn's giờ chung 1 project: backup, PITR, restore, pause là theo cả project.
