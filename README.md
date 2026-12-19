# PCB Solder 3D

Trình xem PCB 3D chạy trực tiếp trên trình duyệt để hỗ trợ hàn mạch prototype từ bộ tệp Gerber, tọa độ CPL (Pick and Place) và danh mục BOM.

## Chức năng chính

- Đọc trực tiếp tệp Gerber RS-274X (`.zip` hoặc từng lớp rời), lỗ khoan Excellon (`.drl`), bảng tọa độ CPL và bảng BOM (`.xlsx`, `.xls`, `.csv`, `.txt`) từ EasyEDA Pro, Altium Designer và KiCad.
- Dựng mô hình PCB thực tế 3D hai mặt với tùy chọn màu lớp phủ hàn (Xanh lá, Đen, Xanh dương, Đỏ, Trắng), đồng lộ mạ vàng, in lụa bật/tắt nhanh và xoay tự do 360 độ không khóa cực.
- Tự sinh khối linh kiện 3D theo footprint cùng điểm đánh dấu chân 1 (Pin 1) bám theo tọa độ pad thực tế, hiển thị mã, kích thước gói và giá trị khi di chuột.
- Tự động phân loại Điện trở, Tụ điện, Cuộn cảm, Diode/LED, Thạch anh, IC và Đầu nối, đồng thời sắp xếp giá trị tăng dần từ nhỏ đến lớn để thuận tiện hàn theo lô.
- Nhấn chọn linh kiện trên mạch 3D hoặc theo nhóm BOM để làm sáng hàng loạt, lật nhanh mặt Top/Bottom và tự lưu trạng thái đã hàn trên trình duyệt.

## Chạy cục bộ

```bash
npm install
npm run dev
```

Build bản phát hành tĩnh:

```bash
npm run build
```

Mọi tệp PCB nạp vào được xử lý hoàn toàn phía trình duyệt và không gửi lên máy chủ.
