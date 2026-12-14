# T10 · Balanced Knight · Nhịp chuyển động

## 14/12/2026 · Phiếu Finish-2 và vòng duyệt riêng Hurt

Chủ dự án đã duyệt chi tiết và màu Attack, duyệt Crouch, Dash, Slide và Death của `finish-2`. Death vẫn ghi D3 trượt về chiều cao. Giữ nguyên các bản duyệt. Chỉ Hurt được yêu cầu đổi dáng.

Mở `out/review/balanced-knight-03/hurt-3/index.html`. Chọn Xem ngay Hurt, sau đó thử nối Idle → Hurt → Idle. Có thể dừng bằng cách chọn khung, bật bản cũ và phóng đến 8×. Hai bản mới giữ 4 × 100 ms, không nháy sáng, hai chân khớp Idle ở cả sáu hàng y=48–53. Phiếu mới `T10-Hurt-3-owner.json` chỉ có Hurt, chưa điền lựa chọn.

| Bản | Diễn chuyển động | Kích thước và nhịp | Kết quả |
|---|---|---|---|
| A · a2 | Rụt vai, khuỷu đi trước, tay thu về sườn. | Rộng 29, cao 45 px. Đổi 76,65 / 84,56 / 74,75%. | 18/18 |
| B · b | Thử gập thân, khuỵu gối và cúi đầu sâu hơn. | Rộng 30–32, cao 36–45 px. Mắt dịch ngang 10 px. Đổi 98,84 / 88,03 / 94,77%. | 16/18, H1 và H2 trượt |

Ba lượt dựng trên bản sao cảnh Blender, khung 31–34. Lượt a1 trượt H1, khung 3 cao 46 px. Lượt a2 chỉnh mũ, đế giày và vị trí tay. Lượt b thử biên độ khác, đối chiếu cùng ngưỡng gốc. Nguồn `.cache/sprites/balanced-knight-03/hurt-3/`, xem từng thư mục a1, a2, b với poses.blend, measures.json, keys.py và paint.mjs. Script `check.py` kiểm 8 GIF, hai sheet, điểm đơn và SHA lịch sử. Chạy `python -X utf8 -I -B docs/tasks/T10/gate.py hurt <sheet.png> --palette out/review/balanced-knight-01/Sau-khi-cham/jump-68F97E.png --timing <durations.json>` cho từng bản.

SHA-256 của hai danh mục SHA256.txt

- Nguồn · 89 tệp · `5012C582D05D9A7F7A588D2980E408A6792167107171A917351F2C8B09ED7467`
- Duyệt · 26 tệp · `60798C80E1EF8A8585872BB2E06F1839FEC5C91825E4B8DA8304CDA1BBB6F335`

## 14/12/2026 · Vòng sửa theo T10-Finish-owner.json

Xem `out/review/balanced-knight-03/finish-2/index.html`. Bản cũ bên trái, bản sửa bên phải. Hurt ẩn bản cũ có chớp sáng, chỉ hiện khi chọn Bản trước. Bật tắt Gió và bụi cho Dash và Slide. Bên dưới có mô phỏng dịch chuyển ngang, 1 vạch ứng với 16 px. Mô phỏng chỉ dùng để xem, không thay đổi tâm trên sheet. GIF tổng hợp 96 khung trong 14,34 giây. Phiếu mới `T10-Finish-2-owner.json` để trống.

| Clip | Khung | Thay đổi | Kiểm tra |
|---|---:|---|---|
| Attack | 9 | Giữ nguyên tư thế v6, alpha, vệt và 840 ms. 1.012 vị trí đổi RGB so với finish. Mặt nạ trong Attack/edit-mask.png. | 18/18 |
| Hurt | 4 | Bỏ đổi màu toàn thân, đặt lại khuỷu, tay, hông và khăn. Đổi 93,67 / 78,76 / 82,05% giữa các khung. | 18/18 |
| Crouch | 6 | Thu tay trước ngực, phân lớp vai và mép đai. Rộng 30 px, giữ cao 32 px ở 2–4. | 16/16 |
| Dash | 7+3 | Hãm, nén và hồi về cao 40 → 43 → 45 px ở ba khung mới. | 19/19 |
| Slide | 5+3 | Chọn thêm ba khung như Dash. Hồi 37 → 42 → 45 px. | 19/19 |
| Death | 11 | Khung 1–7 giữ nguyên pixel. 8–11 hạ gối xa từ y=33 xuống y=39, 41, 43, 44, chỉnh ống chân và giảm nhấc đầu ở khung 9. | 16/17, D3 trượt |

Giữ nguyên D3. Chiều rộng 56 px đạt, chiều cao 24, 22, 18 và 17 px dưới khoảng 26–31 px. Chờ chủ dự án xem dáng nằm và quyết định có giữ yêu cầu chiều cao cũ. D4 đạt 35,10% và 22,81%. Chưa phê duyệt bất cứ clip mới nào.

