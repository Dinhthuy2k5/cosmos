# Assignment 8 — Hướng dẫn chạy ứng dụng

Ứng dụng gồm backend Express/Mongoose, MongoDB chạy trong Docker và frontend React. Làm theo các bước dưới đây để chạy toàn bộ ứng dụng trên Windows bằng PowerShell.

## Yêu cầu

- Docker Desktop đã cài đặt và đang chạy.
- Node.js 20.19 trở lên để chạy static server của frontend.
- Các cổng `3001` (API), `27017` (MongoDB) và `5500` (frontend) chưa bị ứng dụng khác chiếm.

## 1. Cấu hình lần đầu

Mở PowerShell thứ nhất và chạy:

```powershell
cd D:\20261\congngheweb\cosmos\assignment8\backend
if (-not (Test-Path .env)) { Copy-Item .env.example .env }
notepad .env
```

Điền các giá trị cần thiết trong `.env`, gồm `JWT_SECRET`, `ADMIN_FULL_NAME`, `ADMIN_EMAIL`, `ADMIN_PASSWORD` và `SEED_DEMO_PASSWORD`. Mật khẩu cần tối thiểu 8 ký tự, có chữ hoa, chữ số và ký tự đặc biệt. Không chia sẻ hoặc commit `.env` thật. Lệnh copy chỉ tạo file khi `.env` chưa tồn tại, không ghi đè cấu hình đã có.

## 2. Khởi động backend và MongoDB

Trong PowerShell thứ nhất, tại thư mục `assignment8\backend`, chạy:

```powershell
docker compose up --build -d
```

Docker Compose khởi động MongoDB, chờ database sẵn sàng, chạy seed rồi khởi động API. API sẽ ở `http://localhost:3001`. Xem log API bằng:

```powershell
docker compose logs -f api
```

Nhấn `Ctrl+C` để thoát màn hình xem log; thao tác này không dừng container.

## 3. Khởi động frontend

Mở **PowerShell thứ hai** và chạy:

```powershell
cd D:\20261\congngheweb\cosmos\assignment8\frontend
node .\serve.mjs
```

Giữ cửa sổ này mở trong lúc sử dụng. Mở Chrome tại:

**http://127.0.0.1:5500/assignment8/frontend/**

Frontend gọi API tại `http://localhost:3001/api/v1`; cấu hình nằm trong `frontend\src\api.js`.

## 4. Chạy API integration test

Đảm bảo backend và MongoDB đang chạy. Trong PowerShell tại `assignment8\backend`, chạy:

```powershell
docker compose run --rm -e API_BASE_URL=http://api:3001/api/v1 api npm run test:api
```

Test runner dùng `node:test` và `fetch` của Node.js; không cần Postman. Chi tiết ma trận T01–T24 và các ca RBAC ở [backend/test/README.md](backend/test/README.md).

## Dừng và khởi động lại

- Dừng frontend: nhấn `Ctrl+C` trong PowerShell thứ hai đang chạy `node .\serve.mjs`.
- Dừng backend và MongoDB nhưng giữ dữ liệu: từ `assignment8\backend`, chạy `docker compose down`.
- Lần sau khởi động lại stack đã tạo: chạy `docker compose up -d` tại thư mục backend. Dùng `docker compose up --build -d` khi muốn build lại image.

## Build và triển khai online

Lệnh `npm run build` ở thư mục gốc repo cũng đóng gói frontend Assignment 8 vào `dist/assignment8/frontend`. Nginx production dùng cùng domain để phục vụ frontend và reverse proxy `/api/v1` tới API. Khi chạy `deploy.ps1` từ local, script dùng `assignment8/deploy/.env` nếu có, nếu không thì dùng `assignment8/backend/.env`; script chỉ gửi năm biến runtime cần thiết tới Oracle qua SCP.

Hướng dẫn production chi tiết ở [deploy/README.md](deploy/README.md). Sau khi thiết lập secret production, chạy `.\deploy.ps1` từ thư mục gốc repo. URL dự kiến theo cấu hình Traefik hiện tại là `https://cosmos0.duckdns.org/assignment8/frontend/`; xác minh lại hostname sau khi deploy.

Postman T01–T24 và báo cáo nộp bài nằm ở [backend/test/postman](backend/test/postman/README.md) và [REPORT.md](REPORT.md). Ảnh minh chứng theo vai trò cần lưu vào [evidence/screenshots](evidence/screenshots/README.md).

## Lỗi thường gặp

**`EADDRINUSE` trên `127.0.0.1:5500`:** cổng frontend đã có server khác sử dụng, thường là một cửa sổ `serve.mjs` hoặc Live Server đang chạy. Dùng URL hiện có hoặc dừng server cũ bằng `Ctrl+C` rồi chạy lại. Có thể chọn cổng khác, ví dụ:

```powershell
$env:FRONTEND_PORT = "5501"
node .\serve.mjs
```

Khi đổi cổng, mở URL tương ứng và thêm origin mới vào `CORS_ORIGINS` trong `backend\.env`, sau đó khởi động lại backend.

**Không đăng nhập được hoặc không thấy dữ liệu mẫu:** kiểm tra các biến môi trường trong `backend\.env`, rồi xem log bằng `docker compose logs -f api` và `docker compose logs -f seed`.

## Tài liệu theo phần

- [README Backend](backend/README.md)
- [README Frontend](frontend/README.md)
