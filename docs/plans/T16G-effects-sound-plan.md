# T16G · Hiệu ứng và âm thanh Mistfen

Trạng thái: **Owner duyệt plan và ba đề xuất ngày 19/12/2026. T16G1, T16G2, T16G3 xong. Owner cho đóng T16G cùng ngày, sau đó đã chơi thử và duyệt.** Các mục dưới "Owner đã chốt" lấy từ hai lượt phỏng vấn cùng ngày.

## Mục tiêu

Nhân vật chạm đất thì có bụi và tiếng, chém trúng thì thấy và nghe được, nhặt đồ có phản hồi, đầm lầy có tiếng nền ngày, đêm và mưa. Studio giữ hiệu ứng và âm thanh, nối chúng vào sự kiện theo khung, nghe thử được, rồi xuất trong gói Unity.

## Owner đã chốt

| Mục | Lựa chọn |
|---|---|
| Nguồn tiếng | Tổng hợp bằng mã. Không tải bản thu, không dùng mô hình AI |
| Chất tiếng | Mềm, gần tự nhiên, dựng từ tiếng nhiễu lọc. Không phải 8-bit |
| Nền | Chỉ tiếng môi trường: đầm lầy ngày, đầm lầy đêm, mưa. Chưa có nhạc, để T17 |
| Phạm vi | Cả Studio và Unity |
| Hiệu ứng hình | Bụi chân, nước bắn, tia trúng đòn, lấp lánh nhặt đồ |
| Đòn đánh | Tia lóe, cóc lóe sáng, khựng khoảng 50 ms. Không rung màn hình |
| Kiểu hình | Claude làm hai kiểu để chọn: **A** cụm bụi có viền tối như nhân vật, **B** hạt pixel rời không viền. Không dùng tạo ảnh |
| Cách duyệt tiếng | Một trang HTML cục bộ, mỗi tiếng ba bản A/B/C, bấm nghe, chọn, ghi chú, chép kết quả gửi lại |

