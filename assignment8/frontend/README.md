# Assignment 8 Frontend

Frontend vẫn giữ `index.html` làm entry point theo đề, còn CSS và mã React được chia thành các file riêng. React, Babel và Axios được nạp qua CDN.

Hướng dẫn khởi động đầy đủ cả frontend, backend và MongoDB nằm ở [README Assignment 8](../README.md).

## Mở giao diện local

1. Đảm bảo backend đang chạy bằng Docker Compose tại `http://localhost:3001`.
2. Mở PowerShell tại thư mục frontend và chạy static server:

   ```powershell
   cd D:\20261\congngheweb\cosmos\assignment8\frontend
   node .\serve.mjs
   ```

3. Mở `http://127.0.0.1:5500/assignment8/frontend/` trong Chrome. Server chỉ phục vụ thư mục frontend. Có thể dùng VS Code Live Server thay thế.
4. Khi chạy local, `src/api.js` trỏ API đến `http://localhost:3001/api/v1`; trên host production nó tự dùng cùng origin tại `/api/v1`. Có thể override bằng `window.RBAC_API_BASE` trước khi nạp `src/loader.js`.

Backend `.env` đã cho phép hai origin Live Server trên port 5500. Nếu dùng origin khác, thêm origin đó vào `CORS_ORIGINS` rồi khởi động lại backend.

## Cấu trúc mã nguồn

```text
frontend/
├── index.html                  # HTML khung và CDN
├── styles.css                  # Toàn bộ giao diện và responsive CSS
├── serve.mjs                   # Static server local, chỉ chia sẻ thư mục frontend
└── src/
    ├── loader.js               # Tải/biên dịch các component theo thứ tự
    ├── api.js                  # Axios, interceptor và helper permission
    ├── App.jsx                 # Khôi phục phiên, layout và điều hướng tab
    └── components/
        ├── auth/LoginPage.jsx
        ├── Layout.jsx           # Header, hồ sơ, thông báo và khung ứng dụng
        ├── users/UsersPage.jsx  # Bảng, phân trang, form và modal gán role
        └── roles/RolesPage.jsx  # CRUD role, gán permission và danh mục permission
```

Mốc 7 cung cấp đăng nhập, lưu/khôi phục JWT trong `sessionStorage`, Axios interceptor, bố cục, tab theo permission, hồ sơ và toast. Mốc 8 bổ sung tab Người dùng: tìm kiếm debounce, bộ lọc, phân trang, tạo/sửa, khóa/mở khóa, xóa mềm và gán/gỡ vai trò. Mốc 9 bổ sung quản lý vai trò, cập nhật bộ quyền trên role tùy chỉnh và tra cứu danh mục quyền. Backend vẫn là nguồn kiểm tra quyền cuối cùng: role hệ thống được bảo vệ, role đang được sử dụng không thể xóa và người dùng chỉ cấp các quyền thuộc phạm vi của mình.
