# T15 · Đo tỷ lệ và chuyển động trong Unity

Trạng thái: xong. Owner duyệt plan, rồi duyệt tỷ lệ và cảm giác điều khiển ngày 16/12/2026.

Nguồn yêu cầu: [roadmap](../plans/T14.6-T18-game-asset-roadmap.md) phần T15 và [T14](T14-workbench.md) phần T15. Owner yêu cầu không dùng Gemini/Antigravity cho task này.

## Owner chốt ngày 16/12/2026

| Mục | Quyết định |
|---|---|
| Tỷ lệ nhân vật, cửa 64 px, tile 16 px | Đạt. Ghi chú: "Tỷ lệ nhân vật hơi lớn nhưng vẫn đạt" |
| Độ cao nhảy | Mức gốc trong clip, Ranger 15 px và Knight 13 px. Thay cho mức 40 px trong plan |
| Lấy đà trước khi nhảy | Có, 260 ms |
| Khung nối của Ranger | Bật |
| Cảm giác điều khiển chung | Đạt |
| Hướng sáng trên trái, viền tối 1 px | Đồng ý làm chuẩn |

Hệ quả cho T16B và T17, suy ra từ số đo: với mức nhảy này không nhân vật nào lên được bậc 16 px hay sàn cao 40 px của cảnh đo. Owner chốt cùng ngày: đổi độ cao bằng **bậc 8 px và dốc**, giữ nguyên độ cao nhảy. Bộ tile T16B cần nửa bậc và dốc. Cảnh đo T15 chưa có hai loại này, nên đi trên dốc và bước lên bậc 8 px còn NOT_RUN. Hurt vẫn giữ cả hai bản.

Trong bản chơi thử, mức đã chốt tương ứng với bật `G`, `L` và `K`. Bản này là công cụ đo nên giữ nguyên mặc định cũ.

## Xem và chơi thử

- Trang quy chuẩn: `out/review/t15/index.html`. Có phiếu duyệt, thước tỷ lệ, ảnh 1× ngày và đêm, chuỗi phát lại từng ảnh, bảng màu, độ tương phản, kết quả đo.
- Bản chơi: `.cache/t15/play/LumaMeasure.exe`. Phím ghi ngay trên màn hình và trong trang.
- Chạy lại toàn bộ rồi dựng trang (mở cửa sổ game khoảng 3 phút để đo FPS):

```powershell
integrations/unity/measure/run-measure.ps1
python -I -B integrations/unity/measure/report.py
```

Cả hai thư mục kết quả nằm ngoài Git vì chứa pixel Ranger. Mã nằm ở `integrations/unity/measure/`.

## Kết quả

Unity 6000.3.21f1, cùng danh sách package với `run-platformer.ps1`. Bộ render có sẵn, không gán URP. GTX 1650, màn hình 180 Hz.

| Phép đo | Kết quả | Số đo |
|---|---|---|
| Nhập ảnh | PASS | 46 ảnh khớp SHA-256, Point, không mipmap, RGBA32, PPU 32 |
| Pivot và sàn | PASS | 783/783. Mọi khung của 29 clip, hai hướng. Đế chạm sàn lệch 0 px khi mép sàn là pivot + 1 (Ranger 59, Knight 54). Ô 64, Attack 96 và mẫu 96×64 không bù tâm hai lần |
| Phát lại | PASS | Hai lượt 2.006 bước giống hệt nhau, cả hai nhân vật |
| 30/60/120/144 FPS mô phỏng | PASS | Cùng trạng thái ở cùng thời điểm |
| FPS thật 30 và 60 | PASS | Giữ đúng mức, trạng thái từng bước giống nhau |
| FPS thật 120 và VSync 180 Hz | FAIL | Giữ đúng mức và trạng thái giống nhau, nhưng lệch nhịp 10 ms vượt một khung hiển thị (8,3 và 5,6 ms). Nguyên nhân là bước mô phỏng 10 ms |
| Nhảy | PASS | Đỉnh 40 px và 15/13 px. Đúng thứ tự Rise → Apex → Fall → Land. `dy` không cộng vào vị trí |
| Nhịp, quãng đường, ngắt động tác, chuỗi T13 | PASS | Dash 132 px, Slide 106 px, áp một lần. Cả ghép trực tiếp và có khung nối |
| Va chạm | PASS | 20 chuỗi ngẫu nhiên × 6.000 bước mỗi nhân vật. Ra được khe 40 px từ cả hai phía |
| Tương tác, che khuất, camera | PASS | Mở ở 24 px, không mở ở 25 px. Camera luôn ở vị trí nguyên pixel |
| Tay cầm, tích hợp production | NOT_RUN | Ngoài phạm vi |

