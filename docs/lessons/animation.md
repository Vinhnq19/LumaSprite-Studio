# Bài học animation

Ghi một dòng cho mỗi lỗi chủ dự án nêu sau khi chốt clip. Các mốc dưới đây dùng dáng đứng H = 47 px. Số đo giúp tìm lỗi. Chủ dự án quyết định mỹ thuật.

| Triệu chứng | Nguyên nhân | Số đo hoặc cổng | Sửa tại nguồn |
|---|---|---|---|
| Hurt cần thêm trọng lượng | Vai, đầu và tay đổi nhịp cùng lúc khi gập và hồi | Kiểm H3, H4 cùng hai mối nối Idle. H1/H2 đo biên hình và độ lệch đầu, vẫn trượt ở B được duyệt. | Cho vai lùi trước cằm, hạ hông sớm, tay theo sau khi thân nhấc. So các bản ở cùng thời lượng. |
| Mắt cá cố định nhưng viền giày nhảy | Nét cẳng chân chạm vào vùng giày | Vòng 1 của T11 lệch một pixel tại (40,48) ở khung 2 khi so cả dải y48–53 với Idle | Dời gối xa từ x40 về x39 tại nguồn và chiếu lại. Đo cả RGBA sau khi khử nhiễu. |
| Chân sau trông như đứng yên khi chạy | Mắt cá đi gần ngang, thiếu chuyển hướng ủng khi thu gót | Qua 4 khung thu chân, biên độ dọc của Ranger tăng từ 2 px lên 11 px ở Run R2 được duyệt | Tách dáng đạp, thu gót và đưa chân về trước. So hai bên lệch nửa chu kỳ rồi kiểm dải đế sau khi bù dịch chuyển nền. |
| Run lò cò | Hai pha bay đơn, nhún quá sâu | T09 chỉ bay 4 và 8, đầu đổi 9 px · R3 R4 R4b R6 | Hạ hông, cho hai chân rời đất cùng lúc ở 2–3 và 6–7, thấp nhất khi vừa đáp 4 và 8. |
| Đứng thẳng khép chân giữa bước | Chân gần và xa chồng khi đi qua nhau | Bề ngang chân nhỏ nhất 7 px · R5c R7 | Giữ gối gập suốt chu kỳ, bề ngang 30% dưới ≥ 0,38 H. |
| Jump thả một chân thẳng hoặc chân sau văng xa | Đặt đích bàn chân quá thấp hoặc quá xa hông | T09 khung 4 và 7 cao 1 H · J6 J7 J9 J10 | Sửa khớp Blender, gối ≤160°, mắt cá lệch ≤3 px, hình bay ≤0,94 H. |
| Fall trùng Jump | Dùng một dáng rồi chỉ thay khăn | J11 đo chênh góc gối trung bình, J12 đo lùi x mắt trừ x hông | Tách 3–2–3, xoay qua đỉnh, nâng tay khi rơi, tăng góc ≥20° và lùi ≥3 px. |
| Giật giữa hai đoạn hoặc khi lặp | Chỉ kiểm bên trong từng đoạn | J8 từng cặp, J8b hai mối lặp, 7–25% | So cả hai biên và mối nối, chỉnh khớp và độ trễ khăn. Không áp G8 cho khung bay. |
| Nhảy thiếu lực nén hoặc hụt đỉnh | Lẫn dịch chuyển thế giới với tư thế trong ô | J1 J2 J3 của bản 10 khung | Đo riêng nén, độ cao chân cộng dịch chuyển và tiếp đất. Giữ chân y=53 khi chạm. |
| Màu vụn, giáp đổi bậc | Quá nhiều bậc và chia nhỏ từng mảng | Run gốc N1 27,37–32,10%, N3 31,22–34,58%, N4 có #222344 | Ghim thang theo vật liệu, gộp cụm nhỏ cùng chất liệu, bỏ #222344, kiểm từng khung. |
| Viền dày trong thân và chân | Dùng màu viền cho cả đường nối cùng khối | N2 Run gốc 39,19–41,46%, G4 G6 kiểm biên và cụm tối | Chỉ tách khối che nhau bằng mực, dùng bậc tối của vật liệu ở đường nối cùng khối. |
| Phần bay đạt mà bản ghép vẫn trượt | Bỏ qua nén và đáp khi đo màu | N2 B vòng 3 ở khung 3 và 12 là 28,41% và 28,21% | Kiểm cả sheet 14 khung. Vòng bổ sung đổi 3 và 2 pixel nét trong, giữ alpha và khớp, còn 27,94% và 27,88%. |
| Ép pixel lẻ về 0 làm mất mắt hoặc ánh kim | Đồng nhất điểm nhấn và hạt rời | G2 G3 đo 8 hướng, G5 đo mảnh alpha, N1 đo cụm 4 hướng | Giữ điểm có chức năng, ghi tọa độ và lý do. Tách mắt và ánh mũ khỏi thao tác gộp, vẫn tính trong N1. |
| Idle cứng | Đầu, thân và phụ kiện cùng nhịp | T03 chủ dự án phản hồi, kiểm mốc chân và chênh lệch khung | Giữ chân, lệch pha tay, đầu và vải, xem cả vòng lặp ở 1×. |
| Cằm có vẻ rời thân dù alpha kín | Nét viền cắt ngang vùng cổ | A khung 4–5 có 4/6 pixel mực ở hàng y19 | Nối mảng dưới cằm với khăn rồi kiểm dải màu giữa cổ qua cả vòng. |
| Cánh tay như bị cắt, găng văng ra khi thở | Chỗ nối tay xa có lúc thắt còn 1 px, khuỷu và găng dịch ngang lệch pha | R4 đo sau khi bỏ viền và áo choàng, tay gần nối ít nhất 3 px, tay xa 2 px | Giữ khuỷu sát sườn, găng theo sau theo chiều dọc. Đo theo từng lớp, soi riêng vùng tay. |
| Idle thiếu tự nhiên dù đạt cổng | Nhịp lặp ngắn và nhiều bộ phận đổi cùng lúc | A2 và B2 lặp trong 600 ms, đổi tối đa 51,66% và 57,95% | Tách nhịp ngực, vai, tay và khăn. So bằng thời gian thực. |
| Chi tiết giáp chớp màu qua khung | Cụm nhỏ đổi bậc khi bộ phận khác che cạnh | Breath có 13 lượt A → B → A, N1 tối đa 7,21% | Gắn cụm màu theo khớp, đo lại cùng vùng sau căn chỉnh. B8 còn 0 lượt và 1,46%. |
| GIF đứng yên quá lâu | Khung nghỉ chiếm 44% vòng lặp | B8 giữ 1.100 ms trên 2.500 ms | Giữ tám tư thế đã duyệt. Rút khung đầu xuống 200 ms, giải mã kiểm từng pixel, lịch phát và biên 8 → 1. |
| Attack 1–5 trông như nhiều động tác rời | Góc chiếu đảo chiều giữa các khóa lấy đà | v3 đảo 2 lần, v6 còn 0 | Dựng trên một đường chuyển động, kiểm góc liên tục của khớp sau khi chiếu. |
| Vệt Attack nhảy vị trí | Vẽ hai cung độc lập cho khung 6–7 | v3 trùng 0 vị trí, v6 trùng 417/441 pixel khung 6 | Dùng chung đường dẫn, kéo dài phần đầu và giảm sáng phần sau. Kiểm cả cặp ngoài A2. |
| Màu và chi tiết Attack lệch Idle | Cùng bảng màu nhưng chia mảng thép, đai và khăn khác nhau | So B8 tại 1×, 848 vị trí đổi RGB qua 9 khung, 0 đổi alpha hoặc vệt | Giữ nguyên phép chiếu v6, sửa bậc vật liệu theo từng lớp và xuất mặt nạ chênh lệch để duyệt. |
| Attack cần chỉnh thêm chi tiết | Các mặt thép, găng và viền vai chưa phân rõ cùng hệ màu | Vòng finish-2 đổi 1.012 vị trí RGB, giữ alpha và vệt | Tách mặt sáng, tối theo trục cục bộ và giữ đường biên của từng lớp đã khóa. |
| Crouch khó tách các mảng khi hạ thấp | Găng, ngực và gối dồn về cùng vùng | C1 C2 giữ cao 32 px ở 2–4 và rộng 30 px | Đổi góc khuỷu, thu tay về trước ngực, giữ đai và mép vai rõ khi các lớp giao nhau. |
| Dash và Slide dừng đột ngột | Nhịp gốc kết thúc ngay khi thân dựng lên | BR1 BR2 đo nén và hồi ở ba khung nối | Hãm chân, dồn vai, cho khăn theo sau, tách lớp bụi và gió để đối chiếu thân. |
| Death lồi đầu gối ở 8–11 | Giữ gối xa cao cố định y=33, miếng giáp nhô khỏi chân | Bản duyệt hạ gối tới y=44, D4 đạt, D3 trượt | Duỗi chân dần và thu miếng giáp theo hướng chân. Ghi ngoại lệ riêng của clip, giữ D3 gốc. |
| Run và Jump giật, tay như sắp đứt khỏi thân (thợ rèn T17C bản 1) | Chỉ có 3–4 mảnh tay chân vẽ rời rồi đổi qua lại, mỗi mảnh mang viền đen riêng | Đếm số tư thế tay khác nhau trong clip. 10/22 khung hở viền, số pixel lẻ vẫn đạt nên không báo được lỗi này | Dựng tay chân theo khớp vai, khuỷu, hông, gối, nội suy qua từng khung. Không vẽ đường ngăn trong bán kính 4,5 px quanh vai |
| Viền thân vuông vức | Mảnh thân có cạnh đứng dài và đường đen dọc bên trong | Tìm cạnh đứng thẳng dài hơn 5 hàng ở biên thân | Vẽ mảnh thân không viền, để mã vẽ một viền quanh cả người sau cùng. Đường ngăn trong thân dùng tông tối của chính vật liệu |
| Đứng như ngồi xổm | Tổng chiều dài đùi và cẳng chân gấp đôi khoảng hông tới cổ chân | Bản lỗi dài 15 px trên khoảng cách 8 px | Lấy tổng dài hơn khoảng cách lúc đứng 10–25% |
| Mảng tạp dề thành cục nâu nhô sau lưng | Tạp dề vẽ vòng hết lưng, tĩnh thì tay che, chạy thì lộ | Xem thân không có tay | Tạp dề chỉ phủ mặt trước, sau lưng là áo và quần |

