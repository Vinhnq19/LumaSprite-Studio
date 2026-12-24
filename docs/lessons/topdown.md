# Bài học nhân vật top-down 8 hướng

Rút từ kiếm sĩ mồi lửa của bộ Kindlebound, tên cũ The Emberwatch (24/12/2026, 27 bản, Owner chốt v27). Mã, hồ sơ và công cụ nằm ngoài repo, ở `D:\Emberwatch`: bộ khớp `tools/topdown8.py` là bản mở rộng của `scripts/topdown8.py`, hồ sơ mẫu ở `art/ember-swordsman/v27/make_profile.py`. Repo chưa có các khóa `chop`, `smears`, `art`, `point`, `back`, `link`, `plant`, `torso`, `flat`, `diagonal`, `tuck`, `both`, `blade`, `down`. Ý nghĩa từng khóa ghi trong `D:\Emberwatch\THIET-KE.md`, mục v15–v26.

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
| Đi quá nhanh | 8 khung quá ngắn | Vòng đi dài 800 ms, 35 px mỗi giây. Bản cuối chia thành 12 khung 70, 60, 70 ms |
| Chém từ dưới lên không ổn | Vung theo góc trên màn hình nên mỗi hướng ra một kiểu | Đặt tư thế trong không gian nhân vật [trước, phải, lên] rồi chiếu ra từng hướng |
| Chuôi xoay vô lý, tay phải thẳng với ống tay | Hướng kiếm và hướng cẳng tay đặt riêng | **Kiếm luôn nối dài cẳng tay.** Chỉ đặt bắp tay và cẳng tay, kiếm tự theo. Đo bằng `tools/wrist.py`, phải ra 0°. Ngoại lệ duy nhất: kiếm ngả ra sau đầu, vì tay ngắn (`blade`) |
| Kiếm không đẹp | Hình trơn do công thức vẽ, một màu | Vẽ bốn concept có câu chuyện riêng, vẽ tay trên lưới ở cỡ game |
| Mũi kiếm phải nhọn và đồng bộ | Mũi được tính lại ở mỗi góc | Một hình mũi vẽ tay, đếm từ đầu mũi ngược về, dùng chung cho mọi khung |
| Vệt chém cùng màu kiếm, có lửa | Vệt dùng hai màu riêng | Lấy đúng các màu nóng của kiếm, mép trong có lưỡi lửa, sau đó còn tàn than |
| Vỏ kiếm bị uốn theo hông khi chạy | Vỏ bị dịch từng hàng theo lưng cúi, tay bên xa vẽ đè lên | Dịch hai đầu rồi vẽ một đường thẳng; tay bên xa vẽ trước vỏ |
| Gục phải chống kiếm, về sau: nằm đất, không quỳ, ngủm dần | Gục tay không, thiếu câu chuyện; rồi quỳ và gượng dậy làm chậm | Cắm kiếm, bám kiếm lịm dần, đổ xuống nằm cạnh kiếm (`plant`, `down`) |
| Tóc động thì cả phần tóc trắng phải động | Chỉ ngọn tóc cháy lay | Cả mái nghiêng theo quán tính, trượt quanh sọ chứ không lún vào sọ |
| Combo chưa sửa được nhiều | Chỉnh nhỏ, không xem video mẫu | Mở video, đo theo % chiều cao, đẩy dáng mạnh hẳn rồi mới dọn |
| Đòn 3 nên cầm hai tay, co một gối | Nhảy một tay, hai chân xoạc | Gửi video mẫu cho Owner xem trước, dựng theo mốc giây. Giữ cả kiểu cũ thành clip riêng |

## Dáng rộng ở 8 hướng

Dáng đẹp ở hướng E thường hỏng ở hướng khác. Tính đúng phối cảnh chưa đủ, phải chỉnh cho mắt đọc được.

