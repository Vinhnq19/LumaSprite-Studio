# Hand-off log

Newest entries at the bottom. Format in AGENTS.md. Never rewrite old entries.

Older entries (up to 2026-12-20) were removed in T18. They are in the git tag `truoc-don-dep`.

## 2026-12-20 09:21 · Claude · T17A1
- Done: hai con đò dựng trên lưới (bốn khung, ngày, đêm, mưa, hai chỗ buộc), tiếng bước bùn, đáp bùn, cửa khóa, mở khóa, ba bản nhạc có phần ngày và đêm, trang chọn `out/review/t17/nghe.html`. Script và tệp tiếng ở `.cache/t17`, không commit. Không gọi agent khác. Không sửa mã dự án, không sửa `.cache/t16e` tới `.cache/t16g`.
- Checks: 27/27 tệp tiếng đạt, dựng hai lần cùng SHA, bộ đo chặn 18/18 ca cố ý hỏng. Nhạc nhỏ hơn nền đầm 4,3 tới 4,7 dB, nốt lệch tối đa 1,1 cent. Con đò: 0 màu ngoài bảng, pixel lẻ 6,5% và 4,6%, cọc đứng yên ở cả bốn khung. Trang mở từ đĩa bằng Chrome: 12 bản tiếng ngắn và 6 đoạn nhạc phát được, chuyển ngày đêm, chép, tải lại, 0 lỗi, 0 yêu cầu mạng, không tràn ở 380 px. Test tài liệu đạt 25/25. Không chạy `npm test` đầy đủ hay Unity vì chưa sửa mã.
- Notes: agent không nghe được, chỉ đo. Không có review độc lập.
- State: waiting-owner — chờ Owner chọn con đò, từng tiếng và nhạc. Chưa push.
- Next: Owner gửi lại kết quả chép từ trang. Chỉ làm lại mục bị đánh dấu. T17A2 có thể bắt đầu trước, trừ phần đưa hình và tiếng vào.

## 2026-12-20 09:50 · Claude · T17A2
- Done: Owner chọn đò A, nhạc B, bước bùn C, đáp bùn A, cửa khóa A, mở khóa C. Nối cửa giữa hai cảnh trong dữ liệu Studio, Production Workspace, `scene.place` và gói Unity (`src/studio/production.ts`, `src/node/studio/production-worker.ts`, `studio/pixel/production-workspace.ts`). Bộ đọc và kiểm bố cục bằng chữ `scripts/mistfen-layout.ts`, script dựng `scripts/mistfen-areas.ts`, khu 1 ở `scripts/mistfen-areas/area-1.txt`. Bản nháp mới trong `.cache/t17`, gói ở `.cache/t17/unity-in/`, ảnh ở `out/review/t17/area-1-*.png`. Khu 2 trong commit này chỉ là khung trống để cửa có nơi dẫn tới.
- Checks: `npm test` 494 ca, 492 đạt, 0 lỗi, 2 TODO cũ. Typecheck đạt. Test giao diện 107 ca: 105 đạt, 2 ca của `agent-layer.spec.ts` quá 5 giây khi máy chạy ba phần cùng hai agent; chạy lại riêng thì đạt. 41 gói của sáu bản nháp T16C tới T16G giống từng byte giữa mã cũ và mã mới. Chưa chạy Unity: bộ nhập chưa đọc `link`.
- Review: Neon Orchestrator viết test bố cục (5/5 đạt ngay lần đầu, khoảng 1% hạn mức tuần). Codex Astra review chỉ đọc hai lượt: 12 điểm, sửa 8, giữ 4 có lý do; lượt hai còn một điểm về test đã sửa, một điểm báo nhầm, một điểm không sửa vì đã có phép so khác.
- State: T17A2 done. T17B in progress. Chưa push.
- Next: nhận tệp khu 2 của Neon, chạy `node scripts/mistfen-layout.ts scripts/mistfen-areas/area-2.txt`, dựng ảnh, thử đổi một vật liệu và một đạo cụ, rồi dừng cho Owner xem bố cục.

## 2026-12-20 09:57 · Claude, Neon Orchestrator · T17B
- Done: Neon dựng khu 2 từ đề bài bằng chữ (`scripts/mistfen-areas/area-2.txt`), một lượt, không gửi ảnh. Claude kiểm, dựng bản nháp `.cache/t17/draft-JZHYd3`, xuất hai gói và ảnh ngày, đêm, mưa. Thử đổi cỏ thành bùn và biển thành thùng ở khu 2 trên bản sao.
- Checks: bộ kiểm bố cục đạt ngay lượt đầu, test bố cục 5/5. Thử thay: nét sửa tay và vật đã dời còn nguyên, khu 1 giống từng byte. Số liệu ở plan: 13 phút 15 giây, khoảng 1% hạn mức tuần, 9 loại vật dùng lại, 0 vẽ mới, 0 chỗ sửa tay. Test tài liệu đạt 25/25. Không chạy lại `npm test` đầy đủ vì chỉ đổi tệp bố cục.
- Notes: chưa đi thử bằng nhân vật thật. Bộ kiểm chỉ tính bậc, khoảng nước và chỗ đứng.
- State: waiting-owner — chờ Owner duyệt bố cục hai khu. Chưa push.
- Next: Owner duyệt thì làm T17A3 (Unity đọc `link`, đổi khu, nhớ trạng thái, luật chơi, bản chơi).

## 2026-12-20 10:52 · Claude, Neon Orchestrator · T17A3
- Done: Owner duyệt bố cục hai khu. Unity đọc chỗ nối cửa (`LumaDoor`), `MarshStage.cs` giữ luật đoạn chơi (đổi khu, nhớ trạng thái, chìa, máu, hồi lại, bảng kết), `run-marsh.ps1 -Areas`, `scripts/mistfen-areas-check.ts`. Sửa ba lỗi gặp khi thử: kẹt ở chân dốc khu 1 (đổi dốc thành bậc), đèn đích ngoài tầm với, thứ tự vẽ đạo cụ. Bản chơi `.cache/t17/play/LumaMarsh.exe`.
- Checks: `-Areas` 22/22, mọi lượt Unity cũ đạt với số ca như trước. `npm test` 494 ca, 492 đạt, 0 lỗi, 2 TODO cũ (chạy trước khi đổi dốc thành bậc, sau đó chạy lại test bố cục 6/6 và test tài liệu). Typecheck đạt. Bản chơi thật 0 dòng lỗi.
- Notes: Codex Astra review hai lượt, sửa 15 trong 20 điểm, các sửa lượt hai chưa xem lại. Owner dặn lỗi không ảnh hưởng task thì bỏ qua. Không chạy `test:studio-ui` vì giao diện Studio không đổi.
- State: waiting-owner — chờ Owner chơi thử. Chưa push.
- Next: Owner duyệt thì làm T17A4 (quay lượt chơi, đóng tài liệu). Sau đó T17C hoặc T18.

