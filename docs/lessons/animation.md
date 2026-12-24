# Bài học animation

Gộp ngày 24/12/2026 từ bảng lỗi cũ và bản nghiên cứu `animation-guide.md`. Đây là file duy nhất cần đọc trước khi làm clip.

- Nguồn, video tham khảo và điều khoản sử dụng: [animation-sources.md](animation-sources.md). Mã [N…], [R…] trỏ sang đó.
- Vũ khí, vệt chém, combo, sheet Unity cho nhân vật 8 hướng: [topdown.md](topdown.md).
- **[Đ]** là số đo được. **[S]** là suy luận, chưa thử. Số đo chỉ để tìm lỗi, chủ dự án quyết định mỹ thuật.

## 1. Mười điều phải nhớ

1. **Thử bản thô trước.** 3–5 dáng chính, chỉnh nhịp, đưa chủ dự án xem, rồi mới vẽ thêm.
2. **Khung phụ đặt sát dáng chính** (15–25% hoặc 75–85% quãng đường), không đặt ở giữa. Trừ đi, chạy và thở [N16, N17, N18, N20].
3. **Giữ dáng chính lâu, lướt đoạn chuyển.** Ít khung đúng chỗ hơn nhiều khung [N18, N1].
4. **Khung đầu đổi dáng rõ, khung cuối không trườn về thế đứng** [N6, N18].
5. **Thân đi trước, tay và vũ khí theo sau, tóc và vải cuối cùng.** Không cho mọi phần bắt đầu hoặc dừng cùng lúc [N19, N22, N23].
6. **Dừng gấp thì lố 1 px rồi lùi lại.** Không dùng cho nhát chém [N2, N18].
7. **Bóng đen ở cỡ thật phải đọc được.** Nhân vật nhỏ thì dáng mạnh hơn thật [N4, N28].
8. **Chân trụ đứng yên**, trượt không quá 1 px.
9. **Mặt giữ nguyên từng pixel.** Pixel chớp kéo mắt khỏi động tác [N19, N10].
10. **Kiểm cả mối nối**, không chỉ bên trong clip: đầu, cuối, vòng lặp, clip này sang clip kia.

## 2. Quy trình cho mỗi clip

- [ ] 1. Ghi bốn dòng: dáng chính, khung chạm, tổng thời lượng, lúc được cắt sang động tác khác.
- [ ] 2. Xem 1–2 video mẫu, chỉ ghi nhịp và thứ tự bộ phận. Không tải, không đồ lại.
- [ ] 3. Dựng dáng chính ở hướng E và S. Đòn đánh thì vẽ đường mũi kiếm trước. Xem bóng đen, S và N khó đọc nhất.
- [ ] 4. Chỉnh nhịp chỉ bằng cách giữ dáng lâu hay ngắn.
- [ ] 5. **Chủ dự án xem lần 1:** GIF cũ và mới cạnh nhau, tốc độ thật và chậm 3 lần. Chỉ hỏi dáng và nhịp.
- [ ] 6. Thêm khung phụ. Bỏ thử từng khung, không mất gì thì bỏ hẳn.
- [ ] 7. Làm đủ các hướng, kiểm hướng lật.
- [ ] 8. Thêm tóc, vải. Đổi thân sau bước này là phải làm lại chúng.
- [ ] 9. Đo: nhiễu, trượt chân, cổ tay, mũi kiếm, khung cuối so với thế đứng.
- [ ] 10. Thêm vệt, lửa, bụi. Thử trong game: đứng → clip → đứng, dừng khi trúng, cắt giữa chừng.
- [ ] 11. **Chủ dự án xem lần 2**, duyệt xong mới sang clip kế.

## 3. Cơ thể

Dựng từ hông ra: hông, chân, ngực, đầu, tay [N34].

| Phần | Luật |
|---|---|
| Hông | Dồn sang chân chịu lực. Thấp nhất ngay **sau** khi chân chạm đất |
| Ngực, vai | Đi: xoay ngược hông, ±1 px là đủ. Chạy: không bắt buộc ngược hẳn [N42] |
| Đầu | Đi và chạy: đi cùng thân, để trễ sẽ nhiễu. Trúng đòn, chạm đất, quỵ: trễ một khung |
| Tay | Khuỷu phải gập, cẳng tay trễ một khung. Tay không cầm kiếm kéo về hông hoặc ngực, tránh đường kiếm [S] |
| Chân | Gập gối để đỡ lực. Hai chân lệch nửa chu kỳ và luôn tách nhau được. Gót chạm trước, một khung sau mới phẳng [S] |