- **S và N:** bước tới thì chân sau khuất sau hông, trông như đứng một chân. Dang chân sang **hai bên** và nén khoảng cách trên dưới còn 45% (`stance`, `flat`).
- **Ủng gần và ủng xa ở S và N:** chiếc gần người xem rộng hơn 1 px và sáng hơn, chiếc xa thấp hơn 1 px và tối hơn (`boots`). Đi và chạy đọc được chân trước, chân sau ngay trên ảnh tĩnh, nhấp nháy chỉ tăng khoảng 2%. Ở N, chân gần là chân phía sau. Hai chân ngang nhau thì dùng ủng thường.
- **Hướng chéo:** hai chân chồng lên nhau. Trải ngang màn hình thêm 40%, nén chiều dọc còn 55%, bớt khoảng cách hai hông (`diagonal`).
- **Co gối ở S và N:** nâng chiếc ủng phía trước lên, thả chân kia thấp xuống. Không vẽ gối chĩa ra trước vì không ai thấy.
- **Mặt là phần phải thoáng trước tiên.** Kiếm hoặc tay che mặt thì: đưa ra trước hoặc lên cao thêm vài pixel (`reach`), hoặc vẽ sau đầu (`blade`, `arms_behind`). Tay dài thêm vài pixel không ai nhận ra, mặt bị che thì ai cũng thấy.
- **Hai tay trên chuôi:** tay sau nắm lùi 3–4 px về phía đốc kiếm. Tay xa vẽ trước thân nhưng bàn tay vẽ lại sau cùng, nếu không sẽ như cầm một tay.
- **Kiếm ngả sau lưng:** nhìn từ trước thì vẽ sau đầu, nhìn từ sau thì vẽ đè lên lưng. Ở S, cho mũi chếch sang bên, chĩa thẳng ra sau thì mất hút.
- **Đồ đeo lưng khi hạ thấp:** đuôi vỏ kiếm thò xuống như chân thứ ba. Nghiêng vỏ quanh chỗ dây đeo, đừng quanh chuôi (`tilt`).
- **Hướng tây cần chỗ đặt riêng.** Vì kiếm không đổi tay nên NW, W, SW không chỉ là bản lật của phía đông. Soát ba hướng này như hướng mới.

## Dáng nằm

- Xoay cả hình đã vẽ đúng **90°** thì từng pixel giữ nguyên, không vỡ nét. Góc khác chỉ dùng cho một khung lướt qua 70 ms.
- Hướng chéo: xoay 90° rồi dịch từng cột cho người chếch theo hướng nhìn.
- S và N cho đổ **sang bên**. Nằm dọc theo hướng nhìn thì giống hệt đang đứng.
- Đặt người tránh vũ khí đang cắm. Kiếm đè ngang người đọc thành bị đâm.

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
- Khung chạm: tay duỗi thẳng, thân hạ 8–9 px, ngả tới 10 px, hai chân dang 31 px (nhân vật 57 px). **Giữ nguyên tư thế này thêm một khung** trong khi vệt chém tan.
- Vệt chém chỉ có ở bốn khung: bắt đầu, đầy đủ, rách ra, tàn than. Vẽ một cung trơn qua ba tư thế, hai đầu chạm đúng mũi kiếm.
- Nhìn từ sau, thân che mất đòn đánh thẳng. Cho tay vòng sang trái và dời vai kiếm (`shoulder_x`) để bàn tay lộ ra.
- Không đưa ảnh tham khảo có bản quyền cho Codex, không chép pixel. Chỉ học nhịp và tư thế.

## Combo