## 2026-12-20 11:17 · Claude · T17 đóng
- Done: Owner chơi thử và duyệt. T17A4: quay lượt chơi ngày và đêm kèm nhật ký sự kiện trong `.cache/t17/film/` (cục bộ), thêm bài `FilmOfTheWholeStage`, đóng tài liệu T17.
- Checks: bài kiểm đoạn chơi 23/23 (gồm bài quay). Test tài liệu đạt. Không dựng lại bản chơi vì chỉ đổi mã bài kiểm.
- State: done. Chưa push.
- Next: Owner chọn T17C (nhân vật khác dáng Ranger) hoặc T18 (đóng gói). Cả hai cần phỏng vấn và plan trước.

## 2026-12-20 11:42 · Neon Orchestrator, Claude · T17C1
- Done: Owner chọn thợ rèn đầm thấp đậm, dựng từ concept, duyệt hình trước, kết quả là ba clip và trang duyệt, Neon làm toàn bộ phần sáng tạo. Neon viết ba thiết kế và nhóm màu, Antigravity tạo ba ảnh. Plan plan T17C, trang chọn `out/review/t17c/chon-hinh.png`.
- Checks: ba master ô đều 8 px. Ở 48 px: 13, 9, 12 màu, pixel lẻ 2,84%, 2,41%, 3,38%. Nhóm màu đủ, không trùng. Đầu và mặt cả ba nhỏ hơn chuẩn tỉ lệ.
- State: waiting-owner — chờ chọn hướng. Gemini còn 14% tuần. Chưa push.
- Next: tạo lại concept hướng được chọn với đầu khoảng 1/3 chiều cao, rồi bản tĩnh T17C2.

## 2026-12-20 12:21 · Neon, Claude · T17C2, T17C3
- Done: Owner chọn hướng A. Neon viết prompt đầu to, nhóm màu, sửa lưới, vẽ 15 mảnh và đặt nhịp Idle, Run, Jump. Codex tạo một ảnh concept vì Antigravity hết hạn mức ảnh (Owner đồng ý). Trang duyệt `out/review/t17c/index.html`.
- Checks: số đo từng clip ở plan T17C. Pixel lẻ cao nhất 3,3%, 0 mảnh rời, chân trụ không trượt. Trang duyệt mở bằng Chrome 0 lỗi. Không chạy `npm test` vì chỉ đổi tài liệu.
- Notes: còn hở viền 1–3 px dưới râu ở 10 khung, chưa có màu đêm. Bản Neon Orchestrator một lần hết 15 phút không trả gì, việc vẽ lưới nên dùng `gemini-4-neon-medium`.
- State: waiting-owner — chờ duyệt ba clip. Gemini còn 10% tuần. Chưa push.
- Next: sửa theo góp ý hoặc đóng T17C, rồi plan T18.

## 2026-12-20 14:00 · Neon, Claude · T17C vòng sửa 1
- Done: Owner trả lại cả ba clip. Neon vẽ lại thân và viết `rig.py` dựng tay chân theo khớp, thay mảnh vẽ rời. Trang duyệt `out/review/t17c/index.html` đã cập nhật.
- Checks: `build2.py` 28 khung, 0 hở viền, 0 mảnh rời, 0 trùng, pixel lẻ cao nhất 3,1%. Trang duyệt mở bằng Chrome 0 lỗi. Không chạy `npm test` vì chỉ đổi tài liệu.
- Notes: năm lượt Neon, Gemini còn 12% tuần. Chưa có màu đêm cho nhân vật.
- State: waiting-owner — chờ duyệt lại ba clip. Chưa push.
- Next: sửa tiếp hoặc đóng T17C, rồi plan T18.

## 2026-12-20 14:20 · Claude · T17C đóng
- Done: Owner duyệt ba clip bản 2 ("Đạt, đóng T17C"). Cập nhật plan, BOARD, HANDOFF, roadmap.
- Checks: test tài liệu 25/25 đạt. Không chạy toàn bộ `npm test` vì chỉ đổi tài liệu.
- State: done. Chưa push.
- Next: phỏng vấn và viết plan T18 (đóng gói và kiểm chứng, gồm phép thử dựng khu từ dự án trống).

## 2026-12-20 15:00 · Claude · T17C lên showcase
- Done: Owner yêu cầu đưa thợ rèn lên showcase và lưu bài học. Mẫu `smith-64-side` trên Kệ Mẫu, ba GIF và ảnh Kệ Mẫu mới trong README. Mã khớp và mảnh vẽ ở `docs/tasks/T17C/`. Bài học ở mục 8 skill `sprite-pipeline` và `docs/lessons/animation.md`.
- Checks: 28 khung dựng lại khớp từng pixel với bản Owner duyệt. `npm test` 496 ca, 494 đạt, 0 lỗi, 2 TODO. Typecheck đạt. E2E Kệ Mẫu 2/2.
- State: done. Giấy phép thợ rèn ghi "Chưa có giấy phép". Đã push theo lời Owner.
- Next: phỏng vấn và viết plan T18.

## 2026-12-20 14:40 · Helium, Claude · T18
- Done: Owner duyệt dọn mạnh, giữ game, cho xóa `unity` và `play` trong `.cache/t16e`, `t16f`, `t16g`. Helium (`gemini-helium-medium`, hai lượt) lập danh sách xóa, viết lại HANDOFF, BOARD, mục game trong README và `docs/lessons/painting.md`. Claude soát, xóa và kiểm. Xóa 163 tệp trong repo (báo cáo, nghiên cứu, plan, đề bài đã đóng, script và skill cũ). Trên máy xóa các dự án Unity tạm và bản chơi cũ. README có GIF lượt chơi thật `docs/brand/mistfen-play.gif`.
- Checks: bản clone sạch `npm ci`, typecheck và `npm test` đạt: 486 ca, 484 đạt, 0 lỗi, 2 TODO. Giải phóng 21 GB trên máy. Game dựng lại từ dự án Unity trống: 22/23 đạt, 1 bỏ qua (bài quay phim), 4 phút 33 giây, bản chơi 0 dòng lỗi.
- Notes: giữ `run-courtyard.ps1`, `run-platformer.ps1`, `run-collection-links.ps1` vì đó là test của bộ nhập Unity. Giữ `out/review` vì mã game đọc nguồn từ đó. Bản cũ ở tag `truoc-don-dep`.
- State: done. Chưa push.
- Next: Owner chọn việc tiếp theo.

## 2026-12-20 15:40 · Claude · T19
- Done: Owner chốt giấy phép: mã được dùng và sửa, không được bán (MIT kèm Commons Clause), hình và tiếng giữ mọi quyền. Thêm hai lệnh MCP `get_map` và `edit_map` (`src/workbench/map-tools.ts`), hướng dẫn ở `docs/AGENT_GUIDE.md`.
- Checks: `npm test` 489 ca, 485 đạt, 2 TODO, 2 ca đếm cứng số công cụ MCP đã sửa từ 24 thành 26 rồi chạy lại đạt. Typecheck và build đạt. Thử qua MCP thật trên bản sao của game: đào hố 4×3 ô giữa khu 1, mép đất tự ghép.
- State: done. Chưa push.
- Next: Owner chọn việc tiếp theo.

