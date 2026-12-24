# LumaSprite Studio

Tiếng Việt · [English](README.en.md)

Xưởng làm asset pixel art cho game 2D, chạy ngay trên máy bạn: vẽ, làm animation, ghép tilemap, quản lý phiên bản rồi xuất gói sang Unity. Agent (Claude Code, Codex, Antigravity) có thể cùng sửa hình, bạn là người duyệt.

![Cảnh đầm Mistfen ban ngày rồi ban đêm có mưa: nhà sàn, ông lái đò cầm đèn và cóc đầm](docs/brand/mistfen-scene.gif)

Cảnh trên dựng hoàn toàn trong Studio: địa hình tự ghép ô, nhà sàn và đạo cụ, nền nhiều lớp có sương, mưa, nước động, hai bảng màu ngày và đêm, nhân vật có chuyển động. Cùng gói đó đã nhập và chơi thử trong Unity.

## Đã làm được gì

| | | | |
|---|---|---|---|
| **Ông lái đò** · 64×64 | ![Đứng](docs/brand/ferryman-idle.gif) | ![Đi](docs/brand/ferryman-walk.gif) | ![Nói](docs/brand/ferryman-talk.gif) |
| **Thợ rèn đầm** · 64×64 | ![Đứng thở](docs/brand/smith-idle.gif) | ![Chạy](docs/brand/smith-run.gif) | ![Nhảy](docs/brand/smith-jump.gif) |
| **Cóc đầm** · 48×40 | ![Nhảy](docs/brand/bog-toad-move.gif) | ![Trúng đòn](docs/brand/bog-toad-react.gif) | ![Gục](docs/brand/bog-toad-defeat.gif) |
| **Forest Ranger** · 96×64 | ![Đứng](docs/brand/ranger-idle.gif) | ![Chạy](docs/brand/ranger-run.gif) | ![Đánh](docs/brand/ranger-attack.gif) |
| **Courier** · 96×96, nhìn từ trên xuống | ![Đi](docs/brand/courier-walk.gif) | ![Chạy](docs/brand/courier-run.gif) | ![Chém](docs/brand/courier-attack.gif) |

![Courier đi đủ 8 hướng](docs/brand/courier-8-directions.gif)

- **Nhân vật top-down** đứng, đi, chạy và đánh đủ 8 hướng từ một ảnh mẫu 5 góc. Tay chân vẽ từ một bộ khớp chung nên nhịp bước khớp nhau ở mọi hướng. Nhập vào Unity là có sẵn nhân vật điều khiển được, có va chạm và được vẽ đúng trước hay sau vật. Cách làm: skill [`topdown-character`](.claude/skills/topdown-character/SKILL.md).
- **Nhân vật** có điểm chân, điểm tay, hộp trúng đòn và sự kiện gắn theo từng khung. Trong Unity chúng đi dạo, nói chuyện, trúng đòn, chân trụ lệch không quá 1 px giữa hai khung.
- **Đạo cụ** có trạng thái: cửa, rương, đèn bấm là đổi.
- **Địa hình** tự chọn cạnh và góc, có dốc, nửa bậc và va chạm.
- **Ngày và đêm** đổi bằng bảng màu, ánh đèn và cửa sổ vẫn sáng.

Mở Studio là thấy ngay các mẫu này trên **Kệ Mẫu**:

![Sảnh Dự Án với Kệ Mẫu: Forest Ranger, ông lái đò, thợ rèn đầm, cóc đầm, rương và đất phủ cỏ](docs/brand/studio-shelf.png)

![Xưởng Vẽ đang mở ông lái đò: canvas, bảng màu, layer và khung hình](docs/brand/studio-editor.png)

## Chơi được trong Unity

