# Animation trong LumaSprite Studio

Mục tiêu của bộ T11 là giúp agent chuyển nhịp, tạo hướng dẫn tư thế và xuất chính xác các lưới do artist vẽ. Dùng Balanced Knight làm mẫu. Ba động tác Forest Ranger minh họa phần can thiệp của artist. Đọc [kết quả thử và giới hạn](T11-results.md) trước khi dùng cho dự án riêng.

## Bắt đầu

Làm trong một checkout LumaSprite Studio. Cần Node hỗ trợ chạy TypeScript trực tiếp, Blender CLI, Python có Pillow và NumPy. Đã dùng Node 26.13.1, Blender 5.3.0, Python 3.13.3, Pillow 13.0 và NumPy 2.5.5. Bộ này dùng raster, PNG, GIF, pixel-grid và IK của Studio. Không cần model, API hay mạng.

Kho Git lưu script, skill, track chuyển động và profile. Ảnh và cảnh Blender được bàn giao cục bộ trong `out/review/animation-kit/T11-Studio.zip`. Khi đổi máy, giải nén vào checkout Studio mới cùng phiên bản, giữ nguyên cấu trúc. Đối chiếu `T11-SHA256.json` trước khi chạy. Nếu có file trùng đã sửa, thử ở checkout mới để bảo toàn nguồn. Giữ riêng ảnh chưa duyệt. Trong thư mục gốc Studio chạy PowerShell. Đổi đường dẫn chương trình cho đúng máy.

```powershell
$py = 'python'
$bl = 'blender'
$hero = 'assets/characters/balanced-knight'
$profile = 'assets/characters/forest-ranger/profile.json'
$work = '.cache/sprites/my-project/take-01'
New-Item -ItemType Directory -Path $work -ErrorAction Stop
node scripts/retarget-motion.ts assets/animation-library/Run.json "$hero/profile.json" $profile "$work/Run.json" "$work/guide.png"
```

Ảnh hướng dẫn đặt chân gần màu xanh, xa màu cam, chấm xanh lá là tiếp đất. Xem ảnh ở 1× trên lưới gốc. Tên file đầu ra phải mới. Thay Run bằng Idle hoặc Hurt để thử các clip khác. Màu guide không đi vào palette sprite.

## Dữ liệu của nhân vật mới

1. Chốt dáng đứng và hướng nhìn với chủ dự án. Dùng skill `sprite-pipeline` cho master, sau đó `sprite-animation` cho chuyển động. Giữ nguồn, lịch, SHA-256 và trạng thái duyệt.
2. Sao chép cấu trúc `assets/characters/forest-ranger/profile.json`. Điền id mới, canvas, pivot, height, facing, joints và palette. Đo trên lưới native. Bỏ dữ liệu QA, SHA, lịch sử duyệt và chiều dài của nhân vật trước. Mốc (0,0) ở góc trái trên, x tăng sang phải, y tăng xuống. Đo cả phụ kiện khi kiểm biên.
3. Đặt hip, neck, head và các cặp elbow, hand, knee, foot với hậu tố N gần, F xa. Foot là mắt cá. Ghi riêng hàng đế, khoảng chân chạm, hướng bàn chân, vị trí vai, lớp trước sau và neo áo. Neck → elbow gồm độ lệch vai. Đây là độ dài chiếu 2D. Phép chuyển dùng tỉ lệ độ dài giữa các mốc nghỉ và độ lệch của con so với cha. Luôn kiểm lại hướng gập, tầm với và khớp bị che.
4. Phải cùng hướng nhìn. Gắn màu vào vật liệu bằng nhóm hex RGB. Giữ tối đa ba bậc và một điểm lóe có chủ ý. Cổng N2/N4 hiện đo đúng màu #13122b và #222344 của dự án. Nếu thay màu mực, ghi hợp đồng màu mới và kiểm bổ sung. Đừng suy ra chất lượng đường viền từ N2 khi dùng mực khác.

## Dựng và sửa tư thế

```powershell
$scene = 'scripts/motion-scene.py'
& $bl -b --factory-startup --disable-autoexec "$hero/media/scenes/Hurt.blend" --python-exit-code 1 --python $scene -- build $work Run
& $bl -b --factory-startup --disable-autoexec "$work/poses.blend" --python-exit-code 1 --python $scene -- project $work
```

Mẫu này cho canvas 64 × 64. Có thể thêm tên clip sau Run khi đã tạo các JSON cùng thư mục. Lưu cảnh đầu tiên. Dùng `timeline.json` để chọn đúng key, 100 tick/s, một tick 10 ms. `projected.json` gồm phép chiếu, góc gối và độ cao mắt cá sau khi mở lại. Track gốc dùng ms. Chỉ lấy các key đã đánh dấu.

Sửa trong bản sao Blender bằng đối tượng mang tên khớp tại marker, ghi key vị trí. Các thanh link hiển thị không tự chạy theo khớp. Lưu thành `artist.blend`, trích xuất khớp rồi dựng lại liên kết trong thư mục mới. Lưu lý do từng nhóm sửa.

