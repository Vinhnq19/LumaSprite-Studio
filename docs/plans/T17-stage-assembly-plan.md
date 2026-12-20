# T17 · Lắp đoạn chơi Mistfen hai khu

Trạng thái: **Owner duyệt plan ngày 20/12/2026**, gồm cả mục "Đề xuất của Claude". Cùng lúc Owner đổi phần việc của Codex Sol sang Neon Orchestrator, xem mục "Phân vai". **T17 đóng ngày 20/12/2026** sau khi Owner chơi thử và duyệt. Mục "Owner đã chốt" lấy từ bốn lượt phỏng vấn cùng ngày.

## Mục tiêu

Ranger rời nhà sàn, nói chuyện với ông lái đò, đi qua bến gỗ, tránh hoặc đánh cóc, mở rương lấy chìa, mở nhà bến, sang khu thứ hai và thắp ngọn đèn bờ bên kia. HUD cập nhật theo. Đi qua cửa rồi quay lại thì mọi thứ vẫn như lúc rời đi. Chơi lại được ban đêm.

Bố cục và chỗ nối cửa sửa trong Studio, xuất lại là bản chơi đổi theo.

## Owner đã chốt

| Mục | Lựa chọn |
|---|---|
| Bố cục | Hai khu, mỗi khu cuộn ngang khoảng hai màn hình |
| Cửa nối | Cửa của nhà bến: ngôi nhà lớn kiểu `house-6` và cửa đã có từ T16C. Không vẽ cổng mới |
| Chuyển màn | Tối dần rồi sáng lại, khoảng 0,25 giây mỗi chiều, khóa phím trong lúc đó |
| Mục tiêu | Rương ở khu 1 cho chìa. Chìa mở nhà bến và mất sau khi dùng. Thắp đèn ở nhà thứ hai thì hiện bảng kết: số xu, thời gian, chơi lại ban đêm |
| Mất máu | Chạm cóc và rơi nước sâu, mỗi lần 1 nấc. Sau khi bị cóc chạm, khoảng 1 giây không mất máu thêm |
| Hết máu | Phát Death, tối dần, đứng lại ở lối vào khu đang chơi với đầy máu. Giữ túi đồ, rương và cửa đã mở |
| Nhớ khi qua cửa | Tất cả: máu, túi, rương, cửa, đèn, đồ đã nhặt, cóc đã tan, ngày/đêm, mưa. Chỉ nhớ trong lúc chơi |
| Ngày/đêm | Phím N đổi lúc nào cũng được và không mất tiến độ. Bảng kết mời chơi lại từ đầu vào ban đêm |
| Nơi lắp | Bản đồ, vị trí và nối cửa ở Studio. Luật chơi ở Unity |
| Tiếng mới | Bước và đáp trên bùn, cửa khóa, mở khóa, nhạc nền |
| Nhạc | Thưa và chậm, vài nốt dây gảy và hơi sáo, nhỏ hơn tiếng đầm. Một giai điệu, bản đêm chậm và trầm hơn. Ba bản A/B/C để chọn |
| Hình mới | Con đò buộc ở bến khu 1, trang trí, nhấp nhô 1 px. Không đứng lên được, không chắn đường |
| Lời thoại | Câu 4 đổi thành "Có chìa rồi thì mở nhà bến cuối bờ mà qua. Sang bên kia thắp giùm tôi ngọn đèn." Khi đã có chìa, ông chỉ nói: "Chìa đó mở nhà bến cuối bờ đấy. Nhớ thắp đèn bên kia giùm tôi." |
| T17B | Khu 2 chính là bài thử: Neon Orchestrator dựng từ cùng bộ asset, hết hạn mức mới chuyển cho Codex Sol |
| T17C | Tách thành task riêng, làm sau T17 |