**[Chơi thử trong trình duyệt](https://vinhnq19.github.io/LumaSprite-Studio/)** (cần máy tính có bàn phím)

![Một lượt chơi: khu nhà sàn ban ngày, qua cửa nhà bến sang khu hai ban đêm](docs/brand/mistfen-play.gif)

Đây là đoạn quay thật màn chơi Mistfen trong Unity, dài 23 giây, mọi hình ảnh đều xuất từ Studio.

- Hai khu cuộn ngang nối qua cửa nhà bến, những gì đã làm vẫn giữ nguyên khi quay lại.
- Chạy, nhảy, đánh, tự bước lên bậc 8 px và dốc.
- Trò chuyện với ông lái đò.
- Cóc đầm biết nhảy, gây sát thương và có thể bị đánh bại.
- Rương cho xu và chìa khóa, chìa mở cửa nhà bến, nhặt được xu và bình thuốc.
- Thắp đèn ở bờ bên kia là xong màn, hiện thời gian và số xu.
- Ngày và đêm, mưa, sương, nước động, nhạc nền, tiếng bước chân và hiệu ứng trúng đòn; HUD, túi đồ và lời nhắc vẽ bằng bộ giao diện của Studio.

Mã game nằm ở `integrations/unity/marsh`, bản web dựng bằng `run-marsh.ps1 -Areas -Web`; dữ liệu hình và tiếng chỉ có trên máy của chủ dự án nên bản clone mới chưa dựng lại được game.

## Bắt đầu

Cần Node.js 22.18 trở lên.

```sh
git clone https://github.com/Vinhnq19/LumaSprite-Studio.git
cd LumaSprite-Studio
npm ci
npm run studio
```

Mở địa chỉ hiện trong terminal, mặc định là `http://127.0.0.1:4321/`. Trên Windows có thể chạy [start-studio.bat](start-studio.bat) sau khi `npm ci`, trình duyệt sẽ tự mở. Bấm **EN** trên thanh trên cùng để đổi giao diện sang tiếng Anh.

Dự án lưu trong thư mục `projects/` của nơi bạn chạy lệnh. Đổi chỗ lưu hoặc cổng:

```sh
npm run studio -- --root D:/MyGame/art --port 4400
```

## Làm một asset từ đầu đến Unity

1. **Sảnh Dự Án:** mở một mẫu trên Kệ Mẫu, tạo dự án trống hoặc nhập PNG / sprite sheet.
2. **Xưởng Vẽ:** vẽ theo layer và khung, đặt tag cho từng animation, dọn màu rải rác, kiểm lỗi nét bằng **Linter**.
3. **Bản đồ** và **Tileset từ vật liệu:** tạo tileset rồi ghép màn chơi. Mỗi ô đặt được va chạm, dốc và nửa bậc.
4. **Sản xuất:** phân loại asset, gom vào một collection, điền nguồn và giấy phép, rồi bấm **Duyệt nội dung hiện tại**.
5. **Xuất gói Unity:** chọn collection và tải ZIP. Gói chỉ nhận asset đã duyệt. Muốn thử sớm thì bật **Xuất bản nháp**, bản nháp nằm ở thư mục `-draft` riêng.

Đổi tên asset hay thay bằng phiên bản mới không làm đứt liên kết trong Unity. Danh sách **Lần xuất gần đây** báo "Đã cũ" khi asset đã đổi sau lần xuất.

## Nhập vào Unity

Đã kiểm với Unity 6000.3.21f1 và URP 17.3.0, cần thêm package `com.unity.2d.sprite` và `com.unity.2d.tilemap`.

1. Chép hai thư mục `integrations/unity/Runtime` và `integrations/unity/Editor` vào `Assets/` của dự án Unity.
2. Trong Unity, chọn **LumaSprite → Import Studio Package...** rồi chọn ZIP.
3. Asset nằm ở `Assets/Resources/LumaSprite/<mã collection>`. Tileset thành các ô trong `Tiles/`, bản đồ của cảnh thành prefab Tilemap có va chạm trong `Maps/`. Lần sau nhập lại đúng thư mục đó là cập nhật.

## Dùng với agent

Studio có máy chủ MCP để agent đọc và vẽ từng pixel, kiểm nét và xem ảnh kiểm tra. Ví dụ cấu hình:

```json
{
  "mcpServers": {
    "lumasprite": {
      "command": "node",
      "args": ["D:/LumaSprite-Studio/bin/lumasprite.js", "mcp", "--root", "D:/LumaSprite-Studio/projects"]
    }
  }
}
```

Agent cũng đọc và sửa được bản đồ ghép ô: nhờ "đào một cái hố giữa khu 1", agent đặt lại ô, mép đất tự ghép, rồi xem ảnh kết quả.

Công cụ MCP ghi thẳng vào dự án, không qua bước duyệt. Nên **Sao lưu ZIP** trước khi giao việc lớn.

Muốn duyệt trước khi ghi thì giao việc ngay trong Xưởng Vẽ:

1. Chọn layer, khoanh vùng nếu chỉ muốn sửa một phần, rồi bấm **Nhờ agent sửa**. Agent không sửa được pixel ngoài vùng đó. Với tileset, vùng chọn tính theo trọn ô.
2. Trên trang giao việc, ghi yêu cầu và chọn Claude, Codex hoặc Antigravity. Xem đề xuất, giữ phần bạn muốn.
3. Bấm **Đưa về Xưởng Vẽ** rồi **Nhận vào layer**. Pixel bạn vẽ sau khi giao được giữ nguyên, và một lần Hoàn tác là trở lại như cũ.

Cần cài sẵn và đăng nhập công cụ dòng lệnh của agent đó.

Để tự sửa một động tác, chọn nó ở ô **Tag phát** rồi bấm **Chỉnh animation**. Trang mở đúng layer và các khung của động tác đó, sửa xong thì đưa về như bước 3. Trang này sửa được pixel và thời lượng từng khung (ô **Đặt nhịp**, bước 10 ms). Agent thì chỉ sửa pixel. Thời lượng là của cả khung, nên đổi cho mọi layer. **Nhờ agent sửa** cũng chỉ giao động tác đang chọn, nên nhân vật trên 64 khung vẫn giao được từng động tác. Khi chưa mở dự án nào, **Chỉnh animation** mở các clip mẫu, nhưng ảnh nguồn của chúng không có trong repo.

Quy trình chi tiết: [docs/AGENT_GUIDE.md](docs/AGENT_GUIDE.md). Các lệnh khác: `node bin/lumasprite.js --help`.

## Phát triển

| Lệnh | Việc |
|---|---|
| `npm run check` | Kiểm kiểu và chạy test Node |
| `npm run test:studio-ui` | Test giao diện, cần Google Chrome và `npm run build` trước |
| `npm run build` | Dựng lại `dist/` |
| `integrations/unity/run-courtyard.ps1`, `run-platformer.ps1` | Test trong Unity, cần Unity cài sẵn |

Mã nguồn: `src/` (lõi và máy chủ), `studio/` (giao diện), `integrations/unity/` (bộ nhập Unity), `scripts/` (công cụ dòng lệnh), `test/`.

Agent làm việc trong repo này đọc [AGENTS.md](AGENTS.md) trước, sau đó [bảng công việc](docs/tasks/BOARD.md) và [bàn giao](docs/HANDOFF.md).

## Giới hạn hiện tại

- Mới tập trung vào game nhìn ngang. Bộ Mistfen đã có địa hình, [nhà sàn và đạo cụ](docs/tasks/T16C-handoff.md), nền nhiều lớp, hai NPC và một sinh vật, vật phẩm, giao diện, hiệu ứng và âm thanh. Thợ rèn đầm chưa có bản đêm và chưa đưa vào Unity.
- Mỗi lần chỉ giao agent được một layer, vùng tối đa 128×128 px. Agent sửa pixel, không thêm khung hay đổi pivot.
- Tilemap trong Unity có ô động (nước Mistfen), và mới thử với bộ render mặc định.
- Điểm gắn, hộp và hành động của nhân vật đặt bằng script hoặc Agent API, chưa có công cụ trong Xưởng Vẽ.

## Giấy phép và báo lỗi

**Mã nguồn:** MIT kèm Commons Clause ([LICENSE](LICENSE)). Bạn được dùng, sửa và chia sẻ miễn phí, kể cả dùng Studio để làm game của mình, nhưng không được bán Studio hay dịch vụ dựa trên nó.

**Hình và tiếng:** giữ mọi quyền ([LICENSE-ART.md](LICENSE-ART.md)). Các mẫu trên Kệ Mẫu và hình trong trang này (Forest Ranger, ông lái đò, thợ rèn đầm, cóc đầm, đạo cụ, tile và nền Mistfen) là hình của dự án: bạn xem và thử trong Studio được, nhưng không được dùng lại trong sản phẩm khác. Hình bạn tự vẽ bằng Studio là của bạn. Khuôn hiệp sĩ 64×64 và bộ đạo cụ RPG cũ là CC0. Xem [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).

Khi báo lỗi bảo mật, kèm phiên bản Node, hệ điều hành, các bước tái hiện và che token hay dữ liệu cá nhân.
