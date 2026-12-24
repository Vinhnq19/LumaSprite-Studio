# Hướng dẫn làm animation cho nhân vật top-down 60 px

Viết ngày 24/12/2026, bản 2, để làm lại các clip còn lại của kiếm sĩ mồi lửa (`D:\Emberwatch`) theo kiểu đi v16 đã duyệt.
Lỗi và quyết định cũ vẫn nằm ở [animation.md](animation.md) và [topdown.md](topdown.md).

Nhãn: **[N]** nguồn nói, số trỏ tới mục 8. **[Đ]** đo trên v16 hoặc trên video đã mở. **[S]** suy luận, chưa thử trên nhân vật.
Chủ dự án là người duy nhất chấm đẹp hay không. Số đo chỉ để tìm lỗi và chọn điểm bắt đầu.

## Tóm tắt một trang

**Nguyên tắc chung, đúng cho mọi nhân vật**

1. Dáng chính mạnh trước. Khung phụ đặt **sát dáng chính**, không đặt ở chính giữa hai dáng.
2. Giữ dáng chính lâu, đi qua đoạn chuyển nhanh. Thời lượng không đều nhau.
3. Phần nặng đi trước, phần nhẹ theo sau. Ở cỡ khung 50–70 ms, trễ đúng một khung là đủ.
4. Khung đầu sau khi bấm nút phải đổi dáng rõ. Khung cuối không trườn về thế đứng.
5. Cái gì dừng gấp thì lố 1 px rồi lùi lại.
6. Nhân vật nhỏ thì dáng phải mạnh hơn thật. Kiểm bằng bóng đen.
7. Thử bản thô trong game trước khi thêm chi tiết.

**Riêng kiếm sĩ**

8. Hông, ngực, đầu tới trước kiếm một khung. Kiếm vẫn thẳng cẳng tay (0°, đã chốt).
9. Kiếm chém xuyên qua: sau khung chạm, mũi còn nhích 1–2 px. Đòn bổ xuống đất thì dừng và nảy.
10. Ở hướng S và N, tay chân không vươn ra được, nên phải hạ người, đổi cỡ và độ sáng của ủng, xoay mặt 1 px.

**Việc nên làm, theo thứ tự**

| Clip | Thay đổi chính | Nhịp nay → mới |
|---|---|---|
| `run` | Đầu đi cùng thân, nhún 4 → 2 px, thêm `torso` và `calm` | 8 × 60 → giữ |
| `hurt` | Dáng mạnh nhất về khung 0, bỏ khung cuối gần thế đứng | 330 → 350 ms |
| `dash` | Gộp hai khung giống nhau, thêm cú hãm | 330 → 350 ms |
| `attack1`, `attack2` | Thân và chân tới sớm một khung | 570 → 600, 540 → 550 ms |
| `attack3` | Chìm sâu nhất sau khi chạm, rồi nảy | 950 → 900 ms |
| `death` | Kiếm cắm trước, gối chạm sau, đầu gục cuối | 1520 → 1200 ms |
| `idle` | Thở chậm hơn, giữ ở hai đầu | 940 → 1200 ms |

## 1. Nguyên tắc chung

Chỉ giữ luật có từ hai người độc lập trở lên cùng nói, hoặc đo được trên clip của mình. Nhiều bài của cùng một tác giả chỉ tính là một.

### Dáng và khung phụ

**1.1. Khung phụ ôm lấy dáng chính, không nằm ở giữa.** Đây là luật nhiều người nói nhất và cũng là chỗ bộ khớp dễ sai nhất.

- Dead Cells dựng nhân vật cao khoảng 50 px từ khớp 3D, rất giống cách của mình. Tác giả thêm khung phụ ngay trước hoặc sau dáng chính, không bao giờ ở giữa. [N16]
- Crawl: phần lớn khung phụ là bản chép của dáng trước hoặc dáng sau, chỉnh nhẹ để báo hướng sắp đi. Cú di chuyển lớn nằm giữa hai khung và do vệt chém lo. [N17]
- Skullgirls: khung phụ nghiêng về dáng chính, không có khung nào ở chính giữa. [N18, 4:00–4:31]
- Rosen (Overgrowth): nội suy đều giữa hai dáng trông hỏng, phải dùng đường cong. [N20, 7:32–8:15]
- Cách làm: với hai dáng A và B, khung phụ lấy khoảng 15–25% hoặc 75–85% quãng đường, tránh 40–60%. Con số là [S].
- Ngoại lệ: đi, chạy và thở là chuyển động đều, bàn chân trụ phải dịch đều.

**1.2. Ít khung nhưng đúng khung.** Slynyrd bỏ khung giống khung chạm mà không mất lực [N1]. Skullgirls bỏ một khung ở cú đấm 7 khung thì thấy bén hơn; cú ngã khuỵu gối 21 khung bị chính tác giả chê là thừa, bỏ 6 khung thì có lực hơn [N18, 15:50–17:02, 18:20]. Kinh nghiệm của mình cũng vậy: đi 16 khung bị chê nhiễu, 12 khung được duyệt.

**1.3. Nhân vật nhỏ thì phóng đại.** Trên màn hình, nhân vật càng nhỏ thì động tác thật càng trông yếu [N28]. Kéo dài tay hoặc vũ khí một chút ở tầm vươn tối đa [N2]. Ở 60 px, đổi 1 px gần như không ai thấy ở dáng chính, nên dáng chính cần lệch 3 px trở lên. [S]

**1.4. Bóng đen phải đọc được.** Phá đối xứng, vặn người cho tay chân tách khỏi thân [N4]. Skullgirls đặt bóng dáng ở nguyên lý đầu tiên [N18, 1:46]. AdamCYounis vẽ bản thử chỉ bằng bóng [N19, 12:16].

### Nhịp

**1.5. Giữ dáng chính, lướt đoạn chuyển.** Skullgirls lấy một đòn có mọi khung dài bằng nhau, chỉ kéo dài dáng chính và rút ngắn vệt, không vẽ thêm gì, và đòn bén hơn hẳn [N18, 11:37–12:24]. Slynyrd, Sakurai và AnimSchool nói cùng ý [N7, N5, N30].

**1.6. Khung chậm trước cú đánh làm cú đánh nhanh hơn.** Tốc độ chỉ có nghĩa khi người xem thấy đã tốn sức để có nó [N19, 24:41–25:39]. Vật nhẹ đổi hướng nhanh; vật nặng cần thời gian để tăng và giảm tốc.

**1.7. Khung đầu đổi dáng rõ, khung cuối dứt khoát.**

- Đầu clip: Sakurai cho đổi dáng mạnh ngay khi bấm nút [N6, N27]. HeartBeast cũng cho khung đầu của cú lăn khác hẳn thế đứng rồi giảm dần [N21, 11:34].
- Cuối clip: Skullgirls từng làm mềm đoạn về thế đứng rồi phải bỏ các khung đó, vì thế đứng vốn đã là một chuyển động. Chừa bước nhảy lớn ở sát thế đứng [N18, 13:13–13:50].
- Của mình [Đ], mức bóng khác thế đứng, trung bình 5 hướng: khung cuối `hurt` 13% trong 80 ms, `dash` 15% trong 90 ms. Tức khoảng một phần tư clip là đứng gần yên.

**1.8. Lố rồi lùi.** Vật dừng gấp thì vượt điểm dừng một khung rồi kéo lại. Bốn người nói cùng ý [N2; N18, 6:35; N28; N19, 20:48–21:02]. Hợp với hãm lướt, trúng đòn, chạm gối. Không hợp với kiếm chém xuyên, xem 2.3.

### Thân và phần rời

