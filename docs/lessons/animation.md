# Bài học animation

Gộp ngày 24/12/2026 từ bảng lỗi cũ và bản nghiên cứu `animation-guide.md`. Đọc file này trước khi làm clip, cho mọi dự án. Sau đó mở thêm đúng một file theo góc nhìn.

- Nguồn, video tham khảo và điều khoản sử dụng: [animation-sources.md](animation-sources.md). Mã [N…], [R…] trỏ sang đó.
- Nhìn từ trên, 8 hướng (vũ khí, vệt chém, combo, sheet Unity): [topdown.md](topdown.md).
- Nhìn ngang (đi, chạy, nhảy, tường, quay đầu): [sideview.md](sideview.md).
- Concept lửa, gồm kiếm sĩ mồi lửa: [concept-fire.md](concept-fire.md).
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

## 2. Quy trình

### Cho cả nhân vật, dùng cho mọi dự án

| Bước | Làm gì | Xong khi |
|---|---|---|
| 1. Chốt đầu bài | Góc nhìn, số hướng, chiều cao, cỡ ô theo dáng dài nhất, tốc độ di chuyển, công cụ xuất, giới hạn sheet | Ghi thành một trang |
| 2. Danh sách clip | Mỗi clip một dòng: việc cần cho người chơi hiểu, tổng ms, ms tới lúc chạm, lặp hay không, cắt được từ khung nào, nối sang clip nào [N52, N55] | Chủ dự án duyệt danh sách |
| 3. Hình nộm | Dáng đứng, đi hoặc chạy trước, vì hai clip này định giọng cho cả bộ [N33, N58]. Rồi dáng chính thô của **mọi** clip, chưa tô chi tiết [N55] | Xem được cả bộ, dù còn xấu |
| 4. Đưa vào game | Cho hình nộm chạy, nhảy, đánh thật. Sửa nhịp, bỏ khung, đổi cả danh sách nếu cần [N56, N57] | Điều khiển thấy ăn tay |
| 5. Một clip mẫu | Làm trọn một clip tới bản cuối để biết mất bao lâu và lỗi gì | Chủ dự án duyệt |
| 6. Làm hàng loạt | Từng clip theo mục dưới. Vẽ chi tiết sau cùng | Mỗi clip được duyệt |
| 7. Hiệu ứng | Lửa, bụi, vệt thành file riêng nếu phải ở lại chỗ cũ khi người đi tiếp | Tắt đi vẫn đọc được động tác |
| 8. Ghép và bàn giao | Kiểm mọi cặp nối trong danh sách, xuất, cắt thử, ghi bài học | Chạy trong game thật |

- **Bước 3 và 4 rẻ nhất để sai.** Klei giao cho người thiết kế cả bộ chạy, nhảy, đánh ở bản thô rồi mới dọn nét [N55]. Croak đi từ hộp xám, bản rất thô, chơi thử, rồi mới dọn nét và tô [N57].
- **Hộp vuông không đủ để thử.** Epic thử bằng khối hộp và không ai đọc được trạng thái. Thay bằng hình người thô thì hiểu ngay [N56].
- **Đừng đánh bóng bản thử.** Đòn đánh cần nhiều dáng hơn mới thử được, dáng đứng thì một khung là đủ [N56].
- **Chia đòn thành ba đoạn có tên** (trước, đánh, sau) để game rẽ nhánh giữa chừng [N55].

### Cho mỗi clip

- [ ] 1. Ghi bốn dòng: dáng chính, khung chạm, tổng thời lượng, lúc được cắt sang động tác khác.
- [ ] 2. Xem 1–2 video mẫu, chỉ ghi nhịp và thứ tự bộ phận. Không tải, không đồ lại. Với động tác mới, **gửi chủ dự án xem video kèm mốc giây trước khi dựng**.
- [ ] 3. Dựng dáng chính ở hướng E và S. Đòn đánh thì vẽ đường mũi kiếm trước. Xem bóng đen, S và N khó đọc nhất.
- [ ] 4. Chỉnh nhịp chỉ bằng cách giữ dáng lâu hay ngắn. Đo dáng thô so với mẫu theo **phần trăm chiều cao**: hai chân dang, độ ngả, độ hạ người.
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
| Đầu | Đi và chạy: đi cùng thân, để trễ sẽ nhiễu. Trúng đòn, chạm đất, gục: trễ một khung |
| Tay | Khuỷu phải gập, cẳng tay trễ một khung. Tay không cầm kiếm kéo về hông hoặc ngực, tránh đường kiếm [S] |
| Chân | Gập gối để đỡ lực. Hai chân lệch nửa chu kỳ và luôn tách nhau được. Gót chạm trước, một khung sau mới phẳng [S] |