## 2026-12-20 16:40 · Helium, Claude · T20
- Done: Owner yêu cầu bản tiếng Anh cho README và Studio. Helium dịch 3.335 câu (sáu gói) và `README.en.md`. Claude viết phần chuyển ngôn ngữ (`studio/i18n/`), script gom chữ (`scripts/studio-words.ts`), bổ sung khoảng 50 câu ghép và rút ngắn vài nhãn bị tràn. Nút VI/EN trên thanh trên cùng, mặc định vẫn là tiếng Việt.
- Checks: `npm test` 492 ca, 490 đạt, 0 lỗi, 2 TODO. Test giao diện 108/108. Typecheck và build đạt. Gom 3.190 chữ từng hiện ra khi chạy test giao diện rồi thử dịch: chữ Việt còn lại gần như toàn tên do người dùng đặt.
- State: done. Chưa push.
- Next: Owner chọn việc tiếp theo.

## 2026-12-20 16:25 · Claude · T21
- Done: Gói sao lưu ngoài repo kèm `khoi-phuc.ps1`. Bản đóng đầu tiên sót 6 khung Warrior và mất giờ thư mục `draft-*` nên dựng game ra sai bản, đã sửa cả hai. Thêm `run-marsh.ps1 -Web`, trang chơi `integrations/unity/marsh/web/index.html`, chặn Esc thoát game trên web. Owner cho đăng công khai bản web có hình Ranger và tiếng. Đăng ở nhánh `gh-pages`, https://vinhnq19.github.io/LumaSprite-Studio/. Thêm `release.yml`, ghi chú `docs/releases/v1.1.0.md`, đổi phiên bản 1.1.0.
- Checks: Từ bản khôi phục: Setup PASS, PlayMode 22/23 (bài quay phim bỏ qua), bản web 16,6 MB dựng đạt. Chơi thử trên link công khai: đi, nhảy, đổi đêm, túi đồ, không có lỗi console. Chưa chơi hết màn và chưa nghe tiếng trên web. `npm test` 492 ca, 490 đạt, 0 lỗi, 2 TODO. Typecheck đạt.
- State: done.
- Next: Owner chơi thử và nghe tiếng trên web, rồi chọn việc tiếp theo.

## 2026-12-20 16:44 · Helium, Claude · T22
- Done: Owner đóng T21 và yêu cầu dọn dữ liệu trên máy, duyệt mức dọn mạnh (gồm kết quả test và gói dựng trong t16e, t16f, t16g). Helium (`gemini-helium-medium`, một lượt) lập danh sách. Claude đối chiếu với mã và zip sao lưu, giữ lại các gói `unity-in` chỉ tạo một lần. Xóa bản nháp và bản thử cũ của T17, trang nghe thử, video tham chiếu, ffmpeg, `.cache/keys`, `.cache/pixelfx`, ảnh duyệt Balanced Knight và bản dựng lạc trong thư mục studio. Dự án từ 1.149 MB còn 426 MB.
- Checks: sau khi xóa, dựng lại dự án Unity từ đầu: Setup PASS, PlayMode 22/23 (bài quay phim bỏ qua). `npm test` 492 ca, 490 đạt, 0 lỗi, 2 TODO. Typecheck đạt.
- Notes: phần đã xóa chỉ còn trong `LumaSprite-sao-luu-2026-12-20.zip`, đừng ghi đè tệp đó.
- State: done. Chưa push.
- Next: Owner chọn việc tiếp theo.

## 2026-12-22 10:15 · Claude, Codex · T23
- Done: Owner yêu cầu thử khả năng làm nhân vật top-down đi 8 hướng, thiếu thì thêm workflow. Thử đường cũ: `sculta_bake` và rig 2D chỉ có 4 hướng với hiệp sĩ dựng sẵn, `sculta_bake` báo lỗi khi gọi hướng chéo; `animate.ts` không có preset đi bộ, preset `run` cần 4 key mỗi hướng. Codex ImageGen tạo một ảnh concept 5 góc; Forge và pixel-harmony làm sạch 1:1. Thêm `scripts/topdown8.py` (`views`, `stills`, `build`), trang xem `scripts/topdown8.html`, skill `topdown-character` ở cả `.claude` và `.agents`. Bản thử "courier" 57 px, ô 64×72: idle 4 khung, walk 8 khung, 8 hướng, ở `.cache/sprites/topdown-test` và `out/review/topdown-courier`.
- Checks: `topdown8.py build`: 22 màu, 0 px hở viền, 0 mảnh rời, pixel lẻ tối đa 4,0%, trượt chân tối đa 0,9 px, lề ít nhất 5 px. Trang xem: 8 tổ hợp phím ra đúng 8 hướng. Typecheck đạt. `npm test` 492 ca, 490 đạt, 0 lỗi, 2 TODO. Chưa thử nhập Studio hay Unity.
- State: waiting-owner — chờ Owner chấm hình và chuyển động. Chưa commit.
- Next: Owner mở `out/review/topdown-courier/index.html`. Nếu duyệt thì commit (skill trong `.agents` cần `git add -f`), rồi chọn clip tiếp theo hoặc đường nhập Studio/Unity.

## 2026-12-22 10:33 · Claude · T23
- Done: Owner duyệt bản thử courier (idle và walk, 8 hướng). Commit skill, script và trang xem.
- Checks: không đổi mã sau lần kiểm trước.
- State: done. Chưa push. Hình, hồ sơ khớp và script vẽ thân của courier chỉ có trên máy, ở `.cache/sprites/topdown-test` (nguồn) và `out/review/topdown-courier` (bản duyệt), đừng xóa khi dọn dữ liệu.
- Next: Owner chọn việc tiếp theo: nhập courier vào Studio/Unity, hoặc thêm clip chạy và tấn công.

## 2026-12-22 10:46 · Claude · T24
- Done: Owner bảo đưa courier vào Studio và Unity. Thêm `scripts/topdown8-studio.ts` (dự án Studio mới, 16 tag, collection, gói Unity), `LumaTopdownActor.cs`, `LumaTopdownBuilder.cs` (trình nhập tự tạo prefab), test nhập và PlayMode, `integrations/unity/run-topdown.ps1`, `test/topdown8-studio.test.ts`, mục 6 trong skill. Dự án thật: `projects/2efb5997-1345-45d9-8490-83e55ae8b1df`, gói `out/review/topdown-courier/courier-unity.zip`.
- Checks: Unity 6000.3.21f1: EditMode 1/1, PlayMode 3/3 (clip, tốc độ và vị trí ở 8 hướng, rẽ hướng giữ nhịp chân, ảnh chụp). `npm test` 493 ca, 491 đạt, 0 lỗi, 2 TODO. Typecheck đạt. Đã mở dự án trong Studio. Chưa dựng lại game Mistfen; chưa thử phím bấm thật trong Unity.
- State: done. Chưa push. Asset chưa duyệt trong Sản xuất, giấy phép "Chưa rõ", nên gói là bản nháp.
- Next: Owner duyệt asset và chọn giấy phép trong Sản xuất, rồi chọn clip tiếp theo (chạy, tấn công) hoặc va chạm và thứ tự vẽ theo Y.