**Đề xuất của Claude, đã duyệt cùng plan:**
- Khu 1 rộng khoảng 48 ô (768 px, 2,4 màn hình), vì riêng hai ngôi nhà đã chiếm 26 ô. Khu 2 từ 40 tới 48 ô.
- Nhạc dài tối đa 30 giây mỗi bản. Lúc hỏi Claude ghi 30–45 giây, nhưng Studio đang giới hạn 30 giây một tiếng. Giữ giới hạn này thì không phải sửa mã.
- Cửa nhà bến: bấm E một lần thì mở rồi tự bước vào. Chưa có chìa thì có tiếng khóa và dòng "Cửa khóa. Cần chìa khóa bến."
- Cửa nhà sàn đầu tiên chỉ đóng mở như hiện nay. Ranger bắt đầu ngay trước cửa đó.
- Rơi nước luôn mất 1 nấc, kể cả trong 1 giây vừa bị cóc chạm.
- Bảng kết dùng khung có sẵn, ghi "Đèn đã sáng.", số xu, thời gian, "E · Chơi lại ban đêm" (đang đêm thì là "ban ngày") và "R · Chơi lại".
- Tắt các phím thử của bài đo trong đoạn chơi (1, 2, 3, K, G, L, B, Tab). Giữ E, I, J, N, M, V, H, R, Esc.
- Ông lái đò và cóc còn sống đứng lại chỗ ban đầu khi vào lại khu. Chỉ nhớ con nào đã tan.

## Dự án mã nguồn mở đã xem

Đọc mã ngày 20/12/2026, chỉ lấy ý, không chép mã.