**Chạy:** nhún 2 px ở nhân vật 60 px, thấp nhất giữa lúc chống chân, cao nhất giữa lúc bay. Mỗi chân chạm đất khoảng 27–30% chu kỳ [Đ, N31].

**Hướng S và N:** chuyển động đi về phía người xem nên khó thấy. Hạ người và chúi nhiều hơn; ủng trước to và sáng hơn, ủng sau nhỏ và tối hơn; mặt xoay 1 px theo kiếm [N21, N29]. Cách ủng đã thử và được chọn ở kiếm sĩ mồi lửa. Cả hai cách sau chạm vào hình đã duyệt, phải hỏi trước.

## 4. Tóc và trang phục

- **Gốc đi cùng chỗ nó dính vào, ngọn tới sau.** Mỗi đoạn chạy theo đoạn ngay trên nó [N35, N37, N40].
- **Mảnh ngắn trễ một khung.** Mảnh dài: giữa trễ một, ngọn trễ hai khung ở clip 50 ms; khung từ 100 ms trở lên thì một là đủ [S].
- **Vẽ một đường cong cho một lọn trước**, đẹp rồi mới nhân ra cả mái. Các lọn ngắn trễ cùng nhau, lệch nhịp là đâm vào nhau.
- **Chạy:** đầu xuống thì tóc còn ở trên. Ở S và N, tóc lắc ngang một lần mỗi vòng, không phải mỗi bước [N36, N43].
- **Dừng gấp:** gốc dừng, một khung sau ngọn vượt lên xa nhất, rồi bật ngược, rồi lắng. Khung cuối nên cách chỗ nghỉ của `idle` không quá 1 px [S].
- **Vải:** trên dừng thì dưới mới bắt đầu. Kéo lên thì vải căng xuống, đừng cho phồng khi không có gió [N39].

| Loại | Cách chuyển động | Mép dưới, ở 60 px [S] |
|---|---|---|
| Da, vải dày | Đi thành mảng, vượt đà một lần | 1–2 px, không vẽ sóng |
| Khăn cổ, áo choàng | Cong chữ S, sóng chạy từ gốc ra mép | 2–4 px |
| Dải mỏng | Bay lâu, dễ nhiễu | 3–6 px, chỉ một dải |
| Kim loại, bao kiếm | Đi cùng người | 0 |

**Không tự áp cho mọi nhân vật.** Ở T36, chủ dự án không chọn bản có tóc, khăn, balô, râu trễ cho courier và thợ mỏ, dù bản đó ít pixel chớp hơn.

## 5. Đòn đánh

- **Hông và ngực tới trước kiếm một khung; chân trước cắm đúng khung chạm** [N8, N19, N22, N45].
- **Kiếm chém xuyên:** ở khung giữ, mũi còn nhích 1–2 px. Đòn bổ xuống đất thì dừng hẳn, chìm sâu nhất một khung **sau** khi chạm, rồi nảy 1 px [N7, N25, N26].
- **Khung giữ là chỗ để tóc và áo trôi tiếp** trong lúc thân đứng yên [S].
- **Đòn của người chơi:** ít lấy đà, chạm quanh 150–200 ms, đòn nặng tới 400 ms. Quái thì lấy đà dài để kịp né [N19].
- **Phần thu đòn chiếm nhiều thời gian nhất**, nên phải kể tiếp cú đánh chứ không chỉ quay về thế đứng. Smash để chạm ở khoảng 1/4 tới 1/3 tổng thời lượng [N54].
- **Cả đòn đi trên một đường quay.** Đảo chiều giữa chừng làm thành nhiều động tác rời.
- **Rướn:** ở khung chạm, hai chân dang khoảng 55% chiều cao, gót sau tới đầu ngả 25–35°. Bản dang 26% bị chê là chưa khác gì, 42% vẫn còn thiếu [Đ].
- **Lấy đà là vặn, không chỉ co.** Ngực và hông xoay ngược nhau một khung trước khi chém.
- **Vũ khí bắt đầu từ sau người** thì đường chém và vệt dài gần gấp đôi so với bắt đầu từ thế dựng đứng.
- **Đòn nhảy bổ:** lao tới chứ không bật lên. Thời gian bay phải tương xứng độ cao: bay 180 ms mà chân nhấc 16 px thì như bị giật; 300 ms với 8–9 px thì ổn ở nhân vật 57 px. Dáng trên không phải là dáng được giữ lâu nhất trong lúc bay.
- **Dừng hình khi trúng làm trong game**, không vẽ vào sheet. Thử 2–3 khung ở 60 fps cho đòn nhẹ, 5–6 cho đòn nặng; lửa và bụi vẫn chạy [N13, N15, S].