## 2026-12-22 10:54 · Claude · T25
- Done: Owner bảo làm va chạm trước. `LumaTopdownActor` có chân 16×6 px, dừng và trượt theo ô chặn, đạo cụ và nhân vật khác, tự thoát khi kẹt trong vật. `LumaTopdownSort` vẽ theo chân; trình nhập gắn cho đạo cụ có hộp va chạm, chỉ trong gói có nhân vật top-down. Sân thử `scripts/topdown8-yard.ts`.
- Checks: Unity 6000.3.21f1: EditMode 1/1, PlayMode 10/10. Lần chạy đầu hỏng 1 test vì test vẽ hình bỏ quên nhân vật trong cảnh, đã dọn cảnh sau mỗi test. Node 493 ca, 491 đạt, 0 lỗi, 2 TODO. Typecheck đạt. Chưa dựng lại game Mistfen (gói của game không có nhân vật top-down nên đường mới không chạy). Chưa thử phím bấm thật.
- State: done. Chưa push.
- Next: Owner chọn: clip chạy và tấn công, hoặc bản chơi thử top-down trên máy.

## 2026-12-22 11:04 · Claude · T26
- Done: Owner bảo dựng bản chơi thử. `integrations/unity/topdown` (cảnh chơi, lệnh dựng), `run-topdown.ps1 -Play`. Vách của sân thử dày 4 ô để đầu nhân vật không bị cắt. Bản chơi: `out/review/topdown-courier/play/LumaTopdown.exe`.
- Checks: gửi phím thật vào cửa sổ game: đủ 8 hướng, dừng ở vách và mép phải, phím 3, V, R, Esc chạy đúng. Unity EditMode 1/1, PlayMode 10/10. Typecheck và `topdown8-studio.test.ts` đạt; không chạy lại toàn bộ test Node vì chỉ đổi script sân thử. Dựng lần hai từng lỗi vì script chép lồng thư mục, đã sửa.
- State: waiting-owner — chờ Owner chơi thử và chọn tốc độ. Chưa push.
- Next: chốt tốc độ và kiểu đi dọc, rồi làm clip chạy và tấn công.

## 2026-12-22 11:11 · Claude · T27 (đóng T26)
- Done: Owner chơi thử, chọn tốc độ 1,5× và đi dọc nhanh bằng đi ngang. Dựng lại walk với `depth` 1, 60 ms mỗi khung. Đặt `depth` 1 làm mặc định trong `LumaTopdownActor` và skill. Sân thử bỏ phím đổi tốc độ. Bản mới: `out/review/topdown-courier-v2` (có `play/LumaTopdown.exe`), hồ sơ `.cache/sprites/topdown-test/courier-v2.json`. Bản đã duyệt và dự án Studio Courier giữ nguyên.
- Checks: `topdown8.py build` đạt: trượt chân 0 px khi đi dọc và ngang, 0,9 px khi đi chéo (làm tròn pixel), lề ít nhất 2 px. Phím thật: 8 hướng, dừng ở vách và mép. Unity EditMode 1/1, PlayMode 10/10. Không chạy lại test Node (không đổi TypeScript).
- State: waiting-owner — bước dọc dài hơn bản đã duyệt, chờ Owner xem. Chưa push.
- Next: Owner duyệt thì đưa v2 vào Studio, rồi làm clip chạy và tấn công.

## 2026-12-22 11:16 · Claude · T28 (đóng T27)
- Done: Owner duyệt nhịp đi v2. Cập nhật dự án Studio Courier lên r2 bằng `topdown8-studio.ts --into` (mới). `topdown8.py` thêm chạy (`duty`, `air`, `elbow`, `lean`) và chém kiếm (`sweep`, `sword`, vệt chém). Bản thử: `out/review/topdown-courier-v3/index.html`, hồ sơ `.cache/sprites/topdown-test/courier-v3.json`, ô 96×96.
- Checks: Studio r2 khớp bản đã duyệt, 0 pixel lệch. `topdown8.py build` đạt: 25 màu, 0 mảnh rời, 0 hở viền, chân chạy trượt tối đa 0,5 px. Idle và walk đã duyệt giữ nguyên từng pixel. Trang xem: đi 50, chạy 100 px mỗi giây, đánh xong về đứng. Nhập thử Studio: 208 khung, 32 tag. Typecheck và `topdown8-studio.test.ts` đạt; không chạy lại toàn bộ test Node và Unity.
- Notes: kiếm ngắn là lựa chọn của Claude vì Owner chưa nói vũ khí. Ở hướng N, kiếm khuất sau đầu giữa nhát chém.
- State: waiting-owner — chờ chấm chạy và chém. Chưa push.
- Next: Owner duyệt thì đưa vào Studio (`--into`) và cho `LumaTopdownActor` phát `run`, `attack`.

## 2026-12-22 11:25 · Claude · T29 (đóng T28)
- Done: Owner duyệt chạy và chém. Dự án Studio Courier lên r3 (208 khung, 32 clip). `LumaTopdownActor` có `Run`, `Attack()`, sự kiện `Hit`, `Ahead()`; khung trúng đòn đi từ hồ sơ khớp qua Studio tới Unity. Sân thử: Shift chạy, J chém, thùng vỡ. Bản chơi: `out/review/topdown-courier-v3/play/LumaTopdown.exe`.
- Checks: Studio khớp bản duyệt, 0 pixel lệch. Unity EditMode 1/1, PlayMode 12/12. Phím thật: chạy 100 px mỗi giây với Shift trái và phải, chém vỡ thùng, Esc thoát. `npm test` 493 ca, 491 đạt, 0 lỗi, 2 TODO. Typecheck đạt.
- Notes: gửi phím giả cho Unity phải dùng mã Shift trái (0xA0) hoặc phải (0xA1), mã chung 0x10 bị bỏ qua. Thùng vỡ vẫn chặn đường vì trạng thái `broken` chưa có hộp va chạm riêng trong Studio.
- State: done. Chưa push. Asset vẫn chờ Owner duyệt và chọn giấy phép trong Sản xuất.
- Next: Owner chọn: kẻ địch và máu, hoặc nhân vật top-down thứ hai để thử workflow, hoặc push.

## 2026-12-22 11:33 · Claude, Codex · T30
- Done: Owner bảo làm nhân vật thứ hai, Claude chọn: thợ mỏ già lùn, đánh bằng cuốc chim. Mục đích là thử workflow dùng lại được không. Codex ImageGen vẽ concept 5 góc, một lần là dùng được. `topdown8.py` thêm lệnh `cut` (tách thân khỏi tay và giày, vá phần bị che) và vũ khí `pick`, `near_arm`. Bản thử: `out/review/topdown-miner/index.html`, nguồn `.cache/sprites/miner`.
- Checks: `build` đạt: 21 màu, 0 mảnh rời, 0 hở viền, chân trượt tối đa 0,8 px. Bốn clip của courier dựng lại không đổi pixel nào. Unity EditMode 1/1, PlayMode 12/12 với thợ mỏ, không sửa mã Unity. Không chạy lại test Node (không đổi TypeScript).
- Notes: khi đi chéo, bàn chân sau của thợ mỏ gần như khuất dưới quần vì chân ngắn.
- State: waiting-owner — chờ Owner chấm hình và chuyển động. Chưa push.
- Next: Owner duyệt thì tạo dự án Studio cho thợ mỏ. Có thể dùng làm kẻ địch hoặc NPC đầu tiên.