## Quyết định cần giữ

- Phiếu T10-Finish-2-owner.json ngày 14/12/2026 duyệt màu và chi tiết Attack, duyệt toàn bộ Crouch, Dash, Slide và Death trong `finish-2`. Riêng Hurt cần đổi dáng. Duyệt Death không thay đổi ngưỡng đo chiều cao cho các clip sau.

- T10-Attack-v6-owner.json duyệt động tác v6 ngày 14/12/2026. Phần sửa màu và năm clip tiếp theo chờ chủ dự án xem.

- Phiếu T10-Idle-8-owner.json ngày 14/12/2026 duyệt B8 và yêu cầu rút khoảng nghỉ. Lịch phát mới dài 1.600 ms. Giữ kết quả I1 và I4 cũ của bài sáu khung cho đối chiếu.

- Phiếu T10 ngày 14/12/2026 giữ Run bản đã duyệt và duyệt Jump B trước vòng bổ sung. Không tự thay Run bằng bản giảm nhiễu dù các cổng mới đạt. Vòng bổ sung tách riêng để chủ dự án duyệt.
- Ngày 14/12/2026 chủ dự án duyệt Jump B vòng 4 trong chat. Kiểm tra bản ghép và giữ đối chiếu alpha đã xác nhận sửa đúng 5 pixel nét trong ở hai khung trượt. Áp dụng cách kiểm phạm vi này cho các clip sau khi chỉ sửa màu.
- Dùng `sprite-animation/scripts/gate.py` trong thư mục skill của từng agent. Sau mỗi clip được duyệt, ghi nhận phiên bản cụ thể, cập nhật hai bản skill cùng lúc nếu bài học áp dụng lại được và ghi thay đổi vào LOG.
- Chủ dự án đã chọn `hurt-3/B` ngày 14/12/2026 qua chat. Giữ cả kết quả H1, H2 trượt. `hurt-refine/v2` trong nguồn T11 đang chờ chọn riêng.
- Mốc 1 T11 ngày 14/12/2026 đã duyệt `hurt-refine/v2` và Forest Ranger `standing-01` qua chat. Dùng v2 trong mẫu mới, giữ ngoại lệ H1, H2 cùng B gốc để so sánh. Chưa có quyết định về clip Ranger.
- Khớp chân chạm nhưng đế Run hụt 1 px → mẫu ủng kết thúc sớm → đo y57 thay vì y58 → đổi neo ủng rồi so hàng đế ở cặp 4→5 và 8→1 theo tốc độ dịch thế giới.
- Hai tư thế Idle trùng nhau dù màu đạt → chuyển 11 khớp bỏ qua chuyển động phụ → đo Δ RGBA ở cả mối nối → chỉnh riêng lông mũ, gấu áo và pha chớp mắt, giữ nguyên khung mẫu.
- Phiếu T11-Ranger-R2-owner.json chọn Run B (art R2). Ngày 15/12/2026 chủ dự án duyệt Idle R4 trong chat, 16 khung, 2.620 ms. Hurt được đánh giá ngang nhau, giữ cả hai bản.
- T13 được duyệt ngày 15/12/2026. Đầu gối Crouch vượt sàn → chuyển nguyên độ gập giữa hai tỉ lệ → đo hàng thấp nhất y59 thay vì y58 → sửa vị trí gối ở nguồn và chiếu lại. Cung sáng Attack bị vụn → quá nhiều dải mỏng ở đầu cung → N1 khung 6 là 18,38% → gom màu rồi kiểm cả sheet.
- Khi nối clip, đo bước dịch đầu và điểm đặt chân theo pivot rồi cho chủ dự án so với ghép trực tiếp. Idle → Attack tăng từ 1,41 lên 2,24 px với nhịp hạ người đã được duyệt. Không tối ưu riêng số đo hoặc lấy duyệt từng clip thay duyệt trong game.
- T36 ngày 22/12/2026: chủ dự án giữ nhịp T34 của courier và thợ mỏ, không chọn bản có tóc, khăn, balô, râu trễ 1–2 khung và idle 6 tư thế, dù số pixel nhấp nháy của bản đó thấp hơn ở phần lớn clip. Số đo này không thay được mắt chủ dự án. Không tự thêm nhịp trễ cho hai nhân vật này.