### Gục

- Mỗi khung chỉ một việc: trúng đòn, bám hoặc chống, lịm, đổ, chạm đất, nằm im, tắt. Hai việc trong một khung thì đọc thành một cú rơi.
- Lịm dần bằng 2–3 khung **dài** (170–200 ms) hạ dần; đổ thì **ngắn** (70 ms); chạm đất nảy 2 px rồi mới yên.
- Vũ khí đã cắm xuống đất thì không đổi pixel nào nữa, dù người đổ.
- Hỏi trước: quỳ, chống hay nằm hẳn. Ở kiếm sĩ mồi lửa, chủ dự án đổi từ quỳ chống kiếm sang nằm đất và bỏ nhịp gượng dậy.

## 6. Hiệu ứng: khói, nổ, bụi

Lửa, than, tia lửa: xem [concept-fire.md](concept-fire.md).

**Nghĩ từng hạt, không nghĩ cả đám.** Mỗi hạt sinh ra, đi, nhỏ dần, tắt. Vẽ xong một hạt mới vẽ hạt kế [N46, N47].

| Loại | Hình và chuyển động | Màu | Nhịp |
|---|---|---|---|
| Khói | Phình to, rồi bị **ăn từ dưới lên** và mỏng đi | Hai, ba bậc, sáng ở mặt gần nguồn sáng | Chậm |
| Nổ | Một khung tối, một khung trắng, tia nhọn, rồi tan | Tâm nóng nhất | Ít nhất 4 khung; phần sáng tắt nhanh, khói tắt chậm [N46] |
| Bụi chân | Quả tròn lớn dần, dời lên hoặc ra sau, rồi biến mất trong hai khung | Một đến hai bậc | Khoảng 5 khung × 75 ms [N49] |

- **Đừng xé vụn quá sớm.** Vỡ nhiều mảnh là thành nhiễu [N46].
- **Vòng lặp:** hạt chưa tắt ở khung cuối thì đi tiếp ở khung đầu. Các hạt bắt đầu ở khung khác nhau [N46, N47].
- **Che chỗ lặp:** cho hiệu ứng, thân, áo có chu kỳ khác nhau. Khi chung một sheet thì chu kỳ con phải chia hết số khung [N46, S].
- **Một vụ nổ to** là nhiều quả nhỏ giống nhau, mỗi quả trễ một khung và lệch chỗ [N49].

## 7. Chuyển tiếp và đổi hướng

**Quy tắc:** điều khiển đổi thì hình đổi ngay. Độ mượt nằm ở dáng nối, không ở việc bắt người chơi chờ [N51, N57].

- **Khung cầu.** Bye Sweet Carole đặt vài khung na ná nhau trong đi và chạy. Khi bấm nút, game nhảy tới khung cầu gần nhất rồi đổi clip [N51]. Khi lập danh sách, đánh dấu khung cầu của từng vòng lặp.
- **Mọi clip chuyển tiếp phải cắt được.** Cú dừng bắt chờ hết mới cho đi lại là lỗi hay gặp [N53].
- **Khung cho phép cắt phải trông như đã sẵn sàng**, nếu không người chơi thấy mình bấm hụt [N54].

