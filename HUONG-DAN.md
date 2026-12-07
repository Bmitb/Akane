# KMA · Bản thử xem lắp đặt

## Mở bản thử

Làm theo [các bước máy mới](README.md) rồi mở bằng shortcut **Akane** hoặc `start.cmd`. Trình duyệt cần kết nối Internet để tải Autodesk Viewer SDK 7.117.0.

1. Nhập `CL-0001`, chọn `KMMD-ES-CL-0001`, sau đó bấm **Từ dưới**.
2. Bật **Xem xung quanh**. Hai ống phía trước được làm mờ. Chạm trực tiếp vào một ống để hiện rõ, rồi chạm lần nữa để làm mờ lại. Tắt chế độ để trả lại hiển thị ban đầu.
3. Bấm **Nhìn ngang** để thấy những vật đã hết che. Bấm **Đo khe hở** để mở công cụ đo hai điểm của Autodesk.

Chế độ mặc định dựng hình học mẫu bằng Autodesk SceneBuilder và hiển thị nhãn **Hình học mẫu**. Các tag lấy theo ví dụ trong NWD, còn vị trí và kích thước được tạo riêng cho bài thử.

Trên điện thoại, bản sửa dùng mặt nạ điểm ảnh cố định để giữ đường nét vật che và thấy support phía sau. Khi nhìn gần có thể thấy lưới điểm nhỏ trên vật mờ. Sau khi cập nhật bản đang chạy, mở lại địa chỉ với `?v=4` ở cuối để dùng bản mới.

Để thử **hình học mẫu** trên Android cùng Wi-Fi, dùng cấu hình mẫu LAN và URL in bởi script. Xem phần [Bản chạy trên máy](VAN-HANH.md#bản-chạy-trên-máy).

## Kết nối model KMA thật

APS là Autodesk Platform Services. Autodesk chuyển đổi NWD thành bản SVF2 để SDK hiển thị trên web. Ứng dụng APS của dự án cần quyền Data Management và Model Derivative. Nếu chưa có, quản trị viên có thể tạo loại **Server-to-Server App** trong Developer Hub. [Cách tạo ứng dụng APS](https://aps.autodesk.com/en/docs/oauth/v2/tutorials/create-app)

1. Sao chép `.env.example` thành `.env`. Điền `APS_CLIENT_ID` và `APS_CLIENT_SECRET` trực tiếp trên máy chủ. Giữ Client Secret trong backend.
2. Nếu đã có bản SVF2 mà ứng dụng có quyền đọc, điền `APS_URN` ở dạng Base64URL và vùng dữ liệu tương ứng `US`, `EMEA` hoặc `AUS`.
3. Khi được giao cập nhật tệp NWD cụ thể, làm theo [quy trình nhập và kiểm tra NWD](VAN-HANH.md#nwd-và-aps).

4. Khởi động bản thử và kiểm tra một tag support, một tuyến cùng các bộ môn lân cận. Nút **Main Deck** dùng camera đã lưu nếu tìm thấy trong bản chuyển đổi.

Script nhập đã kiểm tra cú pháp. Việc tải, chuyển đổi và đọc cây đối tượng của bản SVF2 cần thông tin ứng dụng APS. File gốc NWD nằm ngoài gói mã nguồn.

## Mở từ điện thoại qua 4G

Dùng URL HTTPS đã xác minh theo quy trình [Thử HTTPS miễn phí](VAN-HANH.md#thử-https-miễn-phí).

## Cách bản thử nhận diện vật che

Viewer phát tia qua nhiều điểm trên bao hình và các thanh của cụm. Tia chỉ tính các vật có giao điểm trước chính hình học cụm đã chọn, trong vùng lân cận của cụm. Phần nhận diện chạy sau khi camera ngừng đổi khoảng 140 ms. Tìm kiếm tag giới hạn ở nhánh điện Main Deck trong khi khung 3D giữ các bộ môn lân cận.

Bản thử ghim SDK v7.117.0. Việc chạm dùng `Viewer3D.hitTest(x, y, false)` để lấy cả đối tượng trong suốt. Phần nhiều lớp dùng `viewer.impl.castRayViewport`. Việc làm mờ dùng bản sao vật liệu đã đăng ký với MaterialManager và `FragmentList.setMaterial`. Điện thoại dùng mặt nạ giữ một phần tư điểm ảnh cho các vật vốn đục, kết hợp với chờ camera ổn định khoảng 230 ms. Bản thử nhớ vật liệu trước khi đổi để trả lại đúng tham chiếu gốc. Một số API thuộc nội bộ SDK, nên cần chạy lại bài thử vật liệu nếu đổi phiên bản. [Autodesk · đổi vật liệu theo fragment](https://aps.autodesk.com/blog/material-swatches-forge-viewer) · [Autodesk · công cụ đo](https://aps.autodesk.com/en/docs/viewer/v7/reference/Extensions/MeasureExtension)
