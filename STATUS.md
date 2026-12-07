# Trạng thái Akane

- Mã nguồn: 0.1.1
- Vận hành: chạy `start.cmd status` để đối chiếu server của máy; kiểm thử kết nối triển khai riêng.
- Hoàn thành: Sửa chính sách của biểu mẫu để Chrome giữ Origin khi POST cùng trang và server tiếp tục kiểm tra Origin.
- Còn lại: Chưa thử APS và model thật, hosting HTTPS, Android thật qua 4G hay số đo hiệu năng triển khai.
- Tiếp theo: Thử với cấu hình APS đọc model thử được cấp quyền và đối chiếu trên Android.
- Kiểm tra: `check.cmd`. Bốn bài tự động và Chrome qua proxy HTTPS cục bộ. Route riêng trả 401 trước đăng nhập và sau đăng xuất.
- Bằng chứng: test/operations.test.mjs và mục TLS cục bộ trong KIEM-TRA.md.
