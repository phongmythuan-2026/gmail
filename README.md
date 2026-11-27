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

Ứng dụng yêu cầu quyền Gmail sửa đổi thư để hiển thị, tìm kiếm, gắn sao, đánh dấu đã đọc, chuyển thư vào thùng rác và gửi thư. Danh sách thư hỗ trợ 50, 100 hoặc tất cả kết quả trong thư mục/tìm kiếm hiện tại. Chế độ tất cả có thể tải lâu với hộp thư lớn; ứng dụng tải theo đợt và chỉ dựng các hàng đang nhìn thấy.
Sau khi mở trang ứng dụng, nhấn **Đăng nhập bằng Google** và chọn tài khoản để tải thư thật. Phiên đăng nhập, thông tin hồ sơ, nhãn và trang thư đã tải được lưu trong bộ nhớ cục bộ của trình duyệt để khôi phục khi mở lại ứng dụng. Chọn **Đăng xuất** để thu hồi quyền truy cập và xóa toàn bộ dữ liệu Mailhub đã lưu trên trình duyệt.

Mã truy cập Google là mã ngắn hạn; nếu mã hết hạn và Google không thể cấp lại im lặng, ứng dụng sẽ yêu cầu đăng nhập lại. Chỉ giữ phiên đã lưu trên thiết bị cá nhân đáng tin cậy.

Nội dung email HTML được mở trong iframe sandbox. Hình ảnh từ máy chủ bên ngoài mặc định bị chặn; người dùng có thể chọn tải ảnh cho từng thư.