```powershell
& $bl -b --factory-startup --disable-autoexec "$work/artist.blend" --python-exit-code 1 --python $scene -- extract $work
& $bl -b --factory-startup --disable-autoexec "$hero/media/scenes/Hurt.blend" --python-exit-code 1 --python $scene -- build "$work/edited" Run
& $bl -b --factory-startup --disable-autoexec "$work/edited/poses.blend" --python-exit-code 1 --python $scene -- project "$work/edited"
```

## Từ pose đến pixel và GIF

Vẽ ở kích thước đích. Dùng bộ phận đã vẽ từ grid, đặt theo khớp và tạo key mới cho góc khuất, áo, mắt và giày. Không kéo giãn bitmap. Giữ bản tự động bên cạnh bản sửa. Dùng `scripts/animate.ts` khi đã có key theo preset và chỉ cần chuyển lớp. Tham khảo renderer riêng tại `examples/animation/forest-ranger/demo/paint.mjs` trong ZIP. Renderer này hiểu đúng trang phục Ranger. Thay bảng màu, lưới và hình bộ phận khi làm nhân vật khác. Hướng dẫn tư thế chung không tự thiết kế trang phục.

```powershell
node scripts/pixel-harmony.ts to-grid "$work/frames/00.png" --out "$work/00.txt"
# Chỉnh lưới rồi xuất vào thư mục revision mới, giữ đủ số thứ tự 00, 01...
node scripts/pixel-harmony.ts from-grid "$work/00.txt" --out "$work/revised/00.png"
node scripts/pack-motion.ts "$work/edited/Run.json" $profile "$work/revised" "$work/package"
& $py -I -B scripts/check-motion.py "$work/package"
```

Lệnh pack nhận thư mục khung hoặc PNG một hàng. Kiểm thời lượng chia hết cho 10 ms, kích thước, khớp, alpha 0/255, tập màu và lưới khứ hồi. Xuất PNG, TXT, sheet, GIF, motion, durations và sha256. Lệnh check đọc lại GIF từng khung, SHA, PNG và cổng G0/N1–N4. Kiểm thêm mắt, cụm, số phần rời, mép áo, đế, va chạm và mối nối. Không xóa hàng loạt điểm lẻ. Ghi lý do cho điểm giữ lại. Chỉ chủ dự án duyệt nghệ thuật.

## Thêm động tác

Sao chép cấu trúc một JSON trong `assets/animation-library/`. Thay tên, source trùng id profile, version 1, canvas, pivot, count, duration, end và lockFeet. Mỗi frame có index từ 0, ms, dy, contacts và 11 joints. Chỉ khóa cả hai chân ở động tác đứng yên. Run dùng contacts theo pha. Chuyển IK hai đoạn tại điểm tựa và kiểm lại tư thế nếu chân vươn quá tầm. Dịch chuyển thế giới không được cộng lại vào khớp. Các trường phụ kiện cần dựng riêng cho đích.

- Idle, Run dùng end loop. Hurt phát một lần và về Idle. Death giữ khung cuối. Khi xem trực tiếp GIF một lượt, việc chuyển clip do game hoặc trình xem thực hiện.
- Jump B dùng phạm vi chỉ số bao gồm cả hai đầu. 0–2 lấy đà, 3–5 lên, 6–7 chuyển, 8–10 rơi, 11–13 đáp. Chỉ lặp phần lên hoặc rơi theo trạng thái. Dùng dy đúng một lần khi hiển thị.
- Attack có ô 96 × 64, tâm x48. Giữ cảnh riêng. Dash và Slide có đường đi theo mẫu 20 ms, vẽ gió rồi bụi rồi thân. Kiểm thân tách khỏi hiệu ứng.
- Chạy kiểm thử chuyển cùng profile trước khi đổi nhân vật. Không dùng lịch 6 khung Idle làm điều kiện mặc định cho 8 khung. Không áp mốc chân y53 của Knight lên Ranger.
- Handoff gồm phiên bản, SHA, số đo, ngoại lệ, bản trước/sau, clip thật, lựa chọn trống và link dễ mở. Đặt waiting-owner nếu còn chờ duyệt.

## Phát lại và xử lý lỗi

```powershell
node --test test/retarget-motion.test.ts
& $bl -b --factory-startup --disable-autoexec --python-exit-code 1 --python scripts/motion-scene.py -- audit assets
# Sau khi giải nén ZIP ở một checkout Studio mới
& $py -I -B docs/tasks/T11/replay.py $bl
```

Replay kiểm SHA trước khi dựng. Dùng thư mục demo mới, xuất 78 khung Knight và 40 khung Ranger, so phép chiếu và sheet. Kiểm lịch sử Knight trả mã 1 khi còn ngoại lệ, replay chỉ chấp nhận đúng danh sách trong manifest. Các bước khác phải trả 0. Thiếu nguồn thì đối chiếu manifest và khôi phục từ ZIP. Nếu sai canvas, khớp hay pha chân, sửa nguồn rồi dựng lại ở thư mục mới. Không pad, crop hoặc nới ngưỡng để qua bài kiểm.

Trên máy giữ cache gốc, `docs/tasks/T11/collect.py` nhập lại nguồn có kiểm SHA. `docs/tasks/T11/bundle.py <đường-dẫn-zip-mới>` tạo gói bàn giao. Hai lệnh này chỉ phục vụ lưu trữ tại Studio gốc.