Đối chiếu số đo Warrior do chủ dự án cung cấp ở T10, không mở ảnh. Dash giữ 40 × 40 px bốn khung đầu, đổi 29,40 / 26,70 / 19,95%. Slide giữ cao 26 px ba khung đầu, đổi 9,33 / 9,33%. Các mốc phanh là phần bổ sung mới. Tham khảo [Alan Becker về quán tính khi dừng](https://www.youtube.com/watch?v=uDqjIdI4bF4&t=597s) cho độ trễ tay và khăn, [Mislav về bụi](https://www.youtube.com/watch?v=itF0TCa_PpI&t=47s) cho hướng tản ngược và cụm bụi sát mặt đất. Dùng cụm thu dần để giữ alpha nhị phân.

Chạy lại `docs/tasks/T10/gate.py` như các vòng trước. Với Dash và Slide thêm `--brake` trên sheet nhân vật, `--timing` và `--palette` như cũ. Không truyền `--brake` cho bản gốc. Dùng `noise` trên `fx/sheet.png` để kiểm N1–N4 sau ghép. Wind và dust là lớp tách rời có chủ đích. Không áp tiêu chí thân liền khối cho bụi.

Nguồn ở `.cache/sprites/balanced-knight-03/finish-2/`. Hai lượt dựng, mở Blender 5.3 tại `r2/poses.blend` từ khung 31–34 Hurt, 35–45 Death, 46–51 Crouch, 52–61 Dash và 62–69 Slide. Attack dùng lại phép chiếu v6. Xem build.py, project.py, style.py, fx.mjs, sequence.mjs, verify.py, report.py và thư mục từng lượt. Chạy Python với `-X utf8 -I -B`. SHA-256 của hai tệp SHA256.txt

- Nguồn · 331 tệp · `BEEDDBECF8464CE9066E399E86AA0970F76E72947117469EC76B3F28634D3726`
- Bàn giao · 126 tệp · `AFD6A8BD06789BB7C9BE5A80BF8F0D720350E195D01576CFD6591F7B6D59D3BD`

## 14/12/2026 · Động tác Attack v6 đã duyệt, chờ xem màu và năm clip mới

Mở `out/review/balanced-knight-03/finish/index.html`. Ở Attack, so màu với v6 và Idle B8, bật đánh dấu pixel sửa. Chọn từng clip để xem riêng hoặc bật Nối với Idle. Chọn Tổng hợp rồi bấm Phát để xem 90 khung trong 13,74 giây. Hurt có hai nhịp sáng. Death giữ khung cuối. Gửi phản hồi trong chat hoặc tải phiếu `T10-Finish-owner.json`.

Theo T10-Attack-v6-owner.json, giữ nguyên động tác. Một vòng sửa các lớp thép, vàng và khăn theo vật liệu Idle. So với v6, 848 vị trí thay RGB, không đổi khớp, projection, alpha, vệt và lịch 840 ms. Xem `Attack/compare.gif`, `Attack/edit-mask.png` và `Attack/edits.json`. Chưa duyệt phần màu.

Nguồn cục bộ trong `.cache/sprites/balanced-knight-03/finish/`. Mở `r3/poses.blend` trong Blender 5.3. Xem các mốc 31–34 Hurt, 35–45 Death, 46–51 Crouch, 52–58 Dash và 59–63 Slide. Nguồn Attack giữ trong `../attack-continuous/v6/poses.blend`. Các tệp `materials.mjs`, `keys.py`, `project.py`, `compose.mjs` và `paint.mjs` ghi phép dựng. `sequence.mjs` ghép GIF, `verify.py` đối chiếu đầu ra, `report.py` tạo trang xem. Lưu riêng từng vòng. Không ghi đè bản đã khóa.

Mỗi thư mục clip trong báo cáo có GIF, PNG, sheet, lịch phát, `gate.json` và `singles.json`. Đạt 103 phép kiểm cho 42 khung. Xem giới hạn D2 khi duyệt. Với chân y=53 nhấc 4 px, khung 3 còn 50 hàng tính tới mép trên. Dùng 1,27 H làm trần. Chiều cao thực đạt 47 px, chưa thể hiện dáng cao gần 60 px. Khung 7–11 rộng 56 px và cao 30, 26, 26, 26, 26 px. Giữ lịch sử Run đã duyệt dù trượt các cổng màu mới.

Hai danh mục SHA-256 cục bộ nằm ở `finish/SHA256.txt` của từng cây.

- Nguồn, 384 tệp · `3A66C3DFD269D714628B756796E79D10408FDA6A29CBA2FCC47EF77433CAEB7E`
- Bàn giao, 79 tệp · `7ED0DF713B6D09FE069D0318625359667D61F36B008BAA2CDD8D731F461AD39A`

## 14/12/2026 · Attack v6 · Lịch sử trước khi duyệt

Theo phiếu T10-Attack-owner.json, v3 chưa nối được năm khung đầu thành một động tác và vệt chém ở khung 6–7 lệch vị trí. Mở `out/review/balanced-knight-03/attack-continuous/index.html`. Bên trái là v3, bên phải là v6. Xem riêng 1–5, rồi 5–8. Có thể bật mốc tay và lớp vệt. Phiếu mới là T10-Attack-v6-owner.json. Chưa duyệt Attack, chưa chuyển sang Hurt.

Áp dụng hai đoạn hướng dẫn của AdamCYounis về [đường cong chuyển động](https://www.youtube.com/watch?v=nJbzBSVy1u0&t=1155s) và [giữ vệt qua khung kế](https://www.youtube.com/watch?v=Gi8Vncrd_uY&t=2072s). Chỉ tham khảo cách tổ chức chuyển động. Không sao chép hình. Dùng `evaluateSideviewPose` để lấy 12 tư thế Sculta nhìn ngang. Lấy hướng từ bảy khóa đầu của nhát thứ nhất, tự chỉnh các khớp theo tỷ lệ Knight rồi chiếu lại bằng Blender. Giữ 9 khung trong 840 ms. Vệt ở khung 7 dùng lại đường dẫn khung 6, giảm độ sáng phía sau, kéo tiếp phần đầu.

| Đo trên lưới | v3 | v6 |
|---|---:|---:|
| Số lần đảo chiều xoay ở 1–5 | 2 | 0 |
| Cổ tay dịch 6 → 7 | 14,32 px | 3,16 px |
| Đầu mút dịch 6 → 7 | 26 px | 7 px |
| Vị trí vệt 6 còn ở vệt 7, gồm viền | 0/444 | 417/441 |

Kiểm lại bằng `python -I -B docs/tasks/T10/attack-motion.py .cache/sprites/balanced-knight-03/attack/v3 .cache/sprites/balanced-knight-03/attack-continuous/v6`. Phép đo không đánh giá mỹ thuật. Bước 5 → 6 vẫn nhanh, đầu mút đi khoảng 68 px, phần vệt mô tả đoạn đi qua. Ghi nhận khi xem ở 1×.

V4 trượt A3 và A5 do vệt phủ quá nhiều pixel và mức đổi 5 → 6 vượt 145%. V5 trượt N2 tại khung 7 (28,77%). V6 chỉnh cánh tay xa, khăn và độ dày vệt, đạt 18/18, N2 tối đa 27,88%. Giữ nguyên các ngưỡng và bản v3. Nguồn cục bộ trong `.cache/sprites/balanced-knight-03/attack-continuous/`, gồm sample.mjs, sculta.json, pose.py, project.py, rebuild.mjs, v6/poses.blend, verify.py và page.mjs. SHA-256 của hai danh sách SHA256.txt

- Nguồn · 118 tệp · `516398ED15BAC7DDB283013E4271C16CF04DF2F6C6749BEB39529DBB9726FD8C`
- Duyệt · 20 tệp · `90C0ABCB5FCFE635F2AF7355058C12600B43EC05A9E3B12F664A123789579FEA`

## 14/12/2026 · Chốt Idle và chờ duyệt riêng Attack

Mở `out/review/balanced-knight-03/attack/index.html`. Xem Attack ở 1× và phóng đến 8×. Chọn khung 6 hoặc 7 để soi vùng hiệu ứng. Xem thêm Idle → Attack → Idle trước khi ghi phiếu `T10-Attack-owner.json`. Chỉ sau khi duyệt Attack mới làm Hurt, Death, Crouch, Dash và Slide.

### Idle B8

Phiếu T10-Idle-8-owner.json duyệt tám hình và yêu cầu rút thời gian nghỉ. Bản chỉnh nhịp ở `out/review/balanced-knight-03/idle-final/index.html`. Đối chiếu trực tiếp bản gốc 2.500 ms với lịch mới 200, 160, 160, 170, 270, 200, 220, 220 ms. Tám PNG cùng sheet giữ nguyên SHA. GIF mới có SHA-256 `49e96deb15d4b52d31ba6973d69ba490d142985116e36f4ba214bed6432e4441`. Chạy lại bằng `node docs/tasks/T10/retime-b8.mjs idle-final-replay` với đích chưa tồn tại và thư mục duyệt idle-8 cục bộ. Kiểm riêng bằng `.cache/sprites/balanced-knight-03/idle-final/check.py` trên bản bàn giao. Giữ lịch sử I1 và I4 của bài 6 khung.

### Attack 03

Nguồn trong `.cache/sprites/balanced-knight-03/attack/`. Mỗi vòng dùng `pose.py`, `project.py` và `paint.mjs`. Bản cuối có `v3/poses.blend`, khung Blender 31–39. Camera trực giao 96 × 64, tâm x=48. Lịch phát lấy từ durations.json. Cả hai chân chạm y=53, chân trước bước ngang 3 px khi vào khung 6. Không lấy hình từ Warrior.

| Vòng | Kết quả | Điều chỉnh |
|---|---|---|
| 1 | 17/18, FAIL A1 | Hai khung lấy đà rộng 42 và 43 px. |
| 2 | 17/18, FAIL A5 | Thu còn 40 và 41 px. Chỉnh đường vệt phía trên mũ. Mức đổi 6 → 7 đạt 145,56%, vượt trần 145%. |
| 3 | 18/18 | Điều chỉnh tư thế khung 7, giữ điểm tựa chân. Mức đổi 6 → 7 còn 132,83%. |

Theo quy ước đo của lần này, các mốc kích thước xấp xỉ cho phép ±2 px, diện tích khoảng 1,8 lần cho phép ±10% tương đối. A2 dùng lớp vệt riêng, rộng 70 px ở cả hai khung, vươn 47 px, chỉ viền chạm cột 95. G8 và A5 kiểm tám cặp trong clip một nhát. GIF lặp trực tiếp để xem lại. Trang duyệt còn có bản ghép 25 khung dài 4.040 ms. Không tự chấm mỹ thuật.

Tại gốc dự án, dùng Python có Pillow và NumPy. Đặt `$out='out/review/balanced-knight-03/attack'`. Chạy `python -I -B docs/tasks/T10/gate.py attack "$out/sheet.png" --cell-w 96 --palette out/review/balanced-knight-01/Sau-khi-cham/jump-68F97E.png --idle-sheet "$out/../idle-final/sheet.png" --trail "$out/trail.png" --timing "$out/durations.json" --json "$out/gate.json"`. Nguồn có thêm verify.py để so pixel và thời lượng. SHA-256 của các danh sách SHA256.txt

- Attack nguồn · 104 tệp · `82F06D3426E0D635F0C3681B0C32503637C90712A301CD90EB1FFE407272B10A`
- Attack duyệt · 18 tệp · `7440629058F8FDD606A4A45990EF91ACA9C6DE0BC857691485F25FC95E9915D2`
- Idle nguồn · 15 tệp · `33890979EC6795B205CAD3A1FDE7B82449EECBD246B09F4DEA24D68CB870BE0E`
- Idle duyệt · 15 tệp · `52597FC428C4CBCA4B7061603E6BD565B6BF6D818765FEB32D6D932FD8F76EFE`

## 14/12/2026 · B8 · Sửa Thở có nghỉ theo phiếu, chờ duyệt

Chủ dự án chọn Breath để **sửa thêm** trong `T10-Idle-breath-owner.json`. Yêu cầu ổn định chi tiết, giảm nhiễu màu và rút còn 7–8 khung. Mở `out/review/balanced-knight-03/idle-8/index.html` để xem đồng bộ bản 13 khung với B8. Chế độ so sánh bước theo B8. Có thể mở riêng mỗi bản, soi 1–8× hoặc xem `compare.gif` (trái cũ, phải mới). Phiếu mới `T10-Idle-8-owner.json` đang trống.

Giữ chu kỳ 2,5 giây, chia 8 khung dài 1100, 160, 160, 170, 270, 200, 220 và 220 ms. Chỉnh khớp trên bản sao cảnh Breath, chiếu lại và dựng các mảng giáp theo tọa độ cục bộ. Chuyển ngực, vai, găng và khăn lệch pha. Khóa chân, hông và hàng 38–63. Hình mới rộng 28 px so với 27 px trước đó, cao 46–47 px, chân y=53, 14 màu trong bảng T08.

| Kiểm tra | Breath 13 | B8 |
|---|---:|---:|
| N1 cao nhất | 7,21% | 1,46% |
| Vị trí đổi trong vùng mũ / giáp vai / găng gần sau khi căn theo khớp | 8 / 5 / 4 | 0 / 0 / 0 |
| Lượt A → B → A tại cùng tọa độ có màu trong 3 khung liền, tính cả mối lặp | 13 | 0 |
| Mức đổi pixel lớn nhất | 24,39% | 18,61% |

Số lượt A → B → A phụ thuộc số khung, có thể bao gồm chuyển động có chủ ý. Vùng so theo khớp chỉ bao phủ những phần được chỉ định trong `stability.py`. Mắt, găng xa, đai và chân đều có 0 vị trí đổi ở cả hai bản. Mỗi khung B8 giữ một điểm sáng lẻ ở mắt. Đã gộp tổng cộng 110 cụm theo chất liệu.

Chạy `docs/tasks/T10/gate.py noise` với `sheet.png` cho G0 và N1–N4. Dùng `verify.py` kiểm các luật G1–G7 và gọi trực tiếp `idle_checks` của skill để đối chiếu I1–I4. Bản 8 khung nằm ngoài lịch 6 × 100 ms. Giữ hai kết quả FAIL của tiêu chí cũ, I1 nhún 1 px và I4 có 8 chuyển tiếp với mức đổi 0,54–18,61%. Chưa thay luật chung hoặc bắt đầu Attack.

Nguồn cục bộ `.cache/sprites/balanced-knight-03/idle-8/` gồm `B8/poses.blend` (khung 31–38), `keys.py`, `project.py`, `compose.mjs`, `paint.mjs`, `review.mjs` và các phép kiểm. Lịch GIF lấy từ `durations.json`. Giữ nguồn vòng trước vì có dùng lại bộ vẽ và mẫu trang. SHA-256 của các danh sách `SHA256.txt` đã kiểm

- Nguồn · 40 tệp · `E942ED0302E3518CD1A599DAB1475617EE440F494F521BE452DA490431CFC086`
- Duyệt · 16 tệp · `DB53CF72942C8B7B984FF4C0C34E569E3DBEDF05B804CD79CE16423247C55CDC`

## 14/12/2026 · Idle sửa theo phản hồi, chờ chủ dự án

Phiếu `T10-Idle-owner.json` ghi “Chưa chọn được bản phù hợp” và “Các chuyển động vẫn chưa được tự nhiên, cần sửa thêm”. Giữ nguyên A1/A2/B1/B2. Mở `out/review/balanced-knight-03/idle-breath/index.html` để xem 1×, phóng tới 8×, dừng, bước từng khung hoặc so từng cặp. Phiếu mới là `T10-Idle-breath-owner.json`.

Áp dụng [hướng dẫn Idle của AdamCYounis](https://www.youtube.com/watch?v=vs-ierVdE7I&t=390s) ở các đoạn chuyển cụm sáng ngực (6:30), trễ tay (10:12), chuyển động phụ (12:02), giữ chân (14:08) và [ngắt giữa các nhịp thở](https://www.youtube.com/watch?v=vs-ierVdE7I&t=919s). Khăn của Knight nhận chuyển động phụ. Tư thế và điểm ảnh được dựng từ nguồn Knight cục bộ.

| Bản | Nhịp và thay đổi | Kết quả |
|---|---|---|
| A3 từ A2 · 2D | 6 × 100 ms. Vai đi trước mũ, cổ tay và khăn theo sau. | Mức đổi lớn nhất giữa hai khung giảm từ 51,66% xuống 29,92%. Đạt 16/16 cổng Idle. |
| B3 từ B2 · 3D | 6 × 100 ms. Bắt đầu ở pha thở ra, vai hạ trễ. | Mức đổi lớn nhất giảm từ 57,95% xuống 37,58%. Đạt 16/16 cổng Idle. |
| Breath từ A1 · thử riêng | 13 khung trong 2,5 giây gồm 1,05 giây nghỉ đầu vòng. Mũ dịch 1 px. | Chỉ chạy G0 và N1–N4, đạt 5/5. Ngoài lịch T10. Nếu chọn cần xác nhận nhịp mới trước khi thay hợp đồng Idle. |

Ở cả ba bản, khóa hông, giữ x của đầu và giữ nguyên các hàng từ y=40 qua cả chu kỳ. Tách thay đổi ánh sáng giáp ngực khỏi dịch chuyển toàn thân. A3 và B3 cao 45–47 px, rộng 27 px, chân ở y=53. Số đo phục vụ đối chiếu. Chưa duyệt mỹ thuật, chưa làm Attack.

Nguồn cục bộ trong `.cache/sprites/balanced-knight-03/idle-breath/`. Dùng `keys.py` cho nhịp, `project.py` cho Blender và kiểm lại cảnh, `art.mjs` và `paint.mjs` cho lưới, `check.py` kiểm đầu ra, `report.mjs` tạo trang xem. Cảnh Blender lưu các tư thế tuần tự. Lịch phát lấy từ `durations.json`. Mỗi thư mục duyệt có `singles.json` giải thích điểm đơn. SHA-256 của hai danh sách `SHA256.txt` đã kiểm

- Nguồn · 105 tệp · `EF8356DE80F54C470C1E69EA75E0664CDFFB8D93FA8DA76ADC3EBB6739D45C25`
- Duyệt · 45 tệp · `A65596819680FF843FD69AE003506180D03FB034151E8B79CA85F6C1D150693D`

## 14/12/2026 · Jump B vòng 4 đã duyệt, chờ xét Idle

Chủ dự án xác nhận Jump trong chat. Giữ nguyên Run gốc và Jump B vòng 4. Không làm Attack trước khi duyệt Idle.

Mở `out/review/balanced-knight-03/idle/index.html`. Xem bốn clip cùng lúc hoặc từng cặp. Mỗi clip lặp 6 × 100 ms. Ô nhỏ hiển thị 1×. Bản gốc trong thử nghiệm là kết quả chuyển tư thế sang Knight trước tinh chỉnh. Chế độ soi vùng sửa chỉ đánh dấu trên khung lớn, không đổi GIF.

| Bản | Nguồn và cách xử lý | Kết quả kỹ thuật |
|---|---|---|
| A1 | [RGS_Dev](https://rgsdev.itch.io/animated-stick-figure-character-2d-free-cc0) CC0, Grease Pencil, 16 xương, Action idle 8 khung ở 12 fps. Lấy 1, 2, 4, 5, 6, 8. | 14/16, đầu nhún 1 px, đổi 6,25–33,01% |
| B1 | [KinemIQ v1.0](https://github.com/Kinemiq/free-game-animations/releases/tag/v1.0) CC0 từ Quaternius. Idle_relaxed ở 30 fps, 66 kênh nhập thành nút. Lấy 0, 6, 13, 19, 25, 31 ở nhịp thở đầu. | 14/16, đầu nhún 0 px, đổi 5,22–19,63% |
| A2 | Một lượt sửa riêng sau khi đã khóa A1 và B1. Đầu giữ cực trị, vai dẫn một khung. | 16/16, nhún 2 px, đổi 25,13–51,66% |
| B2 | Một lượt sửa riêng, tăng biên độ theo dữ liệu nguồn, vai trễ một khung. | 16/16, nhún 2 px, đổi 30,85–57,95% |

Các bản dùng chung góc chiếu, lưới T10, vật liệu, khăn và hai mốc cổ chân. A2 và B2 chỉnh cả 6 khung, gồm hông, đầu, vai, khuỷu, bàn tay và độ trễ khăn. Không sửa gối hoặc chân. Đọc A và B bằng Blender 5.3.0 với autoexec tắt. Driver expressionsOffset của nguồn 2D có cảnh báo khi mở bản cũ. Không dùng lớp nét mặt đó. Trích khớp trực tiếp từ cả hai nguồn. Không phải đánh dấu thủ công. Có thể tái tạo hai bản dữ liệu khớp từ thư viện. Chưa thử lại trên nhân vật khác.

### Áp lại mẫu

Chạy từ gốc repo với tệp đích mới. Đổi A thành B ở cả tên nguồn và đích nếu muốn dùng mẫu 3D. Mẫu lưu các vị trí khớp chia cho chiều cao nguồn tính từ cổ chân đến đầu. Khi áp, lấy chênh lệch so với vị trí trung bình của từng khớp trong sáu tư thế và nhân chiều cao mục tiêu. Tệp đích chỉ chứa khớp của bản trực tiếp, không có lớp chỉnh riêng cho Knight.

```powershell
$v='out/review/balanced-knight-03/idle'
python -I -B docs/tasks/T10/apply_idle.py "$v/motion-A.json" "$v/knight.json" .cache/sprites/balanced-knight-03/idle/reuse-A.json
python -I -B docs/tasks/T10/gate.py idle "$v/A2/sheet.png" --palette out/review/balanced-knight-01/Sau-khi-cham/jump-68F97E.png
```

Nguồn thử nghiệm cục bộ trong `.cache/sprites/balanced-knight-03/idle/`. Xem `extract.py`, `motion.py`, `render.ps1`, `project.py`, `paint.mjs`, `refine.py`, `verify.py`, `review.mjs`. Không chạy lại vào thư mục đã khóa. Mỗi bản có `poses.blend` với Idle ở 31–36, `lock.json`, thời gian, kiểm tra mở lại, lưới và nhật ký gộp. Tọa độ và lý do điểm lẻ ở `<bản>/singles.json` trong thư mục duyệt. Số khớp thay đổi ở A2 theo thứ tự là 6, 5, 6, 6, 6, 6 và B2 là 6, 5, 5, 6, 5, 3. Tính theo vị trí chiếu nguyên pixel, không tính khăn.

SHA-256 của manifest nguồn Idle là `81602A7B1F1474E08B25ECD8388A99E487A3830E112F58F870135B036E667205`. Manifest duyệt riêng là `E8C20BE2863F7E67091D5F5028F13CBECD55F89DE9CF778A10559067F1753A37`. Tài liệu bên dưới ghi lại các vòng trước.

## 14/12/2026 · Chờ duyệt Jump B vòng bổ sung

Phiếu `T10-owner.json` giữ Run đã duyệt và duyệt Jump B vòng 3. Chủ dự án cho đúng một vòng N2 ở khung 3 và 12. Vòng 4 chỉ đổi #13122b sang #353863 ở mặt trong chân gần, không đổi alpha, khớp hay lịch. Đạt 19/19. Cảnh cầu dùng Run gốc theo phiếu, không chuyển sang Run giảm nhiễu. Chưa được duyệt vòng 4, chưa làm Idle.

- Mở `out/review/balanced-knight-03/index.html`. Chọn khung 3 hoặc 12, bật đánh dấu nếu cần. Bản sửa và bằng chứng ở `n2/`, bản vòng 3 vẫn ở `denoise/`. Sheet mới có SHA-256 BE7EC42F191E222B3A0B83C86C8993E4D834CB869867E00F57EC1884E73657C1.
- Nguồn ở `.cache/sprites/balanced-knight-03/n2/`. Dùng lại phép chiếu của `../denoise/flight3/poses.blend`. Xem quy tắc lưới ở `paint.mjs`, trường soften trong `flight4/merges.json`, đối chiếu bằng `verify.py`. Bản trang trước lưu ở `previous/`.
- Gate chung ở `.agents/skills/sprite-animation/scripts/gate.py` và bản Claude đồng nhất. Lệnh T10 cũ vẫn chạy. Kiểm `staged` với sheet 14 khung, bảng T08 và `n2/joints.json`. Luôn kiểm `noise` trên từng phần và bản ghép. Các mục sau là lịch sử theo phiên bản.

Cần: T09 (đã bàn giao). Nguồn duy nhất vẫn là Blender của T09 (`.cache/sprites/balanced-knight-02/`, bản sao `poses.blend`).
Không mở, không xem, không dùng ảnh Warrior. Mọi con số về mẫu dưới đây là số đo đã rút ra, không có pixel.

## Nhận xét của chủ dự án (13/12/2026)

> "Frame nhảy xảy ra hiện tượng nhảy lò cò" — muốn động tác giống mẫu Warrior.

## Vì sao T09 trông như nhảy lò cò (số đo, H = chiều cao dáng đứng)

| Đặc điểm | Mẫu tham chiếu (H = 33) | T09 (H = 47) |
|---|---|---|
| Khung bay của Run | **4/8**, thành 2 cặp liền nhau (2–3 và 6–7), nhấc 2–3 px (0,06–0,09 H) | 2/8, khung đơn (4 và 8), nhấc 4 px |
| Đầu nhấp nhô | 4 px = **0,12 H** | 9 px = 0,19 H |
| Chiều cao từng khung | 0,79–0,88 H, chênh 3 px (**0,09 H**): luôn thấp người, gần như không đổi | 0,81–0,94 H, chênh 6 px: đứng thẳng ở 1 và 5 rồi ngồi sụp ở 2 và 6 |
| Hai chân (bề ngang 30 % dưới) | luôn ≥ **0,39 H**: không khung nào khép chân | 7 px (0,15 H) ở khung 1 và 5: khép chân, đứng thẳng |
| Đầu cao nhất / thấp nhất | cao nhất lúc bay (6), thấp nhất lúc vừa chạm đất (4, 8) | cao nhất lúc bay (4), thấp nhất ở 2 và 6 |
| Jump trên không | hai chân co, song song, cùng độ cao; không chân nào duỗi thẳng | khung 4 và 7 cao 1,0 H: một chân duỗi thẳng chĩa xuống, chân kia co gối = dáng lò cò |

Tóm lại: Run của T09 bơm lên xuống (đứng thẳng ↔ ngồi sụp) và chỉ có một khung bay ngắn, nên trông như bật nảy.
Mẫu giữ người thấp suốt chu kỳ, hai chân luôn tách, bay hai khung liền và nhấc rất ít.

## Việc cần làm (sửa khớp trong Blender, chiếu lại, không vẽ đè)

1. **Run, tư thế chạm đất (1, 4, 5, 8) và bay (2, 3, 6, 7).** Đổi nhịp: chạm đất ở 1 → đẩy ở 2 → bay 2–3 → chạm 4 → nhận lực 5 → bay 6–7 → chạm 8
   (giữ 8 × 80 ms). Hai khung bay liền nhau, cả hai chân cách đất 3–5 px.
2. **Run, hạ người cố định.** Hông thấp và gối luôn gập: mọi khung cao 0,78–0,90 H (37–42 px), chênh nhau ≤ 5 px.
   Bỏ dáng đứng thẳng khép chân ở 1 và 5. Khung giữa bước (passing) vẫn tách chân ≥ 18 px.
3. **Run, đầu nhấp nhô 4–6 px**, cao nhất ở một khung bay, thấp nhất ở khung vừa chạm đất. Giữ nghiêng người như T09 (R2 đang qua).
4. **Jump, khung trên không (4–7): co cả hai chân.** Hai gối cùng gập, hai bàn chân chênh nhau ≤ 3 px theo chiều dọc,
   không chân nào duỗi thẳng (góc gối > 160°). Chiều cao hình ≤ 0,94 H. Giữ đà nén ở 2–3, đỉnh ở 6 và tiếp đất ở 9–10 như T09.
   Trước khi chiếu, đo trong Blender: góc hai gối và độ cao hai mắt cá ở khung 14–17, ghi vào nhật ký.
5. Giữ mọi luật đồ họa của T09 (18 màu, viền 1 px, không hạt rời, lone px giữ lý do).

## Tự kiểm (bắt buộc, tối đa 3 vòng sửa mỗi clip)

```
python -I docs/tasks/T10/gate.py run  <run-sheet.png>  --palette <T08 jump-68F97E sheet> --json out/review/balanced-knight-03/run-gate.json
python -I docs/tasks/T10/gate.py jump <jump-sheet.png> --palette <T08 jump-68F97E sheet> --json out/review/balanced-knight-03/jump-gate.json
```

`T10/gate.py` = gate T09 + các luật mới; mọi số đo NaN là FAIL; vị trí mắt chỉ tính trong 30 % trên của hình.

| Mã | Luật mới | T09 | Mẫu tham chiếu |
|---|---|---|---|
| R3 | đầu nhấp nhô 0,08–0,13 H (4–6 px) | 9 ✗ | 4 ✓ |
| R4 | đúng 4/8 khung bay, thành 2 cặp liền | [4, 8] ✗ | [2, 3, 6, 7] ✓ |
| R4b | độ nhấc khi bay 0,06–0,10 H (3–5 px) | 4 ✓ | 2–3 ✓ |
| R6 | đầu cao nhất khi bay, thấp nhất khi chạm đất | ✓ | ✓ |
| R5c | mọi khung 0,78–0,90 H, chênh ≤ 0,10 H | 0,81–0,94, 6 px ✗ | 0,79–0,88, 3 px ✓ |
| R7 | bề ngang chân ≥ 0,38 H mọi khung (18 px) | min 7 ✗ | min 13 (0,39 H) ✓ |
| J7 | khung trên không cao ≤ 0,94 H | 1,0 / 0,89 / 0,85 / 1,0 ✗ | — |

Đã kiểm: mẫu tham chiếu qua mọi luật nhịp R3–R7 (chạy cục bộ trên máy cloud, ảnh không vào repo).

## Bàn giao

Xuất vào `.cache/sprites/balanced-knight-03/` và `out/review/balanced-knight-03/` (frames, sheet, GIF, GIF T09 | T10 cạnh nhau,
`run-jump-run.gif`). Ghi LOG theo AGENTS.md với kết quả gate thật và commit id thật. Đặt `waiting-owner`. Agent không tự chấm mỹ thuật.

## T10 · Điểm dừng sau Run theo yêu cầu mới của chủ dự án

Lấy hai tệp T10 từ 48dd069fa1ac206c6f345d5447dbd8a50b82dfb1. Chỉ thực hiện từng clip rồi đợi chủ dự án duyệt. Thứ tự Run → Jump → Idle → Attack. Để Hurt, Death, Crouch, Dash và Slide sau khi bốn clip đầu được duyệt. Mỗi clip tối đa ba vòng. G8 chỉ dùng cho Run và Attack. J8 kiểm riêng ba cặp 4→5, 5→6, 6→7 ở mức 7–25%. G0 bắt cả số đo không hữu hạn ngoài vùng J6. R4, R6 khóa đúng nhịp và R8 kiểm rộng 0,67–0,88 H.

### Run đã bàn giao cục bộ

- Mở `out/review/balanced-knight-03/index.html`. Xem Run T09 và T10 đồng bộ, chọn 1× để xem kích thước thật hoặc 2× đến 8× để soi. Chọn ô khung để dừng rồi dùng các nút ◀ ▶. Ảnh concept T08, mẫu đứng, khung đầu và sheet vòng đầu có trong mục ảnh đầu tiên. Cảnh trên cầu kết hợp Run T10 và Jump T09. Chỉ chấm Run T10.
- Nguồn ở `.cache/sprites/balanced-knight-03/run/`. `run.py` mở bản sao cảnh T09, giải hai đoạn chân theo mốc mắt cá rồi ghi lại key ở 1–8. `poses.blend` giữ nguyên tọa độ chiếu của Jump T09. `draw.mjs` dựng lại trên lưới gốc. Xem `v1/`, `v2/`, `verify.py`, `check-report.mjs` và SHA256.txt. Không commit pixel.
- SHA-256 cảnh T10 `373BFEBE44A1FDA86AA156E39655EB6F4F36A363AF72536B8F80343870A87A32`. Sheet Run `D94369EF5D0CB5D2744DBF61DA74DD7100F089D7DBBF0A809D80B05E50BAE044`.
- Chạy `python -I docs/tasks/T10/test_gate.py` với môi trường có Pillow và NumPy. Báo cáo kết quả thật ở LOG.

### Run đã duyệt · Jump chờ chủ dự án

Chủ dự án duyệt Run T10 trong chat ngày 13/12/2026, không cung cấp điểm số. Giữ bản duyệt trong `.cache/sprites/balanced-knight-03/run/`. Trang hiện hành ở `out/review/balanced-knight-03/index.html`. Vẫn có thể xem Run cũ qua trình chọn cặp. Bản trước khi thêm Jump được lưu trong `.cache/sprites/balanced-knight-03/jump/previous/`.

- A là `jump.gif`, 10 khung 900 ms theo T08. B là `jump-staged.gif`, 3 khung chuẩn bị của A + 8 khung trên không + 3 khung đáp của A, 1.360 ms. Các đoạn độc lập nằm trong `segments/Jump`, `segments/UptoFall` và `segments/Fall` với 100 ms/khung. Trên trang chọn nhịp thật hoặc đồng bộ pha. Đồng bộ chỉ đổi nhịp xem. GIF đối chiếu `jump-variants.gif` giữ khung cuối A chờ B. Cảnh cầu A và B lần lượt ở `run-jump-run.gif` và `run-jump-run-staged.gif`.
- Trong bản sao Blender ở `.cache/sprites/balanced-knight-03/jump/poses.blend`, giữ Run 1–8, không xuất 9–10. Dời mốc đầu Jump từ 9 ở T09 sang 11 ở T10 để 4–7 của A đúng với 14–17. Jump đi lên ở 21–23, UptoFall 24–25, Fall 26–28. Đo trên khớp 3D trước khi chiếu, kiểm lại sau khi mở cảnh. Cảnh SHA-256 `BA7A06C9717DCAE266E1A96FB5A60CA2AEF2A99855B2B9F3EA94D82C12542719`.
- Chạy gate với `jump jump-sheet.png` và `air jump-air-sheet.png`, cùng `--palette ../balanced-knight-01/Sau-khi-cham/jump-68F97E.png --joints jump-joints.json` từ thư mục duyệt. J9 và J10 cần tệp khớp. Tệp `jump-verification.json` ghi số khung GIF và toàn bộ điểm lẻ. A SHA-256 `7F5B848615316A51E4FA6301ADCAC56916B2228BADC985E3C99EB94BDF4264F8`, sheet 8 khung B `10F9C529DD9D237B98B966315B1BF4F2FF2EFFAE2D46EB1BF4C7A51D2D9E8A32`.
- Đợi duyệt Jump trước khi làm Idle. Không suy diễn quyết định từ số đo.

Thêm luật riêng vào gate khi bắt đầu mỗi clip mới. Idle 6 khung, Attack khoảng 9, Hurt 4, Death 11, Crouch 6, Dash 7 và Slide 5. Mặc định 100 ms mỗi khung, riêng nhát chém 60–80 ms. Khi tới Attack cần chốt vùng hiển thị vệt chém vì 1,45–1,52 H tương ứng khoảng 68–71 px, rộng hơn ô 64 px. Không tự cắt hình hay hạ ngưỡng.

### 13/12/2026 · Đã chọn cấu trúc B, đang đợi duyệt bản dựng lại

Run cũ vẫn là bản đã duyệt. Chọn cấu trúc B không đồng nghĩa duyệt tư thế mới. Mở `out/review/balanced-knight-03/index.html` để so từng cặp, phóng 1–8× và xem cảnh cầu. Ảnh cũ còn nguyên. Bản trang trước và bảng băm nằm trong `.cache/sprites/balanced-knight-03/denoise/previous/`.

Nguồn cục bộ trong `.cache/sprites/balanced-knight-03/denoise/`. Blender 5.3.0 mở bản sao `input.blend`, `source.py` ghi thang màu, `flight.py` đặt khớp. `run/poses.blend` giữ Run, `flight3/poses.blend` là cảnh B cuối, SHA-256 EA13D4C030E32893C38A764E9B9C395C44D0EB43CAF29D2893470852E4E26ABB. `paint.mjs` dùng lưới gốc và bảng màu xuất từ Blender. Mỗi thư mục có `merges.json`, đọc theo thứ tự mảng vì ba đoạn dùng chung chỉ số tư thế cơ sở khi vẽ. `export.mjs` ghép GIF, `page.mjs` dựng báo cáo, `verify.py` kiểm GIF và SHA cũ. Chạy Python với -I -B, Pillow và NumPy.

Trong thư mục duyệt con `denoise/`, kiểm `gate.py run run-sheet.png`, `gate.py air jump-air-sheet.png --joints joints.json` và `gate.py staged jump-after.png --joints joints.json`. Cả ba dùng thêm `--palette ../../balanced-knight-01/Sau-khi-cham/jump-68F97E.png`. N1 chia số pixel thuộc cụm 4 hướng 1–3 px trừ viền cho tổng pixel hiện, tối đa 18%. N2 màu viền tối đa 28%. N3 ba màu lớn nhất ít nhất 40% phần không viền. N4 cấm #222344. J11 lấy trung bình hai gối trong ba khung cuối trừ ba khung đầu của phần bay, tối thiểu 20°. J12 lấy trung bình x mắt trừ x hông khi đi lên trừ khi rơi, tối thiểu 3 px. Giữ G7 theo trung vị từng clip. Bản ghép áp G và N lên cả 14 khung, chỉ tính J7–J12 trên khung 4–11. Đã dừng ở vòng 3 với N2 vượt ngưỡng tại 3 và 12. Không sửa tiếp khi chưa có quyết định mới.

SHA-256 Run giảm nhiễu 84B5996264E79314854FBC3C78318A9669CA36A165978257515773B9EE9E0F91. Bản ghép 8262618E36DADE6B19DCAC7B6996832017FF36FD882DEABE2CA2506EAF08577A. Bảng băm nguồn 70176BE7CCC5CA36A6CC47D76BCDD910E9631F3D7B95D021B1FA704FBC1F985D. Bảng băm thư mục duyệt 3B4449AE35BB5336D72EF6068B36DD4817ECAC153FC7F63EE77E5843F8DBEFB4.

Sau khi duyệt Jump mới làm Idle 6 × 100 ms lặp, I1–I4 cho đầu 2–3 px, cao 0,94–1 H và rộng 0,55–0,61 H, chân cố định, đổi 18–62%. Sau duyệt Idle mới làm Attack, đã chốt 96 × 64, x tâm 48, chân y 53. A1–A5 theo yêu cầu mới nhất, 2+3+2+1+1 khung, chém 60–80 ms, cao tối đa 1,12–1,27 H, vệt liền 1,45–1,52 H, với 1–1,1 H, khoảng 1,8 lần số pixel Idle, đổi 68–145%. Giữ N1–N4 cho mọi clip. Mỗi bước dừng chờ chủ dự án.
