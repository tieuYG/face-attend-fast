========================================
FACE ATTEND FAST PKB
HỆ THỐNG ĐIỂM DANH NHẬN DIỆN KHUÔN MẶT
========================================

I. GIỚI THIỆU
----------------------------------------
Face Attend Fast PKB là hệ thống điểm danh thông minh
sử dụng camera và công nghệ nhận diện khuôn mặt,
phục vụ cho lớp học THPT.

Ứng dụng giúp giáo viên điểm danh nhanh chóng,
chính xác, hạn chế gian lận và tự động lưu trữ dữ liệu.

Hệ thống chạy bằng NodeJS 20.x LTS, giao diện Web/PWA,
có thể sử dụng hoàn toàn OFFLINE trên máy tính.


II. YÊU CẦU HỆ THỐNG
----------------------------------------
- Hệ điều hành : Windows 10 / 11 (64-bit)
- Không cần cài NodeJS (đã kèm bản portable)
- Không cần Internet (chạy nội bộ localhost)
- Trình duyệt   : Google Chrome hoặc Microsoft Edge
- Có webcam / camera gắn ngoài


III. CẤU TRÚC THƯ MỤC
----------------------------------------
FaceAttend_Code_Run
│
├── node/                  (NodeJS 20.x LTS portable)
├── face-attend-fast/      (Mã nguồn chương trình)
│   ├── server.js
│   ├── package.json
│   ├── node_modules/
│   └── public/            (Giao diện web)
│
├── start_server.bat       (File khởi động hệ thống)
└── README.txt             (Hướng dẫn sử dụng)


IV. CÁCH CHẠY CHƯƠNG TRÌNH
----------------------------------------
Bước 1:
Double click vào file:
    start_server.bat

Bước 2:
Đợi cửa sổ console hiện dòng:
    Server running at http://localhost:3000

Bước 3:
Mở trình duyệt và truy cập:
    http://localhost:3000

=> Hệ thống đã sẵn sàng sử dụng.


V. TÀI KHOẢN MẶC ĐỊNH
----------------------------------------
(Chỉ dùng khi mới cài đặt lần đầu)

Tài khoản Admin:
- Username: admin
- Password: admin123

Admin có thể tạo tài khoản giáo viên và học sinh.


VI. CÁCH SỬ DỤNG CƠ BẢN
----------------------------------------
1. Đăng nhập giáo viên / học sinh
2. Giáo viên:
   - Chọn lớp
   - Nhập môn học
   - Bật phiên điểm danh
3. Học sinh:
   - Mở camera
   - Nhìn thẳng vào camera
   - Xác thực khuôn mặt để điểm danh
4. Xem lịch sử, thống kê, xuất báo cáo (nếu có)


VII. TÍNH NĂNG CHÍNH
----------------------------------------
- Đăng nhập phân quyền (Admin / Giáo viên / Học sinh)
- Bật / tắt phiên điểm danh theo lớp
- Nhận diện khuôn mặt bằng AI
- Điểm danh realtime qua Socket.IO
- Lưu lịch sử điểm danh
- Thống kê theo lớp, theo thời gian
- Hỗ trợ chạy offline nội bộ
- Có thể cài như PWA trên trình duyệt


VIII. LƯU Ý QUAN TRỌNG
----------------------------------------
- KHÔNG xóa thư mục:
    node_modules/
- KHÔNG thay đổi cấu trúc thư mục chương trình.
- Khi muốn tắt hệ thống:
    Nhấn Ctrl + C trong cửa sổ console.
- Không tắt ngang khi đang điểm danh.
- Sao lưu thư mục data/ định kỳ để tránh mất dữ liệu.


IX. XỬ LÝ LỖI THƯỜNG GẶP
----------------------------------------
- Không mở được web:
  → Kiểm tra server đã chạy chưa.
- Không bật được camera:
  → Cho phép quyền camera trên trình duyệt.
- Không nhận diện:
  → Đảm bảo đã upload ảnh mẫu khuôn mặt.


X. THÔNG TIN DỰ ÁN
----------------------------------------
Tên dự án : Face Attend Fast PKB
Lĩnh vực  : Công nghệ thông tin – Trí tuệ nhân tạo (AI)
Mục đích  : Điểm danh tự động, hạn chế gian lận
Đối tượng : Trường THPT

========================================
