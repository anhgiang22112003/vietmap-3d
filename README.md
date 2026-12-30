# Bản Đồ 3D — Ứng dụng dẫn đường trên iPhone (PWA)

Ứng dụng bản đồ 3D dễ nhìn, đường thật cập nhật liên tục từ OpenStreetMap / OpenFreeMap, định tuyến riêng cho **Xe máy (`motor_scooter`)** và **Ô tô (`auto`)** bằng Valhalla (tự dự phòng OSRM), kèm mô hình 3D chuyển động thực tế và chỉ đường giọng nói tiếng Việt.

## Chức năng chính
- **Bản đồ 3D dễ nhìn hơn**:
  - 3 chế độ: **3D Dễ nhìn** (ban ngày thoáng mắt, tòa nhà 3D bán trong suốt khi dẫn đường để không che khúc cua), **Ban đêm** (dịu mắt, tuyến đường xanh phát sáng), **Vệ tinh** (ảnh vệ tinh Esri thực tế phủ lớp đường).
  - Lọc bỏ các biểu tượng quán xá nhỏ gây rối mắt khi đang lái xe, giữ rõ tên đường tiếng Việt với viền chữ tương phản cao.
- **Xe máy & Ô tô 3D chạy trực tiếp**:
  - Mô hình 3D dựng bằng Three.js trực tiếp trên bản đồ MapLibre GL:
    - **Xe máy**: xe tay ga kèm người lái đội mũ bảo hiểm, bánh xe quay theo tốc độ, **nghiêng xe khi vào cua**, đèn pha và đèn phanh sáng rõ.
    - **Ô tô**: SUV/Sedan trắng ngọc, kính tối màu, thanh đèn LED trước/sau, 4 bánh quay thực tế.
  - Chuyển đổi tức thì giữa **Xe máy ↔ Ô tô** ngay cả khi đang chạy mô phỏng.
- **Đường thật & chỉ đường như Google Maps**:
  - Tìm kiếm địa điểm tiếng Việt tự động gợi ý (Photon / Nominatim).
  - Chạm vào bất kỳ điểm nào trên bản đồ để chọn đích và tính nhiều tuyến đường song song.
  - Bảng chỉ dẫn trên cùng hiển thị khoảng cách đếm ngược, mũi tên rẽ, dòng **Sau đó:**, vòng sáng tại giao lộ sắp tới và danh sách chi tiết từng bước.
  - Giọng nói tiếng Việt đa mốc (350m, 90m, tại giao lộ, về đích) kèm chuông báo dịu tai.
  - Hỗ trợ **Bắt đầu GPS** (tự động tính lại đường khi đi lệch) và **Chạy thử 3D** (`1x`, `2x`, `4x`).

## Cài lên iPhone như app thật
1. Đưa thư mục `vietmap-3d` lên một hosting **HTTPS** miễn phí (GitHub Pages, Netlify, Vercel hoặc Cloudflare Pages) — HTTPS là bắt buộc trên iOS để bật GPS và Service Worker.
2. Mở đường dẫn bằng **Safari** trên iPhone.
3. Nhấn nút **Chia sẻ** → **Thêm vào Màn hình chính** → **Thêm**.

## Chạy thử cục bộ trên máy tính
```bash
cd vietmap-3d
python3 -m http.server 8080
```
Mở `http://localhost:8080` trên trình duyệt.
