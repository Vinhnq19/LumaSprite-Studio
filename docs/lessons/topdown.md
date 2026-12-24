# Bài học nhân vật top-down 8 hướng

Rút từ kiếm sĩ mồi lửa của bộ The Emberwatch (24/12/2026, 14 bản, Owner chốt v14). Mã, hồ sơ và công cụ nằm ngoài repo, ở `D:\Emberwatch`: bộ khớp `tools/topdown8.py` là bản mở rộng của `scripts/topdown8.py`, hồ sơ mẫu ở `art/ember-swordsman/v14/make_profile.py`. Repo chưa có các khóa `chop`, `smears`, `art`, `point`, `back`, `link`, `kneel`, `plant`. Ngày 24/12/2026 Owner đã chuyển `D:\Emberwatch\tools` vào Thùng rác, nên các đường dẫn `tools/…` trong bài này chỉ dùng được sau khi khôi phục thư mục đó.

Phần "Owner nói" là ý của Owner. Phần còn lại là cách sửa đã dùng và đã qua phép kiểm.

## Thứ tự nên làm

1. Chốt dáng, trang phục và **mọi phụ kiện, vũ khí** ngay ở concept. Thanh kiếm đeo lưng bị quên tới v7, nên mọi clip phải dựng lại.
2. Vẽ vũ khí riêng, thử ở cỡ game trong tay nhân vật, cho Owner chọn, rồi mới dựng đòn đánh. Ở đây làm ngược nên đòn chém phải dựng ba lần.
3. Đứng và đi, chờ duyệt. Sau đó chạy, đánh, trúng đòn, lướt.
4. Đặt khung ảnh theo tư thế dài nhất: tay duỗi thẳng cộng vũ khí cộng vệt chém. Nhân vật 60 px cầm kiếm 30 px cần 128×128, không vừa 96×96. Đòn nhảy bổ cần 144×144.

## Owner nói gì, sửa thế nào

| Owner nói | Nguyên nhân | Cách sửa |
|---|---|---|
| Tóc như gai, mắt chưa tự nhiên, thân như đồng hồ cát | Chi tiết 1 px đều nhau, eo thắt ở cả hai bên | Gộp ngọn tóc thành cụm to nhỏ khác nhau, vẽ lại mắt và thân trên lưới |
| Tay chân cứng | Khuỷu gần như không gập, cẳng tay đi cùng nhịp với bắp tay | Khóa góc khuỷu theo khung (`fold`), cẳng tay trễ một khung (`drag`) |
| Đi quá nhanh | 8 khung quá ngắn | 100 ms mỗi khung, 35 px mỗi giây |
| Chém từ dưới lên không ổn | Vung theo góc trên màn hình nên mỗi hướng ra một kiểu | Đặt tư thế trong không gian nhân vật [trước, phải, lên] rồi chiếu ra từng hướng |
| Chuôi xoay vô lý, tay phải thẳng với ống tay | Hướng kiếm và hướng cẳng tay đặt riêng | **Kiếm luôn nối dài cẳng tay.** Chỉ đặt bắp tay và cẳng tay, kiếm tự theo. Đo bằng `tools/wrist.py`, phải ra 0° |
| Kiếm không đẹp | Hình trơn do công thức vẽ, một màu | Vẽ bốn concept có câu chuyện riêng, vẽ tay trên lưới ở cỡ game |
| Mũi kiếm phải nhọn và đồng bộ | Mũi được tính lại ở mỗi góc | Một hình mũi vẽ tay, đếm từ đầu mũi ngược về, dùng chung cho mọi khung |
| Vệt chém cùng màu kiếm, có lửa | Vệt dùng hai màu riêng | Lấy đúng các màu nóng của kiếm, mép trong có lưỡi lửa, sau đó còn tàn than |
| Vỏ kiếm bị uốn theo hông khi chạy | Vỏ bị dịch từng hàng theo lưng cúi, tay bên xa vẽ đè lên | Dịch hai đầu rồi vẽ một đường thẳng; tay bên xa vẽ trước vỏ |
| Gục phải chống kiếm | Gục tay không, thiếu câu chuyện | Rút kiếm, cắm xuống đất, quỳ một gối, trán cúi về chuôi, than tắt (`plant`, `kneel`) |

## Vũ khí