**1.9. Thân dẫn, chi theo.** Đầu và thân đi trước, tay gập kéo sau rồi mới bật ra [N22]. Vai và đầu dẫn, tay và vũ khí theo; hông trước, đầu tới sau cùng [N23, 6:22–7:18]. AdamCYounis cho đầu chúi tới khi tay còn đang kéo về để có cảm giác roi quất [N19, 28:28–28:46]. Lỗi người mới hay mắc là mọi phần bắt đầu và dừng cùng lúc [N22].

**1.10. Trễ đúng một khung.** Trong ví dụ nhân vật Axel, vai trễ thân 1–2 khung, tay trễ thêm một khung [N23, 5:37]. Nếu đó là 60 fps thì chỉ 17–50 ms, ngắn hơn hoặc bằng một khung của mình. Trễ hai khung chỉ dùng cho idle. [S]

**1.11. Phần rời làm sau cùng, và đi theo gốc của nó.** Làm chuyển động phụ trước khi chốt chuyển động chính thì phải làm lại [N17]. Vạt áo: theo dõi mép dưới, phần đó khởi động chậm nhất và dừng muộn nhất [N19, 41:06–41:36]. Tóc và nếp vải chỉ cần nhất quán với chính nó [N19, 44:20; N32, 8:49].

**1.12. Giữ nguyên các pixel của mặt.** Đầu là chỗ người chơi nhận ra nhân vật, đổi vài pixel là thành người khác [N19, 43:04]. Khớp với T41.

### Sạch hình

**1.13. Nhiễu là pixel kéo mắt khỏi động tác.** Gộp cụm, bớt màu, xem ở tốc độ thật [N10, N1]. Dead Cells thừa nhận chưa có cách sửa pixel nhấp nháy do dựng tự động [N16], nên phép `calm` và phép đo của mình là cần thiết.
**1.14. Chuyển động nhỏ hơn 1 px chỉ dùng cho mảng lớn, chậm.** Kéo dài mảng hoặc dời dần mép. Đổi màu trung gian làm mất tương phản [N3].
**1.15. Chân trụ đứng yên.** Khóa điểm chạm đất, chỉ gập chân quanh nó [N19, 33:42–34:07].

### Chỗ các nguồn không thống nhất

| Câu hỏi | Bên này | Bên kia | Mình chọn |
|---|---|---|---|
| Vẽ phần nào trước? | Phần động nhất: nắm tay, mũi kiếm [N19, 15:28; N24, 4:14] | Thân và hông trước [N22, N23] | Đòn đánh: vẽ đường mũi kiếm trước, rồi đặt thân dẫn trước nó. Clip khác: hông trước |
| Lấy đà dài hay ngắn? | Dài hơn thì nặng hơn [N8, N22] | Dài thì trễ nút [N2, N27] | Đổi dáng ngay ở khung 0. Chạm trước 200 ms với đòn nhẹ, 400 ms với đòn nặng |
| Có vẽ khung chạm không? | Với kiếm thì bỏ, chỉ cần giơ lên, hạ xuống và vệt [N19, 37:22–38:00] | Phải có dáng rõ để dừng hình [N6] | Giữ. Combo đã duyệt có khung chạm, và game cần nó để dừng hình |
| Chạy nhún nhiều hay ít? | Nhiều hơn đi [N33] | Càng nhanh càng phẳng [N20, 6:19–6:45] | Đo người thật: 4–6% chiều cao. Đặt chênh 2 px, thử 3 px |
| Khung xấu có sao không? | Không sao, mắt không kịp thấy [N18, 8:58; N28] | Tránh, vì game có lúc dừng [N24, 26:58] | Tránh. Sheet của mình được bày ra để xem từng khung |
| Trúng đòn: nhảy thẳng vào dáng đau? | Nhiều game nhảy thẳng [N26, 3:18] | Smash chuyển trong khoảng 4 khung, vẫn trong lúc dừng hình [N26, 3:24–3:41] | Khung 0 là dáng đau. 4 khung ở 60 fps chỉ bằng một khung của mình |

## 2. Riêng cho kiếm sĩ

### 2.1. Thân tới trước kiếm một khung

Bốn nguồn độc lập nói thân dẫn vũ khí [N8, N19, N22, N23]. Hiện `attack1` để `shift` nhảy 1 → 4 và `lean` 1 → 6 đúng ở khung chạm, cùng lúc với kiếm [Đ].
Ghép với luật 1.1: ở khung ngay trước khi chạm, **thân nằm sát dáng chạm, kiếm còn nằm sát dáng lấy đà**. Không để cả hai ở giữa.

### 2.2. Góc quay của kiếm

Tính từ hướng cẳng tay trong profile [Đ]:

| Đòn | Lấy đà → trên đầu | → chạm | Giữ | → theo đà |
|---|---:|---:|---:|---:|
| `attack1` | 76° | 94° | 0° | 19° |
| `attack2` | 62° | 94° | 0° | 17° |

Quãng lớn nhất nằm ngay trước khi chạm, đúng hướng. HeartBeast dùng 90°, 60°, 30° cho nhát chém top-down, giảm dần [N21, 5:52–6:56]. Nhát chém thật cũng có đoạn tăng tốc, đoạn đều dưới 50 ms rồi đoạn hãm [N12].

### 2.3. Kiếm chém xuyên, búa dừng lại

Vũ khí sắc đi tiếp qua mục tiêu, vũ khí nặng dừng tại chỗ [N25, 6:43–7:56]. Vì vậy:

- `attack1`, `attack2`: khung giữ hiện đứng yên 0°. Cho mũi kiếm nhích thêm 1–2 px ở khung 4. Smash làm đúng thế trong lúc dừng hình để kiếm trông như đang cắt [N26, 3:45–4:26]; Slynyrd cho đi thêm 1 px [N7]. Thân và tay giữ nguyên như bản đã duyệt.
- `attack3`: bổ xuống đất nên dừng hẳn, rồi nảy 1 px [N7].
- Không dùng kiểu lố rồi lùi cho nhát chém. Skullgirls nói rõ kiểu đó không hợp cú vung, vệt chém lo phần này [N18, 6:35–6:50].

### 2.4. Hướng S và N

Khó nhất vì chuyển động đi về phía người xem. Ba nguồn làm nhân vật top-down cùng gặp chuyện này [N7, N21, N29].

- **Chân:** ủng đưa ra trước vẽ to hơn 1 px và sáng hơn một bậc; ủng ra sau nhỏ và tối hơn, hoặc khuất hẳn [N21, 2:54–3:49]. Bộ khớp có sẵn bảng màu `far`, có thể dùng cho ủng phía sau. [S]
- **Người:** chém xuống ở hướng S phải chúi người nhiều hơn thì tầm kiếm mới ngang các hướng khác [N21, 8:02–8:25].
- **Mặt:** đầu quay theo kiếm. HeartBeast đổi khoảng cách từ mắt tới mép mặt 1, 2, 3 px qua ba khung [N21, 5:36–6:31]; Penusbmic cho đầu lao theo hướng chém rồi trả về chậm [N29, 1:33–2:13]. Mình thử 1 px, chỉ ở khung lấy đà và khung chạm, để không phạm luật 1.12. [S]
- **Vùng trúng đòn:** giữ tầm chém gần bằng nhau ở mọi hướng, chấp nhận chỉnh hình [N7; N21, 8:57–9:22].

### 2.5. Combo

- Đòn 1 để người ở thế vặn, đòn 2 tháo thế vặn đó ra cùng lúc với bước chân. Kiểu này nhanh nhưng không mạnh, đúng vai đòn giữa [N8].
- Điểm nối combo đặt ngay sau khung chạm, điểm cho chạy hoặc lướt đặt muộn hơn, trong đoạn thu [N19, 4:23–5:00]. Game một người chơi thì đòn của người chơi ít lấy đà, giữ lâu, thu ngắn [N19, 5:50–6:04].
- Để đoạn thu kiếm chạy hết khi không bấm gì, và cho cắt ngang khi có bấm; đừng cắt ngắn trong hình [N22]. Bộ sheet `_end` đã đúng cách này.