## 2026-12-22 11:36 · Claude · T30
- Done: Owner duyệt thợ mỏ. Tạo dự án Studio `projects/b2e4e664-ad9d-4224-8e3e-3d006c42d7d4` và gói `out/review/topdown-miner/miner-unity.zip`.
- Checks: 208 khung, 32 clip, 0 pixel lệch so với bản duyệt.
- State: done. Chưa push. Asset chờ Owner duyệt và chọn giấy phép trong Sản xuất. Nguồn hình chỉ có trên máy: `.cache/sprites/miner`, `.cache/sprites/topdown-test`, `out/review/topdown-*`, `projects/`; bản sao lưu 2026-12-20 chưa có các phần này.
- Next: Owner chọn: sao lưu mới, kẻ địch và máu, hoặc push.

## 2026-12-22 11:47 · Claude · T31
- Done: Owner yêu cầu sao lưu, dọn dẹp rồi push. Bản mới `LumaSprite-sao-luu-2026-12-22.zip` nằm cạnh bản 2026-12-20 (giữ cả hai), cùng cách đóng và cùng danh sách loại trừ của T21. Xóa dữ liệu tạm của T24 đến T30, hai bản thử courier v1 và v2 đã bị v3 thay (v1, v2 còn trong bản sao lưu, trừ bản chơi .exe).
- Checks: khôi phục thử bằng `khoi-phuc.ps1`: 11.574 tệp đúng mã kiểm, giờ các thư mục nháp đúng, typecheck đạt, courier và thợ mỏ dựng lại giống từng byte. Dữ liệu cục bộ 923 MB còn 426 MB.
- State: done. Đẩy `main` lên GitHub.
- Next: Owner chọn: kẻ địch và máu với thợ mỏ, hoặc duyệt hai asset trong Sản xuất để xuất bản chính.

## 2026-12-22 12:02 · Claude · T32
- Done: Owner yêu cầu đưa courier lên README trên GitHub và xóa bản chơi Unity, chỉ giữ trang web. Thêm `docs/brand/courier-*.gif` (đi, chạy, chém, dải 8 hướng) vào `README.md` và `README.en.md`, ghi quyền hình trong `LICENSE-ART.md` và `THIRD_PARTY_NOTICES.md`. Xóa `out/review/topdown-courier-v3/play` (còn trong bản sao lưu 2026-12-22, dựng lại bằng `run-topdown.ps1 -Play`).
- Checks: giải mã GIF, đường bao từng khung khớp hình đã duyệt. Không đổi mã nên không chạy lại test.
- State: done. Đã push.
- Next: Owner chọn việc tiếp theo.

## 2026-12-22 12:14 · Claude · T33
- Done: Owner duyệt áp dụng 8 bản sửa từ lần rà `/claude-api prompt-audit` (báo cáo `out/review/prompt-audit/bao-cao.md`). `AGENTS.md` trỏ đủ ba skill. `sprite-pipeline`: mục 7 chỉ còn cho idle hoặc key đã duyệt, bỏ "vòng mù", nêu rõ khi nào dừng chờ Owner. `sprite-animation`: gate dùng Python của Forge, số riêng của Balanced Knight sang `references/balanced-knight.md`. `pixelharmony` ghi rõ là bản dùng ngoài repo. Bản `.agents` khớp bản `.claude`.
- Checks: so từng dòng, chuyển tệp không mất nội dung. Lệnh gate `noise` mới chạy được ở cả hai thư mục trên sheet Ranger idle, lệnh cũ báo thiếu NumPy. Typecheck đạt, test liên quan đạt (tests 20). Không chạy toàn bộ test vì chỉ đổi văn bản.
- Notes: Owner giữ luật sửa tay ảnh từ 40 px trở xuống. Chưa sửa: con số "about 10 tests fail" của Codex trong `AGENTS.md` cần đo lại trong Codex; trường `note` của `assets/motion-presets/run.json` còn nhắc cách làm key cũ.
- State: done. Chưa push.
- Next: Owner chọn việc tiếp theo.

## 2026-12-22 13:00 · Claude · T34
- Done: Owner yêu cầu đánh giá toàn dự án rồi bảo bắt đầu sửa mục 1 và 2 của `out/review/chat-luong-2/BAO-CAO.md`. `scripts/topdown8.py` có thêm cách vẽ `"style": "soft"` (`SoftRig`): tay chân thuôn, khuỷu, đầu gối, sáng từ trên-trái ở mọi hướng, mực bên trong đổi sang tông tối của vật liệu. Hồ sơ mới `.cache/sprites/topdown-test/courier-v4.json` (bật `near_arm`, hết mất tay khi đánh ngang) và `.cache/sprites/miner/miner-v2.json`. Hình ở `out/review/topdown-courier-v4`, `out/review/topdown-miner-v2`. Skill `topdown-character` cập nhật cả hai bản.
- Checks: hai hồ sơ đã duyệt dựng lại giống từng byte (8 sheet, 2 `topdown8.json`). Bản mới đạt mọi bước kiểm, 208 khung mỗi nhân vật. Mực bên trong khi đi: courier 10,4% còn 2,9%, thợ mỏ 15,9% còn 3,5%. Pixel lẻ cao nhất: courier 4,7% còn 4,1%, thợ mỏ 4,1% thành 4,8%. Mỗi nhân vật thêm một màu. `test/topdown8-studio.test.ts` (dùng sheet giả, không gọi `topdown8.py`) và typecheck đạt; không chạy toàn bộ `npm test` vì chỉ đổi Python và văn bản. `topdown8.py` vẫn chưa có test tự động. Chưa chạy Unity.
- State: waiting-owner. Chưa commit, chưa đưa vào Studio hay Unity.
- Next: Owner chọn trong `out/review/topdown-soft/index.html`. Nếu duyệt: commit, đưa hai bản vào Studio bằng `topdown8-studio.ts --into`, rồi làm nhịp trễ của tóc, khăn, balô.

## 2026-12-22 13:13 · Claude · T34
- Done: Owner chọn bản mới (22/12/2026, trong chat). Đưa vào hai dự án Studio sẵn có bằng `topdown8-studio.ts --into`: Courier r4, Thợ mỏ r2, giữ asset, mã xuất, tên clip và nhịp. Gói Unity mới: `out/review/topdown-courier-v4/courier-unity.zip`, `out/review/topdown-miner-v2/miner-unity.zip` (còn là bản nháp). Theo lời Owner, xóa dữ liệu tạm của đợt này: `.cache/t34`, log test, mã thử trong `out/review/chat-luong-2`. Giữ hai bản duyệt trước (`topdown-courier-v3`, `topdown-miner`).
- Checks: 416 khung trong Studio khớp bản duyệt, 0 pixel lệch. `npm test` 493 ca, 491 đạt, 0 lỗi, 2 TODO. Unity EditMode 1/1 và PlayMode 12/12 với mỗi nhân vật, không sửa mã Unity.
- State: done. Chưa push. GIF courier trong README vẫn là bản cũ. Bản sao lưu 2026-12-22 chưa có courier v4 và thợ mỏ v2.
- Next: tóc, khăn, balô, râu trễ nhịp và idle nhiều tư thế hơn (mục 4 của `out/review/chat-luong-2/BAO-CAO.md`), khi Owner bảo làm.