- Owner chọn: chém xuống, quét ngang, nhảy bổ nổ lửa. Ba clip rời, nhịp nhanh, nhanh, chậm nặng.
- Đòn sau bắt đầu từ chỗ kiếm của đòn trước dừng. `link` ghi sau khung nào thì được nối; ngừng bấm thì chạy tiếp đoạn tra kiếm.
- Đòn cuối mạnh nhờ tương phản: thủ thấp 160 ms, bay 300 ms, giữ thế chạm 140 ms, vệt dày nhất.
- Hai kiểu của cùng một đòn phải chung thời lượng, khung chạm và quãng tiến. Nhờ vậy game đổi qua lại mà không chỉnh gì, lửa nổ dùng chung.
- Đòn quét ngang giữ một chiều quay nhìn từ trên xuống ở mọi hướng (`edge` đặt ở clip).
- Lửa nổ dưới đất là sprite riêng, vẽ sau nhân vật khi quay lưng.

## Sheet cho Unity

- Owner chỉ cần sheet dễ cắt và dễ nối, không cần script. Công cụ: `tools/unity_sheets.py`.
- Mọi tệp chung ô 160×160, tâm (0,5; 0,25), mỗi hàng một hướng, rộng tối đa 2048 px (mức mặc định của Unity, rộng hơn sẽ bị thu nhỏ).
- Lặp sẵn khung dài để mỗi tệp chỉ có một tốc độ, ghi trong tên tệp. Mọi đòn đánh cùng 20 fps (v14 là 16) nên nối được vào một clip.
- Tách đoạn tra kiếm (`_end`) khỏi đòn đánh. Hiệu ứng dùng chung ô và tâm, đặt làm con ở vị trí 0 là khớp.
- Clip dài hơn 12 ô thì tách tại chỗ có nghĩa: đòn 3 tại khung chạm, cú gục tại lúc đổ.
- Kiểm bằng `tools/check_unity.py`: so từng ô với khung gốc và tìm ô trống. Unity có thể bỏ ô trống khi cắt, làm lệch số thứ tự.
- Bộ v14 đã cắt thử bằng Unity 6000.3.15f1. Bộ v26 (19 tệp) chưa mở trong Unity, và chưa bộ nào chạy trong game thật.
- Nhiều nhân vật thì cắt tay không xuể: 9 clip × 8 hướng là 72 clip. Script Editor tự cắt là hướng đã đề xuất, chưa làm.
- Gói Unity do Studio xuất giới hạn 8 triệu pixel khung. Bộ này là 11,3 triệu nên không xuất được bằng đường đó.

## Kiểm và làm việc cùng agent khác

- Sửa bộ khớp xong phải dựng lại nhân vật cũ và so từng byte (courier v6, miner v4). Mỗi clip không định sửa cũng phải giống bản trước.
- Phóng lớn đúng chỗ đang sửa ở **mọi khung và mọi hướng** (`tools/tips.py`, `tools/blades.py`). Xem ở cỡ thường bỏ sót răng cưa và tay bị che.
- Xem thử trên khung ảnh rộng hơn (`tools/preview.py`) trước khi chỉnh tư thế, để thấy phần nào tràn.
- **Công cụ dò phải tạo hình giống hệt bản dựng.** `lones.py` từng quên nạp thân tô sáng nên báo số khác. Hai con số lệch nhau thì tìm nguyên nhân trước, đừng chỉnh hình.
- Pixel lẻ vượt ngưỡng dưới 1% thường hết khi nhích ngả, đầu hoặc hông đúng 1 px ở khung đó. Không nhích chân trụ.
- Trước khi dọn bản cũ: gộp mọi thứ cần giữ vào bản cuối, ghi mã băm, chuyển vào Thùng rác, rồi **dựng lại từ phần còn lại** và so.
- Phép kiểm báo trượt thì sửa hình. Không nới ngưỡng pixel lẻ 8%.
- Astra tìm lỗi che khuất và lệch khớp tốt khi được giao danh sách chỗ yếu và một bản sao riêng. Vẫn phải tự soát: hai lần Astra kéo chuôi kiếm hướng tây nam ra cạnh miệng, và cả hai lần phải trả lại.
- Sau mỗi bản, gửi Owner ảnh động cũ và mới cạnh nhau, chạy chậm 3 lần.
