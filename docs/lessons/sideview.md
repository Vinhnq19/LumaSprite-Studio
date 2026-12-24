# Bài học nhân vật nhìn ngang

Đọc [animation.md](animation.md) trước: quy trình, cơ thể, tóc, đòn đánh, hiệu ứng, chuyển tiếp. File này chỉ ghi phần riêng của góc nhìn ngang. Mã [N…] nằm trong [animation-sources.md](animation-sources.md). **[S]** là suy luận, chưa thử.

Cách dựng bằng lệnh và kho tư thế: `docs/animation/README.md`. Cổng đo: skill `sprite-animation`. Số của từng nhân vật đã duyệt luôn thắng số trong file này.

## Khác gì nhìn từ trên

- **Bóng đen là tất cả.** Người chơi đọc dáng qua đường viền, nên tay chân phải tách khỏi thân ở dáng chính.
- **Chỉ cần vẽ một phía rồi lật.** Đặt tên bộ phận là gần và xa, không phải trái và phải, để lật không bị rối [N50]. Vũ khí hay dấu riêng một bên sẽ đổi bên khi lật: chấp nhận hoặc vẽ riêng, chốt từ concept.
- **Có trọng lực.** Nhảy, rơi, đáp phải khớp tốc độ thật trong game, nên làm phần di chuyển trước rồi mới vẽ.

## Danh sách clip

| Mức | Clip |
|---|---|
| Tối thiểu | Đứng, chạy, nhảy lên, rơi, đáp, đánh, trúng đòn, chết |
| Nên có | Đi, chuyển từ lên sang rơi, quay đầu khi chạy, cúi, lướt, đánh trên không |
| Theo thiết kế | Bám tường, trượt tường, leo, đẩy, đứng mép vực, nhìn lên |

Kho `assets/animation-library/` đã có đứng, chạy, nhảy, đánh, trúng đòn, chết, cúi, lướt, trượt. **Chưa có** đi, quay đầu, đánh trên không và nhóm bám tường.

## Đi và chạy

| | Đi | Chạy |
|---|---|---|
| Khung | 8 là vừa đủ mọi dáng; 6 cho người nhỏ; 12 khi cần mượt [N33, N46] | 8, gồm bốn dáng cho mỗi chân [N46] |
| Nhịp | 100–120 ms [N33, S] | 60–80 ms [N1, N33] |
| Thứ tự | Chạm, hạ, qua, lên | Bay, rơi, chạm, thu chân |
| Thấp nhất | Ngay sau khi chạm | Sau khi chạm, lúc hai chân thu lại |
| Thân | Gần thẳng | Chúi, đầu hơi cúi, nhún nhiều hơn [N33] |

- **Luôn có chân đỡ khi đi.** Chạy thì có lúc cả hai chân rời đất.
- **Chân trụ lùi đều nhau** giữa các khung. Lùi 4, 0 rồi 6 px là chân bị trượt [N60].
- **Phải thấy chân đi ngang qua nhau.** Nhảy thẳng từ chân trước sang chân sau thì mắt không biết chân nào đã đặt xuống [N60].
- **Làm xong một chân thì chép sang chân kia, lệch nửa vòng**, rồi đổi màu cho chân xa sẫm hơn [N60].
- **Tốc độ trong game phải bằng bước chân.** Tốc độ = độ dài một vòng (px) chia thời lượng vòng (giây).
- Cổng đo của Balanced Knight đặt điểm thấp nhất ở lúc đáp. Giữ nguyên cổng đó cho nhân vật đã duyệt; nhân vật mới đo riêng.

## Nhảy

Thứ tự: bật, lên, đảo, rơi, đáp [N46].

- **Không lấy đà với nhân vật người chơi.** Rời đất ngay ở khung đầu [N33, N46]. Sức bật nằm ở thân kéo dài, bụi và tay.
- **Lên:** thân gọn hoặc kéo dài, không lặp. **Đảo:** 2–3 khung nối khi vận tốc gần 0. **Rơi:** tay lên, đầu nhìn xuống, tóc và áo hất lên; phần này được lặp [N46].
- **Chọn khung theo vận tốc, không theo thời gian** [N50]. Vận tốc lên lớn nhất là khung đầu, rơi nhanh nhất là khung cuối. Nhảy cao hay thấp đều khớp.
- **Hai cách cho nhảy tại chỗ và nhảy tới:** vẽ hai clip [N46], hoặc một clip dáng thu gọn dùng chung [N50]. Làm một clip trước.
- **Đáp:** nén sâu nhất ngay khung đầu, rồi đứng dậy từ từ và **cắt được bất cứ lúc nào** [N46]. Chỉ bắt người chơi khựng khi rơi từ rất cao [N33].

