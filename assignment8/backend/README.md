# Assignment 8 — Backend nền tảng

Backend Express/Mongoose cho ứng dụng quản lý người dùng và phân quyền RBAC.

Muốn khởi động cả frontend, backend và MongoDB theo từng bước, xem [hướng dẫn chạy Assignment 8](../README.md).

## Khởi động local bằng Docker Compose

Yêu cầu Docker Desktop đang chạy. Từ PowerShell:

```powershell
cd D:\20261\congngheweb\cosmos\assignment8\backend
if (-not (Test-Path .env)) { Copy-Item .env.example .env }
```

Lệnh trên chỉ tạo `.env` khi chưa có, nên không ghi đè cấu hình đã lưu. Điền các giá trị riêng trong `.env`: `JWT_SECRET` cần tối thiểu 32 ký tự; `ADMIN_FULL_NAME`, `ADMIN_EMAIL`, `ADMIN_PASSWORD` là tài khoản super-admin; `SEED_DEMO_PASSWORD` là mật khẩu chung cho tài khoản mẫu. Mật khẩu phải có ít nhất 8 ký tự, chữ hoa, chữ số và ký tự đặc biệt. Không đưa `.env` thật lên GitHub.

Sau đó, chỉ cần một lệnh để build và chạy MongoDB, seed dữ liệu ban đầu, rồi khởi động API:

```powershell
docker compose up --build -d
```

Compose tự chờ MongoDB sẵn sàng trước khi seed, và chỉ khởi động API khi seed thành công. API được mở tại `http://localhost:3001`; dữ liệu MongoDB lưu trong volume Docker `assignment8_mongo_data`.

Xem log:

```powershell
docker compose logs -f api
```

Dừng các dịch vụ mà vẫn giữ dữ liệu:

```powershell
docker compose down
```

## Chạy API test

Khi các dịch vụ đang chạy, mở PowerShell tại thư mục backend và chạy test trong container:

```powershell
docker compose run --rm -e API_BASE_URL=http://api:3001/api/v1 api npm run test:api
```

Runner dùng `node:test` và `fetch` tích hợp trong Node.js; không cần cài Postman. Bộ test bao phủ T01–T24 cùng các ca RBAC bổ sung. Ma trận test nằm trong [test/README.md](test/README.md). Test tạo user với email mới mỗi lần chạy, thử CRUD rồi xóa mềm user đó. Một ca tạm gỡ role `user-manager` để xác nhận JWT cũ mất quyền ngay, sau đó gán lại role này.

Nếu chạy API trực tiếp trên máy thay vì Docker, cần cài Node.js 20.19+, chạy `npm install`, khởi động MongoDB, dùng `npm run seed` rồi `npm run dev`; khi đó test bằng `npm run test:api`.

Seed dùng tài khoản super-admin được cấu hình qua `ADMIN_FULL_NAME`, `ADMIN_EMAIL`, `ADMIN_PASSWORD`. Các tài khoản ví dụ có địa chỉ `@example.com` và dùng chung `SEED_DEMO_PASSWORD`. Mật khẩu phải có ít nhất 8 ký tự, chữ hoa, chữ số và ký tự đặc biệt.

Seed có thể chạy lại: nó cập nhật các permission, role và user mẫu đã biết, nhưng không xóa các bản ghi khác trong database. Không dùng `.env` thật trong GitHub; chỉ commit `.env.example`.

## Trạng thái hiện tại

Đã dựng model, seed, cấu hình CORS, kết nối MongoDB và định dạng lỗi JSON chung. Đăng nhập JWT, middleware xác thực/phân quyền, API người dùng, API quản lý role và danh mục permission đã được triển khai. Bộ test tự động bao phủ T01–T24 và có thêm ca kiểm tra RBAC. Frontend hiện có các chức năng đăng nhập, quản lý người dùng, quản lý vai trò và tra cứu danh mục quyền; xem [README Frontend](../frontend/README.md).