| Nối | Cách làm [S], trừ chỗ có nguồn |
|---|---|
| Đứng → đi | Vào thẳng khung một chân đã nhấc. Đừng vào khung hai chân xa nhất, chân sẽ như trượt ra |
| Đi ↔ chạy | Giữ cùng pha chân: đang ở nửa vòng đi thì vào nửa vòng chạy. Không quay về khung 0 |
| Chạy → đứng | Đổi ở khung cầu. Muốn có đà thì thêm 1–2 khung hãm, cắt được |
| Đổi 45° | Đổi hàng ngay, **giữ nguyên số khung** của vòng đi hoặc chạy |
| Đổi 180° khi đứng | Qua một khung hướng ở giữa, khoảng 50 ms |
| Đổi 180° khi chạy | Hạ thấp, đặt chân hãm, rồi đổi. Nhân vật nhìn ngang: xem `sideview.md` |
| Đánh → đi | Cắt từ khung nối, bỏ đoạn tra kiếm |

- **Người thật quay đầu khi chạy** mất khoảng 1 giây, từ lúc hãm tới lúc chạy lại; thấp nhất gần giữa, khi thân đang xoay ngang [Đ, R11]. Game phải ép ngắn hơn nhiều. Giữ thứ tự: hãm, hạ người, xoay, đạp.
- **Nhả hai phím không cùng lúc** làm nhân vật đi chéo quay về hướng thẳng trong tích tắc. Đợi hướng ổn định vài khung hình rồi mới đổi hướng đứng [N53, S].
- **Unity:** tắt `Has Exit Time`, đặt `Transition Duration` bằng 0. Để mặc định thì nhân vật chờ hết vòng mới đổi [N59].

## 8. Lỗi đã gặp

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
| Sửa xong mà chủ dự án thấy chưa khác | Chỉnh vài pixel theo cảm tính, không mở video mẫu | Đo bản hiện tại và mẫu bằng cùng một thước, sửa vào chỗ lệch nhiều nhất |
| Cú nhảy như bị giật lên | Nhấc cao mà bay quá ngắn | Hạ độ cao, kéo dài thời gian bay, tăng quãng tiến |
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

## 9. Quyết định của chủ dự án

- **Nhân vật giáp (T10, 14/12/2026):** duyệt Attack v6 (động tác) và màu `finish-2`; Crouch, Dash, Slide, Death trong `finish-2`; Idle B8, vòng 1.600 ms; Jump B vòng 4; Run giữ bản đã duyệt, không tự thay bằng bản giảm nhiễu.
- **Hurt:** chọn `hurt-3/B`, sau đó duyệt `hurt-refine/v2` (T11), dùng v2 cho mẫu mới. Giữ ngoại lệ H1, H2 và B gốc để so.
- **Ngoại lệ không phải luật mới:** Death được duyệt dù trượt D3; ngưỡng cho clip sau không đổi.
- **Forest Ranger (T11):** duyệt `standing-01`, Run B (R2), Idle R4 (16 khung, 2.620 ms). Hurt ngang nhau, giữ cả hai.
- **T13** duyệt ngày 15/12/2026. **T36:** courier và thợ mỏ giữ nhịp T34, không tự thêm nhịp trễ.
- **Kiếm sĩ mồi lửa (24/12/2026):** chốt v27, từng clip xem [concept-fire.md](concept-fire.md).
- **Nối clip:** không tối ưu riêng số đo, không lấy duyệt từng clip thay duyệt trong game. Idle → Attack được duyệt dù bước dịch đầu tăng từ 1,41 lên 2,24 px.
- **Sau mỗi clip được duyệt:** ghi đúng phiên bản; bài học dùng lại được thì cập nhật cả hai bản skill và ghi LOG.

## 10. Câu hỏi còn mở và phần chưa nghiên cứu

1. Có hỏi Endless Reference về quyền dùng cho gói trả tiền không?

**Chưa nghiên cứu**, để khi làm gói cần tới:

- Vũ khí khác: giáo, cung, phép. Búa mới có một bộ nhịp ở [N7].
- Quái bốn chân: mới có điểm bắt đầu ở [N46]. Coi như hai người đi nối đuôi nhau, lệch nhịp một chút; đầu theo cặp chân trước, trễ hơn.
- Người to ngang và người mặc áo dài.
- Leo thang, bơi, bắn súng khi đang chạy, nhặt và mang đồ.
- Chuyển tiếp 8 hướng: không tìm được nguồn nào có số. Bảng ở mục 7 phải thử trong game.