**Chạy:** nhún 2 px ở nhân vật 60 px, thấp nhất giữa lúc chống chân, cao nhất giữa lúc bay. Mỗi chân chạm đất khoảng 27–30% chu kỳ [Đ, N31].

**Hướng S và N:** chuyển động đi về phía người xem nên khó thấy. Hạ người và chúi nhiều hơn; ủng trước to và sáng hơn, ủng sau nhỏ và tối hơn; mặt xoay 1 px theo kiếm [N21, N29]. Hai cách sau chạm vào hình đã duyệt, phải hỏi trước.

## 4. Tóc và trang phục

- **Gốc đi cùng chỗ nó dính vào, ngọn tới sau.** Mỗi đoạn chạy theo đoạn ngay trên nó [N35, N37, N40].
- **Mảnh ngắn trễ một khung.** Mảnh dài: giữa trễ một, ngọn trễ hai khung ở clip 50 ms; khung từ 100 ms trở lên thì một là đủ [S].
- **Vẽ một đường cong cho một lọn trước**, đẹp rồi mới nhân ra cả mái. Các lọn ngắn trễ cùng nhau, lệch nhịp là đâm vào nhau.
- **Chạy:** đầu xuống thì tóc còn ở trên. Ở S và N, tóc lắc ngang một lần mỗi vòng, không phải mỗi bước [N36, N43].
- **Dừng gấp:** gốc dừng, một khung sau ngọn vượt lên xa nhất, rồi bật ngược, rồi lắng. Khung cuối nên cách chỗ nghỉ của `idle` không quá 1 px [S].
- **Vải:** trên dừng thì dưới mới bắt đầu. Kéo lên thì vải căng xuống, đừng cho phồng khi không có gió [N39].

| Loại | Cách chuyển động | Mép dưới, ở 60 px [S] |
|---|---|---|
| Da, vải dày (áo kiếm sĩ) | Đi thành mảng, vượt đà một lần | 1–2 px, không vẽ sóng |
| Khăn cổ, áo choàng | Cong chữ S, sóng chạy từ gốc ra mép | 2–4 px |
| Dải mỏng | Bay lâu, dễ nhiễu | 3–6 px, chỉ một dải |
| Kim loại, bao kiếm | Đi cùng người | 0 |

**Không tự áp cho mọi nhân vật.** Ở T36, chủ dự án không chọn bản có tóc, khăn, balô, râu trễ cho courier và thợ mỏ, dù bản đó ít pixel chớp hơn.

## 5. Đòn đánh

- **Hông và ngực tới trước kiếm một khung; chân trước cắm đúng khung chạm** [N8, N19, N22, N45].
- **Kiếm chém xuyên:** ở khung giữ, mũi còn nhích 1–2 px. Đòn bổ xuống đất thì dừng hẳn, chìm sâu nhất một khung **sau** khi chạm, rồi nảy 1 px [N7, N25, N26].
- **Khung giữ là chỗ để tóc và áo trôi tiếp** trong lúc thân đứng yên [S].
- **Đòn của người chơi:** ít lấy đà, chạm quanh 150–200 ms, đòn nặng tới 400 ms. Quái thì lấy đà dài để kịp né [N19].
- **Cả đòn đi trên một đường quay.** Đảo chiều giữa chừng làm thành nhiều động tác rời.
- **Dừng hình khi trúng làm trong game**, không vẽ vào sheet. Thử 2–3 khung ở 60 fps cho đòn nhẹ, 5–6 cho đòn nặng; lửa và bụi vẫn chạy [N13, N15, S].

## 6. Kiếm sĩ mồi lửa: từng clip

Trạng thái ngày 24/12/2026. Hồ sơ ở `D:\Emberwatch\art\ember-swordsman`.

| Clip | Nhịp (ms) | Điều cần giữ | Trạng thái |
|---|---|---|---|
| `walk` | (70, 60, 70) × 4 = 800 | Nhún 1 px, đầu không lắc ngang, phần rời trễ một khung | Duyệt ở v16 |
| `run` | 60 × 8 = 480 | Nhún 2 px, đầu đi cùng thân, tóc có quán tính | Duyệt ở v19 |
| `hurt` | 100, 50, 50, 100, 50 = 350 | Dáng mạnh nhất ở khung 0, khung cuối còn thấp | Duyệt ở v19 |
| `dash` | 50, 50, 100, 50, 100, 50, 50 = 450 | Đi ngay từ khung 0, cú hãm giữ 100 ms, bụi và vệt gió | Duyệt ở v19 |
| `attack1` | 50, 90, 40, **50**, 90, 90, 60, 50, 50 = 570 | Kiếm, vệt, nhịp của v14 | Kiếm duyệt ở v14; thân sớm và tóc trễ đang thử ở v20 |
| `attack2` | 50, 70, 40, **50**, 90, 80, 60, 50, 50 = 540 | Như trên; tháo thế vặn của đòn 1 | Như trên |
| `attack3` | 60, 120, 60, 80, 40, **50**, 140, 120, 90, 70, 60, 60 = 950 | Như trên; chân và kiếm cùng chạm | Như trên |
| `death` | 80, 90, 70, 100, 140, 160, 180, 200, 500 = 1520 | Quỳ một gối, chống kiếm | Duyệt ở v14, chưa làm lại |
| `idle` | 120 × 8, hai khung 110 = 940 | Chân không đổi pixel nào | Chưa rõ đã duyệt v16 chưa |

