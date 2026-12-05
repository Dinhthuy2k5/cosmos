# Kiểm thử API Assignment 8

## Chạy kiểm thử

Từ `assignment8/backend`, khởi động stack nếu chưa chạy:

```powershell
docker compose up --build -d
```

Sau khi API sẵn sàng, chạy test trong container:

```powershell
docker compose run --rm -e API_BASE_URL=http://api:3001/api/v1 api npm run test:api
```

Test runner dùng `node:test` và `fetch` có sẵn trong Node.js, không cần Postman hay thư viện test bổ sung. Nếu chạy API trực tiếp trên máy, mặc định runner gọi `http://127.0.0.1:3001/api/v1`; có thể đặt `API_BASE_URL` để đổi địa chỉ.

Các ca kiểm thử dùng tài khoản mẫu trong `.env`, nên cần `ADMIN_EMAIL`, `ADMIN_PASSWORD` và `SEED_DEMO_PASSWORD`. Test tạo user với email duy nhất cho mỗi lần chạy, thử các thao tác rồi xóa mềm user. Một ca tạm gỡ role `user-manager` để kiểm tra JWT cũ, sau đó luôn gán lại role này trong `finally`.

## Đối chiếu T01–T24 trong đề

| Mã | Kiểm tra tự động |
|---|---|
| T01 | Thiếu token khi gọi `GET /users` trả 401 `UNAUTHENTICATED` |
| T02 | Member gọi `GET /users` trả 403 `FORBIDDEN` |
| T03 | Auditor phân trang, sắp xếp theo `fullName`, kiểm tra metadata |
| T04 | Auditor tìm `nguyen`, lọc `active`, xác nhận các kết quả khớp |
| T05 | `limit=500` cùng query không hợp lệ trả 400 `INVALID_QUERY_PARAMETER` |
| T06 | User-manager tạo user, nhận 201 và `Location`, không lộ `passwordHash` |
| T07 | Email trùng trả 409 `EMAIL_ALREADY_EXISTS` |
| T08 | Mật khẩu `123` trả 400 với issue `WEAK_PASSWORD` |
| T09 | User-manager tạo user với role super-admin trả 403 `PRIVILEGE_ESCALATION` |
| T10 | PATCH cập nhật thông tin và giữ nguyên các trường khác |
| T11 | PATCH trường `roles` trả 400 `FIELD_NOT_ALLOWED` |
| T12 | User-manager tự khóa tài khoản nhận 403 `SELF_ACTION_FORBIDDEN` |
| T13 | Gán role auditor hai lần trả 204 và không tạo role trùng |
| T14 | User-manager gán role super-admin nhận 403 `PRIVILEGE_ESCALATION` |
| T15 | Thu hồi role user-manager làm JWT cũ mất quyền ngay; role mẫu được khôi phục sau test |
| T16 | Member xóa user nhận 403 `FORBIDDEN` |
| T17 | Xóa mềm trả 204; đọc user trả 404; đăng nhập user đã xóa trả 401 |
| T18 | ID user sai định dạng trả 404 `USER_NOT_FOUND`, không phải 500 |
| T19 | Tạo role trùng mã trả 409 `ROLE_CODE_EXISTS` |
| T20 | Sửa permission của system role member trả 409 `SYSTEM_ROLE_PROTECTED` |
| T21 | Xóa role đang được gán trả 409 `ROLE_IN_USE` |
| T22 | Permission không tồn tại trả 400 `PERMISSION_NOT_FOUND` |
| T23 | Header `X-User-Role: super-admin` không nâng quyền cho token member |
| T24 | JSON sai cú pháp trả 400 `MALFORMED_JSON` |

Suite cũng kiểm tra thêm các API quản lý role, danh mục permission, xác thực, khóa/mở khóa và quy tắc tự bảo vệ super-admin.
