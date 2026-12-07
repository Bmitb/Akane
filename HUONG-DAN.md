# KMA · Bản thử xem lắp đặt

## Mở bản thử

Clone repo hoặc giải nén gói mã nguồn vào thư mục riêng. Trên Windows, chạy `start.cmd` và mở [địa chỉ bản thử](http://127.0.0.1:4173). Có thể chạy `node server.mjs` từ thư mục đó bằng Node.js 22 trở lên. Trình duyệt cần kết nối Internet để tải Autodesk Viewer SDK 7.117.0.

1. Nhập `CL-0001`, chọn `KMMD-ES-CL-0001`, sau đó bấm **Từ dưới**.
2. Bật **Xem xung quanh**. Hai ống phía trước được làm mờ. Chạm trực tiếp vào một ống để hiện rõ, rồi chạm lần nữa để làm mờ lại. Tắt chế độ để trả lại hiển thị ban đầu.
3. Bấm **Nhìn ngang** để thấy những vật đã hết che. Bấm **Đo khe hở** để mở công cụ đo hai điểm của Autodesk.

Chế độ mặc định dựng hình học mẫu bằng Autodesk SceneBuilder và hiển thị nhãn **Hình học mẫu**. Các tag lấy theo ví dụ trong NWD, còn vị trí và kích thước được tạo riêng cho bài thử.

Trên điện thoại, bản sửa dùng mặt nạ điểm ảnh cố định để giữ đường nét vật che và thấy support phía sau. Khi nhìn gần có thể thấy lưới điểm nhỏ trên vật mờ. Sau khi cập nhật bản đang chạy, mở lại địa chỉ với `?v=4` ở cuối để dùng bản mới.

Để thử **hình học mẫu** trên điện thoại cùng Wi-Fi, đặt `HOST=0.0.0.0` trong bản sao `.env.example` đặt tên `.env`, rồi khởi động lại. Mở `http://<IPv4-của-máy-Windows>:4173` trên điện thoại. Dùng Wi-Fi tin cậy và cho phép kết nối nếu Windows Firewall yêu cầu. Đóng cửa sổ server khi thử xong.

## Kết nối model KMA thật

APS là Autodesk Platform Services. Autodesk chuyển đổi NWD thành bản SVF2 để SDK hiển thị trên web. Ứng dụng APS của dự án cần quyền Data Management và Model Derivative. Nếu chưa có, quản trị viên có thể tạo loại **Server-to-Server App** trong Developer Hub. [Cách tạo ứng dụng APS](https://aps.autodesk.com/en/docs/oauth/v2/tutorials/create-app)

1. Sao chép `.env.example` thành `.env`. Điền `APS_CLIENT_ID` và `APS_CLIENT_SECRET` trực tiếp trên máy chủ. Giữ Client Secret trong backend.
2. Nếu đã có bản SVF2 mà ứng dụng có quyền đọc, điền `APS_URN` ở dạng Base64URL và vùng dữ liệu tương ứng `US`, `EMEA` hoặc `AUS`.
3. Nếu APS chưa có model, chạy lệnh nhập dưới đây từ thư mục bản thử. Script dùng bucket riêng của ứng dụng, tải theo phần, rồi yêu cầu chuyển thành SVF2. Giữ lại giá trị `APS_URN` mà lệnh in ra và điền vào `.env`. Nếu cần tái sử dụng bucket, điền `APS_BUCKET` và vùng tương ứng trước khi nhập.

```powershell
node import-nwd.mjs "C:\duong-dan-den-model\KMA-28-11-2026.nwd"
```

Thay đường dẫn ví dụ bằng đường dẫn đến file NWD trên máy.

4. Khởi động lại server. Kiểm tra `KMMD-ES-CL-0001`, `MD-CL-LV-750-0001` và hai nhánh B1, B2. Nút **Main Deck** dùng camera đã lưu nếu tìm thấy trong bản chuyển đổi. Để mở model dự án từ điện thoại, đặt backend loopback sau một địa chỉ HTTPS có xác thực của dự án.

Script nhập đã kiểm tra cú pháp. Việc tải, chuyển đổi và đọc cây đối tượng của bản SVF2 cần thông tin ứng dụng APS. File gốc NWD nằm ngoài gói mã nguồn.

## Mở từ điện thoại qua 4G bằng Tailscale

1. Đặt `HOST=127.0.0.1` trong `.env` và giữ `start.cmd` chạy trên máy Windows.
2. Mở PowerShell bằng **Run as administrator** và chạy `tailscale serve --bg http://127.0.0.1:4173`. Nếu Tailscale hiện yêu cầu bật HTTPS, làm theo hướng dẫn rồi chạy lại lệnh.
3. Trên Android, đăng nhập Tailscale bằng tài khoản có quyền vào mạng Tailscale của máy chủ. Mở URL HTTPS mà lệnh in ra bằng Chrome và thử trên 4G. Máy Windows cần còn hoạt động và Viewer cần đang chạy. [Tailscale Serve](https://tailscale.com/docs/features/tailscale-serve) · [Tailscale trên Android](https://tailscale.com/docs/install/android)

## Cách bản thử nhận diện vật che

Viewer phát tia qua nhiều điểm trên bao hình và các thanh của cụm. Tia chỉ tính các vật có giao điểm trước chính hình học cụm đã chọn, trong vùng lân cận của cụm. Phần nhận diện chạy sau khi camera ngừng đổi khoảng 140 ms. Tìm kiếm tag giới hạn ở nhánh điện Main Deck trong khi khung 3D giữ các bộ môn lân cận.

Bản thử ghim SDK v7.117.0. Việc chạm dùng `Viewer3D.hitTest(x, y, false)` để lấy cả đối tượng trong suốt. Phần nhiều lớp dùng `viewer.impl.castRayViewport`. Việc làm mờ dùng bản sao vật liệu đã đăng ký với MaterialManager và `FragmentList.setMaterial`. Điện thoại dùng mặt nạ giữ một phần tư điểm ảnh cho các vật vốn đục, kết hợp với chờ camera ổn định khoảng 230 ms. Bản thử nhớ vật liệu trước khi đổi để trả lại đúng tham chiếu gốc. Một số API thuộc nội bộ SDK, nên cần chạy lại bài thử vật liệu nếu đổi phiên bản. [Autodesk · đổi vật liệu theo fragment](https://aps.autodesk.com/blog/material-swatches-forge-viewer) · [Autodesk · công cụ đo](https://aps.autodesk.com/en/docs/viewer/v7/reference/Extensions/MeasureExtension)