Số in đậm là khung chạm.

**Còn muốn thử** [S]:

- **`death`:** thêm một khung để kiếm cắm trước, gối chạm sau. Nhịp 100 × 5, 200, 100, 100, 200, 100 = 1200 ms. Sụp theo thứ tự hông, ngực, đầu; than tắt cuối cùng. Từ lúc cắm, mũi kiếm không đổi pixel nào.
- **`idle`:** thở chậm hơn, 240, 120, 120, 120, 240, 120, 120, 120 = 1200 ms, giữ ở hai đầu.
- **Phần rời của đòn đánh:** vạt áo `attack1` theo khung 0–8 là 0, trước 1, sau 2, sau 2, trước 1, 0, trước 1, trước 1, 0; tóc cùng nhịp, tối đa 3 px. `attack2` văng ngược chiều xoay hông rồi theo chiều chém. `attack3`: bật lên thì rủ xuống 2, rơi thì hất lên 1–2, khung 6 rủ xuống 1, khung 7 về chỗ nghỉ.
- **Đòn đánh ở 20 fps:** ở 16 fps, khung 40 và 90 ms cùng thành một ô 62,5 ms nên mất tương phản. Dùng bội số của 50 ms thì giữ được, nhưng `attack3` phải tách làm hai file. Chờ chủ dự án quyết.

Ràng buộc khi xuất: ô 160 px, rộng tối đa 2048 px, tức 12 ô mỗi hàng. `PLAN` trong `tools/unity_sheets.py` phải khớp số khung mới.

## 7. Lỗi đã gặp

Mốc đo của nhân vật nhìn ngang dùng dáng đứng H = 47 px. Mã trong ngoặc tròn như (J6) là cổng kiểm của `sprite-animation`, không phải mã nguồn.

### Dáng và chuyển động

| Triệu chứng | Nguyên nhân | Cách sửa và số đo |
|---|---|---|
| Chạy lò cò | Nhún quá sâu, chỉ một chân bay | Hạ hông, hai chân cùng rời đất, thấp nhất khi vừa đáp (R3, R4, R4b, R6) |
| Đứng thẳng khép chân giữa bước | Hai chân chồng nhau khi đi qua | Giữ gối gập, bề ngang phần chân ≥ 0,38 H (R5c, R7) |
| Chân sau như đứng yên | Mắt cá đi gần ngang | Tách dáng đạp, thu gót, đưa chân. Biên độ dọc từ 2 lên 11 px |
| Nhảy thả một chân thẳng, chân sau văng xa | Đích bàn chân quá thấp hoặc quá xa | Gối ≤ 160°, mắt cá lệch ≤ 3 px, hình bay ≤ 0,94 H (J6, J7, J9, J10) |
| Rơi giống nhảy | Dùng một dáng, chỉ thay khăn | Tay nâng khi rơi, góc khớp khác ≥ 20°, lùi ≥ 3 px (J11, J12) |
| Nhảy thiếu lực | Lẫn dịch chuyển thế giới với dáng trong ô | Đo riêng nén, độ cao và tiếp đất (J1–J3) |
| Trúng đòn thiếu trọng lượng | Vai, đầu, tay đổi cùng lúc | Vai lùi trước cằm, hạ hông sớm, tay theo sau |
| Đứng thở cứng | Mọi phần đổi cùng lúc, vòng 600 ms | Lệch pha ngực, vai, tay, vải; giữ chân |
| Đứng yên quá lâu | Khung nghỉ 1.100 ms, 44% vòng lặp | Rút còn 200 ms |
| Lướt, trượt dừng đột ngột | Clip hết ngay khi thân dựng lên | Thêm cú hãm, dồn vai, vải theo sau |
| Giật khi lặp hoặc nối clip | Chỉ kiểm bên trong từng đoạn | So hai biên và mối nối (J8, J8b), đo bước dịch đầu và chân |
| Đứng như ngồi xổm | Đùi cộng cẳng chân dài gấp đôi khoảng hông tới cổ chân | Chỉ dài hơn 10–25% |
| Đi quá nhanh, tay chân cứng | Khung ngắn, khuỷu không gập | Xem `topdown.md` |

