# Vận hành Akane

## Bản chạy trên máy

**start.cmd** kiểm tra trạng thái, fetch đúng **origin/main** một lần và chỉ đồng bộ fast-forward đối với main sạch đang ở phía sau. Bản có sửa đổi, nhánh khác, nhánh lệch và mạng hỏng tiếp tục dùng bản máy nếu mở được. Lệnh khởi động kiểm tra dấu hiệu KMA qua HTTP, dùng lại server đúng phiên bản và cấu hình, hoặc tìm cổng trống trong 20 cổng kế tiếp. Cổng 4173 dành cho bản ổn định. Khi sửa, clone riêng rồi chạy cổng 4273 hoặc cổng thử khác. Giữ cấu hình APS và gói model của bản ổn định ở ngoài bản thử. Chỉ bật triển khai thủ công từ commit ổn định đã kiểm tra.

Nếu thiếu **.env**, script sao chép **.env.example**; khi đã có, script đọc mà giữ nguyên nội dung. Với cấu hình APS thiếu hoặc chưa hợp lệ, Viewer chuyển sang **Hình học mẫu**. Trạng thái “APS có cấu hình” chỉ xác nhận đã có trường cần thiết. Để thử kết nối, kiểm tra Viewer đã mở được model thật rồi thử cây đối tượng và các thao tác mẫu.

