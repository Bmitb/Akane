# Akane · KMA Viewer

Bản thử cho đội thi công để tìm support và tuyến, đổi góc nhìn, làm mờ vật che và đo hai điểm. Bản ổn định theo nhánh **main** của [Bmitb/Akane](https://github.com/Bmitb/Akane).

Mở **Công cụ 3D** để chọn sàn, xem mặt cắt theo trục X/Y/Z hoặc đặt tâm xoay bằng một chạm lên model. Nút **Hiện tất cả** đưa Viewer về tổng thể và tắt mặt cắt. Akane dùng Autodesk Viewer để đọc bản 3D của NWD đã chuyển đổi qua APS.

## Dành cho người phát triển

| Tệp | Trách nhiệm |
| --- | --- |
| `public/app.js` | Khởi tạo Viewer, nối giao diện, camera và cử chỉ cảm ứng. |
| `public/viewer.js` | Nhận diện support trong 14 nhánh DDA, định vị và làm mờ vật che. |
| `public/view-tools.js` | Nhận diện cụm sàn trong Selection Tree và tính mặt phẳng cắt theo tọa độ model. |
| `server.mjs` | Phục vụ giao diện, cấu hình model và token APS sau khi kiểm tra phiên. |
| `ops/auth.mjs`, `ops/supabase-accounts.mjs`, `ops/accounts.mjs` | Đăng nhập, phân quyền Admin/Người xem và lưu tài khoản bằng Supabase hoặc SQLite. |

Phần lấy ý tưởng từ [Xem 3D](https://github.com/dangtuananh311004/nhac-thuoc/tree/5bcac71740ced38119729928ee6675eec20232a7/xem-3d) gồm bộ chọn sàn, mặt cắt và tâm xoay. Bộ chọn sàn dùng nhóm trong Selection Tree của NWD, độc lập với bộ lọc tìm support. Nếu NWD đổi tên nhóm, kiểm tra `indexDecks` và cập nhật bài thử tương ứng. Các nút sàn chỉ hiện khi Viewer nhận diện được nhóm.

Chạy `node ops/check.mjs` để kiểm tra cú pháp và kiểm thử. Dùng Node 24 khi thử chế độ tài khoản riêng. Xem cách cấu hình trong [Hướng dẫn vận hành](VAN-HANH.md#tài-khoản-riêng), hoặc đi thẳng tới [Render Free + Supabase](VAN-HANH.md#render-free--supabase).

## Máy Windows mới

1. Cài [Git for Windows](https://gitforwindows.org/) có Git Credential Manager và [Node.js LTS](https://nodejs.org/) phiên bản 22 trở lên. Nếu đã tải ZIP từ repo, có thể chạy **setup.cmd --install-missing** để cài phần thiếu qua WinGet. Mở lại PowerShell nếu trình cài yêu cầu.
2. Clone vào thư mục riêng chưa tồn tại. Nếu đã có checkout, kiểm tra **git remote -v**, **git status -sb** và **git rev-parse HEAD** ở từng bản trước khi chọn. Cần quyền ghi riêng để phát hành. Khi được yêu cầu đăng nhập, dùng Git Credential Manager qua trình duyệt.
3. Chạy **setup.cmd** một lần trong bản đã chọn để tạo **Akane** trên Desktop. Nhấp đúp để mở Viewer, hoặc chạy **start.cmd** để xem tóm tắt. Các lệnh **start.cmd**, **setup.cmd**, **check.cmd**, **close.cmd** cũng nhận đường dẫn tuyệt đối từ thư mục bất kỳ.
4. Trong Codex, mở thư mục checkout làm project hoặc workspace rồi bắt đầu chat mới tại thư mục đó. Gõ **Akane** hoặc **Mở Akane**. Codex lấy quy ước từ [AGENTS.md](AGENTS.md). Lặp bước đăng ký project trên mỗi máy. [Cách Codex đọc AGENTS.md](https://learn.chatgpt.com/docs/agent-configuration/agents-md)

Clone ví dụ từ PowerShell:

    git clone --branch main https://github.com/Bmitb/Akane.git '.\Akane Viewer'
    & '.\Akane Viewer\setup.cmd'
    & '.\Akane Viewer\start.cmd'

Bản ZIP mở được mẫu khi có Node. Sau khi khởi động, thử tìm **CL-0001**, chọn support, bấm **Từ dưới → Xem xung quanh**. Chế độ **Hình học mẫu** vẫn cần Internet cho Autodesk Viewer SDK. Backend HTTP có thể chạy khi mất mạng.

## Lệnh vận hành

| Lệnh | Kết quả |
| --- | --- |
| **start.cmd** | Mở theo cấu hình máy. Cổng mặc định 4173. |
| **start.cmd status** | Đọc trạng thái gọn, đối chiếu Git và server của checkout đang phục vụ. |
| **start.cmd open --sample --offline --no-browser --port 4273** | Mở bản mẫu trên cổng thử với mốc cục bộ, chỉ in URL. |
| **start.cmd stop** | Dừng server đã nhận diện của đúng checkout. |
| **check.cmd** | Kiểm tra cú pháp Node và bộ bài thử HTTP, Git, xác thực giả lập. |
| **close.cmd --level minor --notes <tệp JSON riêng>** | Chốt phần đã stage trên nhánh công việc. Chạy lại **close.cmd** để tiếp tục đợt đang chờ. |
| **node ops/memory.mjs list** | Xem bộ nhớ riêng của máy. |

Cấu hình khi xem, chạy test độc lập, cấu trúc ghi chú chốt, nhập và phục hồi model, cùng các bước thử HTTPS nằm trong [Hướng dẫn vận hành](VAN-HANH.md). Xem [báo cáo bàn giao](KIEM-TRA.md) và [trạng thái phát hành](STATUS.md).
