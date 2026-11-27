# Gmail Manager

Ứng dụng quản lý Gmail bằng giao diện web tĩnh.

Trang ứng dụng: https://phongmythuan-2026.github.io/gmail/

## Chạy ứng dụng

```bash
npx serve -l 5173
```

Mở `http://localhost:5173`, sau đó nhấn **Kết nối Gmail**.

Trong Google Cloud Console, OAuth client cần cho phép JavaScript origin:

- `http://localhost:5173`
- `https://phongmythuan-2026.github.io`

Ứng dụng yêu cầu quyền Gmail sửa đổi thư để hiển thị, tìm kiếm, gắn sao, đánh dấu đã đọc, chuyển thư vào thùng rác và gửi thư.
Sau khi mở trang ứng dụng, nhấn **Đăng nhập Gmail** và chọn tài khoản để tải thư thật. Tên hiển thị và email tài khoản được lấy từ hồ sơ Google. Nút **Đăng xuất** sẽ ngắt phiên ứng dụng và thu hồi quyền truy cập đã cấp.
