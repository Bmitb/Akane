# Akane · KMA Viewer

Bản thử cho đội thi công để tìm support và tuyến, đổi góc nhìn, làm mờ vật che và đo hai điểm. Bản ổn định theo nhánh **main** của [Bmitb/Akane](https://github.com/Bmitb/Akane).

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