### 2.6. Bao kiếm và cú chống kiếm

- Bao kiếm là vật cứng, đeo chặt, nên đi cùng lưng, không lắc riêng. Chỉ vật treo lỏng mới trễ [N23, 3:44–4:27].
- Kiếm cắm đất trở thành điểm tựa cố định: từ lúc cắm, mũi kiếm không đổi pixel nào, mọi phần khác chuyển động quanh nó. [S]
- Chưa nguồn nào nói về động tác quỳ chống kiếm.

### 2.7. Nhiễu của từng clip

`tools/noise.py`, trung bình 8 hướng, pixel đổi rồi trở lại sau một khung [Đ]:

| Clip v16 | px chớp mỗi giây | Chỗ nhiều nhất |
|---|---:|---|
| idle | 106 | tóc 54, hông 41 |
| death | 582 | mặt 194 |
| walk (đã duyệt) | 615 | chân 245, hông 197 |
| dash | 2272 | hông 673 |
| attack3 | 2791 | mặt 826 |
| hurt | 2905 | mặt 947 |
| attack1 | 3313 | tóc 977, mặt 950 |
| run | 3619 | ngực 1149, **mặt 996** |
| attack2 | 3629 | mặt 1072 |

`run` gần gấp 6 lần `walk`. Có vẻ do đầu và thân nhún theo hai đường khác nhau: `bob` 0, 2, 0, −2 còn `head` 0, 2, 1, −1. [S]
Chỉ so một clip với chính nó: clip không lặp bị tính cả mối nối, đòn đánh tính cả vệt lửa. Ở T36 chủ dự án từng chọn bản chớp nhiều hơn, nên số này không thay được mắt.

## 3. Video chủ dự án gửi

