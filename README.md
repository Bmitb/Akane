# KMA Viewer

Bản thử xem model KMA dành cho đội thi công. Viewer hỗ trợ tìm mã support và tuyến, đổi góc nhìn một chạm, làm mờ vật che và đo hai điểm trong model.

## Chạy lại trên máy Windows

1. Clone repo hoặc tải mã nguồn bằng **Code → Download ZIP**.
2. Chạy `start.cmd` trong thư mục repo. Có thể chạy `node server.mjs` bằng Node.js 22 trở lên.
3. Mở [KMA Viewer trên máy](http://127.0.0.1:4173). Để thử nhanh, tìm `CL-0001` rồi bấm **Từ dưới → Xem xung quanh**.

Chế độ mẫu dùng hình học dựng sẵn và cần Internet để tải Autodesk Viewer SDK.

## Tiếp tục với model thật

- [Hướng dẫn cấu hình APS, nhập NWD và mở trên Android](HUONG-DAN.md)
- [Kết quả thử với hình học mẫu và các bước kiểm tra model thật](KET-QUA-THU.md)

Khi dùng model thật, sao chép `.env.example` thành `.env` rồi điền cấu hình Autodesk trên máy chạy backend. Giữ riêng file `.env` và các model nguồn. Repo lưu mã nguồn, tài liệu và ảnh chụp hình học mẫu.