### Hình và màu

| Triệu chứng | Nguyên nhân | Cách sửa và số đo |
|---|---|---|
| Tay như sắp đứt khỏi thân | Mảnh tay vẽ rời, mỗi mảnh có viền riêng | Dựng theo khớp vai, khuỷu; không vẽ đường ngăn trong 4,5 px quanh vai. Số pixel lẻ không báo được lỗi này |
| Tay xa thắt lại, găng văng khi thở | Khuỷu và găng dịch ngang lệch pha | Khuỷu sát sườn, găng theo chiều dọc. Đo từng lớp |
| Cằm rời thân | Viền cắt ngang cổ | Nối mảng dưới cằm với khăn |
| Viền dày hoặc vuông trong thân | Dùng màu viền cho đường nối cùng khối | Chỉ dùng mực ở chỗ khối che nhau, vẽ một viền quanh cả người sau cùng |
| Giày nhảy dù mắt cá đứng yên, hoặc đế hụt 1 px | Cẳng chân chạm vùng giày; ủng neo sai | Sửa gối hoặc neo ủng ở nguồn, đo hàng đế qua mọi cặp khung |
| Gối vượt sàn hoặc lồi khi gục | Chép nguyên độ gập sang tỉ lệ khác, giữ gối cố định | Hạ gối và duỗi chân dần, đo hàng thấp nhất |
| Dáng thấp khó đọc | Găng, ngực, gối dồn một chỗ | Thu tay về trước ngực, giữ rõ đai và mép vai |
| Mảng tạp dề nhô sau lưng | Vẽ vòng hết lưng, chạy mới lộ | Xem thân không có tay |
| Màu vụn, chi tiết giáp chớp | Quá nhiều bậc màu, cụm nhỏ đổi bậc khi bị che | Ghim thang màu theo vật liệu, gắn cụm màu theo khớp |
| Mất mắt hoặc ánh kim khi khử nhiễu | Gom cả điểm nhấn lẫn hạt rời | Tách điểm có chức năng ra, ghi tọa độ và lý do |
| Vệt chém nhảy chỗ hoặc vụn | Hai cung vẽ độc lập, nhiều dải mỏng | Dùng chung một đường dẫn, kéo đầu, làm mờ đuôi, gom màu |
| Màu đòn đánh lệch với thế đứng | Cùng bảng màu nhưng chia mảng khác | Giữ phép chiếu, sửa bậc màu theo từng lớp |
| Phần bay đạt mà cả clip trượt | Chỉ đo một đoạn | Kiểm cả sheet sau khi ghép |

## 8. Quyết định của chủ dự án

- **Nhân vật giáp (T10, 14/12/2026):** duyệt Attack v6 (động tác) và màu `finish-2`; Crouch, Dash, Slide, Death trong `finish-2`; Idle B8, vòng 1.600 ms; Jump B vòng 4; Run giữ bản đã duyệt, không tự thay bằng bản giảm nhiễu.
- **Hurt:** chọn `hurt-3/B`, sau đó duyệt `hurt-refine/v2` (T11), dùng v2 cho mẫu mới. Giữ ngoại lệ H1, H2 và B gốc để so.
- **Ngoại lệ không phải luật mới:** Death được duyệt dù trượt D3; ngưỡng cho clip sau không đổi.
- **Forest Ranger (T11):** duyệt `standing-01`, Run B (R2), Idle R4 (16 khung, 2.620 ms). Hurt ngang nhau, giữ cả hai.
- **T13** duyệt ngày 15/12/2026. **T36:** courier và thợ mỏ giữ nhịp T34, không tự thêm nhịp trễ.
- **Nối clip:** không tối ưu riêng số đo, không lấy duyệt từng clip thay duyệt trong game. Idle → Attack được duyệt dù bước dịch đầu tăng từ 1,41 lên 2,24 px.
- **Sau mỗi clip được duyệt:** ghi đúng phiên bản; bài học dùng lại được thì cập nhật cả hai bản skill và ghi LOG.

## 9. Câu hỏi còn mở

1. Đòn đánh có chuyển sang 20 fps và tách `attack3` làm hai file không?
2. `idle` v16 đã duyệt chưa, có muốn thở chậm hơn không?
3. Có tự quay được 5 giây quỳ chống gậy, góc ngang và chính diện, làm mẫu cho `death` không? Không tìm được video nào như vậy.
4. Hướng S và N: cho thử ủng to nhỏ, sáng tối và mặt xoay 1 px không?
5. Có hỏi Endless Reference về quyền dùng cho gói trả tiền không?