| Dự án | Giấy phép | Cách làm | Dùng gì |
|---|---|---|---|
| [Metroidvania System](https://github.com/KoBeWi/Metroidvania-System) (Godot) | MIT | Gỡ phòng cũ, nạp phòng mới, dời nhân vật. Vật đã nhặt được ghi theo ID, vào lại phòng thì vật tự hỏi "tôi đã bị lấy chưa" | Nhớ theo ID của từng vật trong cảnh |
| [Open Project 1](https://github.com/UnityTechnologies/open-project-1) (Unity) | Apache-2.0 | Cửa ra ghi khu đích và lối đi, lối vào tương ứng đón nhân vật. Mờ dần khi đổi cảnh | Cặp cửa ra, cửa vào và làm mờ |

Không dùng cách nạp nhiều Scene của Open Project 1 (Addressables, kênh sự kiện ScriptableObject). Hai khu nhỏ chỉ cần thay prefab bản đồ trong cùng một Scene, như `MarshBoot` đang nạp một bản đồ.

## Đã có, dùng lại

- **Địa hình:** cỏ, bùn, dốc, bậc 8 px, bến gỗ, nước nông, nước sâu, nước động (T16B, T16D). Bản đồ đầm lầy 60 ô đã chứng minh cuộn ba màn hình và rơi nước.
- **Nhà:** hai kiểu `house-5` và `house-6`, đã lưu thành mẫu dán cao đúng 13 ô.
- **Đạo cụ, vật phẩm:** cửa, rương, đèn, thùng, biển, cây, bụi, chìa, lọ thuốc, đồng xu.
- **Nhân vật:** ông lái đò (Idle, Walk, Talk), cóc (Move, React, Defeat) có hộp trúng theo khung. Ranger có clip Hurt và Death.
- **Nền:** bảy lớp, sương, mưa, bản đêm, đi theo từng cảnh.
- **Giao diện:** khung thoại, túi 12 ô, HUD, dòng báo ngắn (`MarshInterface.Notice`).
- **Hiệu ứng, tiếng:** 9 hiệu ứng, 34 tiếng, 34 dòng nối. Nước bắn và tiếng rơi nước đã có, chưa gặp trong cảnh chơi. Nền chuyển dần trong 1,5 giây (`LumaCuePlayer.SetBed`).
- **Gói Unity:** mỗi gói mang một cảnh. Các cảnh cùng collection vào chung thư mục và có prefab bản đồ riêng. Đọc mã thấy bộ nhập không xóa bản đồ cũ, nhưng chưa có bài thử nhập hai cảnh cạnh nhau.

## Còn thiếu

| Thiếu | Hiện trạng |
|---|---|
| Cảnh rộng có nhà | `house-5` đúng một màn hình, sàn liền khối nên không rơi nước được |
| Nối cửa | `ScenePlacement` chưa có trường nào. Cửa chỉ đổi hình |
| Đổi khu | `MarshBoot` dựng một bản đồ lúc khởi động. `MarshInterface` và `MarshCues` giữ sẵn danh sách vật của bản đồ đó |
| Nhớ trạng thái | Chưa có. `LumaStateProp.SetState` đặt lại được trạng thái mà không phát tiếng. Cóc chưa có cách dựng thẳng ở trạng thái đã tan |
| Hai cửa trong một khu | Mã bản chơi nhận ra cửa, rương, đèn bằng tên vật trong cảnh. Phải chuyển sang mã asset |
| Cóc gây hại, hồi lại, bảng kết | Chưa có |
| Agent dựng bản đồ | Agent API chỉ có `scene.place`, không sửa được ô bản đồ |

## Cách lắp bản đồ

Mỗi khu là một tệp chữ: lưới ký tự cho ô đất, nước, bến, cùng danh sách vật và tọa độ. Script `scripts/mistfen-areas.ts` đọc tệp, dán mẫu nhà, tạo bản đồ và cảnh trong bản sao của bản nháp T16G mới nhất, rồi xuất hai gói. Nhờ vậy agent khác dựng được khu 2 chỉ bằng chữ, không cần xem ảnh và không cần chạy lệnh. Sau khi tạo, bản đồ mở và sửa được trong Studio như mọi bản đồ khác.

```text
KHU 1 (~48 ô)
[nhà sàn + ông lái đò + lọ thuốc]--bờ, xu--[bến gỗ ~nước sâu~ con đò]--bùn, cóc--[rương]--[NHÀ BẾN, cửa khóa]

KHU 2 (40-48 ô)
[nhà bến, cửa về]--dốc, xu--~nước sâu~--bùn, cóc--[nhà thứ hai, đèn tắt] = đích
```

Luật bố cục lấy từ T15 và T16B: cao 13 ô, đổi độ cao bằng bậc 8 px hoặc dốc, nhảy cao 15 px. Khoảng nước phải nhảy qua tối đa 48 px, đo lại trong Unity trước khi chốt. Mỗi cảnh tối đa 32 vật.

## Việc cần làm

**T17A1 · Con đò, tiếng mới, nhạc (dừng ở mốc Owner chọn)**
1. Con đò dựng trên lưới, bảng màu Mistfen, có bản đêm, hai tới bốn khung nhấp nhô 1 px. Hai phương án hình. Đặt thử cạnh bến ở 1× và phóng to, ngày, đêm và mưa.
2. Tiếng bằng bộ tổng hợp của T16G (`synth.mjs`, `sounds.mjs` trong `.cache/t16g`): bốn biến thể bước bùn, một tiếng đáp bùn, cửa khóa, mở khóa. Mỗi tiếng ba bản A/B/C.
3. Nhạc: ba bản A/B/C, mỗi bản có phần ngày và phần đêm, lặp liền.
4. Trang nghe `nghe.html` trong `out/review/t17/`, mở thẳng từ đĩa, nghe được nhạc chồng lên nền đầm ngày, đêm và mưa.
5. Kiểm số đo theo bảng kiểm tiếng của plan T16G. Nhạc đo thêm: nhỏ hơn nền đầm ít nhất 3 dB.
6. **Dừng:** Owner chọn hình con đò, từng tiếng và nhạc.

**Đã làm (T17A1)**

- **Owner đã chọn (20/12/2026):** con đò **A**, nhạc **B**, bước bùn **C**, đáp bùn **A**, cửa khóa **A**, mở khóa **C**, mức nhạc như đề xuất. Lựa chọn nằm ở `.cache/t17/picks.json`.
- Con đò: ô 112×56, mớn nước ở hàng 48, bốn khung 450 ms, thân dời tối đa 1 px, cọc buộc đứng yên. **A** thuyền ba lá mui trần (mái chèo, lưới, giỏ cá), 13 màu, 6,5% pixel lẻ. **B** đò có mui lá phủ rêu, 16 màu, 4,6% pixel lẻ. Chỉ dùng màu trong bảng Mistfen, màu nào cũng có màu đêm.
- Ảnh cả cảnh 320×208 ở `out/review/t17/hinh/`: ngày, đêm, mưa, hai chỗ buộc (sau bến trên nước sâu, cạnh bến trên nước nông). Không có Ranger. Nước trong ảnh đứng yên vì dùng bản đồ T16B.
- Buộc sau bến thì lớp bến gỗ phải vẽ đè lên đạo cụ mà vẫn giữ va chạm. Việc này làm ở T17A2. Không đặt con đò lấp vào khoảng trống giữa hai bến, vì trông như chỗ đứng được.
- Tiếng: bước bùn (bốn biến thể), đáp bùn, cửa khóa, mở khóa. Nhạc: bản ngày 24 giây, bản đêm 30 giây, cùng giai điệu, thấp hơn 5 nửa cung. Tổng 27 tệp ở `.cache/t17/wav/`.
- Số đo: 27/27 đạt, dựng lại cùng SHA. Nốt nhạc lệch tối đa 1,1 cent. Nhạc nhỏ hơn nền đầm 4,3 tới 4,7 dB tính cả đoạn. Với nhạc, bộ đo bỏ luật "hai đầu vòng lặp to ngang nhau" vì nhạc có khoảng lặng, vẫn giữ luật nối không có tiếng "tách".
- Trang chọn: `out/review/t17/nghe.html`, 28 MB, mở thẳng từ đĩa. Có thanh chỉnh mức nhạc so với đề xuất, kết quả chép kèm số này.
- Script nằm ở `.cache/t17`: `boat.ts`, `stage.ts`, `sounds.mjs`, `page.mjs`, `ui-test.mjs`. Không commit.

**T17A2 · Studio: nối cửa và khu 1**
1. `ScenePlacement.link`: cảnh đích, vật đón ở cảnh đích, vật phẩm cần có (tùy chọn). Kiểm: đích tồn tại, vật cần có nằm trong collection. Trường vắng thì không ghi khóa, để dự án và gói cũ giống từng byte.
2. Production Workspace có chỗ chọn cửa dẫn đi đâu và cần chìa nào. `scene.place` nhận trường này.
3. Gói Unity mang `link`. Đổi `link` làm bản xuất cũ bị báo cũ.
4. Script và tệp chữ của khu 1. Ảnh cả khu, ngày và đêm, không có Ranger.
5. Đưa con đò, tiếng và nhạc đã chọn vào bản nháp, thêm dòng nối cho bùn, khóa và nhạc.

**Đã làm (T17A2)**

- `ScenePlacement.link`: `sceneId`, `placementId`, `itemId` (tùy chọn). Cửa và nơi ra đều phải là đạo cụ, ở hai cảnh khác nhau. Chìa phải là vật phẩm, tự đi theo vào gói và không xóa được khi cửa còn cần. Không xóa được cảnh hay vật mà một cửa đang dẫn tới.
- Production Workspace, tab cảnh: chọn **Cửa dẫn tới**, **Mở bằng vật phẩm** rồi bấm **Lưu nối cửa**. Nút này tách khỏi "Lưu bố trí" nên dùng được cả khi asset chưa duyệt. Agent đặt qua `link` của `scene.place`.
- Gói Unity: mỗi cửa có `link: { map, to, item }`. `map` là mã bản đồ sau cửa, `to` là mã vật đón, `item` là mã chìa trong gói.
- Giới hạn pixel xem trước của một cảnh tăng từ 2 lên 3 triệu, vì khu rộng có nước động vượt mức cũ.
- `scripts/mistfen-layout.ts` giữ bảng ký tự, đọc tệp và kiểm bố cục (`node scripts/mistfen-layout.ts <tệp>`). Nó báo cột, hàng và lý do: bậc cao quá 8 px, nước rộng quá 48 px, vật không đứng trên sàn, cửa dẫn tới nơi không có. `scripts/mistfen-areas.ts` dựng cả hai khu, đưa con đò, 9 tệp tiếng và 6 dòng nối vào bản nháp mới trong `.cache/t17`, xuất gói ở `.cache/t17/unity-in/` và ảnh ở `out/review/t17/`.
- Khu 1 rộng 51 ô (816 px, khoảng 2,5 màn hình), 17 vật. Ông lái đò đứng trên bến cạnh con đò, không phải trước nhà như hình phác trong plan. Nước, bến và cọc nằm ở lớp trên để con đò nổi sau bến.
- Bước trên bùn vẫn dùng bụi của cỏ ướt như trước, chỉ đổi tiếng.

**T17B · Khu 2 do Neon Orchestrator dựng (dừng ở mốc Owner xem bố cục)**
1. Claude viết đề bài bằng chữ: bảng ký tự, kích thước và va chạm từng mảnh, luật bố cục, tệp khu 1 làm mẫu. Không gửi ảnh nào.
2. Neon viết tệp chữ khu 2. Claude chạy script và bộ kiểm, gửi lỗi lại bằng chữ trong cùng cuộc trò chuyện. Tối đa ba vòng, sau đó Claude sửa phần còn lại và ghi rõ.
3. Thử thay: đổi một vật liệu đất và một đạo cụ ở khu 2, xuất lại. Khu 1 và phần sửa tay phải giữ nguyên.
4. Ghi thời gian, số vòng, hạn mức đã dùng, số asset dùng lại, số phải vẽ mới, số lỗi sửa tay.
5. **Dừng:** Owner xem ảnh hai khu, ngày và đêm, rồi duyệt bố cục.

Lộ trình ghi T17B "từ dự án trống". Ở đây Neon bắt đầu từ bản đồ trống trong dự án Mistfen. Phép thử từ dự án trống chuyển sang T18, khi đã có gói hoàn chỉnh.

**Đã làm (T17B), Owner duyệt bố cục ngày 20/12/2026**

| Mục | Số liệu |
|---|---|
| Người dựng | Neon Orchestrator, chỉ nhận chữ: luật, tệp khu 1 làm mẫu, đề bài. Không nhận ảnh nào |
| Thời gian | 13 phút 15 giây, một lượt gọi. Không có vòng sửa |
| Hạn mức | Khoảng 1% tuần của nhóm Gemini, từ 21% xuống 20% |
| Lỗi bộ kiểm báo, số chỗ Claude sửa tay | 0 và 0 |
| Dùng lại | 9 loại đạo cụ, vật phẩm và sinh vật, 5 tileset, 7 lớp nền |
| Phải vẽ mới | 0 |

- Khu 2 rộng 48 ô (768 px, 2,4 màn hình), 16 vật: nhà bến, vũng nước nông, leo hai bậc lên y 144, bến 5 ô trên nước sâu, nhảy qua 2 ô nước, bùn có cóc, nhà thứ hai với đèn tắt (`goal-lamp`).
- Thử thay: sửa tay 3 ô trang trí và dời một đồng xu, rồi đổi cỏ của khu 2 thành bùn (20 ô đất cùng các bậc) và đổi biển thành thùng. Phần sửa tay còn nguyên, khu 1 xuất ra giống từng byte. Bản thử nằm ở `out/review/t17/area-2-doi-bun.png`, không đưa vào bản nháp.
- Ảnh hai khu: `out/review/t17/hai-khu.png` (2×) và `area-*-ngay.png`, `area-*-dem.png`, `area-*-mua.png` (1×). Bản nháp mới nhất: `.cache/t17/draft-JZHYd3`.
- Chạy `node scripts/mistfen-areas.ts` lần nữa thì ra bản nháp mới từ tệp chữ, không mang theo phần sửa tay trong Studio.

**T17A3 · Unity: đoạn chơi (dừng ở mốc Owner chơi thử)**
1. Bộ nhập đọc `link` và gắn vào cửa trong prefab bản đồ. Thử nhập hai cảnh, nhập lại, đổi thứ tự nhập: GUID giữ nguyên, bản đồ kia còn nguyên.
2. Đổi khu: tối dần, ghi trạng thái khu cũ, thay bản đồ, đặt lại trạng thái khu mới không kèm tiếng hay hiệu ứng, đặt Ranger trước cửa đón, sáng lại. Nhạc và nền kêu liên tục.
3. Trạng thái nhớ theo khu và ID vật trong cảnh. Máu, túi đồ, ngày/đêm, mưa và đồng hồ dùng chung cho cả hai khu.
4. Cửa khóa và chìa, cóc chạm gây Hurt, rơi nước mất máu, Death và hồi lại, bảng kết, lời thoại mới. Không sửa luật chuyển động của `MeasureSim`.
5. `run-marsh.ps1 -Areas`, dùng `.cache/t17`, bản chơi `LumaMarsh.exe` trong `.cache/t17/play`. Các lượt cũ vẫn chạy với cảnh cũ.
6. **Dừng:** Owner chơi thử cả ngày lẫn đêm.

**Đã làm (T17A3), Owner chơi thử và duyệt ngày 20/12/2026**

- Bản chơi: `.cache/t17/play/LumaMarsh.exe`, dựng lại bằng `pwsh integrations/unity/marsh/run-marsh.ps1 -Areas`. Bản nháp: `.cache/t17/draft-2ZaNZv`.
- `MarshStage.cs` giữ luật của đoạn chơi và đếm theo bước mô phỏng 10 ms, nên không phụ thuộc FPS. Khu đã qua được giữ nguyên và ngủ, không ghi rồi dựng lại từng trạng thái như plan viết. Kết quả như nhau, mã ít hơn.
- `LumaDoor` trong prefab bản đồ mang `map`, `to`, `item` của cửa. `scripts/mistfen-areas-check.ts` xuất hai gói và 36 ảnh Studio để so.
- **Đổi bố cục so với ảnh đã duyệt:** dốc bùn trước nhà bến khu 1 thành bậc 8 px. Chân dốc chạm ngay bậc nhà làm Ranger kẹt tư thế cúi vĩnh viễn. Bản chơi thật lộ ra lỗi này. `checkArea` đã có luật chặn.
- **Với tay:** đèn treo ở nhà kiểu 5 cao hơn sàn 16 px, Ranger nhảy được 15 px nên không thắp được đèn đích. Nay vật cao tới 16 px bấm E được từ dưới sàn, cả ở cảnh nhà T16.
- **Thứ tự vẽ:** đạo cụ của bản đồ nhiều lớp từng vẽ đè lên người, đạo cụ chồng nhau vẽ lộn thứ tự. Nay theo Studio.
- Clip Hurt dùng bản A (400 ms). Owner chưa chọn giữa A và B cho Ranger.
- Kiểm: `-Areas` 22/22. Nhập hai gói theo hai thứ tự và nhập lại năm lần, 1.710 tài sản giữ ID. 36 ảnh khớp Studio, sương lệch tối đa 1 mức màu do card màn hình làm tròn. Đi hết hai khu ngày và đêm ở 30 và 144 FPS cho cùng kết quả: 18 xu, 0 chìa, đèn sáng, 23 giây khi chạy thẳng. Qua cửa hơn 50 lần trạng thái không đổi.
- Các lượt Unity cũ đạt, số ca như trước: effects 79, interface 58, actors 44, atmosphere 27, house 23, marsh 20, measure 35/35, links, courtyard, platformer.
- Bản chơi thật: gửi phím từ cửa nhà đầu qua hai nơi có nước, hạ cóc, mở rương, mở khóa, sang khu 2, đổi đêm. Có tiếng, 0 dòng lỗi. Lượt này dừng trước đèn đích vì phím gửi theo giờ; phần thắp đèn và bảng kết kiểm bằng Play Mode.
- Codex Astra review hai lượt, 20 điểm: sửa 15, giữ 5 (V, H, F3, Esc dùng được lúc tối; cửa thường không khóa phím; một gói không biết gói kia; với tay áp cho cả cảnh cũ; hết máu đúng lúc màn đang tối thì ngã ở khu mới). Các sửa của lượt hai chưa gửi xem lại.
- Neon viết 11 bài luật chơi. Lượt đầu dừng vì đọc quá 20 lần mà chưa ghi tệp, lượt gọi tiếp viết xong trong 4 phút. Tốn khoảng 1% tuần. Claude sửa tọa độ nước và thêm bài.
- Chưa chạy lại `test:studio-ui` vì giao diện Studio không đổi.

**T17A4 · Đóng:** sửa theo góp ý, quay lượt chơi ngày và đêm kèm nhật ký sự kiện (chỉ giữ cục bộ), cập nhật tài liệu.

T17A2 có thể chạy trong lúc chờ Owner chọn ở T17A1, trừ mục 5. Mỗi bước một commit, không push khi Owner chưa yêu cầu.

**Đã làm (T17A4)**

- Quay bằng Play Mode một lượt ngày và một lượt đêm, 247 khung mỗi lượt, 10 hình/giây, kèm 88 dòng sự kiện có giờ, khu, máu, xu, chìa. Nằm ở `.cache/t17/film/` (`day.gif`, `night.gif`, `events.txt`), có hình Ranger nên chỉ giữ cục bộ.
- Quay lại: đặt `LUMA_STAGE_FILM` là thư mục nhận hình rồi chạy `run-marsh.ps1 -Areas -Filter FilmOfTheWholeStage`.
- Owner không yêu cầu sửa gì sau khi chơi.

## Phân vai

Claude dựng hình, tiếng, mã Studio và Unity, và chạy mọi bài kiểm. Neon Orchestrator của Antigravity làm khu 2 và có thể viết bộ kiểm bố cục. Codex Astra review chỉ đọc sau T17A2 và T17A3, và xem lại cả các bản sửa. Không gửi ảnh Ranger, Warrior hay bản chơi cho agent nào.

**Giao việc cho Neon sao cho ít tốn token:**
- Chỉ gọi qua `agy_task.py write` với `--model gemini-pro-orchestrator-neon`. Không gọi agent mặc định, không giao yêu cầu mở.
- Trước mỗi lượt chạy `quota.py` và ghi lại số, vì `agy_task.py` chỉ tự chặn theo hạn mức 5 giờ, không xem hạn mức tuần. Ngày 20/12/2026 nhóm Gemini còn 22% tuần và 100% của 5 giờ.
- Xem cỡ gói bằng `--dry` trước. Mỗi gói 1–4 tệp, chỉ gửi đoạn cần, không gửi cả plan hay cả mã nguồn.
- Đề bài nêu đủ tệp được sửa, luật, ví dụ và cách báo lại ngắn. Claude làm xong bảng ký tự, tệp khu 1 và bộ kiểm cơ bản rồi mới giao.
- Một việc một cuộc trò chuyện. Vòng sửa dùng `--resume` và chỉ gửi danh sách lỗi.
- Model này có thể nghĩ hơn 10 phút không báo gì, nên đặt `--timeout 1800` và chạy nền. Lượt nào dừng giữa chừng thì xem tệp và hạn mức trước, không gọi lại ngay.
- Hạn mức 5 giờ cạn thì chờ. Hạn mức tuần hết thì mới chuyển phần còn lại sang Codex Sol, và ghi vào LOG.

## Kiểm chứng

- **Đi hết được:** một lượt phím ghi sẵn chạy trong Unity từ nhà sàn tới bảng kết, ngày và đêm, ở 30 và 144 FPS, cho cùng kết quả. Một lượt khác đi ngược về khu 1.
- **Rương và chìa:** chìa phát đúng một lần dù qua cửa, đổi đêm hay chết giữa chừng. Cửa đã mở không đòi chìa lại. Không có cách nào kẹt vì mất chìa.
- **Nhớ trạng thái:** qua lại cửa 50 lần, so toàn bộ trạng thái trước và sau. Số nguồn tiếng, hiệu ứng và vật trong cảnh không tăng dần.
- **Lúc đang tối:** bấm E, R, N, I, J trong lúc chuyển khu không làm chuyển hai lần hay mất đồ.
- **Máu:** đứng yên trong cóc 3 giây thì mất đúng theo nhịp 1 giây. Cóc đang trúng đòn hoặc đã tan không gây hại. Rơi nước ở nấc cuối thì Death rồi hồi đúng chỗ.
- **Bố cục:** mọi chỗ đổi cao không quá 8 px, trừ mép nước. Không hở mép khi cuộn, nền phủ kín cả bề rộng khu.
- **Hình:** ảnh hai khu trong Unity khớp bản xem Studio, lệch 0 pixel, ngày và đêm. Màu con đò đều có trong bảng đêm.
- **Tiếng:** bước trên bùn ra tiếng bùn. Nhạc không ngắt khi đổi khu, chuyển dần khi bấm N, tắt theo phím V.
- **Không hỏng cái cũ:** gói của các bản nháp T16C tới T16G giống từng byte. Chạy lại `-Effects`, `-Interface`, `-Actors`, marsh, measure. `npm test`, typecheck, `test:studio-ui`.
- **Bản chơi thật:** mở, đi hết một lượt, chụp, 0 dòng lỗi.

Agent không nghe được và không chấm hình. Đẹp, hay, vừa tay là do Owner quyết.

## Rủi ro

| Rủi ro | Cách xử lý |
|---|---|
| Giao diện, tiếng và nhân vật còn giữ vật của khu cũ sau khi đổi khu | Mỗi phần có một hàm gắn lại vào bản đồ mới. Bài thử qua lại 50 lần |
| Phím R, N, Tab đi qua `MeasureView`, không theo khóa phím hiện có | Khóa riêng các phím này trong lúc chuyển khu |
| Cóc chạm liên tục làm Ranger kẹt trong clip Hurt | 1 giây miễn thương phải dài hơn clip Hurt. Đo clip trước khi chốt số |
| Nhạc tổng hợp không hợp ý | Làm ở bước đầu tiên. Nếu cả ba bản không đạt sau hai vòng, hỏi Owner có bỏ nhạc khỏi T17 không |
| Khu 2 của Neon không đạt | Tối đa ba vòng, Claude hoàn thiện. Kết quả vẫn là số liệu có ích cho T18 |
| Hạn mức tuần của Gemini hết giữa T17B | Neon lưu tệp khu 2 ngay ở vòng đầu. Sol nhận tiếp từ tệp đó, cùng đề bài |
| Máy ít RAM | Mỗi lúc một Unity Editor. Không chạy song song với test giao diện |

## Ngoài phạm vi

Lưu xuống đĩa, màn hình tiêu đề, cài đặt, bản đồ nhỏ, kẻ địch mới, cóc đuổi theo, nội thất nhà, nhiệm vụ, thoại rẽ nhánh, đi đò. Công cụ vẽ bản đồ mới trong Studio. Nhân vật mới (T17C). Quyết định giấy phép: mọi asset giữ "Chưa rõ" tới khi Owner quyết.

Không commit pixel hay tệp tiếng. Không xóa `.cache/t16e`, `.cache/t16f`, `.cache/t16g`.

## Prompt bắt đầu T17A1

```text
Dự án LumaSprite-Studio (D:\LumaSprite-Studio, nhánh main). Trả lời tôi bằng tiếng Việt, ngắn gọn.

Đọc AGENTS.md, docs/HANDOFF.md mục 1 và 6, docs/tasks/BOARD.md, 5 mục cuối của docs/tasks/LOG.md, docs/plans/T17-stage-assembly-plan.md, và mục "Danh sách tiếng", bảng kiểm tiếng, "Đã làm (T16G1)" trong docs/plans/T16G-effects-sound-plan.md.

Tôi đã duyệt plan T17. Làm T17A1 rồi dừng ở mốc tôi chọn:
1. Con đò buộc ở bến: hai phương án, dựng trên lưới, bảng màu Mistfen, có bản đêm, nhấp nhô 1 px. Ảnh đặt cạnh bến ở 1x và phóng to, ngày, đêm, mưa.
2. Tiếng bước bùn (bốn biến thể), đáp bùn, cửa khóa, mở khóa. Mỗi tiếng ba bản A/B/C.
3. Nhạc nền thưa và chậm, ba bản A/B/C, mỗi bản có phần ngày và đêm, tối đa 30 giây, lặp liền.
4. Trang nghe out/review/t17/nghe.html mở thẳng từ đĩa, có nghe nhạc chồng lên nền đầm, nút chọn và chép kết quả.
5. Kiểm số đo theo plan, cập nhật BOARD và LOG, commit tài liệu, không push.

Quy tắc: hình do Claude dựng trên lưới, không dùng model tạo ảnh. Tiếng tổng hợp bằng mã, không tải bản thu, không dùng mô hình AI. Chép script từ .cache/t16g sang .cache/t17 rồi sửa, không sửa hay xóa .cache/t16e, t16f, t16g. Không commit pixel hay tệp tiếng. Không gửi ảnh Ranger hay Warrior cho agent khác. T17A1 do Claude tự làm, không cần gọi agent khác. Nếu cần người làm hộ thì dùng Neon Orchestrator theo mục "Phân vai", hết hạn mức tuần mới dùng Sol. Không tự nhận xét đẹp hay hay, chỉ báo số đo. Giấy phép giữ "Chưa rõ". Chưa làm T17A2.
```