Số đo để Owner cân nhắc, không có ngưỡng đạt:

| Số đo | Ranger | Knight |
|---|---|---|
| Trượt chân giữa hai khung trụ, ba chu kỳ | 0 px | 2 và 3 px, đúng mốc T13 |
| Trôi trong lúc một khung đứng yên 80 ms | 7 px | 7 px |
| Chân vẽ cao hơn thân vật lý khi bay | 6 px | 6 px |
| Hình hạ xuống trong bước chạm đất | 5,4 px | 3,4 px |
| Nhấn nhảy tới lúc rời đất, không và có lấy đà | 0 / 260 ms | 0 / 260 ms |
| Tầm Attack từ tâm thân | 40 px | 48 px |

Pha trụ của Run chỉ gồm hai cặp khung 8→1 và 4→5, nên phép đo này phủ hết các pha trụ.

## Giới hạn

- Va chạm và trọng lực tự viết, không dùng Physics2D. Bản production cần chọn lại cách làm.
- Cửa, khe thấp, cọc tiền cảnh và nền ngày là hình TẠM. Nền ngày chỉ đổi màu từ nền đêm.
- Knight không có HurtAuto trong nguồn đã khóa, nên chỉ Ranger có hai bản Hurt. Không bản nào được chọn.
- Muốn hết FAIL ở 120 FPS trở lên thì giảm bước mô phỏng xuống 5 ms hoặc nội suy khi vẽ. Làm khi tích hợp, sau khi Owner duyệt cảm giác điều khiển.

## Phân công thực tế

Codex `gpt-6.2-sol` viết xuất dữ liệu, điều khiển, đo FPS và test. Claude review, chạy Unity, viết script chạy và trang quy chuẩn. Codex `gpt-6.3-astra` review phần của Claude. Không dùng Gemini.

## Hiện trạng đã đọc được

Số đo lấy từ `out/review/t14/sources.json` (nguồn đã khóa hash) và mã trong repo, chưa phải kết quả Unity.

| Mục | Số liệu | Ảnh hưởng |
|---|---|---|
| Chiều cao Idle | Ranger 52–55 px, Knight 46–47 px | Trên camera cao 208 px, Ranger chiếm khoảng 1/4 màn hình, hơn 3 tile 16 px |
| Hàng chân | Pixel thấp nhất nằm đúng hàng pivot (Ranger y58, Knight y53) | Mép dưới của đế là 59 và 54. Đặt pivot Unity ở 58/53 sẽ lún sàn 1 px |
| Độ cao nhảy ghi trong clip | Ranger 15 px, Knight 13 px | Thấp hơn một tile 16 px, không lên được bậc |
| Tầm Attack từ pivot | Ranger 39 px, Knight 47 px | Ô 96×64, pivot x48 |
| Quãng đường | Dash 132 px trong 1.000 ms, Slide 106 px trong 800 ms | Dùng nguyên bảng `travel`, bước 20 ms |
| Chiều cao khi hạ người | Crouch: Ranger 37–38, Knight 32. Slide thấp nhất: Ranger 30, Knight 26 | Slide đứng dậy ở nửa sau clip, có thể đụng trần thấp |
| PPU trong repo | 32 (courtyard, cảnh 320×208) và 16 (platformer) | Cần chọn một |
| Tài nguyên có sẵn | Tile 16 px, rương 32×32, ba lớp nền Gothic tông đêm | Không có cửa và không có nền ngày cho cảnh nhìn ngang |

## Mặc định đề xuất