- Chỉ cho lưỡi nằm ở các độ dốc 0, 1:3, 1:2, 1:1 và đối xứng của chúng. Góc bất kỳ sẽ ra cạnh răng cưa.
- Dịch cột của hình vẽ theo độ dốc, đừng xoay ảnh. Pixel giữ nguyên như lúc vẽ.
- Góc 45° cần hình riêng, mỗi tông dày 2 px. Dùng chung hình ngang thì vết nứt và đường sáng vỡ thành pixel lẻ.
- Đếm bậc từ mũi về tay, không đếm từ tay ra. Nhờ vậy mũi giống nhau ở mọi khung.
- Lưỡi chỉ được ngắn đi rất ít khi chĩa về người xem (`short` 0.15). Ngắn đúng phối cảnh làm kiếm lúc dài lúc cụt.
- Cạnh chém phải đi trước theo chiều vung. Đổi phía theo chiều quay trên màn hình của từng hướng (`edge`).
- Vũ khí đeo người phải giữ đúng một bên cơ thể ở cả 8 hướng. Hướng tây là bản lật, nên cần tọa độ riêng cho bản trước khi lật (`left`).
- Chuôi trên lưng và chuôi trong tay dùng cùng màu, cùng cỡ.

## Đòn chém

- Nhịp đã duyệt, 9 khung: `50, 90, 40, 50, 90, 90, 60, 50, 50` ms, chạm ở khung 3. Nắm chuôi, vung ra sau, qua đầu, chạm, giữ, hạ, nhấc, ra sau, tra bao.
- Kiếm quay một chiều từ sau lưng, qua đầu, xuống trước mặt. Đổi chiều giữa chừng làm vệt chém gãy.
- Khung chạm: tay duỗi thẳng, thân hạ 3 px, ngả tới 6 px. **Giữ nguyên tư thế này thêm một khung** trong khi vệt chém tan.
- Vệt chém chỉ có ở bốn khung: bắt đầu, đầy đủ, rách ra, tàn than. Vẽ một cung trơn qua ba tư thế, hai đầu chạm đúng mũi kiếm.
- Nhìn từ sau, thân che mất đòn đánh thẳng. Cho tay vòng sang trái và dời vai kiếm (`shoulder_x`) để bàn tay lộ ra.
- Không đưa ảnh tham khảo có bản quyền cho Codex, không chép pixel. Chỉ học nhịp và tư thế.

## Combo

- Owner chọn: chém xuống, quét ngang, nhảy bổ nổ lửa. Ba clip rời, nhịp nhanh, nhanh, chậm nặng.
- Đòn sau bắt đầu từ chỗ kiếm của đòn trước dừng. `link` ghi sau khung nào thì được nối; ngừng bấm thì chạy tiếp đoạn tra kiếm.
- Đòn cuối mạnh nhờ tương phản: thủ thấp 120 ms, bật lên, giữ thế chạm 140 ms, vệt dày nhất.
- Đòn quét ngang giữ một chiều quay nhìn từ trên xuống ở mọi hướng (`edge` đặt ở clip).
- Lửa nổ dưới đất là sprite riêng, vẽ sau nhân vật khi quay lưng.

## Sheet cho Unity

- Owner chỉ cần sheet dễ cắt và dễ nối, không cần script. Công cụ: `tools/unity_sheets.py`.
- Mọi tệp chung ô 160×160, tâm (0,5; 0,25), mỗi hàng một hướng, rộng tối đa 2048 px (mức mặc định của Unity, rộng hơn sẽ bị thu nhỏ).
- Lặp sẵn khung dài để mỗi tệp chỉ có một tốc độ, ghi trong tên tệp. Mọi đòn đánh cùng 16 fps nên nối được vào một clip.
- Tách đoạn tra kiếm (`_end`) khỏi đòn đánh. Hiệu ứng dùng chung ô và tâm, đặt làm con ở vị trí 0 là khớp.
- Đã cắt thử bằng Unity 6000.3.15f1: 14 tệp đúng số ô, thứ tự và tâm. Chưa chạy trong game thật.
- Gói Unity do Studio xuất giới hạn 8 triệu pixel khung. Bộ này là 11,3 triệu nên không xuất được bằng đường đó.

## Kiểm và làm việc cùng agent khác

- Sửa bộ khớp xong phải dựng lại nhân vật cũ và so từng byte (courier v6, miner v4). Mỗi clip không định sửa cũng phải giống bản trước.
- Phóng lớn đúng chỗ đang sửa ở **mọi khung và mọi hướng** (`tools/tips.py`, `tools/blades.py`). Xem ở cỡ thường bỏ sót răng cưa và tay bị che.
- Xem thử trên khung ảnh rộng hơn (`tools/preview.py`) trước khi chỉnh tư thế, để thấy phần nào tràn.
- Phép kiểm báo trượt thì sửa hình. Không nới ngưỡng pixel lẻ 8%.
- Astra tìm lỗi che khuất và lệch khớp tốt khi được giao danh sách chỗ yếu và một bản sao riêng. Vẫn phải tự soát: hai lần Astra kéo chuôi kiếm hướng tây nam ra cạnh miệng, và cả hai lần phải trả lại.
- Sau mỗi bản, gửi Owner ảnh động cũ và mới cạnh nhau, chạy chậm 3 lần.
