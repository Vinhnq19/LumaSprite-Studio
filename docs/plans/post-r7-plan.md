# Sau r7: vì sao vẫn chưa đạt, và làm gì tiếp

> Ngày 2026-12-12. Claude và Codex chẩn đoán độc lập rồi phản biện chéo một vòng. Không bên nào chấm thẩm mỹ: chỉ dùng phán quyết của chủ dự án, số đo và cấu trúc lưới. Không ai mở pixel Warrior; chỉ dùng số đo trong `test/fixtures/warrior-metrics.json`.
> Số đo clip lấy bằng [`scripts/clip-metrics.ts`](../../scripts/clip-metrics.ts) (cùng hàm với fixture Warrior).

## 1. Mức chất lượng thật sau r7

- **So với Warrior trong r7:** motion 0/8, overall 1/8.
- **Lượt "hòa Warrior" của attack** là t001, lượt mở đầu phiên, chấm sau 97,6 s. Lượt đảo thứ tự (t008) Warrior thắng sau 1,6 s. Khoảng Wilson 95% của 1/2 là 9–91%, nên chưa nói lên điều gì.
- **Hai dấu hiệu nhiễu trong cùng vòng:**
  - t004 chấm trong 142 ms.
  - Run Claude–rig chọn bên trái cả hai lần ở *overall*.

  Codex lưu ý: các dấu hiệu này chưa chứng minh được mis-key hay sự thờ ơ. Chúng chỉ đủ để bắt buộc chấm lại có khởi động.
- **Thước nghiệm thu (plan §3)** cần khoảng 100 phán quyết, gặp Warrior và 2–4 pack khác, tỉ lệ thắng-hoặc-hòa ≥ 45% với cận dưới Wilson ≥ 35%. Hiện ta mới có 2 phán quyết mỗi ô và chỉ một tham chiếu (P0.4 chưa làm).

**Kết luận:** "agent vẽ > rig" (idle, attack) có bằng chứng khá. "Gần Warrior" thì chưa có bằng chứng.

## 2. Nguyên nhân, xếp theo mức tin cậy (hai bên đồng thuận)

| # | Nguyên nhân | Bằng chứng | Tin cậy |
|---|---|---|---|
| 1 | **Trần rotoscope: chuyển động bị khóa theo rig.** Brief buộc giữ pose, timing và vị trí của lớp lót. Vẽ lại sửa được *tay nghề* (attack thắng rig về overall) nhưng không sửa được *chuyển động* (attack hòa rig 2/2 về motion; rig thua Warrior về motion mọi vòng từ r1). | [agent-paint-brief.md](agent-paint-brief.md), r7 | Cao (về ràng buộc), trung bình (về hiệu ứng) |
| 2 | **Thiếu chuyển động phụ; khối không di chuyển mà pixel thì nhấp nháy.** Run: hàng 23–36 giống hệt nhau ở cả 8 frame; travel 0,72 so với 2,04 của Warrior, nhưng tỉ lệ đổi màu (flicker) lại cao hơn (0,35 so với 0,27). Idle E1: flicker 0, travel 0,19 so với 0,52; frame 04/05 trùng 00. Attack: rộng tối đa 43 px so với 55, tỉ lệ đỉnh 2,05 so với 2,75, travel 2,11 so với 4,75. Lưu ý: chỉ *tăng biên độ* thì bằng chứng yếu (E1b, có biên độ lớn hơn, hòa E1 4–4), nên cái thiếu là chất lượng chuyển động (pose chính, overlap, follow-through), không phải độ lớn. | `clip-metrics` + fixture, lưới run | Trung bình |
| 3 | **Value bị sửa quá tay.** Luật "khối tối làm neo" đẩy dark share lên 0,58–0,59 (nửa dưới 0,65–0,69), trong khi Warrior là 0,36–0,41 (nửa dưới 0,47–0,52) và rig 0,40–0,45. Thân là một khối navy gần đen (`b`, L 0,24). Khoảng cách đã đổi dấu thay vì khép lại. Chuyện "đục ở 1x" vẫn là giả thuyết. | `clip-metrics`, `e1-idle/00.txt` hàng 32–45 | Trung bình (đo được); thấp (về tác động) |
| 4 | **Quy trình một lượt, phản hồi một bit.** Mỗi clip chỉ một bản nộp, không có vòng sửa theo chủ dự án. Mỗi lượt chấm chỉ cho biết bản nào thắng, không cho biết vì sao. Họa sĩ agent chưa từng thấy "cái tốt trông thế nào": pixel Warrior bị giữ ngoài agent vì giấy phép, và chưa có pack tham chiếu nào khác. | r5–r7, plan P0.4 | Trung bình |
| 5 | Tỉ lệ cơ thể và silhouette (idle rộng 25–27 px so với 20, fill 0,50 so với 0,66). | P1 khớp số đo mà vẫn thua 12/12, nên ưu tiên thấp | Thấp |