AdamCYounis, [Pixel Art Class - Attack Animations](https://www.youtube.com/watch?v=nJbzBSVy1u0), 51 phút [N19]. Đã đọc hết lời thoại tự động và xem hình ở 25 mốc trải đều video. Ví dụ là cú đấm nhìn ngang, cho game hành động.

| Mốc | Dạy gì | Dùng cho mình |
|---|---|---|
| 1:17–3:22 | Ba pha: lấy đà, chạm, thu. Lấy đà và thu mới tạo sức nặng | Có. Bảng clip chia theo ba pha |
| 3:36–5:17 | Điểm nối combo ngay sau chạm, điểm cho di chuyển ở đoạn thu | Có. Thêm `cancel` cạnh `link` |
| 5:26–7:00 | Người chơi: ít lấy đà. Quái: lấy đà dài để kịp né | Có. Để dành cho gói quái sau này |
| 7:38–9:55 | Vùng trúng đòn, tầm với, dịch chuyển của nhân vật | Một phần. `travel` đã có |
| 10:43–14:33 | **Đưa 2–3 bóng đen vào game trước**, chỉnh nhịp xong mới vẽ khung giữa | **Có, điều đổi quy trình nhiều nhất** |
| 14:44–18:55 | Chỉ vẽ nắm tay qua mọi khung, bỏ bớt khung tới khi đúng nhịp | Có. Mình vẽ đường mũi kiếm |
| 19:15–25:39 | Đường cong tốc độ. Hai khung càng ít đè lên nhau thì càng nhanh. Hông tăng giảm tốc chậm hơn tay | Có. Đo bằng mức đổi bóng giữa hai khung |
| 26:40–26:57 | Thêm khung rất ngắn ngay trước cú đánh | Không cho người chơi. Hợp với quái |
| 27:50–28:13 | Chỉ kéo vệt ở phần muốn người xem nhìn | Có. Chỉ kiếm có vệt, như hiện nay |
| 28:28–28:46 | Đầu chúi tới khi tay còn kéo về | **Có, trùng với 2.1** |
| 30:02–33:01 | Dừng hình khi trúng; gió và bụi vẫn chạy trên khung dừng | Có. Tàn than chạy tiếp khi giữ dáng |
| 33:18–35:39 | Vẽ cẳng chân trước, khóa bàn chân, đùi nối sau | Bộ khớp đã làm |
| 37:14–38:43 | Với kiếm có thể bỏ khung chạm | Không, xem bảng ở mục 1 |
| 40:06–44:55 | Tóc và áo trễ theo gốc; mép áo dừng cuối cùng | Có, giới hạn một khung |
| 45:00–49:28 | Tô màu và chi tiết sau cùng, làm từng lớp qua cả clip | Có. Soát từng bộ phận qua mọi khung |

Cùng loạt, đã đọc thêm: bài về vệt chém [N25], chạy [N24], áo choàng [N32], chuyển động dưới 1 px [N3].

## 4. Ràng buộc phải biết trước khi đặt thời lượng

`tools/unity_sheets.py` lặp khung để mỗi file chỉ có một tốc độ, ô 160 px, rộng tối đa 2048 px, tức **tối đa 12 ô mỗi hàng** [Đ].

- Đòn đánh, trúng đòn, lướt đang ở 16 fps, một ô là 62,5 ms. Khung 40 ms và khung 90 ms đều thành 62,5 ms, nên tương phản nhanh chậm bị mất.
- **Đề xuất: đặt mọi thời lượng theo bội số của một nhịp.** [S]
  - Đánh, trúng đòn, lướt: nhịp 50 ms (20 fps). Đây cũng là nhịp Slynyrd dùng cho vũ khí [N7].
  - Quỵ: 100 ms (10 fps). Đứng: 120 ms (8,33 fps; Unity nhận số lẻ).
  - Chạy: 60 ms mỗi khung, xuất 16 fps như hiện nay, lệch 2,5 ms.
- `attack3` cần 15 ô nên phải tách tại khung chạm thành hai file. Các đòn vẫn chung 20 fps nên vẫn nối được.
- Danh sách `PLAN` trong công cụ còn ghi idle 4 khung và walk 8 khung của v14, cần sửa trước lần xuất tới.

## 5. Quy trình

Ba bên độc lập cùng làm theo một thứ tự: bản thô, đưa vào game, chỉnh nhịp, rồi mới hoàn thiện. AdamCYounis [N19, 10:43–14:33], Skullgirls [N18, 9:40–10:58], Dead Cells [N16]. Slynyrd làm xong trên hình nộm rồi mới phủ nhân vật [N10]. Bộ khớp của mình đã là hình nộm: chỉ cần tắt phần rời và vệt.

**Mỗi clip một phiếu, làm theo thứ tự:**

- [ ] **1. Phiếu bốn dòng**, theo Sakurai [N6]: dáng chính, khung bắt đầu chạm, tổng thời lượng, lúc được cắt sang động tác khác.
- [ ] **2. Tham khảo:** mở 1–2 video ở mục 7, ghi thứ tự bộ phận và tỉ lệ thời gian. Không lưu hình, không đồ lại.
- [ ] **3. Dáng chính** cho hướng E và S, 3–5 dáng. Đòn đánh thì vẽ đường mũi kiếm trước.
- [ ] **4. Xem bóng đen** ở cỡ thật. S và N khó đọc nhất nên soát trước.
- [ ] **5. Đặt nhịp** chỉ bằng cách giữ dáng. Dùng bội số ở mục 4. Thử ngay trong game hoặc trang xem thử: bấm nút có thấy đáp ngay không?
- [ ] **6. DỪNG, CHỦ DỰ ÁN XEM LẦN 1.** Gửi GIF E và S, cũ và mới cạnh nhau, tốc độ thật và chậm 3 lần. Chỉ hỏi: dáng và nhịp đã đúng chưa?
- [ ] **7. Khung phụ:** đặt sát dáng chính theo luật 1.1. Thân nghiêng về dáng sau, kiếm nghiêng về dáng trước. Xong thì thử bỏ từng khung; bỏ mà không mất gì thì bỏ.
- [ ] **8. Đủ 5 hướng,** xếp vòng tròn chạy cùng lúc để so nhịp đầu và biên độ tay chân [N9]. Rồi kiểm 3 hướng lật.
- [ ] **9. Phần rời:** tóc, vạt áo trễ một khung. Bao kiếm đi cùng lưng. Bật `calm`.
- [ ] **10. Đo:** `noise.py`, `art-check`, chân trụ trượt ≤ 1 px, cổ tay 0° (`wrist.py`), mũi kiếm (`tips.py`), khung cuối không quá giống thế đứng.
- [ ] **11. Vệt chém, tàn than, bụi.**
- [ ] **12. Xem trong game:** đứng → clip → đứng, clip → clip, dừng khi trúng, cắt giữa chừng.
- [ ] **13. CHỦ DỰ ÁN XEM LẦN 2,** đủ 8 hướng, rồi mới làm clip kế tiếp.

**Thứ tự clip:** `run` → `hurt` → `dash` → `attack1` → `attack2` → `attack3` → `death`. [S]
`run` dùng lại gần hết công thức của v16. `hurt` và `dash` ngắn, dễ thử các luật 1.1 và 1.7 trước khi đụng tới combo đã duyệt. `death` nhiều dáng mới nhất nên để cuối.

## 6. Từng clip

Trong các bảng, "nay" là số trong `v16/make_profile.py`. Khung đếm từ 0. Mọi nhịp đề xuất đều là **[S]**.

### 6.1. Chạy (`run`)

Nay: 8 khung × 60 = 480 ms. **Đề xuất: giữ 8 khung × 60 ms**, đổi đường nhún và phần rời.

| Khung | Dáng chính | ms nay → mới | Nhún nay → mới (dương là thấp) | Đi trước / theo sau |
|---|---|---|---|---|
| 0, 4 | Chạm đất, gối hơi gập, tay bên kia ra trước | 60 → 60 | 0 → 0 | Bàn chân trước / vai |
| 1, 5 | Thấp nhất, chân trụ dưới hông, gót chân kia gập sát mông | 60 → 60 | 2 → 1 | Hông / ngực, đầu |
| 2, 6 | Đạp, chân sau duỗi, gối trước đưa cao nhất | 60 → 60 | 0 → 0 | Hông / tay, tóc |
| 3, 7 | Bay, cao nhất, hai chân rời đất | 60 → 60 | −2 → −1 | Gối trước / vạt áo |

**Đo từ video vận động viên chạy 10 dặm/giờ** ([R1], tính theo tỉ lệ vì không rõ tốc độ phát) [Đ]:

- Mỗi chân chạm đất khoảng 27% chu kỳ. `duty` 0,3 hiện tại đã sát, không cần đổi. Nghiên cứu 25 cầu thủ chạy ở 16 km/h, gần đúng tốc độ này, cho 0,27–0,32 [N31].
- Đầu thấp nhất ở giữa lúc chống chân, cao nhất ở giữa lúc bay. Thứ tự `bob` hiện tại đúng.
- Biên độ nhún khoảng 4–6% chiều cao, tức 2,5–3,5 px ở 60 px khi nhìn ngang. Nhìn từ trên xuống còn ít hơn. Nay là 4 px. Thử 2 px trước, nếu thiếu lực thì 3 px.
- Khuỷu gập suốt chu kỳ, tay đi từ hông lên ngực. Nhìn chính diện, hai chân đặt gần đường giữa ([R2]).

Việc cần làm: cho `head` đi đúng đường của `bob`; thêm `torso`, `calm`; tóc và vạt áo trễ một khung.

Tránh: thêm lên 12 khung ngay từ đầu; nhún sâu thành lò cò (đã gặp ở T09); để đầu và thân lệch nhau 1 px.
Phương án so sánh nếu bản 8 khung còn khựng: 12 khung × 40 ms, cùng 480 ms.

### 6.2. Trúng đòn (`hurt`)

Nay: 4 khung, 60, 100, 90, 80 = 330 ms. **Đề xuất: 5 khung, 100, 50, 50, 100, 50 = 350 ms (7 ô).**
Khung cuối nay chỉ khác thế đứng 13% mà chiếm 80 ms, nên thay bằng một khung còn thấp rồi nhảy thẳng về thế đứng (luật 1.7).

So với thế đứng, bóng của khung 0 hiện chỉ khác 16% ở hướng S và 36% ở hướng E; dáng mạnh nhất tới khung 1 mới có (E 75%) [Đ]. Smash làm ngược lại: dáng đau không giống thế đứng chút nào và là khung đầu của clip, chuyển vào trong khoảng 4 khung ở 60 fps khi đang dừng hình [N4; N26, 3:24–3:41].

| Khung | Dáng chính | ms nay → mới | Đi trước / theo sau |
|---|---|---|---|
| 0 | **Mạnh nhất ngay:** ngực bật lùi 3 px, một vai lùi hẳn, cằm còn ở lại, mắt nhắm | 60 → 100 | Ngực, vai / đầu, tay |
| 1 | Đầu và hai tay văng theo, chân sau nhấc | 100 → 50 | Đầu, tay / tóc |
| 2 | Chân sau cắm xuống, hông hạ 2 px | 90 → 50 | Hông / ngực |
| 3 | Giữ thế thấp, mặt còn quay đi | 80 → 100 | Tay hạ dần |
| 4 | Bắt đầu dựng lên, còn khác thế đứng rõ | mới, 50 | Hông, ngực / đầu |

- Giữ mặt quay khỏi chỗ bị đánh tới khi người chơi điều khiển lại được. Vào nhanh, ra chậm. [N11]
- Trong video "shot in shoulder" ([R4], 1:21–1:24), vai bật ra sau trước, cánh tay văng theo, chân đổi chỗ sau cùng [Đ].
- Hai nguồn khác nhau: Jungbluth cho người chúi vào cú đánh vài khung rồi mới bật ra [N11], Sakurai cho dáng đau làm khung đầu [N4]. Clip 5 khung không đủ chỗ cho cách đầu, nên theo Sakurai.
- Game feel: cho lướt cắt ngang từ khung 3. Người trúng đòn rung ngang 1–2 px, mạnh rồi tắt dần, vùng trúng đòn đứng yên [N26, 1:23–2:25]. Làm trong game, không vẽ vào sheet.

Tránh: hai tay nhấc đối xứng ở S và N; dáng yếu dần đều như đang ngồi xuống.

### 6.3. Lướt thấp (`dash`)

Nay: 5 khung, 50, 60, 60, 70, 90 = 330 ms, đi 40 px từ khung 1 tới 3. **Đề xuất: 6 khung, 50, 50, 100, 50, 50, 50 = 350 ms (7 ô).**

Khung 1 và 2 hiện gần như một dáng: ở S và N chỉ đổi 1–2% bóng, các hướng khác 9–12% [Đ]. Gộp chúng thành một dáng giữ, dùng chỗ trống cho cú hãm. Khung cuối nay chỉ khác thế đứng 15% trong 90 ms [Đ].

| Khung | Dáng chính | ms nay → mới | Quãng đi | Đi trước / theo sau |
|---|---|---|---|---|
| 0 | Hạ người và đạp luôn, chân sau duỗi | 50 → 50 | 4 px | Hông / đầu |
| 1 | Dài nhất: một đường từ gót sau tới đầu | 60 → 50 | 14 px | Ngực / tay kéo sau |
| 2 | Giữ dáng lao, thấp nhất | 60 → 100 | 16 px | — / tóc, vạt áo trải sau |
| 3 | Chân trước vươn ra chống | 70 → 50 | 5 px | Chân trước / thân |
| 4 | Hãm: hông còn thấp, ngực dựng lên, tóc và vạt áo vượt lên trước | 90 → 50 | 1 px | Hông / ngực, đầu, vải |
| 5 | Đang đứng lên, gối còn gập, rồi nhảy về thế đứng | mới, 50 | 0 | Hông / đầu |

- Dịch chuyển bắt đầu ngay khung 0. Nút phải có phản hồi tức thì [N2]. Lấy đà nằm trong chính cú đạp. Cú lăn của HeartBeast cũng đi quãng lớn nhất ở khung đầu rồi nhỏ dần [N21, 11:34–11:50].
- Bước lao của đấu kiếm ([R6], 1:41–1:43): chân trước vươn xa, chân sau duỗi thẳng, thân vẫn khá đứng; lúc thu về, hông lùi trước [Đ].
- Đoạn lấy đà của cú lộn ([R5], 0:02,4–0:03,7): thân hạ và đổ tới trước khi chân đạp duỗi hết [Đ].
- Ở S và N, thân ngả không thấy được. Hạ đầu 6–8 px và cho một chân lộ ra sau để đọc được cú lao.
- Jungbluth dùng lại cú dừng của clip chạy làm đoạn cuối cho cú lăn, để đà không tắt đột ngột [N11].
- Game feel: miễn thương ở khung 1–3, cho đánh hoặc chạy cắt ngang từ khung 4.

Tránh: hai khung gần giống nhau; dừng ngay khi thân vừa dựng (lỗi Dash và Slide đã ghi ở animation.md).

### 6.4. Chém xuống (`attack1`)

Nay: 50, 90, 40, 50, 90, 90 | 60, 50, 50 = 570 ms, chạm ở khung 3 (180 ms).
**Đề xuất: 50, 100, 50, 50, 100, 100 | 50, 50, 50 = 600 ms (9 ô + 3 ô), chạm ở 200 ms.** Nhịp đã duyệt gần như giữ nguyên, chỉ làm tròn. Phần đổi là thân đi trước kiếm một khung.

| Khung | Dáng chính | ms nay → mới | Thân nay → mới | Đi trước / theo sau |
|---|---|---|---|---|
| 0 | Nắm chuôi, đã hạ gối | 50 → 50 | hạ 0 → 1 px | Tay |
| 1 | Vung ra sau, giữ | 90 → 100 | giữ nguyên | Hông xoay / vai, kiếm |
| 2 | **Chân trước đã cắm, hông và ngực đã tới**, kiếm còn trên đầu | 40 → 50 | dời 1 → 3 px, ngả 1 → 4 | Hông, ngực / tay, kiếm |
| 3 | Chạm: tay duỗi thẳng, vệt đầy | 50 → 50 | dời 4 px, gần như đã dừng | Kiếm |
| 4 | Giữ thế chạm, vệt rách, **mũi kiếm nhích thêm 1–2 px** | 90 → 100 | giữ nguyên | Mũi kiếm |
| 5 | Kiếm đi tiếp xuống, tàn than | 90 → 100 | giữ nguyên | Tay / tóc, vạt áo |
| 6–8 | Nhấc, ra sau, tra bao | 60, 50, 50 → 50, 50, 50 | giữ nguyên | |

- Nay chân, thân và kiếm cùng tới ở khung 3: `shift` nhảy 1 → 4, `lean` 1 → 6, một chân còn nhấc 3 px ở khung 2 [Đ]. Nguyên tắc tách pha: thân tích lực rồi gần dừng, sau đó kiếm mới nhanh [N8].
- Đo nhát chém thật: đoạn kiếm quay nhanh nhất dưới 50 ms, cả nhát 250–350 ms khi chém gấp, từ 600 ms khi chém kèm bước [N12]. Vậy một khung vệt 50 ms là đúng cỡ.
- Trong video chém chai nước ([R3], 0:16–0:19, một tay), bàn tay vươn tới trước, lưỡi kiếm theo sau, rồi đi quá mục tiêu xuống phía hông bên kia [Đ].
- Game feel: chuẩn bị 200 ms, chạm 50 ms (khung 3), thu 350 ms. Nối `attack2` sau khung 5 như nay; cho lướt cắt ngang từ khung 5.

Tránh: đổi hướng kiếm so với cẳng tay (đã chốt 0°); vệt ở khung 1 hoặc 6; kéo dài khung 0 làm nút bị trễ.

### 6.5. Quét ngang (`attack2`)

Nay: 50, 70, 40, 50, 90, 80 | 60, 50, 50 = 540 ms, chạm ở 160 ms.
**Đề xuất: 50, 50, 50, 50, 100, 100 | 50, 50, 50 = 550 ms (8 ô + 3 ô), chạm ở 150 ms.**

| Khung | Dáng chính | ms nay → mới | Đi trước / theo sau |
|---|---|---|---|
| 0 | Kiếm nằm ở chỗ đòn 1 dừng, hông bắt đầu xoay ngược | 50 → 50 | Hông / vai |
| 1 | Người vặn hết cỡ, kiếm bên hông trái, giữ thấp | 70 → 50 | Hông, ngực |
| 2 | Hông và ngực mở ra, chân bước; kiếm còn ở sau | 40 → 50 | Hông, ngực / tay, kiếm |
| 3 | Chạm: tay duỗi ngang, vệt đầy | 50 → 50 | Kiếm |
| 4 | Kiếm đi quá giữa, giữ, mũi nhích thêm 1–2 px | 90 → 100 | Kiếm / đầu |
| 5 | Người chùng lại, tàn than | 80 → 100 | Tóc, vạt áo |
| 6–8 | Thu kiếm | 60, 50, 50 → 50, 50, 50 | |

- Sau đòn 1 người đang vặn sẵn, nên đòn 2 chém cùng lúc với bước chân được. Kiểu này nhanh nhưng không mạnh [N8], đúng vai đòn thứ hai.
- Kiếm nên đi quá giữa 30–60° rồi mới chậm lại [N13]. Nguồn này là trang bán mocap, coi như gợi ý.
- `turn` nay nhảy 0 → 2 đúng khung chạm. Cho nó lên 1 ở khung 2.
- Đường kiếm giữ một độ cao ở mọi hướng; vệt là hình bầu dục dẹt theo góc nhìn.

Tránh: kiếm quay ngược chiều ở khung 0–1; thân đứng yên, chỉ tay quét.

### 6.6. Nhảy bổ (`attack3`)

Nay: 60, 120, 60, 80, 40, 50, 140, 120, 90 | 70, 60, 60 = 950 ms, chạm ở 360 ms.
**Đề xuất: 50, 150, 50, 100, 50 ‖ 50, 150, 100, 50 | 50, 50, 50 = 900 ms, chạm ở 400 ms.** Tách file tại ‖: 8 ô, 7 ô, 3 ô.

| Khung | Dáng chính | ms nay → mới | Nhún nay → mới | Đi trước / theo sau |
|---|---|---|---|---|
| 0 | Nối từ đòn 2 | 60 → 50 | 3 → 3 | Hông |
| 1 | Thủ thấp nhất, kiếm ra sau, giữ | 120 → 150 | 5 → 5 | Hông / tay |
| 2 | Bật, chân duỗi | 60 → 50 | −5 → −5 | Hông / đầu, vạt áo ở lại |
| 3 | Đỉnh, gối co, kiếm trên đầu, giữ | 80 → 100 | −8 → −8 | |
| 4 | Rơi, hông xuống trước, kiếm còn trên cao | 40 → 50 | −4 → −3 | Hông, chân / tay, kiếm |
| 5 | Chân và kiếm cùng chạm đất | 50 → 50 | 6 → 5 | Kiếm |
| 6 | **Chìm sâu nhất**, giữ | 140 → 150 | 6 → 7 | Ngực, đầu / tóc |
| 7 | Nảy lên 1 px, kiếm rời đất 1 px | 120 → 100 | 5 → 6 | |
| 8 | Bắt đầu đứng | 90 → 50 | 3 → 3 | Hông / ngực, đầu |
| 9–11 | Thu kiếm | 70, 60, 60 → 50, 50, 50 | giữ nguyên | |

- Cú nhảy thật ([R7]): lúc chìm sâu nhất đến **sau** khi chân chạm đất, trễ khoảng hai phần ba thời gian bay [Đ]. Nay khung 5 và 6 cùng độ sâu nên thiếu nhịp chìm.
- Video đòn nhảy bổ ([R8], 0:48,5–0:49,9): bay khoảng 0,4 giây, chân chạm đất, kiếm bổ tới khoảng 0,2 giây sau, rồi giữ thấp gần nửa giây [Đ]. Game cho cùng chạm một khung để dễ đọc.
- Búa của Slynyrd: lấy đà 250 ms, ba khung vệt 50 ms, giữ 300 ms, có một khung nảy sau khi chạm đất [N7].
- Game feel: đòn chắc tay, không cho cắt ngang từ khung 2 tới 6. Rung màn hình và `ember-burst` bắt đầu ở khung 5.

Tránh: giảm quãng giữ ở khung 6; vệt trong lúc bay lên; bóng dưới đất chạy theo thân.

### 6.7. Quỵ, chống kiếm (`death`)

Nay: 9 khung, 80, 90, 70, 100, 140, 160, 180, 200, 500 = 1520 ms. Gối chạm đất ở 240 ms, cùng khung với kiếm.
**Đề xuất: 10 khung, 100, 100, 100, 100, 100, 200, 100, 100, 200, 100 = 1200 ms (12 ô), khung cuối đứng lại.**

| Khung | Dáng chính | ms nay → mới | Đi trước / theo sau |
|---|---|---|---|
| 0 | Khựng mạnh, ngực gập (như khung 0 của `hurt`) | 80 → 100 | Ngực / đầu, tay |
| 1 | Gối bắt đầu nhũn, tay tìm chuôi | 90 → 100 | Gối, hông / tay |
| 2 | Kiếm ra trước, mũi chưa chạm đất | 70 → 100 | Tay / đầu |
| 3 | **Kiếm cắm xuống, người mới hạ nửa chừng**, gối chưa chạm | mới, 100 | Kiếm / vai dồn lên chuôi |
| 4 | Một gối chạm đất, thân chìm nhất | 100 → 100 | Hông / ngực |
| 5 | Nảy lên 1 px, ngẩng mặt, cố giữ | 140 → 200 | Đầu |
| 6 | Hông ngồi xuống, than mờ | 160 → 100 | Hông |
| 7 | Ngực sụp về phía chuôi | 180 → 100 | Ngực / vai |
| 8 | Đầu gục xuống sau cùng | 200 → 200 | Đầu / tóc, tay buông |
| 9 | Than tắt, đứng lại | 500 → 100 rồi giữ | Tóc |

- Video người ngã ([R9]): từ lúc khựng tới khi gối chạm đất khoảng 0,3–0,5 giây; quỳ khoảng nửa giây trong lúc thân gập dần; đầu xuống sau thân [Đ]. Đề xuất đặt gối ở 400 ms.
- Kiếm chạm đất trước gối thì mới có cảm giác được kiếm đỡ. [S]
- Clip khuỵu gối của Skullgirls bị chính tác giả chê vì quá nhiều khung nên nhẹ và run; bỏ 6 trong 21 khung thì có lực hơn [N18, 15:50–17:02]. Vì vậy chỉ thêm đúng một khung (cắm kiếm).
- Thứ tự sụp: hông, ngực, đầu, bàn tay buông.
- **Không tìm được video người thật quỳ chống kiếm.** Tìm trên web và YouTube chỉ ra bài dạy vẽ, phim ngắn và meme. Nên tự quay một đoạn 5 giây với cây gậy hoặc chổi, góc ngang và chính diện.

Tránh: mọi phần cùng hạ một lúc; gối bên xa nhô khỏi chân (đã gặp ở T10); than ở tóc và kiếm tắt trước khi đầu gục.

### 6.8. Đứng thở (`idle`)

Nay: 8 khung, 120, 120, 110, 120, 120, 120, 110, 120 = 940 ms, khoảng 64 nhịp thở mỗi phút.
**Đề xuất: giữ 8 khung, 240, 120, 120, 120, 240, 120, 120, 120 = 1200 ms (10 ô).**

| Khung | Dáng chính | ms nay → mới | Đi trước / theo sau |
|---|---|---|---|
| 0 | Thở ra hết, giữ | 120 → 240 | |
| 1–3 | Hít vào, ngực lên 1 px | 120, 110, 120 → 120 × 3 | Ngực / vai / tay |
| 4 | Đầy ngực, giữ | 120 → 240 | Đầu tới sau cùng |
| 5–6 | Thở ra, nhanh hơn hít vào | 120, 110 → 120 × 2 | Ngực / vai / tay |
| 7 | Lắng, chỉ tóc còn động | 120 → 120 | Tóc, vạt áo |

- Giữ lâu ở hai đầu tự nhiên hơn chạy đều [N9]. Hít vào chậm, thở ra nhanh; vai theo ngực, tay theo vai [N14].
- Nhân vật trước được duyệt ở 1.600 ms và 2.620 ms (animation.md), nhưng từng bị chê khi một khung đứng tới 1.100 ms. Vì vậy chỉ kéo tới 1,2 giây.
- Chân không đổi pixel nào. Đây là chỗ duy nhất nên dùng cách dời mép dưới 1 px [N3].

Tránh: đầu, thân, tóc đổi cùng một khung; tàn lửa nhấp nháy nhanh hơn nhịp thở.

### 6.9. Đi (`walk`)

Đã duyệt ở v16: 12 khung, 70, 60, 70 ms lặp lại, 800 ms. **Không sửa.** Đây là mẫu để so về độ êm. Tham khảo: Endless Reference, `vq9A5FD8G5w` [R10].

### 6.10. Phần game phải làm

| Việc | Điểm bắt đầu để thử [S] | Căn cứ |
|---|---|---|
| Lúc dừng hình | Mũi kiếm nhích rất chậm, người trúng rung ngang | [N26] |
| Dừng hình khi trúng, đòn 1 và 2 | 2–3 khung ở 60 fps (33–50 ms) | Một nguồn gợi ý 1–4 khung [N13] |
| Dừng hình, đòn 3 | 5–6 khung (83–100 ms) | Smash Ultimate: đòn 15% sát thương dừng 15 khung, dài hơn mình cần [N15] |
| Ai dừng | Người đánh và người trúng; bụi, lửa chạy tiếp | [N15] |
| Dừng hình để ở đâu | Trong game, chỉ khi trúng; không vẽ thêm khung vào sheet | Đánh hụt thì không được khựng |
| Nhận nút sớm | Nhớ nút bấm trước 100–150 ms | |
| Cắt sang lướt | Đòn 1, 2 từ khung 5; đòn 3 từ khung 7 | Sakurai: cho cắt trước khi clip hết để đỡ nặng tay [N6] |

Nên ghi `cancel` vào `topdown8.json` cạnh `hit` và `link` để người dùng khỏi tự đoán.

## 7. Tham khảo theo clip

Đã mở và xem các video R1–R9 ngày 24/12/2026 (từng khung theo mốc, không phải cả video dài). Mốc thời gian là giờ của trình phát. Trên YouTube, dùng phím `,` và `.` để đi từng khung khi đang dừng.

| Mã | Clip | Nguồn | Xem gì |
|---|---|---|---|
| R1 | run | EMU Running Science, [chạy, ngang](https://www.youtube.com/watch?v=Jd8Jijb7jZY), quay 100 khung/giây | 0:03–0:06 trọn một bước: chạm 2,95 s, thấp nhất 3,5 s, rời đất 4,45 s, cao nhất 4,9 s |
| R2 | run (S, N) | EMU Running Science, [chạy, chính diện](https://www.youtube.com/watch?v=wFC2LMqL3x8) | 0:01–0:07: chân gần đường giữa, tay chéo lên ngực, vai ngược hông |
| R3 | attack1, attack2 | Blood and Iron HEMA, [chém chậm](https://www.youtube.com/watch?v=EXi69ZGYbNk) | 0:11–0:12 chém xuống hai tay; 0:16–0:19 chém một tay; 0:22–0:24 chém ngược lên |
| R4 | hurt | JustForReference, [6 kiểu ngã](https://www.youtube.com/watch?v=NbWXDOlSupI) | 1:06–1:35 trúng vai, ngang và chính diện, có đoạn chậm. Chỉ lấy phần trước khi ngã |
| R5 | dash | Endless Reference, [Dive Roll](https://www.youtube.com/watch?v=eEXZHiZo0j4) | 0:02,4–0:03,7: hạ người, đổ tới, đạp. Bỏ phần lộn |
| R6 | dash, attack2 | Kate Sierra, [bước chân đấu kiếm](https://www.youtube.com/watch?v=lHQB6Ahgpn4) | 1:22–1:43: dáng bước lao và cách thu về. Khung hình không thấy đầu |
| R7 | attack3 | Endless Reference, [Forward Jump](https://www.youtube.com/watch?v=s-GhHRS1PNo) | 0:04,8 thấp nhất trước khi bật; 0:07,3 đỉnh; 0:08,7 chạm; 0:10 chìm nhất |
| R8 | attack1–3 | Matthew Thomas-Robinson, [bộ đòn cho nhân vật game](https://www.youtube.com/watch?v=I0yv0hdr7aU) | 0:48–0:50 nhảy bổ; cả video để xem cách nối đòn |
| R9 | death, hurt | BugBilly, [Death Front & Side](https://www.youtube.com/watch?v=NU1gtdeyj0g), bài tập lớp iAnimate | 0:00,5 khựng; 0:00,8–0:01,0 quỳ một gối; tới 0:01,4 thân gập dần. Bỏ phần nằm |
| R10 | walk | Endless Reference, [Walk Cycle Athletic Male](https://www.youtube.com/watch?v=vq9A5FD8G5w) | Đã dùng cho v16, phiên trước xem; lần này không mở lại |
| — | idle | Không có video người thật phù hợp; dùng bài viết [N14], [N9] | |
| — | death chống kiếm | Không tìm được | Tự quay |

**Kho trên trang Endless Reference** nhiều hơn kênh YouTube: có mục [Jog & Run](https://www.endlessreference.com/category/23), [Fight](https://www.endlessreference.com/category/27) và [Weapons](https://www.endlessreference.com/category/48). Mục Weapons có gậy, côn, sai, nhiều clip quay cả **mặt trước và mặt sau**, hợp với hướng S và N. Mới xem tên clip; xem hình cần tài khoản miễn phí, nên chưa mở.

### Được dùng tới đâu

| Nguồn | Điều khoản đã đọc | Cách mình dùng |
|---|---|---|
| YouTube | Xem cho mục đích cá nhân, phi thương mại; không tải xuống nếu không được phép ([điều khoản](https://www.youtube.com/static?template=terms)) | Chỉ xem trong trình phát, ghi nhịp và thứ tự bộ phận bằng lời và số |
| Trang Endless Reference | Cho dùng làm tham khảo, kể cả làm game; nhưng **cấm** tạo sản phẩm phái sinh để phân phối hoặc kiếm tiền, và cấm dùng để huấn luyện máy học ([điều khoản](https://www.endlessreference.com/terms-and-conditions)) | Hai ý này dễ mâu thuẫn. Không tải chuỗi ảnh, không đồ lại. Nên hỏi họ trước khi dùng kho cho gói trả tiền |
| Các video R1–R9 | Trang video không ghi giấy phép riêng, coi như giữ mọi quyền | Như YouTube |
| Bài viết và bài giảng N1–N33 | Đọc và tóm tắt bằng lời mình | Không chép hình, không chép sprite mẫu |

Đây là cách đọc của Claude, không phải tư vấn pháp lý.

## 8. Nguồn

- **[N1]** Raymond Schlitter (Slynyrd), [Pixelblog 8](https://www.slynyrd.com/blog/2018/8/19/pixelblog-8-intro-to-animation): dáng chính, số khung chạy, 80 ms mỗi khung ở bản 8 khung.
- **[N2]** Slynyrd, [Pixelblog 9](https://www.slynyrd.com/blog/2018/9/8/pixelblog-9-melee-attacks): vệt chém, vượt đà, giữ thế, trễ nút.
- **[N3]** AdamCYounis, [Sub-Pixel Animation](https://www.youtube.com/watch?v=cs1Gp61yafQ), đọc hết lời thoại tự động: ba cách ở 1:42–5:21, cảnh báo ở 6:45.
- **[N4]** Masahiro Sakurai, [Damage Animations](https://www.youtube.com/watch?v=0xHE3ypX96U), đọc phụ đề: 0:15–0:47 dáng đau, 3:15 phá đối xứng.
- **[N5]** Sakurai, [The Perils of Interpolation](https://www.youtube.com/watch?v=oFwamE6Hy04): 1:40–1:52.
- **[N6]** Sakurai, [Breaking Down Attack Animations](https://www.youtube.com/watch?v=LewXWM7HDd8): 0:45–1:15 lấy đà, 2:07–2:25 cắt ngang, 2:41–3:08 bốn thông tin.
- **[N7]** Slynyrd, [Pixelblog 56](https://www.slynyrd.com/blog/2025/5/23/pixelblog-56-top-down-character-attack-animation): đánh top-down 8 hướng. Kiếm 100, 50, 50, 50, 100, 50; búa 250, 50, 50, 50, 300, 100 ms.
- **[N8]** Evgeny Dyabin (Banzai Games), [Separation & Compensation](https://80.lv/articles/separation-compensation-principle-in-strikes-animation/): tách pha và bù trừ.
- **[N9]** Slynyrd, [Pixelblog 55](https://www.slynyrd.com/blog/2025/3/24/pixelblog-55-top-down-character-animation): đứng và chạy top-down 8 hướng.
- **[N10]** Slynyrd, [Pixelblog 58](https://www.slynyrd.com/blog/2025/10/2/pixelblog-58-top-down-character-animation-part-3): hình nộm trước, nhiễu, chạy 6 × 100 ms.
- **[N11]** Mike Jungbluth, [Anatomy Of A Hit Reaction](https://www.youtube.com/watch?v=PSm4MZsDgJA), đọc các đoạn liên quan trong lời thoại tự động: 7:47–9:28, 12:22–13:16, 20:40, 52:41.
- **[N12]** Thorsten Renk, [Cutting mechanics](https://science-and-fiction.org/swordfighting/cuts.html): đo kiếm dài quay 100 khung/giây. Kiếm hai tay, không phải kiếm ngắn.
- **[N13]** MoCap Online, [Sword Melee Animation Guide](https://mocaponline.com/blogs/mocap-news/sword-melee-animation-guide): trang bán hàng, chỉ dùng làm gợi ý.
- **[N14]** AnimSchool, Neave Lifschits, [Breathing](https://blog.animschool.edu/tag/animated-breathing/).
- **[N15]** SmashWiki, [Hitlag](https://www.ssbwiki.com/Hitlag): wiki của người chơi. Sakurai nói về vai trò của dừng hình ở [Stop for Big Moments!](https://www.youtube.com/watch?v=OdVkEOzdCPw).
- **[N16]** Thomas Vasseur (Motion Twin), [Dead Cells: 3D pipeline for 2D animation](https://www.gamedeveloper.com/production/art-design-deep-dive-using-a-3d-pipeline-for-2d-animation-in-i-dead-cells-i-). Gần với cách làm của mình nhất.
- **[N17]** Barney Cumming (Powerhoof), [Pixel art of Crawl](https://www.gamedeveloper.com/design/game-design-deep-dive-creating-the-striking-pixel-art-of-i-crawl-i-).
- **[N18]** Mariel Cartwright, [Fluid and Powerful Animations For Skullgirls](https://www.youtube.com/watch?v=Mw0h9WmBlsw), GDC 2014, đọc hết lời thoại.
- **[N19]** AdamCYounis, [Attack Animations](https://www.youtube.com/watch?v=nJbzBSVy1u0), video chủ dự án gửi, xem mục 3.
- **[N20]** David Rosen (Wolfire), [An Indie Approach to Procedural Animation](https://www.youtube.com/watch?v=LNidsMesxSE), GDC 2014, đọc hết lời thoại.
- **[N21]** HeartBeast, [Animations for an Action RPG Character](https://www.youtube.com/watch?v=jT6l9gZAExE): chạy, chém, lăn nhìn từ trên xuống. Đọc tới 12:52 trên 13:51.
- **[N22]** Jonathan Cooper, [The 12 principles of animation in video games](https://www.gamedeveloper.com/production/the-12-principles-of-animation-in-video-games), trích sách Game Anim; đọc nguyên lý 1–7.
- **[N23]** New Frame Plus, [Follow Through & Overlapping Action](https://www.youtube.com/watch?v=rYtrV1lChsA), đọc tới 10:12.
- **[N24]** AdamCYounis, [Run Animation, phần 1](https://www.youtube.com/watch?v=LPBvrdJ_1a8).
- **[N25]** AdamCYounis, [Attack Effects](https://www.youtube.com/watch?v=Gi8Vncrd_uY), đọc các đoạn về vệt chém.
- **[N26]** Sakurai, [Eight Hit Stop Techniques](https://www.youtube.com/watch?v=tycbMSjDDLg), đọc phụ đề.
- **[N27]** Sakurai, [Making Lead-ins Instant and Impactful](https://www.youtube.com/watch?v=E8DKndKkHw8), đọc phụ đề.
- **[N28]** Sakurai, [Too Much is Just Right](https://www.youtube.com/watch?v=zNBKzLzDKtM) và [Exaggerate to Make Up for Information Loss](https://www.youtube.com/watch?v=Ivwt37x-2EU), đọc phụ đề.
- **[N29]** Penusbmic, [Top Down Attacks](https://www.youtube.com/watch?v=__hbXdm1HN8), đọc các đoạn về khung, đầu và kiếm.
- **[N30]** AnimSchool, Jean-Luc Delhougne, [Blocking Plus: Timing](https://blog.animschool.edu/tag/blocking-plus/).
- **[N31]** [Grizzlies and gazelles](https://www.frontiersin.org/journals/sports-and-active-living/articles/10.3389/fspor.2022.939676/full), Frontiers 2022: tỉ lệ chạm đất của 25 cầu thủ ở 12, 16, 20 km/h.
- **[N32]** AdamCYounis, [Animating a Cloak](https://www.youtube.com/watch?v=Ylq0y6XHHrg).
- **[N33]** Slynyrd, [Pixelblog 60](https://www.slynyrd.com/blog/2026/1/26/side-view-run-n-gun): chạy nhìn ngang 60 ms mỗi khung.

Lời thoại tự động có thể sai chữ. Các mốc thời gian lấy từ đó.

## 9. Đã mở rồi bỏ

Ghi lại để không ai tìm lại lần nữa.

| Nguồn | Lý do bỏ |
|---|---|
| [Run & Sprint 30fps](https://www.youtube.com/watch?v=Wzz6KiPp6b4), Lluis Danti | Người ở xa, lướt ngang khung hình; R1 rõ hơn nhiều |
| [Heavy Sword Attack + ref](https://www.youtube.com/watch?v=gRhzl6qBKiw), jonnymation | Kiếm nặng hai tay, hình tối, đoạn quay thật quá nhỏ |
| [Punches, Hits And Blows In Slow Motion](https://www.youtube.com/watch?v=1h4Maw8aJ2U) | Phim khoa học 27 phút, chủ yếu cận cảnh cơ và vật liệu |
| [Fallen Knight](https://www.youtube.com/watch?v=6y1DsTWPVHc) | Cảnh dựng 3D bị cắt trước khi quỳ, không có kiếm |
| [Stop for Big Moments!](https://www.youtube.com/watch?v=OdVkEOzdCPw), Sakurai | Đúng nhưng chung chung; N26 cụ thể hơn |
| [Juicy attack](https://www.gdquest.com/library/juicy_attack/), GDQuest | Chủ yếu là mã Godot; ý về lấy đà đã có ở N2 |
| [Role of Animations in Hit Effects](https://www.gamedeveloper.com/programming/the-role-of-animations-in-hit-effects) | Kỹ thuật cộng lớp của Unreal, không áp dụng cho sheet |
| [Loosening Up Animation With Overlap](https://blog.animschool.edu/2018/01/23/loosening-up-animation-with-overlap-in-the-body/), AnimSchool | Một đoạn ngắn, trùng với N23 |
| [Pixelblog 25](https://www.slynyrd.com/blog/2020/1/23/pixelblog-25-motion-cycles) và Pixelblog 64, Slynyrd | Một bài về đi và thú; bài kia để bảng khung sau tường phí |
| [Eastward](https://www.gamedeveloper.com/art/eastward-s-creators-share-insights-on-making-pixel-art-adventures) | Phỏng vấn, không có chi tiết về khung hình |
| [Biomechanics of Distance Running](https://eprints.leedsbeckett.ac.uk/id/eprint/7491/6/TheBiomechanicsOfDistanceRunningAM-HANLEY.pdf), Hanley | Chưa tìm ra con số cần dùng khi lọc theo từ khóa; N31 có số trực tiếp |

**Không mở được:** Animation Mentor, Physiopedia, PMC (chặn truy cập tự động), Source Gaming (báo lỗi 406), Medium (bài của Thomas Palef và Beau Blyth), trang blog Skullgirls cũ (nội dung trống), Saint11 (trang chỉ hiện khi chạy mã, chưa đọc được bài nào).
**Tìm mà không có:** video người thật quỳ chống kiếm; người thật đứng thở thế chiến đấu; bài dạy riêng về trúng đòn hay chết trong pixel art.

## 10. Câu hỏi cho chủ dự án

1. **Nhịp đòn đánh:** đồng ý chuyển từ 16 lên 20 fps và tách `attack3` làm hai file để giữ đúng nhịp nhanh chậm không? Claude nghiêng về có.
2. **Combo đã duyệt:** được đổi thời điểm của thân và chân (thân tới trước kiếm một khung) và cho mũi kiếm nhích 1–2 px ở khung giữ không? Tay và vệt giữ nguyên.
3. **Trúng đòn:** muốn giật mạnh ngay như Smash hay nhẹ như hiện nay?
4. **Đứng:** bản đứng v16 đã duyệt chưa? Có muốn thở chậm hơn (0,94 → 1,2 giây) không?
5. **Quỵ:** có thể tự quay 5 giây quỳ chống gậy, góc ngang và chính diện, để làm mẫu không?
6. **Kho Endless Reference:** có muốn hỏi họ về việc dùng cho gói trả tiền trước khi lập tài khoản không?
7. **Hướng S và N:** cho thử ủng to nhỏ, sáng tối theo bước chạy, và mặt xoay 1 px khi chém không? Hai việc này chạm vào hình đã duyệt nên cần hỏi trước.