**Đề xuất của Claude, duyệt plan là đồng ý:**
- Phím `V` đổi âm lượng 100% → 50% → tắt. Các phím khác đang dùng hết hoặc dễ nhầm.
- Bụi và nước tối theo cảnh ban đêm. Tia trúng đòn và lấp lánh vẫn sáng, giống đồng xu.
- Dùng [pixelfx](https://github.com/patch-gg/pixelfx) làm bộ mô phỏng lúc dựng hình, theo mục dưới. Không cài plugin của nó.

## pixelfx: dùng được gì

Đã đọc mã và chạy thử ngày 19/12/2026 ở commit `5294518ce7c72e48b6100a744596e0acf57f2826`, trong chế độ khóa quyền của Node.

- 244 hiệu ứng viết bằng JavaScript, giấy phép MIT, không phụ thuộc thư viện, chạy được trên Node 26. Cùng hạt giống ra cùng hình.
- Các tệp hiệu ứng và lõi đã tải để thử không đọc ghi tệp, không gọi mạng.
- **Dùng:** lõi hạt, mảnh vụn và trọng lực (`sim.js`, `math.js`, `color.js`, `painter.js`, `fx.js` trong thư mục core của pixelfx), cùng cách chia pha: bùng nhanh, tan chậm, khựng khi chạm.
- **Không dùng nguyên hiệu ứng có sẵn.** Đo bảy hiệu ứng gần nhu cầu nhất:

| Vấn đề | Số đo hoặc bằng chứng | Cách xử lý |
|---|---|---|
| Vành tròn dẹt nhìn từ trên xuống | `splash`, `ripples`, `heavy-landing` | Cảnh Mistfen nhìn ngang. Bỏ vành, vẽ gợn là vạch ngang trên mặt nước |
| Pixel trong mờ | 42–88% ở nhóm nước, bụi, đất | Chỉ giữ pixel đục. Bụi tan bằng cách nhỏ lại và vỡ ra |
| Quá nhiều màu | 1.074–1.330 màu ở nhóm nước, bụi, đất. Tia và lấp lánh chỉ 5–10 màu | Ép về bảng màu Mistfen, tối đa 4 màu mỗi hiệu ứng |
| Ánh sáng cộng thêm | Lớp `light` riêng | Tắt. Bản game không có lớp này |
| Quá to | `splash`, `heavy-landing`, `dirt-explosion` tràn ô rộng 72 px, nhân vật cao khoảng 60 px | Dựng lại ở cỡ trong bảng hiệu ứng |
| Quá dài | 1,6–3,6 giây ở nước, bụi, đất | Bụi và tia dưới 0,4 giây, nước dưới 0,8 giây |
| Chìm trên trời sáng | Tia và lấp lánh gần như mất trên nền ngày | Bắt buộc xem trên nền ngày, đêm và mưa |

Mã của pixelfx chỉ nằm ở `.cache/pixelfx/`, ghim đúng commit trên. Nếu sau này đưa đoạn mã nào vào repo, chép kèm `LICENSE`, phần Hugo Duprez trong `NOTICE.md`, và ghi `THIRD_PARTY_NOTICES.md`. Không lấy phông Patch Pixel vì phông đó không thuộc MIT. Hình dựng từ lõi này vẫn ghi nguồn trong `THIRD_PARTY_NOTICES.md`.

## Đã có, dùng lại

- Loại asset `vfx` trong Production (`src/studio/production.ts`), chưa asset nào dùng.
- Sự kiện theo khung `metadata.events`. Ông lái đò có `step` ở khung 0 và 4 của Walk, `talk`. Cóc có `step`, `hit`, `defeated`. `LumaActor.Raised` báo mỗi sự kiện đúng một lần.
- `LumaStateProp.Changed` cho cửa, rương, đèn. `MeasureView.Stepped` chạy sau mỗi bước mô phỏng 10 ms.
- Thuộc tính `surface` của tile (`wood`, `water`…), Unity đọc bằng `tile.Get("surface")`.
- Luật gói có dòng `unlit` và bản `_night`. `scripts/mistfen-night.ts` tính màu đêm.
- Bước kiểm giống từng byte với các gói cũ, từ T16F2.

**Chưa có:** kho tiếng trong dự án (`ResourceKind` chỉ nhận `rgba`, `mask`, `tile-index`), tệp `.wav` trong gói (`ValidatePackageEntryPath` chỉ cho `.png`, `.json`), sự kiện cho Ranger của người chơi (Ranger chạy bằng `MeasureSim`, không phải `LumaActor`).

## Danh sách hiệu ứng

| Hiệu ứng | Khi nào | Cỡ gợi ý | Khung |
|---|---|---|---|
| Bụi bước chân | Ranger chạy, chân chạm đất. Bản cỏ và bản gỗ | 12×8 | 4–5 |
| Bụi nhảy và đáp | Rời đất, chạm đất. Đáp lớn hơn nhảy | 28×10 | 5–6 |
| Bụi lướt | Dash và Slide, phía sau gót | 24×10 | 5 |
| Nước bắn | Ranger rơi xuống đầm, kèm gợn ngang | 32×28 | 7–8 |
| Tia trúng đòn | Chỗ hộp đòn giao với hộp trúng của cóc | 24×24 | 4 |
| Cụm bùn | Cóc tan, sự kiện `defeated` | 28×18 | 6 |
| Lấp lánh | Nhặt đồ ngoài cảnh, rương vừa mở | 16×16 | 5 |

Cỡ là điểm bắt đầu. Nếu đổi, ghi số thật vào plan.

## Danh sách tiếng

- **Bước chân:** gỗ, cỏ. Mỗi loại bốn biến thể, không phát hai lần liền cùng một biến thể. Ông lái đò có thêm tiếng gậy.
- **Ranger:** nhảy, đáp gỗ, đáp cỏ, lướt, vung kiếm, rơi nước, trúng đòn.
- **Cóc:** nhảy, kêu, trúng đòn, tan.
- **Đồ vật:** cửa mở, cửa đóng, rương mở, đèn bật, đèn tắt.
- **Vật phẩm và giao diện:** nhặt xu, nhặt đồ, uống thuốc, mở túi, đổi ô, chữ thoại.
- **Nền lặp liền:** đầm ngày, đầm đêm, mưa. Mỗi bản 16–24 giây. Mưa phát chồng lên nền.

Tệp WAV PCM 16-bit, mono, 44,1 kHz. Dựng từ mã có hạt giống cố định, nên chạy lại ra cùng SHA.

## Việc cần làm

**T16G1 · Hình và tiếng mẫu (dừng ở mốc Owner chọn)**
1. Tải pixelfx đúng commit vào `.cache/pixelfx/`. Viết bộ dựng ở `.cache/t16g/`, xuất khung PNG đã ép bảng màu, rồi sửa tay trên lưới.
2. Làm bảy hiệu ứng theo kiểu A và kiểu B. Đặt vào cảnh `house-5` ở 1× và phóng to, trên nền ngày, đêm và mưa, đúng chỗ chân và đúng nhịp clip. Kèm GIF. Ảnh có Ranger chỉ xem cục bộ.
3. Viết bộ tổng hợp tiếng bằng Node, không thêm thư viện. Mỗi tiếng ba bản A/B/C khác nhau rõ. Ba tiếng nền cũng có ba bản.
4. Dựng trang nghe `out/review/t16g/nghe.html`, mở thẳng bằng trình duyệt, không cần máy chủ. Có nút nghe, chọn A/B/C hoặc "làm lại", ô ghi chú, thanh âm lượng, phần nghe khớp hình (chạy trên gỗ, chạy trên cỏ, chém cóc, rương), nút chép kết quả.
5. Kiểm kỹ thuật, không chấm hay dở: bảng dưới.
6. **Dừng:** Owner chọn kiểu hình và từng tiếng. Vòng sau chỉ làm lại tiếng bị đánh dấu.

| Kiểm tiếng | Ngưỡng |
|---|---|
| Đỉnh | ≤ −3 dBFS, không mẫu nào bị cắt |
| Đầu và cuối tiếng ngắn | Về 0, không lệch một chiều, không tiếng "tách" |
| Chỗ nối vòng lặp | Bước nhảy không lớn hơn bước thường trong cùng tiếng. Độ to hai bên lệch ≤ 1 dB |
| Cùng nhóm (bốn biến thể bước) | Độ to lệch ≤ 2 dB |
| Dựng lại | Cùng SHA |

**Đã làm (T16G1)**

- Cỡ giữ như bảng hiệu ứng. Thời lượng thật: bước chân 250 ms, nhảy 310, đáp 370, lướt 350, nước 730, tia 210, bùn 380, lấp lánh 340. Kiểu A tối đa 4 màu kể cả viền, kiểu B tối đa 4 màu.
- Hình: `.cache/t16g/fx.mjs` (lõi pixelfx, chạy bằng `--permission`) ra lưới ở `raw/`, `edit.mjs` giữ các khung sửa tay rồi ghi `fix/`. Chỉ sửa trong `edit.mjs`, vì nó chép lại `raw/` mỗi lần chạy. `stage.ts` đặt vào cảnh, `pack.py` đóng GIF.
- Tiếng: `synth.mjs` và `sounds.mjs`, 28 tiếng, 102 tệp ở `.cache/t16g/wav/`. Độ to cân theo phần trên 150 Hz. `check-wav.mjs` đo, `mutate.mjs` thử bộ đo bằng tệp hỏng.
- Trang: `page.html` và `page.mjs` ghép thành một tệp `nghe.html`. `ui-test.mjs` mở trang từ đĩa bằng Chrome và bấm thử.
- Mốc thời gian dùng lại được ở T16G3: bàn chân chạm đất ở khung 3 và 7 của Run, bụi đặt trước pivot 6 px. Đòn trúng từ 500 ms của Attack. `defeated` ở 580 ms của Defeat.
- Các script này nằm trong `.cache`, không commit. Ghi nguồn pixelfx vào `THIRD_PARTY_NOTICES.md` khi hình được đưa vào dự án ở T16G2.

**Đã chọn (19/12/2026).** Owner nghe và thấy các tiếng ổn, giao Claude tự chọn. Claude chọn theo số đo, không theo cảm nhận (`.cache/t16g/choose.ts`, kết quả ở `picks.json`). Owner đổi lúc nào cũng được.

- Tiếng: bỏ bản phải hạ âm lượng vì đỉnh hoặc quá dài so với chỗ dùng, rồi lấy bản có trung tâm phổ ở giữa.
  - A: nhảy, đáp gỗ, lướt, trúng đòn, cóc nhảy, cóc kêu, cóc trúng đòn, cửa mở, rương mở, đèn tắt, nhặt đồ, đổi ô, chữ thoại.
  - B: rơi nước, đèn bật, nhặt xu, uống thuốc, mở túi, đầm ngày, đầm đêm, mưa.
  - C: bước gỗ, bước cỏ, gậy, đáp cỏ, vung kiếm, cóc tan, cửa đóng.
- Hình: kiểu **A** (có viền). Owner xác nhận ngày 19/12/2026. A có 69,7% pixel nổi trên nền (tương phản từ 1,5), B 67,7%, tính trên ngày, đêm, mưa. Hai kiểu gần ngang nhau, đổi sang B chỉ cần sửa `look` trong `picks.json` rồi chạy lại script.

**T16G2 · Studio**
1. Dự án giữ được tiếng: kho tệp WAV theo SHA trong `.pxl/resources/`, kèm tên, giấy phép, nguồn, lặp hay không, âm lượng. Kiểm đầu tệp và giới hạn dung lượng khi nhập. Lưu, mở lại, Undo, xóa.
2. Bảng nối: sự kiện (và `surface` nếu có) → hiệu ứng, danh sách tiếng, âm lượng, độ lệch cao độ. Một bảng cho cả dự án, có thể ghi đè theo asset.
3. Production Workspace: xem hiệu ứng, nghe tiếng, sửa bảng nối, phát clip kèm hiệu ứng và tiếng ở đúng khung. Đặt sự kiện vào khung hình ngay tại đây vì hiện chưa có chỗ sửa.
4. Gói Unity: `sounds/*.wav` và phần `cues` trong manifest, kèm SHA. Gói không có tiếng và hiệu ứng phải giống từng byte với trước.
5. Một script mới `mistfen-vfx.ts`, cạnh các script Mistfen khác, đưa hình và tiếng đã duyệt vào bản nháp Mistfen mới.
6. API cho agent: xem và nối được, không tự duyệt.

**Đã làm (T16G2)**

- `src/studio/sound.ts`: đọc và ghi WAV, luật chọn dòng nối (`findCue`: asset và mặt đất, rồi asset, rồi mặt đất, rồi chung), biến thể không lặp liền (`nextTake`), sự kiện theo thời gian (`eventsBetween`). T16G3 viết lại ba luật này trong C# và đối chiếu.
- Tiếng nằm ở `.pxl/resources/<sha>.wav`, thông tin ở `production.sounds`, bảng nối ở `production.cues`. Tiếng có dấu duyệt riêng theo SHA: thay tệp là phải duyệt lại. Tệp không còn ai gọi được dọn sau một ngày, kể cả trong lịch sử.
- Collection có `cues: true` thì gói Unity mang `sounds/*.wav`, `sounds` và `cues` trong manifest. `effect` và `asset` là mã trong gói, hiệu ứng đi như một prop. Năm bản nháp cũ cho gói giống từng byte trước và sau.
- Không cần luật `unlit` cho tia và lấp lánh: ba màu sáng của chúng đã giữ nguyên trong bảng màu đêm, giống đồng xu. Chỉ viền tối đi một chút.
- Tab **Tiếng và sự kiện** trong Production Workspace: nhập, nghe, duyệt, thay, xóa tiếng; sửa bảng nối; đặt sự kiện vào khung; phát clip kèm hiệu ứng và tiếng.
- Agent: `sounds.list`, `cue.set`, `cue.remove`. Không thêm, thay hay duyệt được tiếng.
- `scripts/mistfen-vfx.ts` tạo bản nháp `.cache/t16g/draft-KaLE2K`: 9 hiệu ứng, 34 tiếng, 31 dòng nối, đều chưa duyệt. Ông lái đò có thêm sự kiện `cane`.
- Sự kiện game phải tự báo ở T16G3: `step`, `jump`, `land`, `dash`, `slide`, `swing`, `splash`, `hurt` của Ranger; `strike` và `croak` của cóc; `door-open`, `door-close`, `chest-open`, `lamp-on`, `lamp-off`; `pickup`, `pickup-coin`, `potion`, `bag-open`, `slot`, `talk-letter`; `ambient-day`, `ambient-night`, `ambient-rain`.

**T16G3 · Unity (dừng ở mốc Owner chơi thử)**
1. Bộ nhập nhận `.wav`, kiểm SHA và kích thước, đặt cách nén (ngắn: PCM, nền: Vorbis), giữ GUID khi nhập lại.
2. Bộ phát dùng chung: giữ sẵn một số hiệu ứng và nguồn tiếng để dùng lại, phát theo `cues`. Hiệu ứng tách khỏi hình nhân vật, ngắt clip không kéo theo hiệu ứng đang chạy.
3. Ranger: lấy khung chạm chân từ chính clip Run (đo hàng chân, không đoán), đổi trạng thái cho nhảy, đáp, lướt, và `Sim.Falls` cho rơi nước. Không sửa luật chuyển động của `MeasureSim`.
4. Trúng đòn: tia tại chỗ giao hai hộp, cóc lóe một màu sáng, bỏ qua 5 bước mô phỏng (50 ms). Mặc định bằng 0 để bài đo T15 không đổi. Phím bấm trong lúc khựng không bị mất.
5. Nền: chuyển ngày sang đêm và bật tắt mưa bằng cách chuyển dần, không cắt ngang. Tiếng xa nhân vật nhỏ dần.
6. `run-marsh.ps1 -Effects`, dùng `.cache/t16g`, bản chơi `.cache/t16g/play/LumaMarsh.exe`.
7. **Dừng:** Owner chơi thử và nghe thật.

**Đã làm (T16G3)**

- Gói vào dự án Unity: `LumaSpritePackage` nhận `sounds/*.wav` (chỉ WAV mono 16-bit 44,1 kHz như Studio ghi), kiểm bảng nối trỏ đúng tiếng, hiệu ứng và asset. `LumaCueBuilder` đặt cách nén (ngắn: PCM nạp sẵn, nền: Vorbis) và tạo `Cues/cues.asset` (`LumaCueTable`). GUID giữ nguyên khi nhập lại và khi nhập bản đã đổi tên.
- `LumaCuePlayer`: tối đa 24 hiệu ứng và 16 tiếng ngắn cùng lúc, hết chỗ thì thay cái cũ nhất. Hiệu ứng nằm riêng trong cảnh, có đồng hồ riêng. Nền chuyển dần trong 1,5 giây. Tiếng giữ nguyên tới 96 px và tắt hẳn ở 360 px.
- `MarshCues`: báo sự kiện của Ranger, cóc, ông lái đò, cửa, rương, đèn và giao diện. Bước chân lấy từ số đo chân chạm đất đã có trong dữ liệu T15 (khung 3 và 7 của Run). Tiếng vung kêu trước lưỡi kiếm 60 ms.
- Trúng đòn: tia ở chỗ giao hai hộp, cóc lóe một màu trong viền tối (`LumaFlash`), `MeasureView.Freeze(5)`. Không ai gọi thì mô phỏng chạy y như cũ. Phím nhả rồi bấm lại trong lúc khựng được tính là lần bấm mới.
- Phím **V**: âm lượng 100%, 50%, tắt. Dòng báo hiện ở góc phải trên 1,4 giây.
- Bản nháp được tạo lại với cùng hình và tiếng. Ô cỏ, ô bùn và sàn gỗ trước đây chưa ghi `surface` nên bước chân không biết mình đang ở đâu. Giờ đã ghi, không đổi pixel nào. Bùn và đất lẫn dùng tiếng cỏ. Bảng nối có 34 dòng; lấp lánh của rương chuyển sang lúc nắp mở hẳn (`chest-full`).
- Cảnh `house-5` có sàn liền khối nên không rơi xuống nước được. Tiếng và hình nước được thử ở bản đồ đầm lầy trong bài thử Unity; Owner sẽ gặp nó khi ghép màn T17.
- Bản nháp nay ở `.cache/t16g/draft-6dae7C`. `scripts/mistfen-vfx-check.ts` ghi dữ liệu để Unity đối chiếu và 12 gói nhỏ để thử bộ nhập, 11 gói có một lỗi.
- Chạy lại: `pwsh -NoProfile -File integrations/unity/marsh/run-marsh.ps1 -Effects` (thêm `-SkipBuild` để chỉ thử).

## Kiểm chứng

- Mỗi sự kiện phát đúng một lần khi lặp clip, đổi clip giữa chừng, chạy 30 và 144 FPS, và khi bước thời gian dài.
- Rương chỉ lấp lánh và kêu lúc mở. Nhập lại gói hay tải lại cảnh không phát tiếng.
- Bước trên gỗ ra tiếng gỗ, trên cỏ ra tiếng cỏ. Đứng sát mép hai loại vẫn chỉ một tiếng.
- Hình hiệu ứng trong Unity khớp Studio từng pixel, cả ngày và đêm. Chỉ có màu trong bảng.
- Khựng đúng 50 ms và mô phỏng T15 cho kết quả như cũ khi tắt khựng.
- Chạy lại toàn bộ lượt Unity cũ, gồm `-Interface`. `npm test`, typecheck, `test:studio-ui`.
- Mở bản chơi thật và chụp. Chạy không có thiết bị âm thanh không được lỗi.
- Codex review chỉ đọc cho T16G2 và T16G3. Người viết không tự xác nhận bản sửa của mình.

**Agent không nghe được tiếng.** Mọi kết luận về tiếng chỉ dựa trên số đo. Việc nghe hay hoặc khớp là của Owner.

## Ngoài phạm vi

Nhạc, lồng tiếng, trình soạn âm thanh, rung màn hình, hiệu ứng phép thuật, hiệu ứng thời tiết mới. Không cài plugin pixelfx, không đăng gì lên Patch.

## Sau T16G

T17 lắp màn chơi hai màn hình từ mọi thứ T16B–T16G, rồi T18 đóng gói.