Combo hai nhát chém của attack (giật về ở 07, vung lại ở 08) là một biến riêng, nên tách khỏi biến "tầm với" khi thử.

## 3. Kế hoạch tiếp theo

Nguyên tắc:

- Mỗi thí nghiệm đổi **một biến**.
- Vòng sàng lọc: mỗi cặp, mỗi tiêu chí (overall, motion) chấm **N = 4**, cả hai thứ tự, qua **2 phiên**, mỗi phiên mở đầu bằng **4 lượt khởi động không tính điểm**.
- Mốc "đi tiếp": ≥ 3/4 thắng (hoặc ≥ 3/4 không thua, ghi rõ ở từng mục).
- Số đo chỉ là bộ lọc vệ sinh và để báo cáo, không phải mục tiêu.

### T0 — Công cụ chấm (Codex viết, Claude review; không tốn thời gian chủ dự án)

1. **Lượt khởi động:** thêm `prepare --warmup N`, để các lượt khởi động bị loại khỏi `score`.
2. **Ghi lý do sau vòng:** sau khi chấm xong, mỗi cặp có kết quả rõ hiện một màn hình chọn 1–3 lý do từ danh sách cố định cho bên thua: cứng, nhấp nháy, đục hoặc tối, silhouette khó đọc, tỉ lệ, chi tiết rối, vũ khí hoặc smear. Thêm một cú bấm chọn "frame tệ nhất". Lưu vào `verdicts/*.jsonl`. Khoảng 2 phút mỗi vòng.
3. **`score` cảnh báo** về lượt chấm < 300 ms và về chuỗi chọn cùng một bên.

### R0 — Chấm lại r7 (chủ dự án, khoảng 5 phút)

`r8-replay`: attack Claude vs Warrior, run Claude vs rig, attack Claude vs rig. Có khởi động, phiên s2, ghi lý do. Đây là mốc chuẩn cho các vòng sau.

### R1 — Gỡ trần rotoscope cho run và attack (Claude vẽ, mỗi clip một agent)

> **Cập nhật 2026-12-12:** R1 trên run được thay bằng **vòng so sánh 5 cách vẽ** (M1 vẽ từng frame liên tiếp, M2 dựng khung xương trước, M3 phác thảo trước, M4 cắt ghép part, M5 là M3 có xem tham chiếu Warrior), theo [agent-paint-brief-v2.md](agent-paint-brief-v2.md).
>
> - Vòng chấm `r8-run-methods` gồm Warrior, B0 (`e2-run`), B1 (`e2-run` đã đổi value, tức R2) và M1–M5.
> - Hai cách đứng đầu sẽ áp sang attack ở r9.
> - Lệnh mới: `pixel-grid.ts skeleton` và `pixel-grid.ts compose`.

Brief v2: rig chỉ còn là *gợi ý*. Agent được đặt lại pose chính và timing, nhưng phải giữ số frame, hàng chân, palette và phong cách E1.

- **R1a, run có sức sống:** giữ đầu ổn định và nhún 0/1 px (bài học P1). Thêm vung tay ngược pha chân, vai lệch ±1 px, dải sash và chùm lông trễ 1 frame. Không để thân trên đông cứng.
  - Đối thủ: `e2-run` và rig.
  - Đi tiếp khi: motion ≥ 3/4 thắng `e2-run` và overall ≥ 3/4 không thua rig.