## 2026-12-22 13:24 · Claude · T35
- Done: Owner bảo chọn giấy phép tương tự các hình khác. Trong Studio mọi asset khác đều để "Chưa rõ", nên lấy theo `LICENSE-ART.md`: tác giả Quang Vinh, giấy phép "Khác", ghi chú "Giữ mọi quyền, xem LICENSE-ART.md". Thêm thợ mỏ vào `LICENSE-ART.md`. Ghi duyệt cho hình Owner đã chọn ở T34 (Courier r5, Thợ mỏ r3). Gói chính thức: `out/review/topdown-courier-v4/courier-unity-chinh-thuc.zip`, `out/review/topdown-miner-v2/miner-unity-chinh-thuc.zip`.
- Checks: hai asset ở trạng thái `approved`, gói ghi `draft: false`, mở được. Hình giống gói nháp đã chạy Unity ở T34, không chạy lại Unity.
- State: done. Chưa push.
- Next: T36.

## 2026-12-22 13:24 · Claude · T36
- Done: `scripts/topdown8.py` chế độ `soft` có thêm `parts` và `lag`: mảnh rời đi theo thân chậm 1–2 khung, lệch tối đa 1 px. Hồ sơ mới `.cache/sprites/topdown-test/courier-v5.json`, `.cache/sprites/miner/miner-v3.json`; hình ở `out/review/topdown-courier-v5`, `out/review/topdown-miner-v3`. Idle từ 4 khung (3 tư thế) lên 6 khung (6 tư thế). Courier đi giữ mỗi mức nhún hai khung thay vì một.
- Checks: bốn hồ sơ cũ (courier v3, v4, thợ mỏ v1, v2) dựng lại giống từng byte. Hai bản mới đạt mọi bước kiểm; số màu không đổi (26, 22); pixel lẻ cao nhất 4,4% và 4,8%. Pixel đổi rồi trả lại ngay (A-B-A) mỗi khung: courier đi 84,6 còn 15,5, đứng 8,9 còn 2,0; thợ mỏ đứng 16,1 còn 1,3, đi 16,0 thành 18,6. Chưa chạy Unity và `npm test`.
- State: waiting-owner. Chưa commit, Studio vẫn giữ bản T35.
- Next: Owner chọn trong `out/review/topdown-lag/index.html`. Nếu duyệt: đưa vào Studio bằng `--into`, ghi giấy phép và duyệt lại (đổi hình làm mất dấu duyệt), chạy Unity vì idle đổi từ 4 lên 6 khung, rồi commit.

## 2026-12-22 13:28 · Claude · T36
- Done: Owner xem và chọn giữ nhịp đang dùng (22/12/2026, trong chat), không nêu lý do. Gỡ `parts` và `lag` khỏi `scripts/topdown8.py` và skill. Bản thử nằm trong `out/review/topdown-lag`: `nhip-tre.patch` (mã, skill), hai hồ sơ, hình courier v5 và thợ mỏ v3.
- Checks: courier v4 và thợ mỏ v2 dựng lại giống từng byte bản đang dùng. Mã trở về đúng T34.
- State: done. Studio và gói chính thức giữ bản T35. Chưa push.
- Next: Owner chọn việc tiếp theo.

## 2026-12-22 13:42 · Claude · T37
- Done: Owner yêu cầu làm bảng quy chuẩn chung và học từ họa sĩ (AdamCYounis). Đọc lời thoại 5 video Pixel Art Class cùng bài của skeddles, cure, SLYNYRD. Thêm `docs/ART_STANDARD.md` (luật và nguồn), `assets/art-standard.json` (ngưỡng, ngoại lệ), `scripts/art-check.ts`, `test/art-check.test.ts`. `AGENTS.md`, `sprite-pipeline`, `topdown-character` trỏ tới bảng.
- Checks: `npm test` 498 ca, 496 đạt, 0 lỗi, 2 TODO. Typecheck đạt. `art-check` đạt với 8 nhân vật, trong đó 7 dùng ngoại lệ vì đã duyệt.
- State: done. Chưa push.
- Next: T38.

## 2026-12-22 13:42 · Claude · T38
- Done: sửa thử theo `docs/ART_STANDARD.md`. `scripts/topdown8.py` chế độ `soft` thêm `form`, `recolour`, `patch`, `shine`, `roll`. Hồ sơ `.cache/sprites/topdown-test/courier-v6.json`, `.cache/sprites/miner/miner-v4.json`; hình ở `out/review/topdown-courier-v6`, `out/review/topdown-miner-v4`. Courier: tóc và áo có khối, khóa balô và thắt lưng đổi từ màu da sang vàng (Claude chọn). Thợ mỏ: mũ và râu tách màu, áo có khối, viền đen tuyền đổi sang `#13111a`. Nhịp giữ nguyên như Owner chọn ở T36.
- Checks: bốn hồ sơ cũ dựng lại giống từng byte. Hai bản mới đạt mọi bước kiểm và `art-check` không cần ngoại lệ. Courier 26 còn 24 màu, thợ mỏ 22 thành 23. Chưa chạy Unity.
- State: waiting-owner. Chưa commit, Studio vẫn giữ bản T35.
- Next: Owner chọn trong `out/review/topdown-form/index.html`. Nếu duyệt: đưa vào Studio, ghi lại giấy phép và duyệt, xuất gói, chạy Unity, đổi đường dẫn trong `assets/art-standard.json` và bỏ hai ngoại lệ, rồi commit.

## 2026-12-22 14:20 · Claude · T38
- Done: Owner chọn bản mới (22/12/2026, trong chat). Hai dự án Studio lên Courier r7, Thợ mỏ r5, đã ghi duyệt, giấy phép giữ như T35. Gói chính thức: `out/review/topdown-courier-v6/courier-unity-chinh-thuc.zip`, `out/review/topdown-miner-v4/miner-unity-chinh-thuc.zip`; gói trong thư mục courier v4 và thợ mỏ v2 đã cũ. `assets/art-standard.json` trỏ tới bản mới, bỏ hai ngoại lệ. Xóa `.cache/t38`.
- Checks: 416 khung trong Studio khớp hình đã chọn, 0 pixel lệch. Unity EditMode 1/1 và PlayMode 12/12 với mỗi nhân vật, không sửa mã Unity. `art-check` đạt cả 8 nhân vật. Typecheck, `art-check.test.ts`, `topdown8-studio.test.ts` đạt; `npm test` đầy đủ chạy ở T37 (496/498, 2 TODO).
- State: done. Chưa push. GIF courier trong README vẫn là bản cũ. Bản sao lưu 2026-12-22 chưa có courier v6 và thợ mỏ v4.
- Next: Owner chọn việc tiếp theo.

## 2026-12-22 14:31 · Claude · T39
- Done: Owner yêu cầu thay GIF courier, sao lưu mới và push. Dựng lại `docs/brand/courier-walk.gif`, `courier-run.gif`, `courier-attack.gif`, `courier-8-directions.gif` từ courier v6, cùng khung cắt, độ phóng và nhịp như T32. README không phải sửa.
- Checks: giải mã bốn GIF, mọi khung khớp hình đã duyệt, thời lượng khớp bản cũ.
- State: done.
- Next: T40, sao lưu và push.

