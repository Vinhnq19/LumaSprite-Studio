# T14 · Animation Workbench
Phát và sửa từng khung, khớp, thời lượng, pixel trên nguồn Studio đã khóa. Dùng chung lệnh cho agent và trình xem, xem đối chứng, lưu, mở lại, kiểm export mới. Không thay nguồn duyệt. T15 chỉ lên kế hoạch, không chạy Unity ở T14.

## Mở và chỉnh

Mở `out/review/t14/index.html` trực tiếp. Trang chạy ngoại tuyến và chứa 20 track, 178 khung. Đây là màn hình riêng của Studio, chưa thêm mục vào thanh công cụ chính. Knight giữ 9 clip gốc. Ranger có 9 clip, thêm HurtAuto và Links. Links là tập các tư thế nối độc lập theo thứ tự trong T13, không phải một động tác liền.

1. Chọn nhân vật, clip, hình thu nhỏ. Phím cách phát/dừng, ← → tua. Dùng bóng khung kề khi dừng để so tư thế. Hai ô 1× luôn hiển thị gốc và nháp.
2. Kéo chấm hoặc dùng các nút mũi tên để đổi khớp. Mặc định chỉ đổi tọa độ hướng dẫn. Để sửa cả hình, chọn khớp, khoanh hình chữ nhật bằng **Chọn vùng**, bật **Dịch cả vùng pixel**, dùng các nút mũi tên. Từng pixel đục trong vùng dịch cùng khớp đã chọn. Các khớp khác giữ nguyên. Có thể che lớp bên dưới. So vùng đổi, dùng bút, tẩy hoặc hoàn tác. Không phải IK hay dựng lại Blender.
3. Đặt nhịp theo bước 10 ms. Dash và Slide giữ lịch di chuyển 20 ms nên khóa điều khiển này. Giữ hai bản Hurt ngang nhau. Tùy chọn lặp chỉ phục vụ xem. Trình soạn tập trung vào ô native, không cộng quãng đường hay độ cao thế giới như trang T13.
4. Lưu JSON **theo từng clip** trước khi đóng. Nháp của các clip khác chỉ nằm trong bộ nhớ trong phiên. Xuất sheet và xuất khung dùng độ phân giải gốc, không có lưới, xương hay lớp so sánh. Xuất khớp chỉ ghi track. Dùng Mở nháp để phát lại các thao tác trên đúng nguồn.

## Agent và tái tạo

Cần Studio có node_modules, các bản T11–T13 cục bộ trong out/review và media Knight. Dùng Node hỗ trợ chạy TypeScript. Chạy từ gốc Studio. Lệnh build kiểm toàn bộ cặp SHA trong T14-inputs.json trước khi tạo trang. SHA sheet từ phiếu duyệt, SHA track từ dữ liệu cục bộ cùng thời điểm chốt. Trang đã build không cần server.

```powershell
node scripts/animation-workbench.ts build
node scripts/animation-workbench.ts export "D:/Download/Ranger-Idle.draft.json" .cache/t14-my-edit
python -I -B scripts/check-motion.py .cache/t14-my-edit
```

Ví dụ nháp thử cho Ranger Idle. Chỉ dùng thư mục mới. Tọa độ từ 0, khung từ 1. Màu số nguyên 0xRRGGBBAA ở dạng thập phân, 0 là tẩy. Vùng gồm trái, trên, phải, dưới tính cả hai đầu. Bỏ region khi chỉ cần đổi khớp.

```json
{"version":1,"id":"Ranger/Idle","hash":"8f68f6e94404b2ed8c4af27c6d3ea4d3273c82ce1578fcc63695f10960596e36:8afd458d53ee6dad91ec2cb2f32810dc504c0411d7b6e95e2677d39a6ae154a7","edits":[{"op":"joint","name":"handN","frame":1,"x":29,"y":38,"region":[26,36,30,40]},{"op":"paint","frame":1,"points":[[35,16]],"color":0},{"op":"time","frame":1,"ms":260}]}
```

Đây là phép thử sửa có chủ ý, không dùng làm mẫu mới. Đã kiểm trên Chrome, mở lại nháp, đối chiếu CLI và pixel-harmony. Đúng 19 pixel đổi ở khung đầu, 15 khung còn lại giữ nguyên. GIF 16 khung dài 2.630 ms và G0, N1–N4 đạt. Các cổng này không đảm bảo chỗ nối hay dáng đúng. Mọi bản sửa cần duyệt lại. Không ghi đè nguồn đã khóa.

## T15 · Kế hoạch đề xuất, chưa chạy

1. Xác nhận Editor và package đã resolve của sandbox Unity. Dùng nhánh thử hoặc thư mục riêng. Đối chiếu nguồn T13 và các hash, kiểm pixels per unit theo scene, Point, alpha, không mipmap, không nén mất dữ liệu. Giữ tâm và chân theo hệ tọa độ Studio. Kiểm Attack 96×64 với x48, khác ô thường x32. Không đổi mặc định production.
2. Tạo cảnh Play Mode điều khiển được Ranger và Knight. Thử chạy, đổi hướng, nhảy, hạ người, lướt, trượt, phản ứng, ngã và hành động Attack. Chạy bằng tay và phát lại cùng chuỗi input. Không chọn hộ bản Hurt.
3. So ghép trực tiếp và tư thế nối của Ranger, gồm cả bốn chuỗi T13. Thử nhả phím, ngắt động tác, nhảy sớm hoặc muộn, đổi hướng trên không và khi đáp. Kiểm Jump → UptoFall → Fall theo trạng thái. Xác nhận chỉ áp dy và quãng đường một lần.
4. Đo trượt chân qua cả pha trụ, lệch pivot, thời gian phản hồi, sai lệch lịch ở 30/60/120 FPS nếu đạt được, độ ổn định camera, lọt sàn, va chạm khi crouch/slide. Ghi FPS thực. So mốc Knight 2/3 px và Ranger 0/0 px trên hai cặp khung T13 ở 100 px/s. Không coi hai cặp đó đại diện toàn bộ chu kỳ.
5. Ghi hình camera thực ngày/đêm ở 320×208 nếu sandbox hỗ trợ, lưu kết quả PASS/FAIL/NOT_RUN, đường dẫn log và báo cáo có đánh dấu khung. Chủ dự án duyệt cảm giác điều khiển và hình trong game. Chưa tích hợp production.
