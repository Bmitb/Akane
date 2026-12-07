# Kết quả bản thử KMA

## Giao diện bản 4

Bản này bỏ ô tên vật che và dòng đếm vật đang mờ. Trong **Xem xung quanh**, chạm trực tiếp vào vật để đổi giữa mờ và rõ. [Ảnh bản 4 trên Android giả lập](android-giao-dien-gon.png).

## Bản sửa hiển thị cho điện thoại

Kiểm tra bản 2 bằng Edge trên Windows với hồ sơ Android Pixel 7 và thao tác chạm mô phỏng. Hai ống che support giữ đường nét dạng lưới điểm và thấy được support phía sau. Hai ảnh chụp lúc camera đứng yên, cách nhau 1,2 giây, giống nhau từng điểm ảnh. Chạm được ống mờ để đọc tên và **Hiện rõ**. Sau khi đổi sang **Nhìn ngang**, hai ống trở về vật liệu gốc trong lượt cập nhật 236 ms. Đo hai điểm trên hình học mẫu cho kết quả 1,8 m. Cần thử lại trên điện thoại thật.

Ảnh giả lập Android [trước khi làm mờ](android-truoc-khi-lam-mo.png) và [sau khi làm mờ](android-sau-khi-lam-mo.png).

## Bài thử ban đầu

Kiểm tra bằng Autodesk Viewer SDK 7.117.0, Microsoft Edge trên Windows, mô phỏng thao tác chạm iPhone 13, vùng hiển thị rộng 390 CSS px. Hình học mẫu có hai ống nằm trước support để kiểm tra che nhiều lớp. Trình duyệt kiểm thử dùng GPU phần mềm.

| Thao tác | Kết quả trên hình học mẫu |
|---|---|
| Nhập `CL-0001` | Chọn đúng cụm `KMMD-ES-CL-0001`. Tìm được cả `MD-CL-LV-750-0001` với nhãn B1, B2. |
| Từ dưới, bật Xem xung quanh | Cả hai ống trước support chuyển sang độ đục 25%. Trong ảnh cùng góc, thấy đường nét của hai ống và các thanh của support phía sau. |
| Chạm vật trong suốt | Đọc được tên ống mẫu P-02. **Hiện rõ** trả lại vật liệu gốc cho ống đó, trong khi ống còn lại tiếp tục mờ. |
| Đổi sang Nhìn ngang | Hai ống tự trở về vật liệu gốc do đã ra khỏi đường nhìn tới support. |
| Tắt chế độ | Vật liệu khôi phục. Một ống được ẩn riêng trước lúc thử vẫn giữ trạng thái ẩn. |
| Đo khe hở | Hai lần chạm vào hai đỉnh cho kết quả 1,8 m trên hình học mẫu. |
| Thời gian ghi nhận | 6 ms từ chọn tag tới sự kiện camera cuối trong lượt cuối. 143 ms từ sự kiện camera cuối tới cập nhật trạng thái khi đổi góc, gồm 140 ms chờ thao tác dừng. Hai số đo này là thời gian sự kiện trong trình duyệt, chưa tính khung hình thực tế xuất hiện trên điện thoại. |

Ảnh cùng góc nhìn **[Trước](truoc-khi-lam-mo.png)** và **[Sau](sau-khi-lam-mo.png)** khi bật **Xem xung quanh**.

File `KMA-28-11-2026.nwd` vẫn ở máy. Chưa có thông tin ứng dụng APS của dự án để tải và chuyển NWD sang SVF2. Do vậy, chưa xác nhận được hình học, ánh xạ tag, góc nhìn **Main Deck** trong bản SVF2 hay hiệu năng trên điện thoại thật.

## Ba việc ưu tiên sau khi kết nối model

1. **Giảm thời gian mở model thật.** Đo thời gian tải từ lần đầu trên điện thoại. Thử tải chọn lọc vùng Main Deck có biên đủ rộng để giữ dầm, ống và thiết bị gần hai tag mẫu.
2. **Bắt vật che nhỏ ở đầu liên kết.** Dùng các vị trí ngoài hiện trường có ống mảnh, nhiều lớp hoặc góc xoay khó. So kết quả từng tia với hình ảnh rồi chỉnh điểm lấy mẫu và độ đục.
3. **Kiểm tra thao tác đo và điều hướng trên máy đội thi công đang dùng.** Đo cùng một khe hở trong Viewer và Navisworks để rà đơn vị, điểm bắt và mức zoom. Ghi độ trễ hiển thị trên từng máy thật.