1. **PPU 32**, khớp cảnh 320×208 hiện có. Camera orthographic 3,25. Đổi PPU không đổi hình trên màn hình, chỉ đổi đơn vị thế giới.
2. **Nhảy do vật lý quyết định**, đỉnh 40 px (2,5 tile). Clip đổi theo trạng thái Jump → UptoFall → Fall, không cộng thêm `dy`. Một phím chuyển sang mức gốc 15/13 px để so.
3. **Chạy 100 px/s** như mốc T13. Hurt và Death ngắt được mọi động tác. Dash, Slide, Attack chạy hết clip. Nhận nhảy sớm 100 ms và nhảy muộn 80 ms.
4. **Hình tạm có nhãn TẠM**: cửa lọt lòng 32×64 px, khe thấp 40 px, nền ngày. Không coi là asset mới.
5. **Hurt và HurtAuto** có phím riêng, ngang hàng, không có bản mặc định trong chuỗi phát lại (chạy cả hai).
6. **Bản chơi thử** là một file exe Windows trong `.cache/t15/`, phóng nguyên lần, điều khiển bằng bàn phím.
7. Mã C# và script nằm ở `integrations/unity/measure/`, được commit. Dự án Unity ở `.cache/t15/unity`. Ảnh, video, trang quy chuẩn có pixel Ranger nằm ở `out/review/t15/`, không commit vì chưa rõ giấy phép. Repo chỉ giữ số đo và kết luận.

## Các gói việc

| Gói | Nội dung | Viết | Review |
|---|---|---|---|
| A. Dữ liệu | Script kiểm hash nguồn T14, xuất sheet, pivot, nhịp, `travel`, tile, rương, nền vào dự án tạm | Codex sol | Claude |
| B. Điều khiển | Máy trạng thái, vật lý bước cố định, va chạm đứng/hạ người/trượt, camera 320×208, tầm mở rương và cửa, đổi nhân vật, ngày/đêm | Codex sol | Claude |
| C. Đo | Phát lại chuỗi input, test Play Mode, ghi ảnh và số đo từng khung | Codex sol | Claude |
| D. Trang quy chuẩn | Ảnh 1× ngày/đêm, thước, hướng sáng, viền, bảng màu theo vật liệu, độ tương phản, bảng kết quả | Claude | Codex astra, chỉ đọc |

Claude tự chạy Unity, test và build vì sandbox Codex chặn tiến trình con. Lỗi do ai viết thì người kia xác nhận bản sửa.

## Phép đo

Mỗi dòng ghi PASS, FAIL hoặc NOT_RUN kèm đường dẫn bằng chứng. FAIL được ghi lại, không chỉnh ngưỡng để thành PASS.

| Phép đo | Điều kiện đạt |
|---|---|
| Nhập ảnh | Pixel trong Unity khớp nguồn, Point, không mipmap, không nén, PPU 32 |
| Pivot | Đế chân chạm sàn lệch 0 px. Ô 64 (x32), Attack 96 (x48) và mẫu Ranger 96×64 cho cùng vị trí thân, lệch 0 px |
| Phát lại | Cùng chuỗi input chạy hai lần cho cùng vị trí, trạng thái và khung ở mọi bước |
| 30/60/120 FPS | Vị trí cuối giống nhau, lệch nhịp clip không quá một khung hiển thị. Ghi FPS thật trong bản exe. Mức nào máy không đạt thì NOT_RUN |
| Trượt chân | Đo cả pha trụ của Run, so với mốc T13 (Ranger 0/0, Knight 2/3 px). Chỉ báo số, Owner quyết mức chấp nhận |
| Phản hồi | Số bước từ lúc nhấn tới lúc đổi trạng thái và đổi khung |
| Chuyển động | Nhả phím, ngắt động tác, nhảy sớm/muộn, đổi hướng trên không và khi đáp, bốn chuỗi T13 ở cả hai kiểu ghép trực tiếp và có khung nối. `dy` và quãng đường chỉ áp một lần |
| Va chạm | Không lọt sàn, không xuyên tường khi lướt/trượt, không đứng dậy trong khe thấp |
| Tỷ lệ | Chiều cao cửa, bậc, tầm mở rương, tầm Attack tính bằng px |
| Che khuất | Thứ tự ba lớp nền, sàn, cửa, rương, nhân vật, tiền cảnh đúng trong ảnh chụp |
| Camera | Đúng 320×208, không rung nửa pixel khi chạy |

## Ngoài phạm vi

Không sửa frame, nguồn đã duyệt, `projects/` hay Production Defaults. Không chọn bản Hurt. Không mở pixel Warrior. Không push, không công bố Ranger. Không vẽ asset mới.

## Điểm dừng

Nộp trang quy chuẩn, kết quả đo, ảnh hoặc video Play Mode và exe chơi thử. Commit lên `main`, rồi dừng ở `waiting-owner` để Owner duyệt tỷ lệ và cảm giác điều khiển.
