# Báo cáo Assignment 8 — Fullstack RBAC

**Sinh viên:** Nguyễn Đình Thủy  
**Học phần:** Công nghệ Web  
**Bài tập:** Quản lý người dùng và phân quyền theo vai trò (RBAC)

> Báo cáo này tổng hợp trạng thái mã nguồn hiện có. Cập nhật URL triển khai, kết quả kiểm thử cuối và ảnh chụp thật trước khi nộp; không ghi mật khẩu, JWT hoặc giá trị `.env` vào báo cáo.

## 1. Mục tiêu

Xây dựng ứng dụng web Fullstack có xác thực JWT và phân quyền RBAC. Mỗi người dùng có thể mang nhiều vai trò; mỗi vai trò chứa nhiều quyền. Backend kiểm tra quyền trên từng endpoint, còn frontend ẩn/hiện khu vực và thao tác phù hợp với quyền hiệu lực của tài khoản đang đăng nhập.

## 2. Công nghệ và kiến trúc

| Phần | Công nghệ | Vai trò |
| --- | --- | --- |
| Frontend | React 18 CDN, Axios, HTML, CSS | Đăng nhập, quản lý người dùng/vai trò, hồ sơ và xử lý lỗi |
| Backend | Node.js, Express, Mongoose | REST API, JWT, validation và RBAC |
| Cơ sở dữ liệu | MongoDB | Lưu User, Role và Permission |
| Local run | Docker Compose | Khởi động MongoDB, seed và API |
| Production | Nginx, Docker Compose, Traefik | Phục vụ web, reverse proxy API qua HTTPS |

Mã backend nằm ngoài thư mục `public`. Frontend được đóng gói riêng vào `dist/assignment8/frontend`; production dùng cùng origin HTTPS cho UI và API tại `/api/v1`.

## 3. Thiết kế dữ liệu và phân quyền

- **User:** thông tin tài khoản, trạng thái, mật khẩu băm và danh sách role.
- **Role:** mã bất biến, tên, mô tả, cờ system, permission codes và số người dùng đang được gán.
- **Permission:** danh mục cố định được seed; API chỉ cho đọc.
- **Quyền hiệu lực:** hợp các permission từ những role đang gán; middleware nạp lại từ MongoDB khi xử lý request.
- **Bảo vệ nghiệp vụ:** role hệ thống không bị sửa/xóa; role đang được dùng không bị xóa; không cho cấp quyền vượt phạm vi của người thao tác; tài khoản bị xóa dùng soft delete.

## 4. Chức năng đã triển khai

### Backend

- Đăng nhập `POST /auth/tokens`, hồ sơ `GET /me`, JWT Bearer và middleware kiểm tra permission.
- API tìm kiếm, lọc, phân trang, tạo, sửa, khóa/mở khóa, xóa mềm người dùng và gán/gỡ role.
- CRUD role, xem/thay bộ quyền role tùy chỉnh và đọc danh mục permission.
- JSON lỗi thống nhất, validation, CORS và seed có thể chạy lại.

### Frontend

- Khôi phục phiên trong `sessionStorage`, Axios interceptor và thông báo lỗi tập trung.
- Tab Người dùng: debounce search, lọc, phân trang, form tạo/sửa, trạng thái và gán/gỡ role.
- Tab Vai trò: tìm kiếm/phân trang, tạo/sửa/xóa role tùy chỉnh, sửa permission trong phạm vi tài khoản và danh mục permission theo resource.
- Hồ sơ cá nhân, thông báo và responsive layout.

## 5. Kiểm thử

- Backend có Node.js integration runner `npm run test:api` và Postman collection T01–T24.
- Postman collection và hướng dẫn: [backend/test/postman](backend/test/postman/README.md).
- **Backend API integration suite:** 40 test đạt, 0 lỗi, 0 bỏ qua khi chạy với MongoDB Docker local tại mốc 10.
- **Postman T01–T24:** collection đã tạo; chưa chạy bằng Postman trong phiên này.
- **Kiểm tra giao diện theo vai trò:** cần chụp ba ảnh super-admin, user-manager và auditor vào [evidence/screenshots](evidence/screenshots/README.md).

## 6. Chạy local

Hướng dẫn từng bước, bao gồm Docker Compose, frontend static server và test API: [README Assignment 8](README.md).

## 7. Triển khai online

Production dùng frontend dưới `/assignment8/frontend/`, Nginx chuyển tiếp `/api/v1` đến API, còn MongoDB không publish cổng ra host. Cấu hình triển khai: [assignment8/deploy](deploy/README.md).

- **URL ứng dụng:** cần điền sau khi deploy và xác minh từ trình duyệt bên ngoài.
- **GitHub:** repository hiện gắn với `https://github.com/Dinhthuy2k5/cosmos`; xác minh quyền truy cập public và bảo đảm Assignment 8 đã được push trước khi nộp.
- **Secret production:** tạo trực tiếp trên Oracle server; không commit hoặc upload `.env`.

## 8. Minh chứng cần hoàn thiện trước khi nộp

- [ ] Chạy API tests với database kiểm thử và ghi số test đạt/thất bại.
- [ ] Chạy Postman collection T01–T24; lưu kết quả thật.
- [ ] Chụp đủ ba ảnh theo vai trò và rà soát để không lộ secret/token.
- [ ] Deploy lên Oracle Cloud, mở URL qua HTTPS và kiểm tra login/API.
- [ ] Xác nhận GitHub repo public có toàn bộ source Assignment 8 nhưng không có `.env`, `node_modules` hoặc dữ liệu thật.