- **R1b, attack có tầm với:** anticipation sâu hơn, bước lunge ra trước, đỉnh rộng ≥ 50 px, follow-through rõ. Giữ nguyên palette và kiểu smear.
  - Đối thủ: `e2-attack`.
  - Đi tiếp khi: motion ≥ 3/4 thắng và overall ≥ 3/4 không thua.
  - Biến thể phụ: một nhát duy nhất so với combo hai nhát, chấm riêng.

### R2 — Value (rẻ, tất định)

Codex viết một phép thay màu trên lưới, không cần vẽ lại, để kéo dark share về khoảng 0,40–0,45. Ví dụ: lõi thân `b` → `w`/`c`, nửa dưới bớt `q`/`a`. Hình dạng và chuyển động giữ nguyên, nên đây là thí nghiệm đúng một biến.

- Chạy trên E1 idle và `e2-attack`, chấm với bản gốc.
- Đi tiếp khi overall ≥ 3/4 thắng.
- Nếu thắng, sửa luật value trong brief (mục tiêu khoảng 0,40, không "càng tối càng tốt").

R1 và R2 độc lập với nhau. Chạy chung một vòng chấm để tiết kiệm phút của chủ dự án.

### R3 — Cho họa sĩ agent thấy "cái tốt" (cần chủ dự án quyết)

- **Giấy phép Warrior-V1.3** (`License.txt`) cho phép dùng và sửa cho mục đích cá nhân và thương mại, cấm phân phối lại hoặc bán lại. Đưa pixel cho Claude xem làm tham chiếu (không commit, không xuất bản) có tính là phân phối lại không? **Chủ dự án quyết.** Nếu được, chỉ cho xem sheet *chuyển động* (filmstrip hoặc silhouette), và cấm sao chép thiết kế.
- **P0.4 (song song):** tìm 2–4 pack side-view 48–64 px có giấy phép mở (CC0 hoặc tương đương, cho phép dùng làm tham chiếu). Agent tìm và lập danh sách; **chủ dự án duyệt trước mỗi lần tải**. Dùng vào hai việc:
  1. làm tham chiếu thị giác cho họa sĩ agent;
  2. làm đối thủ bổ sung, để có thước nghiệm thu thật.
- Thí nghiệm: cùng một clip, họa sĩ có xem tham chiếu so với không xem, một biến.

### R4 — Một vòng sửa theo chủ dự án (thay E3)

Sau R1 và R2, lý do và "frame tệ nhất" từ T0 được đưa lại cho chính agent đã vẽ (resume bằng SendMessage) để sửa **một lần**, rồi chấm bản sửa với bản trước. Đo: tỉ lệ thắng và phút công của chủ dự án.

### Song song, phần kỹ thuật (không phụ thuộc bản vẽ nào thắng)

Làm hạ tầng "painted clip source" cho `buildPlatformerVerticalSlicePackage` và Studio, kèm chỗ lưu chuẩn `assets/characters/sallet-knight/<clip>/`. Sau đó chạy lại `run-platformer.ps1` và `run-courtyard.ps1` (còn nợ từ P1). Chọn bản vẽ nào làm chuẩn thì để sau R1/R2.

### Hoãn

Các việc sau chờ đến khi idle, run và attack có kết quả lặp lại được (thắng ở 2 phiên):

- clip mới (jump, fall, dash, hurt, death);
- hướng trái;
- Halberdier và nhân vật thứ 3;
- panel Studio.

### Điểm dừng

Nếu sau R1 + R2 + R4 mà motion với Warrior vẫn 0%:

1. ghi lại trần thực tế;
2. đưa chủ dự án chọn giữa paint-over tay trong Studio và chấp nhận mức hiện tại cho mục tiêu sản phẩm.

## 4. Thời gian của chủ dự án (ước tính)

| Bước | Phút |
|---|---|
| R0 replay | khoảng 5 |
| R1 + R2 (một vòng gộp, 2 phiên) | khoảng 2 × 6 |
| R3: quyết giấy phép, duyệt danh sách pack | khoảng 10 |
| R4 | khoảng 5 |