## 2026-12-22 14:35 · Claude · T40
- Done: bản sao lưu `D:/LumaSprite-Backup/LumaSprite-sao-luu-2026-12-22-b.zip`, cùng danh sách loại trừ của T21 và T31, có courier v6, thợ mỏ v4 và mã tới T39. Giữ hai bản trước. Sửa hướng dẫn trong gói: `LumaMarsh.exe` chỉ có ở bản 2026-12-20.
- Checks: khôi phục thử bằng `khoi-phuc.ps1`: 12.227 tệp đúng mã kiểm, giờ 11 thư mục nháp đúng, không có hình Warrior, typecheck và `art-check` đạt, courier v6 và thợ mỏ v4 dựng lại giống từng byte, hai dự án Studio mở được và còn dấu duyệt. Đã xóa thư mục thử.
- State: done. Đẩy `main` lên GitHub.
- Next: Owner chọn việc tiếp theo. Ba bản sao lưu đều nằm trên ổ D, nên chép một bản sang nơi khác.

## 2026-12-23 17:51 · Claude · T41
- Done: Owner chọn thêm phép đo đầu và cổ sau khi đọc repo nb3-pixel-character-craft (MIT, chỉ lấy ý tưởng, không chép mã). `scripts/art-check.ts` căn đầu của hai khung liền nhau rồi đo phần pixel đổi và độ lệch ngang so với ngực, chỉ ở idle, walk, run, talk. Ngưỡng nhắc ở `headLook` trong `assets/art-standard.json` (trên 20%, từ 1 px). Không làm lệnh trượt. Thêm `--cell` để kiểm sheet nhìn ngang. Cập nhật `docs/ART_STANDARD.md` và hai bản skill `sprite-animation`: thêm bước này vì N1–N4 xét từng khung nên không thấy lỗi giữa hai khung.
- Checks: lỗi gài thử lệch 1 px và nhấp nháy đều được nhắc (có test). Trên hình đã duyệt chỉ nhắc Ranger idle (2 cặp khung) và Knight Run (cả 8 cặp); courier, thợ mỏ, ông lái đò, thợ rèn không bị nhắc. Typecheck đạt, `npm test` 497/499, 2 TODO, 0 lỗi.
- State: done. Chưa push. Không sửa hình nào. Cóc đầm không được đo vì không có clip mang bốn tên trên.
- Next: Owner chọn việc tiếp theo.

## 2026-12-24 13:05 · Claude · T42
- Done: "Chỉnh animation" mở đúng layer đang chọn với các khung của tag ở ô "Tag phát", qua đường `agent-source` có sẵn (thêm `tagId`). Chưa chọn tag thì hỏi, gợi ý tag chứa khung đang mở. Asset không có tag giao cả asset. Chưa mở dự án thì vẫn mở clip mẫu. "Nhờ agent sửa" cũng theo tag đang chọn. Giới hạn 64 khung và hash tính trên các khung được giao. Tag phát ngược và ping-pong phát đúng thứ tự trong trang chỉnh. Tệp chính: `src/node/studio/agent-source.ts`, `studio/pixel/agent-handoff.ts`, `studio/pixel/app.ts`, `studio/animation/editor.ts`. Cập nhật hai README và `en.json`. Codex rà chỉ đọc, nêu một lỗi ping-pong, đã sửa.
- Checks: thử trên bản chép "Kiếm sĩ mồi lửa v5": `walk-E` ra 8 khung, 100 ms mỗi khung, tô 8 pixel, đưa về chỉ khung 49-56 đổi, Hoàn tác một lần là như cũ; bản gốc trong `D:/Emberwatch` không đổi. Typecheck và build đạt, `npm test` 501/503, 2 TODO, 0 lỗi. `test:studio-ui` 111/112: `terrain-map.spec.ts:188` (độ cao dốc) trượt một lần vì quá 5 giây chờ, chạy riêng đạt 5/5 trên mã mới và 5/5 trên mã cũ.
- State: done. Chưa push.
- Next: Owner chọn việc tiếp theo. Chưa làm: đổi thời lượng khung trong trang chỉnh (cần owner đồng ý) và đổi sang tag chưa giao ngay trong trang đó.

## 2026-12-24 13:30 · Claude · T43
- Done: Owner yêu cầu đổi thời lượng khung (24/12/2026, trong chat). Trang Chỉnh animation hiện ô "Đặt nhịp" cho layer của dự án có từ 2 khung, bước 10 ms. Bản nháp đưa về cả thời lượng: `planReturn` so ba trạng thái như với pixel, thời lượng bạn đổi ở Studio sau khi giao được giữ trừ khi chọn bản nháp. Agent vẫn không đổi được thời lượng (có test). Sửa thêm lỗi có sẵn: lần lưu trước vừa xong thì ô thời lượng đang gõ bị ghi đè. Codex rà chỉ đọc, nêu một điểm nạp hình thừa, đã sửa. Tệp chính: `src/studio/agent-return.ts`, `studio/pixel/agent-handoff.ts`, `studio/animation/editor.ts`.
- Checks: thử trên bản chép "Kiếm sĩ mồi lửa v5", `walk-E`: khung 49 từ 100 lên 150 ms, khung 53 từ 100 xuống 60 ms, khung khác và mọi pixel không đổi, Hoàn tác một lần là như cũ; bản gốc không đổi. Typecheck và build đạt, `npm test` 503/505, 2 TODO, 0 lỗi, `test:studio-ui` 113/113.
- State: done. Chưa push.
- Next: Owner chọn việc tiếp theo. Đổi tag ngay trong trang chỉnh: owner nói chưa làm.

## 2026-12-24 15:44 · Claude · T44
- Done: Owner chốt kiếm sĩ mồi lửa v11 (làm ở `D:\Emberwatch`, ngoài repo) và yêu cầu ghi bài học cho dự án sau. Thêm `docs/lessons/topdown.md`; hai bản skill `topdown-character` trỏ tới tệp này. Bản v1 đến v10 trong `D:\Emberwatch` đã chuyển vào Thùng rác.
- Checks: dựng lại v11 sau khi dọn, sáu sheet giống từng byte; bộ khớp của Emberwatch dựng lại courier v6 và miner v4 giống từng byte. Repo chỉ đổi tài liệu nên không chạy `npm test`.
- State: done. Chưa push.
- Next: Owner chọn việc tiếp theo. Chưa làm: đưa phần mở rộng của bộ khớp (`chop`, `smears`, `art`, `point`, `back`) vào `scripts/topdown8.py`.

## 2026-12-24 16:31 · Claude · T45
- Done: Owner chốt kiếm sĩ mồi lửa v14 và cho dọn v11 đến v13 (đã vào Thùng rác). `docs/lessons/topdown.md` trỏ sang v14, thêm bài học về vỏ kiếm, combo, gục chống kiếm và sheet Unity.
- Checks: dựng lại v14 sau khi dọn, 10 sheet và 14 sheet Unity giống từng byte. Repo chỉ đổi tài liệu nên không chạy `npm test`.
- State: done. Chưa push.
- Next: Owner chọn việc tiếp theo. Chưa làm: đưa phần mở rộng của bộ khớp vào `scripts/topdown8.py`.