Cấu hình máy riêng nằm trong **%LOCALAPPDATA%\Akane**. Có thể dùng **AKANE_STATE_DIR** để trỏ tới thư mục riêng khác. **.akane/** trong checkout giữ trạng thái server, cấu hình model được chọn và dấu đợt chốt. Chỉ người dùng và quản trị viên phù hợp mới nên có quyền đọc các tệp riêng. Giữ NWD và cấu hình quản trị ở kho riêng, ngoài checkout. Để chuyển máy, chỉ sao lưu/chuyển bằng phương thức riêng do đội quản lý. Cài lại shortcut và kiểm tra quyền trên máy mới.

Tạo **machine.json** trong thư mục cấu hình máy khi cần cấu hình URL:

    {
      "onlineUrl": "https://viewer.example.invalid",
      "androidLanIPv4": "192.168.1.20"
    }

Chỉ điền mục đang dùng; thay giá trị minh họa bằng địa chỉ do đội cấu hình. **start.cmd open --online** dùng dịch vụ HTTPS nếu nhận diện được cổng vào. Khi thiếu Git, script cũng ưu tiên dịch vụ đã xác nhận. Phần kiểm tra URL chưa xác minh phiên bản triển khai, model hay khả năng vào từ Android.

Để thử *mẫu* qua Wi-Fi tin cậy, đặt **AKANE_SAMPLE_LAN=1** và **HOST** là IPv4 của đúng card mạng trong **.env** của bản thử. Điền cùng IPv4 trong **androidLanIPv4**. Chạy **start.cmd open --sample** và mở URL Android được in. Quyền mạng do đội IT quản lý. Model thật giữ loopback ở chế độ máy riêng. Cần tách dòng kiểm tra máy tính, giả lập và Android thật.

Để thử shortcut ở nơi khác, chạy **setup.cmd --shortcut "đường dẫn tới Akane.lnk"**. Tệp đích có sẵn của chương trình khác sẽ được giữ lại. Nếu script báo khóa sau gián đoạn, đọc **pid** trong thư mục khóa, kiểm tra tiến trình đã thoát, rồi xóa riêng thư mục khóa đó. Giữ lại **release.json** và các tệp trạng thái.

## Chốt và phục hồi code

Giữ **main** sạch để mở. Từ mốc **origin/main** hiện tại, tạo nhánh công việc trong clone thử, stage bằng **git add -- <tệp>** hoặc **git add -p** rồi đọc **git diff --cached**. Theo dõi phần có sẵn và chỉ chốt sau khi đủ tiêu chí. Khi cần, lưu tiêu chí, phần dở và các lệnh đã chạy vào **.akane/session.json**, không lưu lời chat. Chạy kiểm tra 3D trực tiếp nếu thay luồng tìm, chọn, góc, làm mờ hoặc đo.

Chuẩn bị tệp ghi chú JSON ngoài checkout. Mỗi trường là một dòng công khai đã lọc:

    {
      "message": "Mô tả ngắn cho commit",
      "completed": "Phần đã hoàn thành",
      "remaining": "Giới hạn đã biết",
      "next": "Việc tiếp theo",
      "checks": "Kiểm tra đã chạy, môi trường và kết quả",
      "evidence": "Tên bài kiểm tra hoặc tệp mã nguồn"
    }

Chọn **patch**, **minor**, **major** theo mức cao nhất. Nếu chỉ có tài liệu, dùng **--level docs** hoặc để script xác định. Lần phát hành đầu khi chưa có phiên bản dùng **v0.1.0**. Ví dụ:

    .\close.cmd --level minor --notes '..\ghi-chu.json'

Script xác minh remote đọc và đẩy đúng kho, quét index, kiểm thử bản staged tách riêng, sinh **STATUS.md**, một mục **CHANGELOG.md** và **VERSION** khi cần. Bộ lọc chặn model, bản trích xuất, ảnh mới, tệp nhị phân, bí mật nhận diện được và đường dẫn máy. Người chốt vẫn đọc diff để nhận dữ liệu dự án hoặc nội dung chưa có quyền công khai mà pattern chưa nhận diện. Khi xác minh thành công, script lưu một sự kiện kỹ thuật ngắn trong bộ nhớ riêng.

Nếu mất kết nối, giữ branch và journal trong **.akane/release.json**, chạy **close.cmd** lại trên đúng nhánh. Script kiểm tra SHA đích trước khi gửi lại. Nếu lỗi quyền, đăng nhập bằng Git Credential Manager rồi chạy lại. Nếu GitHub yêu cầu PR, đưa đúng commit lên nhánh đề xuất đã được phép và mở PR theo quy tắc kho. Dùng merge commit giữ SHA hoặc fast-forward khi chính sách cho phép, rồi kiểm tra lại tag và SHA. Nếu chính sách đổi SHA khi gộp, xem lại commit gộp và tạo tag cho SHA đã xác minh theo quy định của kho; giữ journal cho tới khi đối chiếu xong. Nếu main đã tiến triển, giữ cả hai phía trên nhánh riêng và giải quyết trước khi thử phát hành. Dùng **git revert** cho thay đổi đã phát hành cần đảo, rồi phát hành phiên bản mới qua luồng ổn định.

Để thử bản cũ, clone riêng, chạy **git switch --detach <tag-hoặc-SHA>** trong bản thử và mở cổng riêng với **--offline**. Với dịch vụ HTTPS đã chạy, chọn bản deploy tốt đã xác minh qua chức năng rollback của nền tảng rồi kiểm tra URL và kịch bản Android. Chỉ đổi bản chính sau khi chủ dự án duyệt.

## Bộ nhớ riêng

**node ops/memory.mjs list** hiển thị ba mục. Sự kiện kỹ thuật tạo sau khi xác minh phát hành. **set confirmed <tệp JSON>** áp dụng đúng quy tắc chủ dự án xác nhận; **set proposals <tệp JSON>** ghi đề xuất chưa áp dụng. Tệp gồm **id**, **date** theo YYYY-MM-DD, **text** và **source** mô tả nguồn xác nhận hoặc đề xuất. Dùng **id** cũ khi sửa. Bản nhập dùng **evidence** cho sự kiện kỹ thuật.

**node ops/memory.mjs forget <id>** gỡ bản ghi đang dùng. Nếu quy tắc từng nằm trong Git, sửa bản đang dùng và xác minh riêng lịch sử. **export <tệp riêng mới>** và **import <tệp riêng>** dùng khi đổi máy, ưu tiên các ghi chú đang có khi trùng. Giữ văn bản gọn và loại dữ liệu nhận dạng. Một ví dụ về phạm vi là yêu cầu bỏ bộ đếm vật mờ chỉ áp dụng cho bộ đếm đó.

## NWD và APS

Giữ bản gốc trong OneDrive riêng hoặc nguồn mà chủ dự án chỉ định. Mở đúng tệp hoặc liên kết được gửi. Nếu thiếu quyền thì xin quyền đọc đúng tệp. Tệp gửi để xem không tạo job. Chỉ khi được giao cập nhật model, dùng máy quản trị và tải hoặc sao chép đúng bản NWD được chỉ định. Giữ bản gốc nguyên trạng.

1. Chạy **node import-nwd.mjs "<tệp.NWD>"** để đọc tên, kích thước và SHA-256, rồi đối chiếu sổ riêng với model đang dùng. Tra quyền APS, ứng dụng/bucket riêng của dự án, gói đang sử dụng và phần hạn mức còn lại trước khi gửi. Nếu chưa xác định được chi phí, dừng tại bước này. [Gói và thay đổi tính phí APS](https://aps.autodesk.com/blog/aps-business-model-evolution)
2. Đặt **aps-admin.env** trong thư mục cấu hình máy ngoài repo với **APS_CLIENT_ID**, **APS_CLIENT_SECRET**, **APS_REGION** và **APS_BUCKET** của máy quản trị. Đảm bảo ứng dụng dùng để xem được cấp quyền đúng bản viewable. Sau xác nhận ở bước 1, chạy **node import-nwd.mjs "<tệp.NWD>" --apply --quota-confirmed**. Script dùng đối tượng theo SHA-256, lưu tiến độ ngoài Git và dùng manifest để tiếp tục theo dõi khi gián đoạn. Nếu trạng thái nhận job mơ hồ, kiểm tra APS trước khi tạo thêm job. Script chấp nhận NWD đến 250 MB.
3. Khi SVF2 đã sẵn sàng, trong bản thử có cấu hình đọc chạy **start.cmd open --preview <SHA-256> --port 4273**. Kiểm tra model 3D, cây đối tượng, góc **Main Deck**, một tag support, một tuyến và các bộ môn lân cận. Thử tìm, đổi góc, làm mờ và đo. Lưu riêng kết quả Android. Dừng bằng **start.cmd stop --preview <SHA-256>**.
4. Khi đã kiểm tra đạt, trên checkout vận hành chạy **node import-nwd.mjs --activate <SHA-256> --reviewed** rồi **start.cmd**. Script lưu cấu hình riêng **.akane/model.json**. Dùng **node import-nwd.mjs --rollback** và mở lại nếu chuyển model lỗi. Nếu bản trước dùng cấu hình **.env**, giữ giá trị đó sẵn để quay lại. Chốt Git riêng cho code khi code có thay đổi.

## Tài khoản riêng

Chạy Node 24 trên môi trường HTTPS. Cấu hình `AKANE_CLOUD=1`, `AKANE_PUBLIC_URL` và HTTPS như phần dưới. Tạo **mật khẩu Admin mới** bằng `start.cmd password`. Đặt chuỗi băm vào `AKANE_PASSWORD_HASH` và tên Admin vào `AKANE_ADMIN_USERNAME`. Dùng tên dài 3–40 ký tự với chữ thường, số, dấu chấm, gạch dưới hoặc gạch ngang. Ký tự đầu là chữ hoặc số.

Admin đăng nhập và mở **Quản lý tài khoản** để tạo, khóa, mở khóa hoặc đặt lại mật khẩu từng người. Khóa hoặc đặt lại mật khẩu thu hồi các phiên Akane của người đó. Token APS đã cấp vẫn có hạn dùng do APS quản lý. Chạy một instance Akane. Sau khi máy chủ khởi động lại, người xem đăng nhập lại bằng tài khoản cũ.

Mỗi máy chủ phục vụ một model đang dùng. Khi đổi NWD, kiểm tra bản chuyển đổi trong môi trường thử, sau đó cập nhật `APS_URN` và `APS_REGION` trên dịch vụ. Để quay lại, đặt lại cấu hình phiên bản trước. Xác minh bốn nhóm sàn, tìm một support thuộc phạm vi, đo, đặt tâm và zoom trên điện thoại sau khi thay model.

Để thử trước khi phổ biến, dùng hai tài khoản để kiểm tra phân quyền Admin/Người xem. Khóa một tài khoản trong khi đang mở Viewer và kiểm tra lần lấy token tiếp theo bị từ chối. Sau đó mở cùng NWD bằng 5–10 phiên và kiểm tra chọn sàn, mặt cắt và zoom trên iPhone và Android.

### Render Free + Supabase

1. Mở dự án Supabase Free dùng cho Akane. Bật Data API cho schema `public` và chạy [script tạo bảng](db/supabase-accounts.sql) trong SQL Editor. Bảng lưu tên tài khoản, chuỗi băm mật khẩu và trạng thái khóa. Data API chỉ cấp quyền thao tác bảng cho server qua `service_role`.
2. Trong môi trường của dịch vụ thử trên Render, đặt `AKANE_SUPABASE_URL` là URL dự án dạng `https://project-ref.supabase.co` và `AKANE_SUPABASE_SECRET_KEY` là khóa server dạng `sb_secret_…` từ Supabase. Để trống `AKANE_ACCOUNTS_DB`. Chỉ nhập khóa trong biến môi trường riêng của Render. [Khóa API Supabase](https://supabase.com/docs/guides/getting-started/api-keys)
3. Trỏ dịch vụ thử đến nhánh tích hợp, cấu hình Admin và APS như trên rồi triển khai. Tạo người xem thử, đăng nhập, khởi động lại dịch vụ và đăng nhập lại bằng tài khoản đó để kiểm tra dữ liệu được giữ.

Render Free có thể ngủ sau 15 phút không có truy cập. Supabase Free có thể tạm dừng dự án sau một tuần không hoạt động. Nếu Supabase báo dự án đã tạm dừng, mở lại dự án trong dashboard trước khi thử đăng nhập. [Render Free](https://render.com/docs/free) · [Supabase Free](https://supabase.com/pricing)

### SQLite trên ổ lưu bền vững

Đặt `AKANE_ACCOUNTS_DB` là đường dẫn tuyệt đối đến tệp SQLite trong thư mục đã tạo trên ổ lưu bền vững. Ví dụ `/var/data/accounts.sqlite` nếu ổ được gắn vào `/var/data`. Để trống hai biến Supabase và sao lưu bằng công cụ hỗ trợ SQLite. [Ổ bền vững của Render](https://render.com/docs/disks)

## Thử HTTPS miễn phí

Dùng dịch vụ Node có HTTPS, chế độ miễn phí và triển khai thủ công. Render Free có khởi động nguội và ổ đĩa tạm. Tra hạn mức workspace, băng thông và build trước khi thử; dùng cấu hình tài khoản chặn phát sinh chi phí và không đưa NWD qua máy cloud. [Render Free](https://render.com/docs/free) · [HTTPS trên Render](https://render.com/docs/tls)

1. Trên môi trường thử, cấu hình lệnh chạy **node server.mjs**, Node 22+ và **HOST=0.0.0.0** nếu nền tảng yêu cầu; dùng **PORT** do nền tảng cấp. Bật **AKANE_CLOUD=1** và **AKANE_PUBLIC_URL** là origin HTTPS đúng host, thay vì URL có path. Chỉ dùng ingress của nền tảng có TLS, ghi đè **X-Forwarded-Proto** và chặn truy cập HTTP trực tiếp vào backend. Cấu hình xác thực kể cả lần thử với mẫu.
2. Khi dùng chế độ mật khẩu đội, tạo chuỗi băm qua **start.cmd password** (nhập kín). Lưu vào **AKANE_PASSWORD_HASH** và để trống **AKANE_ADMIN_USERNAME** cùng các biến kho tài khoản. Đổi hash và khởi động lại để thu hồi mọi cookie cũ. Cookie mặc định hết hạn sau 1 giờ, có thể đặt **AKANE_SESSION_SECONDS** tối đa 28.800 giây. Dùng nút **Đăng xuất** trong Viewer. Token APS đã cấp có hạn dùng do APS quản lý.
3. Xác minh trên Windows, tiếp đến URL HTTPS thử. Truy cập trực tiếp **/api/config**, **/api/token**, **/app.js** khi chưa đăng nhập phải bị từ chối. Kiểm tra đăng nhập, đăng xuất, hết phiên, thay mật khẩu và giới hạn thử sai. Lớp xác thực nằm ở **ops/auth.mjs** để có thể đổi sang tài khoản cá nhân. Dịch vụ thử không lưu dữ liệu phiên lâu dài.
4. Với model thật, dùng APS có quyền xem và dữ liệu đã cô lập, kiểm tra token **viewables:read** với model được cấp và model ngoài phạm vi. Sau khi xác nhận cô lập đặt **AKANE_APS_ISOLATED=1**. Quyền **viewables:read** có thể bao phủ nhiều viewable của ứng dụng; kiểm chứng khả năng giới hạn từng model với cấu hình APS thực tế trước khi dùng. Giữ Client Secret phía server. [Quyền OAuth APS](https://aps.autodesk.com/en/docs/oauth/v2/overview/scopes)
5. Cuối cùng thử trên Android dùng 4G và tắt Wi-Fi. Ghi thời gian vào sau khởi động nguội, thời gian mở model, độ trễ đổi góc, RAM đỉnh, CPU và lỗi. Thử hết hạn token và gián đoạn APS. Chạy lại bản deploy tốt nếu có lỗi. Xác nhận bản máy, bản triển khai, mô phỏng và trải nghiệm thiết bị riêng.