**Cách vẽ khớp với game** [N50]: làm cú nhảy bằng hộp trắng, quay màn hình ở cỡ gốc 1×, giữ mỗi khung thứ ba, chấm một điểm ở ngực. Vẽ người theo các chấm đó, rồi dời mọi khung về cùng một chỗ và đưa lại vào game.

**Số thật của Celeste** [N61], để so, không phải để chép:

| Việc | Số |
|---|---|
| Khi bật | Hình co ngang còn 0,6 và kéo cao 1,4, về bình thường sau khoảng 0,23 giây |
| Khi đáp | Rơi càng nhanh càng bẹt, tối đa ngang 1,6 và cao 0,4 |
| Bụi khi đáp | Chỉ hiện khi rơi từ nửa tốc độ rơi tối đa trở lên |
| Bấm nhảy trễ sau khi rời mép | Vẫn nhảy được trong 0,1 giây |
| Vấp khi đáp | Chỉ khi rơi hơn 50 px, đủ nhanh và đang chạy |

Co giãn kiểu này do game làm lúc chạy. **Không kéo giãn pixel khi vẽ sheet:** vẽ hẳn dáng nén và dáng vươn. Ép dẹt thì phải phình ngang để giữ khối lượng [N46, N62].

**Cảm giác nặng nhẹ:** rơi nhanh hơn lên thì nặng và gọn, rơi chậm thì bồng bềnh [N63]. Đây là việc của game, nhưng quyết định số khung rơi.

## Quay đầu và dừng

- **Celeste chia hai kiểu** [N61]: đổi chiều khi còn nhanh hơn tốc độ chạy thì hãm trượt và có bụi; chậm hơn thì lật người nhanh.
- **Điều khiển đổi ngay**, hình đuổi theo. Clip quay chỉ là lớp ngoài và cắt được.
- **Khung quay** [S]: một khung chân chống trước, thân ngả ngược; một khung thân ở giữa, hướng về người xem; rồi khung chạy phía kia.
- **Đứng mà quay:** một khung 50 ms là đủ, hoặc lật thẳng [S].
- Chạy chậm và chạy nhanh là hai clip; Celeste đổi ở nửa tốc độ tối đa [N61].

## Đánh, lướt, tường

- **Đòn nhanh** [N58]: vệt mờ ngay khung đầu, khung chạm giữ lâu hơn, tay nhích thêm 1 px, thu về nửa đường, rồi lùi quá thế đứng 1 px.
- **Đường đánh đi qua giữa thân đối thủ.** Vùng trúng do game đặt rộng hơn lưỡi kiếm được, nhưng không được lệch chỗ với hình [N64].
- **Khung trúng sẽ bị dừng hình**, nên dáng đó phải mạnh khi đứng yên [N64].
- **Chạm rơi vào khoảng 1/4 tới 1/3 tổng thời lượng**, phần còn lại là thu đòn [N54].
- **Vừa chạy vừa đánh:** tách thân trên và chân thành hai lớp, hoặc vẽ đủ thân trên cho từng khung chạy [N33].
- **Trượt:** một khung chuẩn bị, một đoạn lặp ngắn, hai khung đứng dậy. **Lướt:** 2–3 khung lặp cho gió thổi, dừng thì vượt đà rồi về [N46].
- **Tường:** nhảy → chạm (ép ngang, vươn dọc) → trượt → đạp. Khi đạp, không lấy đà, thân chúi hết cỡ, thêm bụi [N46].

## Kiểm trước khi đưa chủ dự án xem

- [ ] Bóng đen của từng dáng chính, cỡ thật.
- [ ] Chân trụ không trượt ở đúng tốc độ game.
- [ ] Đứng → chạy → nhảy → rơi → đáp → chạy, chơi liền một mạch.
- [ ] Nhảy thấp, nhảy cao, rơi từ xa: khung nào cũng đúng chỗ.
- [ ] Đổi chiều liên tục: không chớp, không khựng.
- [ ] Bản lật: vũ khí và dấu riêng có đúng ý đã chốt không.
