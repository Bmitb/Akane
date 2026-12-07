# Kiểm tra bàn giao

Bộ kiểm thử dùng clone và remote cục bộ. Những tình huống đẩy thử dùng repo riêng. Có thể chạy lại bằng **check.cmd** hoặc **node --test**.

| Yêu cầu | Bằng chứng và phạm vi |
| --- | --- |
| Máy mới, Git đọc và đẩy | **setup.cmd**, **start.cmd**, **README.md**. Kiểm tra Git for Windows, Node 24 và Git Credential Manager. Remote thật kiểm tra đọc bằng **git ls-remote** và kiểm tra đường đẩy bằng dry-run. |
| Mở Viewer, đi lại từ thư mục khác | **test/operations.test.mjs** dùng đường dẫn có khoảng trắng và tiếng Việt, clone sạch, cổng bận, HTTP nhận diện app và PID khi mở lần hai. |
| Bản có sửa đổi, offline, thiếu APS | Cùng bài kiểm tra xác nhận giữ HEAD và tệp cục bộ, giữ nội dung **.env**, xử lý fetch lỗi, fast-forward khi sạch, dùng mẫu và từ chối token mẫu. |
| Chốt một lần, dữ liệu nhạy cảm | Remote thử có hook đếm push; hai lượt sửa chỉ có một push gồm main và tag. Chốt lại với index trống. Khi mô phỏng lỗi xác thực, giữ commit rồi thử lại đúng SHA. Thử chặn NWD ở index. |
| Xác thực cloud | Backend loopback mô phỏng HTTPS qua ingress: chặn truy cập HTTP và các route riêng, kiểm tra thuộc tính cookie, hết phiên, đăng xuất, đổi mật khẩu và giới hạn thử sai. |
| Xác thực qua TLS cục bộ | Chrome qua proxy HTTPS loopback dùng chứng chỉ thử. **/api/config** và **/api/token** trả 401 trước đăng nhập. Biểu mẫu đăng nhập và đăng xuất chuyển hướng đúng, cookie có **Secure**, **HttpOnly**, **SameSite=Strict** và API bị từ chối lại sau đăng xuất. Kiểm thử phát hiện và xác minh bản vá cho **Origin: null** của biểu mẫu v0.1.0. |
| NWD | Kiểm tra SHA-256 của tệp tổng hợp cục bộ và cổng chặn trước xác nhận quota. Upload, chuyển đổi, quyền và hạn mức tài khoản APS cần kiểm tra với dữ liệu được phép. |
| 3D hình học mẫu | Chrome trên Windows và hồ sơ Playwright Pixel 7 có WebGL phần mềm đều tải được mẫu, tìm **CL-0001**, đổi góc, bật/tắt **Xem xung quanh** và vào chế độ đo. Lượt này kiểm tra trạng thái điều khiển và khung 3D. Kết quả đo hai điểm và vật liệu của nguyên mẫu nằm trong [KET-QUA-THU.md](KET-QUA-THU.md). |
| Thiết bị, hiệu năng và triển khai | APS thật, model thật, hosting HTTPS, Android thật qua 4G, RAM/CPU và khởi động nguội cần một đợt thử với tài nguyên thật. |