## 2026-12-24 · Claude · T45 (bổ sung)
- Done: Owner cho chuyển prompt, master, concept, `studio` và `tools` của `D:\Emberwatch` vào Thùng rác. `docs/lessons/topdown.md` ghi rõ các đường dẫn `tools/…` cần khôi phục mới dùng được.
- Checks: 37 sheet và ảnh PNG còn giữ không đổi (so mã băm). Chỉ đổi tài liệu nên không chạy `npm test`.
- State: done. Chưa push.
- Next: Owner chọn việc tiếp theo. Muốn đưa phần mở rộng của bộ khớp vào `scripts/topdown8.py` thì phải khôi phục `tools` trước.

## 2026-12-24 · Claude · T45 (bổ sung 2)
- Done: Owner cho khôi phục `D:\Emberwatch\tools`, nên bỏ câu báo thiếu công cụ trong `docs/lessons/topdown.md`. `studio` vẫn ở Thùng rác.
- Checks: dựng thử v14 bằng công cụ đã khôi phục, 34 sheet giống từng byte bản đang giữ. Chỉ đổi tài liệu nên không chạy `npm test`.
- State: done. Chưa push.
- Next: Owner sẽ yêu cầu sửa động tác cho mượt hơn, sau đó mới đăng itch.

## 2026-12-24 · Claude · T46
- Done: Owner yêu cầu nghiên cứu cách làm animation. Thêm `docs/lessons/animation-guide.md` (nguyên tắc chung, luật riêng cho kiếm sĩ, bảng từng clip, nguồn, câu hỏi cho Owner).
- Checks: phiên nghiên cứu báo đã mở được cả 60 link. Chỉ thêm tài liệu nên không chạy `npm test`.
- State: done. Chưa push.
- Next: chạy, trúng đòn, lướt theo tài liệu đã dựng ở `D:\Emberwatch` (v17), chờ Owner duyệt.

## 2026-12-24 19:08 · Claude · T46
- Done: Owner yêu cầu gộp bài học animation và bỏ trùng lặp. `docs/lessons/animation.md` là file duy nhất cần đọc trước khi làm clip; nguồn và video mẫu ở `docs/lessons/animation-sources.md`; bỏ `docs/lessons/animation-guide.md`. Có thêm phần cơ thể, tóc, trang phục.
- Checks: 74/75 link mở được, link MoCap Online trả 403. Chỉ sửa tài liệu nên không chạy `npm test`.
- State: done.
- Next: Owner thử tóc và vạt áo trễ cho ba đòn đánh ở `D:\Emberwatch` (v20).

## 2026-12-24 20:54 · Claude · T46
- Done: Owner yêu cầu nghiên cứu nốt ba mảng thiếu và mở rộng ra workflow chung, nhân vật nhìn ngang. `docs/lessons/animation.md` thêm quy trình cho cả nhân vật, mục lửa/khói/nổ/bụi, mục chuyển tiếp và đổi hướng, danh sách phần chưa nghiên cứu. File mới `docs/lessons/sideview.md`. Thêm nguồn N46–N64 và video R11.
- Checks: mã nguồn không thiếu, không thừa; bảng đều cột; 101/102 link mở được, MoCap Online trả 403. Chỉ sửa tài liệu nên không chạy `npm test`.
- State: done, chưa commit.
- Next: thử bảng chuyển tiếp 8 hướng và quy tắc lửa trên kiếm sĩ; các chỗ ghi [S] chưa ai thử.

## 2026-12-24 · Claude · T46
- Done: Owner yêu cầu tách phần thuộc concept riêng. `docs/lessons/concept-fire.md` giữ cách vẽ lửa, từng clip của kiếm sĩ mồi lửa và câu hỏi còn mở của nhân vật này. `docs/lessons/animation.md` chỉ còn luật chung; các mục 9–11 cũ thành 8–10.
- Checks: đối chiếu từng dòng với bản trước khi tách, mã nguồn và link nội bộ đủ. Chỉ sửa tài liệu nên không chạy `npm test`.
- State: done, chưa commit.
- Next: concept khác thì thêm file `concept-<tên>.md` cùng kiểu.

## 2026-12-24 · Claude · T45, T46
- Done: Owner chốt kiếm sĩ mồi lửa v26 và yêu cầu gom bài học, có đọc lại phiên nghiên cứu. `docs/lessons/animation.md` thêm luật rướn, lấy đà, nhảy bổ, gục. `docs/lessons/topdown.md` thêm mục dáng rộng ở 8 hướng, dáng nằm, cách kiểm và dọn bản cũ. `docs/lessons/concept-fire.md` cập nhật bảng clip theo v26 và bỏ câu hỏi đã có lời giải. `docs/lessons/animation-sources.md` thêm video nhảy bổ hai tay. Commit gồm cả phần của phiên nghiên cứu chưa commit: `sideview.md`, `concept-fire.md`.
- Checks: mã nguồn, link nội bộ và cột bảng đủ. Chỉ sửa tài liệu nên không chạy `npm test`.
- State: done. Chưa push.
- Next: script Editor tự cắt sheet và chạy thử trong Unity, chờ Owner quyết.

## 2026-12-24 · Claude · T45
- Done: Owner chọn v27 của kiếm sĩ mồi lửa: hai cỡ ủng ở hướng S và N. Sheet Unity ở `D:\Emberwatch\unity\ember-swordsman` xuất lại theo v27. Bài học ghi vào `docs/lessons/topdown.md`, `animation.md`, `concept-fire.md`.
- Checks: phép kiểm bộ khớp và `art-check` đạt; 1.016 ô sheet khớp bản gốc; sáu hướng còn lại giống hệt v26. Trong repo chỉ đổi tài liệu nên không chạy `npm test`.
- State: done. Chưa push.
- Next: script Editor tự cắt sheet, hoặc gói itch, chờ Owner quyết.

## 2026-12-24 · Claude · T45
- Done: gói itch miễn phí của kiếm sĩ mồi lửa ở `D:\Emberwatch\release`, bộ đổi tên thành Kindlebound. Phiên sau đọc `D:\Emberwatch\HANDOFF.md`.
- Checks: 1.504 sprite lẻ khớp sheet, bản không hiệu ứng cộng vệt chém đúng bằng hình đã duyệt, zip mở được. Repo chỉ đổi tài liệu nên không chạy `npm test`.
- State: waiting-owner, Owner xem và tự đăng.
- Next: ảnh bìa, hoặc chốt gói trả tiền 1.

## 2026-12-24 · Claude · T45
- Done: ảnh trang itch trong `D:\Emberwatch\release\swordsman\page` (3 bìa tĩnh, 1 bìa động, banner, nền, 4 ảnh minh họa, `xem-thu.html`), công cụ `tools/page_art.py`, hướng dẫn đăng và trang trí trong `itch-page.md`.
- Checks: trang mẫu mở ở 1200 và 390 px, đủ ảnh, không tràn ngang. Chỉ đổi tài liệu trong repo nên không chạy `npm test`.
- State: waiting-owner, Owner chọn bìa và tự đăng.
- Next: chốt gói trả tiền 1.
