# Quy chuẩn hình chung

Dùng cho mọi nhân vật mới. Số đo chỉ tìm lỗi kỹ thuật; **chủ dự án là người duy nhất chấm đẹp hay không**. Không tự sửa nhân vật đã duyệt cho khớp bảng này.

Ngưỡng nằm trong [`assets/art-standard.json`](../assets/art-standard.json). Kiểm bằng lệnh:

```powershell
node scripts/art-check.ts                                  # mọi nhân vật
node scripts/art-check.ts out/review/<tên>                 # một bản dựng top-down
node scripts/art-check.ts --cell 64x64 idle.png run.png    # sheet nhìn ngang, tên file là tên clip
```

## Bảng luật

| # | Mục | Luật | Máy kiểm | Nguồn |
|---|---|---|---|---|
| 1 | Viền ngoài | 1 px, kín, một màu gần đen có ngả màu. Không dùng đen tuyền cho nhân vật mới | viền hở 0% | dự án, [2] |
| 2 | Mực bên trong | Chỉ quanh mắt, mặt, vũ khí. Chỗ khác dùng tông tối của vật liệu nằm gần người xem hơn | ≤ 5% mỗi clip | dự án, [2] |
| 3 | Bậc màu | Tối đa 3 bậc và 1 điểm sáng mỗi vật liệu | bằng mắt | dự án |
| 4 | Tỉ lệ bậc | Bậc giữa chiếm phần lớn. Bậc sáng nhất và tối nhất ít nhất, khoảng 10–25% mỗi bậc | bằng mắt | [1a] |
| 5 | Hai màu nằm cạnh nhau | Phải phân biệt được ở cỡ thật. Không thì gộp, hoặc đổi một màu | 0 cặp (ΔE < 8) | [2] |
| 6 | Màu hiếm | Màu dưới 1 px mỗi khung là cặn, gộp đi. Trừ điểm sáng trắng | 0 màu | dự án, [3] |
| 7 | Số màu | Tối đa 26, tính cả vũ khí và vệt chém | ≤ 26 | dự án |
| 8 | Ánh sáng | Từ trên-trái ở mọi hướng, kể cả hướng lật. Tô theo khối tròn của vật thể, không tô viền theo mép (pillow shading) | bằng mắt | [1a], [3] |
| 9 | Pixel lẻ | Pixel đứng một mình chỉ dùng cho mắt, điểm sáng, chi tiết cần thiết | ≤ 8% mỗi khung | dự án, [1b], [3] |
| 10 | Tương phản | Nhân vật tương phản mạnh, có viền, nhiều màu đậm. Nền đi được thì tương phản thấp | bằng mắt | [1c] |
| 11 | Dáng | Nhận ra nhân vật chỉ từ bóng đen. Chừa khe giữa tay và thân khi có thể | bằng mắt | [1d] |
| 12 | Hai bộ phận khác nhau | Không dùng chung một màu (mũ và râu, tay áo và áo cần mép tối) | bằng mắt | [2], [4] |

## Chuyển động

| Mục | Luật | Nguồn |
|---|---|---|
| Đi | Luôn có ít nhất một chân chạm đất. Thân thấp nhất khi hai chân xa nhau nhất | [1e] |
| Bàn chân (nhìn ngang, chéo) | Đặt xuống bằng gót, rời đất bằng mũi | [1e] |
| Bước | Khoảng dịch của bàn chân giữa các khung đều nhau | [1e], dự án |
| Giữa 5 góc | Chiều dài, bề dày tay chân, nhịp đầu và vai giống nhau. Xếp các góc thành vòng quay để soát | [1e], [4] |
| Đầu và cổ | Trong clip lặp (`idle`, `walk`, `run`, `talk`), đầu chỉ nên dời theo người, không nhấp nháy, không trượt khỏi thân. Lệnh kiểm in "nên xem lại" khi đầu đổi quá 20% pixel giữa hai khung liền nhau hoặc lệch ngang so với ngực từ 1 px. Chỉ là lời nhắc: tóc, khăn, lông mũ có thể đổi có chủ ý (T41) | dự án |
| Nhịp | Giữ lâu ở hai đầu động tác, nhanh ở giữa. Đều tăm tắp trông như máy | [4] |
| Chi tiết | Đẹp khi đứng yên mà thành nhiễu khi chạy thì bỏ | [4] |
| Tóc, khăn, balô trễ nhịp | Không dùng cho courier và thợ mỏ: Owner đã xem và không chọn (T36) | Owner |

## Nhân vật đã duyệt lệch bảng

Giữ nguyên, ghi trong `exceptions` của file JSON cùng lý do. Lệnh kiểm in "ngoại lệ" thay vì báo lệch.

"Viền đôi" chỉ là số tham khảo: hình đã duyệt có tới 7 chỗ mỗi khung ở vành mũ và lông mũ.

## Nguồn

Tóm tắt bằng lời của dự án. Không chép hình, bảng màu hay thiết kế của ai.

1. AdamCYounis, danh sách phát [Pixel Art Class](https://www.youtube.com/@AdamCYounis/playlists). Đọc qua lời thoại tự động của YouTube, chưa xem hình trong video:
   - a. [Lighting & Shading Basics](https://www.youtube.com/watch?v=u7v4uEDwW9o) (đọc hết)
   - b. [Nailing those Details!](https://www.youtube.com/watch?v=Z_AST32rrbU) (13 phút đầu)
   - c. [Top Down Style Analysis & Tutorial](https://www.youtube.com/watch?v=2JCG4fCmeHk) (14 phút đầu)
   - d. [Create More Engaging Character Sprites](https://www.youtube.com/watch?v=mdoycEGHye0) (14 phút đầu)
   - e. [8 Directional Walk, phần 1](https://www.youtube.com/watch?v=aios4kDJZsc) (30 phút đầu)
2. skeddles, [Pixel Art Outlines](https://lospec.com/articles/pixel-art-outlines) và [Using Color](https://lospec.com/articles/pixel-art-outlines-part-2-using-color), Lospec.
3. cure, [The Pixel Art Tutorial](https://gwern.net/doc/www/pixeljoint.com/ddfba8b00ecdc232df4936b61575ca99d5aba345.html), Pixel Joint (bản lưu).
4. Raymond Schlitter (SLYNYRD), [Pixelblog 55: Top Down Character Animation](https://www.slynyrd.com/blog/2025/3/24/pixelblog-55-top-down-character-animation).

Các nguồn không thống nhất về viền đổi màu theo ánh sáng: [2] khuyên dùng, [3] cảnh báo dễ thành răng cưa khi nền thay đổi. Game có cả ngày và đêm, nên dự án giữ viền ngoài một màu.
