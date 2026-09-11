# Hệ thống Quản lý Giáo lý — Giáo xứ Bến Hải

Quản lý giáo lý viên (huynh trưởng, dự trưởng) và thiếu nhi thánh thể:
điểm danh, điểm thi, nhận xét, điểm chuyên cần — theo từng niên khóa.

**Quy mô:** ~1000 học viên, ~30 giáo lý viên. Dùng chủ yếu Chúa nhật 8h–9h.

---

## Cấu trúc

```
benhai/
├── apps/api      NestJS + TypeORM + PostgreSQL
├── apps/web      React + Vite, SPA PWA offline-first
└── packages/shared   Enum + Zod schema + logic tính điểm  ← dùng chung
```

`packages/shared` bù lại gần hết cái mất khi tách BE/FE: enum, schema
validate, và **toàn bộ công thức điểm chuyên cần** định nghĩa một lần.
Sửa một chỗ → TypeScript báo lỗi cả hai đầu ngay lập tức.

## Chạy lần đầu

```bash
pnpm install

cp apps/api/.env.example apps/api/.env
# sửa DATABASE_URL trỏ tới Postgres của bạn

pnpm db:up                     # Postgres trong Docker (bỏ qua nếu đã có sẵn)
pnpm migration:run             # dựng schema

pnpm dev                       # shared watch + api + web, một lệnh
```

Web ở http://localhost:5173, API ở http://localhost:3000/api.
Vite proxy `/api` sang cổng 3000, nên ở dev hai bên cùng origin và cookie
refresh hoạt động bình thường.

Muốn chạy riêng thì vẫn có `pnpm dev:api` và `pnpm dev:web` — nhưng nhớ
`pnpm build:shared` trước, vì api và web đều đọc `packages/shared/dist`.

> **`packages/shared` build ra HAI bản.** CommonJS cho NestJS, ESM cho Vite.
> Bản CJS dùng `__exportStar(require(...))` mà Rollup không phân tích tĩnh
> được, nên nếu chỉ có CJS thì web sẽ vỡ ngay khi import một *giá trị* (không
> phải type) từ shared. `pnpm dev` watch cả hai bản.

### Lệnh tiện ích

| Lệnh | Việc |
|---|---|
| `pnpm dev` | chạy tất cả: shared watch, api, web |
| `pnpm dev:stop` | tắt FE + BE (thêm `--db` để tắt luôn Postgres) |
| `pnpm db:up` / `pnpm db:down` | bật/tắt Postgres trong Docker |
| `pnpm db:psql` | mở psql vào DB đó |
| `pnpm typecheck` | typecheck cả ba workspace |
| `pnpm migration:generate` | sinh migration từ thay đổi entity |
| `pnpm seed:dev` | dữ liệu mẫu để chạy thử (cộng thêm, không xóa gì) |
| `pnpm --filter @benhai/api test` | test phần logic thuần (trễ/đúng giờ, khóa bảng) |

---

## Nhật ký quyết định thiết kế

Ghi lại để người tiếp quản sau này hiểu *vì sao*, không chỉ *là gì*.

### 1. `synchronize: false` — vĩnh viễn, kể cả ở dev
Footgun lớn nhất của TypeORM. Tiện lúc đầu nhưng sẽ có ngày nó tự drop
một cột chứa dữ liệu điểm danh thật. Luôn dùng `migration:generate`.

### 2. Enum lưu dạng `varchar`, không dùng native enum của Postgres
Ngoại lệ: `Gender`, `Term` (chắc chắn không đổi). Lý do: thêm một giá trị
`AttendanceStatus` mới chỉ là sửa `packages/shared/src/enums.ts`, không
phải `ALTER TYPE` — thao tác mà migration của TypeORM xử lý rất lộn xộn.

### 3. Cấu hình thời gian được SNAPSHOT vào từng buổi học
`AttendanceSetting` chỉ được đọc ở **một chỗ duy nhất**:
`SessionFactoryService.buildSnapshot()`. Sau đó `StudySession` giữ cứng
`startAt`, `onTimeUntil`, `qrUntil`, `lockAt`.

Vì sao: cấu hình là *sự thật lịch sử*. Admin đổi cửa sổ từ 15 xuống 5
phút vào tháng 3 **không được phép** biến các em từng đúng giờ hồi tháng 9
thành đi trễ. Đây cũng khiến việc mở rộng sau này (cấu hình riêng theo
khối/lớp) gần như miễn phí — chỉ sửa duy nhất hàm đó.

### 4. Công thức điểm thì ngược lại: tính ĐỘNG lúc đọc
`ScoringConfig` versioned, không sửa tại chỗ. Điểm không lưu cứng vào DB.
Chỉ khi Admin bấm **"Chốt học kỳ"** mới snapshot vào `ScoreSnapshot`, để
số trên hệ thống khớp với bảng điểm đã in phát cho phụ huynh.

### 5. Hợp nhất `persons` cho cả học viên lẫn giáo lý viên
Lý do **không phải** "dự trưởng là thiếu nhi năm ngoái" — dự trưởng là
giáo lý viên phụ lớp. Lý do thật: `Sacrament` và `Note` áp dụng cho cả
hai đối tượng. Nếu tách bảng, hai bảng đó buộc phải dùng khóa đa hình,
mà Postgres không kiểm tra được ràng buộc toàn vẹn của khóa đa hình.

### 6. ~~Không tin đồng hồ điện thoại~~ → ĐỒNG HỒ KHÔNG QUYẾT ĐỊNH GÌ CẢ
Quyết định cũ: server dựng lại `serverCheckInAt` từ `deviceCheckInAt` +
`clockOffsetMs` rồi so với `onTimeUntil` để tự hạ "Có mặt" thành "Đi trễ".

**Đã gỡ bỏ.** Giáo lý viên đứng trong lớp, cái đồng hồ thì không. Em đến
8h20 vì lễ gia đình kéo dài là **có mặt**; em 8h20 mới lững thững vào là
**đi trễ** — cùng một dấu thời gian, hai bản ghi khác nhau, và chỉ con người
phân biệt được. Phần mềm ghi đè phán đoán đó tạo ra một cuộc cãi vã mà giáo
lý viên phải thắng hai lần, tệ hơn là không tự động gì cả.

Vẫn **ghi** `deviceCheckInAt` / `clockOffsetMs` / `serverCheckInAt`: "lúc nào
ghi" là dữ kiện đáng giữ — bảng toàn vắng mặt điền lúc 23h50 thứ Bảy đọc rất
khác bảng điền trong giờ học. Bốn mốc giờ vẫn được snapshot vào từng buổi
(quyết định #3): là sự thật lịch sử, không tốn gì, và QR ở GĐ 2 sẽ cần.

### 6b. Đi trễ không cần lý do
Gộp `LATE_EXCUSED` + `LATE_UNEXCUSED` thành **một** `LATE`, bỏ hẳn cột
`late_reason`. Lý do: nếu giáo lý viên chấp nhận việc đi trễ thì họ đánh dấu
**Có mặt** — "trễ có phép" mô tả một quyết định không ai làm như vậy.

Cùng với #6, luồng điểm danh giờ **không có luật tự động nào**: chạm gì lưu
nấy. `keepAsMarked` (cờ cho phép con người ghi đè đồng hồ) đã bị gỡ cùng với
chính cái đồng hồ nó dùng để cãi.

Migration `DropLateReason` ánh xạ **giữ nguyên điểm**: `LATE_EXCUSED → PRESENT`
(cùng 3 điểm), `LATE_UNEXCUSED → LATE` (cùng 1 điểm). Không em nào lệch một
điểm nào — quan trọng hơn sự gọn gàng, vì điểm học kỳ có thể đã đọc cho phụ
huynh rồi. Lý do đã gõ được dồn vào `note` chứ không xóa.

**Cái đuôi bị bỏ sót: điện thoại không được migrate.** `DropLateReason` sửa
máy chủ; IndexedDB trên máy thì không, và không có lý do gì để tự sửa —
`cacheSheetPayload` chỉ ghi đè những lớp có người tải lại. Một lớp cached từ
trước khi đổi enum giữ nguyên chuỗi cũ vô thời hạn, và mọi màn hình tô màu
theo status **đã lưu** tra vào bảng bốn khóa đều nhận `undefined` rồi chết
ngay ở phép đọc thuộc tính đầu tiên — **trang trắng** ở danh sách lớp, sinh
ra từ dữ liệu nằm im trên máy từ trước đó hàng tháng.

Vá hai tầng. `db.version(3)` trong `offline-db.ts` ánh xạ **đúng như migration
máy chủ** (kể cả `serverStatus`, thứ mà "hủy thay đổi" khôi phục về) — chọn
ánh xạ khác ở đây sẽ khiến máy và máy chủ bất đồng về một Chúa nhật có thể đã
đọc cho phụ huynh. Và `statusColor()` / `statusLabel()` biến phép tra thành
**toàn phần**: một status lạ hiện ra mã thô trên nền hổ phách. Xấu, và đó là
chủ ý — nó nói "bản build này không biết giá trị này" thay vì lặng lẽ để
trống đúng ô ghi việc đi học của một đứa trẻ.

Bài học chung: `Record<string, T>` khiến TypeScript trả về `T` cho **mọi**
chuỗi và không bao giờ nhắc rằng chỉ có bốn khóa tồn tại. Tra bằng giá trị đến
từ DB hay máy chủ thì phải đi qua hàm có đường lui.

### 7. ⚠️ iOS xóa IndexedDB sau 7 ngày
App dùng đúng 1 lần/tuần — nằm chính xác trên ranh giới đó. Nếu một huynh
trưởng nghỉ một Chúa nhật, tuần sau mở app là mất sạch dữ liệu offline,
đúng lúc 8h sáng giữa sân nhà thờ.

PWA **đã cài vào màn hình chính** không bị áp giới hạn này. Vì vậy màn hình
hướng dẫn cài đặt là **bước setup có kiểm tra**, không phải gợi ý —
`App.tsx` chặn không cho vào trang điểm danh nếu đang chạy trong tab Safari.

### 8. Relation của TypeORM là `undefined` nếu chưa load
TypeScript **không** cảnh báo. Quy tắc: service luôn chỉ định `relations`
tường minh, không bao giờ dựa vào lazy loading. Với hàm tính điểm chuyên
cần, một chỗ quên `relations` sẽ cho kết quả sai *âm thầm* chứ không văng lỗi.

### 9. Phần tính điểm chuyên cần: viết SQL, đừng dùng Repository API
Đây là chỗ TypeORM mạnh hơn Prisma. Nạp 40.000 dòng ra rồi tính bằng
JavaScript là sai lầm. Dùng `QueryBuilder` hoặc một Postgres view.

### 10. Máy always-on nhỏ, và database ĐƯỢC PHÉP ngủ
Ngân sách vận hành: tối đa 100k/tháng, chưa tính tên miền và hosting tĩnh.
Ở mức đó **không mua được Postgres managed luôn thức** — rẻ nhất là
$19/tháng, gấp năm lần trần. Vậy nên việc Neon ngủ sau 5 phút là *ràng
buộc*, không phải lựa chọn. Điều đáng ghi lại là ta thiết kế **quanh** nó
thay vì chống lại nó.

**Vì sao không serverless, dù đã cân nhắc nghiêm túc.** Cloud Run
scale-to-zero tốn 0đ, nhưng phải bù lại bằng warm-up cron cộng Cloud
Scheduler cho ba lịch nhắc — sáu mảnh phải vận hành thay vì hai. Máy
always-on cho phép chạy cron nghiệp vụ bằng `@nestjs/schedule` ngay trong
process. Với một app mà hỏng âm thầm lúc 8h sáng Chúa nhật là kịch bản tệ
nhất, ít mảnh ghép đáng giá hơn khoản tiết kiệm 83k/tháng.

**Vì sao DB ngủ không gây hại.** Lúc điểm danh, app không gọi mạng lần nào
(xem `offline-db.ts`). Cold start chỉ chạm được vào việc tải dữ liệu trước
— làm khi còn WiFi — và việc đồng bộ sau, vốn đã có `attempts`/`lastError`
để retry. Đường đi quan trọng nhất miễn nhiễm hoàn toàn.

**Hệ quả bắt buộc — đừng bỏ qua:** health check của Fly phải trỏ vào một
endpoint KHÔNG chạm DB. Nếu nó chạy `SELECT 1` đúng lúc Neon đang ngủ,
check sẽ timeout → Fly kết luận máy hỏng → restart → gọi lại DB đang ngủ
→ **vòng lặp restart**, xảy ra đúng sáng Chúa nhật sau nhiều ngày nhàn
rỗi. Tách `/api/health` (chỉ trả 200) khỏi `/api/ready` (có `SELECT 1`,
chỉ dùng để chẩn đoán thủ công). Đồng thời giữ `idleTimeoutMillis` **ngắn
hơn** cửa sổ 5 phút của Neon, nếu không pool sẽ phát ra những kết nối đã
chết.

**Ngưỡng xét lại.** Nếu mức thu tối thiểu hàng tháng của Fly vượt
$3,85/tháng, đảo về Cloud Run + warm-up cron. Nếu về sau có ngân sách cho
Postgres managed luôn thức, phần phòng thủ ở trên có thể gỡ — nhưng
**đừng gỡ phần offline-first**, nó bảo vệ trước mạng yếu chứ không chỉ
trước DB ngủ.

### 11. Phụ huynh xem được, nhưng KHÔNG có tài khoản
~1000 học viên nghĩa là ~1000 tài khoản phải cấp, phải reset mật khẩu, phải
thu hồi — cho những người mở app hai lần một năm. Không đáng. Thay vào đó
phụ huynh cầm một **mã in trên phiếu**, quét QR ra `/ph/<mã>` hoặc gõ tay.

**Mã của phụ huynh KHÁC mã QR trên thẻ của trẻ.** `Person.publicCode` nằm
trên tấm thẻ đeo cổ giữa sân nhà thờ, và nó là mã *ghi* — GLV quét nó để
điểm danh. Dùng lại nó ở đây thì bạn nào chụp trộm thẻ bạn mình là đọc
được toàn bộ học bạ, và một credential vừa ghi điểm danh vừa đọc hồ sơ thì
không có chỗ nào in ra là an toàn. Nên có `Person.parentCode` riêng, xoay
được, và xoay là **thu hồi thật**: phiên đăng nhập mang theo vân tay của mã
đã mở nó, nên mọi cookie sinh từ mã cũ chết ở request kế tiếp
(`codeFingerprint`).

**Trang phụ huynh là entry HTML thứ hai (`ph.html`), không phải một route.**
`App.tsx` làm ba việc trước khi vẽ, và cả ba đều sai với phụ huynh: cổng
"hãy cài app vào màn hình chính" trên iOS Safari (phụ huynh quét QR bằng
iPhone sẽ **không bao giờ** thấy được gì), service worker, và IndexedDB
offline. Tách entry còn khiến bundle của họ là 7 kB thay vì 310 kB.

**Nhận xét mặc định là KHÔNG công khai.** Mỗi nhận xét có ô tick riêng
(`noteForYearPublic`, `notePublic`), mặc định `false`, và cờ đó vào
AuditLog cùng với nội dung — "ai cho phụ huynh xem cái này?" là câu chỉ
hỏi một lần, trong một cuộc nói chuyện khó chịu. Không có công tắc chung
cho cả hệ thống: "cháu tiến bộ rõ" viết để gia đình đọc, còn "hay nói
chuyện, đã nhắc ba lần" viết cho GLV năm sau, và một công tắc duy nhất sẽ
buộc giáo xứ chọn bỏ hẳn một trong hai.

**Cái gì vĩnh viễn không ra tới đó:** số điện thoại, ghi chú sức khỏe,
`generalNote`, bảng `notes`, và `AttendanceRecord.note` (thứ GLV viết về
buổi sáng hôm đó, cho GLV khác đọc). `packages/shared/src/parent.ts` cố
tình **không** import từ `students.ts`: hai payload trôi xa nhau là *mục
đích*, không phải cái giá — nếu dùng chung, ngày ai đó thêm một field cho
ban giáo lý là ngày field đó lên trang công khai.

### 12. Quản lý huynh trưởng: NGƯỜI, PHÂN CÔNG và TÀI KHOẢN là ba thứ khác nhau
Sổ nhân sự (`/catechists`, Admin + Ban học vụ) cố tình tách làm ba, vì gộp
lại là gộp ba câu hỏi vốn không cùng một câu trả lời:

**Sổ neo vào `catechist_profiles`, không neo vào "có ghi danh năm nay".**
Một huynh trưởng đang giữa hai lớp, hay một người vừa nhận về tháng 8 chờ
tháng 9 mới đứng lớp, vẫn phải nằm trong sổ — nếu neo vào enrollment thì
màn hình *không hiển thị được chính những người nó sinh ra để phân công*.

**Phân công mới là thứ cấp quyền.** `ClassScopeService` đọc đúng dòng
`enrollments` đó ở **mỗi request**, nên "chuyển anh A khỏi lớp 2" là một
thao tác an ninh chứ không phải sửa nhãn. Vì vậy nó **đóng theo ngày, không
xóa**: các bảng điểm danh đã ghi vẫn trỏ vào dòng đó, và xóa đi thì cả một
học kỳ Chúa nhật trở thành lớp không có ai phụ trách trên hồ sơ. Đóng phân
công cũng gỡ luôn `isPrimary` — một phân công đã hết mà còn mang cờ "phụ
trách" là một lớp có người phụ trách không vào được lớp.

**`CatechistProfile.level` và `Enrollment.role` là MỘT sự thật ghi hai chỗ**,
nên khi đổi cấp, service viết lại luôn các phân công *của niên khóa hiện
hành* (chỉ niên khóa này: thăng cấp tháng 3 không làm ai thành huynh trưởng
hồi tháng 9). Để hai cột lệch nhau thì màn hình nói một đằng, mọi câu query
hiểu một nẻo, và không có gì làm lộ ra chuyện đó.

**Tài khoản là quyền riêng của ADMIN, ngay cả khi Ban học vụ quản lý sổ.**
Ban học vụ *đọc được* tên đăng nhập và trạng thái — "chị Lan không đăng
nhập được" là câu họ bị hỏi trước tiên — nhưng không đổi được gì.

**Mật khẩu do máy chủ sinh, hiện đúng MỘT LẦN.** Admin gõ mật khẩu vào form
nghĩa là mật khẩu đó nằm trong một text field, trong autofill của trình
duyệt, và trong bất cứ thứ gì trình duyệt quyết định nhớ. Bảng chữ cái bỏ
`l/1` và `o/0` vì chuỗi này được **đọc to giữa sân nhà thờ**. Ghi rõ giới
hạn: *đặt lại mật khẩu KHÔNG đá các máy đang đăng nhập ra* — refresh token
không đối chiếu với mật khẩu (xem `AuthService.refresh`), nên thứ thật sự
chặn được một chiếc máy là `isActive: false`, và màn hình nói đúng như vậy.

**Admin không tự hạ quyền hay tự vô hiệu hóa mình được.** Một giáo xứ có một
tài khoản admin và một cú chạm nhầm thì đường quay lại duy nhất là mở console
database, vào sáng Chúa nhật. Admin *khác* vẫn làm được cả hai — đó mới là
cách gỡ một quản trị viên.

### 13. Tuần điểm danh là một phần CỦA niên khóa, không phải màn hình bên cạnh
Bẫy 2 ở mục dưới nói buổi `CANCELLED` không vào mẫu số — đúng, và trong một
thời gian dài **không có cách nào đánh dấu một tuần là `CANCELLED` sau khi
buổi đó đã được tạo.** Khai báo nghỉ Tết trễ hai tuần nghĩa là tuần đó vẫn
tính, cả giáo xứ mang một buổi vắng không phép, in lên phiếu điểm, không sửa
được từ trong app.

Bản sửa đầu tiên cho việc đó một màn hình riêng (*Lịch điểm danh*) và **đó là
chỗ sai còn lại**: tạo niên khóa ở một nơi, dựng lịch ở một nơi khác, hai lần
vào, và ở giữa là một niên khóa nhìn rất bình thường trong danh sách mà không
có Chúa nhật nào trong đó. Cách phát hiện duy nhất là sáng Chúa nhật.

Nên **niên khóa CHÍNH LÀ các tuần của nó**. Tạo niên khóa là khai một lần:

| | Khai lúc nào | Sửa được không |
|---|---|---|
| **Tuần bắt đầu** | lúc tạo | ❌ không bao giờ |
| **Tuần kết thúc** | lúc tạo | ❌ không bao giờ |
| **Thứ trong tuần** | suy ra từ tuần bắt đầu | ❌ không bao giờ |
| **Tuần nghỉ + lý do** | lúc tạo, hoặc sau đó | ✅ bất cứ lúc nào niên khóa còn mở |
| **Tên** | lúc tạo | ✅ |

Hai cột đó là toàn bộ thiết kế. Tuần bắt đầu/kết thúc là **hình dạng** của niên
khóa — dời chúng sau khi các lớp đã điểm danh là thêm hoặc bớt tuần vào mẫu số
của mọi em mà không ai yêu cầu, nên `PATCH /academic-years/:id` chỉ còn sửa
tên. Tuần nghỉ thì **phải** sửa được mãi: Tết biết từ tháng 6, còn một trận lụt
thì không.

Toàn bộ buổi học của niên khóa được ghi trong **cùng transaction** tạo niên
khóa (`AcademicYearsService.create` → `YearCalendarService.materialise`), nên
"niên khóa rỗng" không còn là trạng thái hệ thống này chạm tới được.

Chi tiết ở `docs/diem-danh.md` mục 10 bis. Ba điều đáng nhớ:

* **Preview và Save chạy chung một hàm** (`buildPlan`). Bảng xác nhận không
  phải bản mô tả của thao tác, nó **là đầu vào** của thao tác.
* **Không xóa bao giờ.** Tuần rời lịch thì `CANCELLED`; bảng điểm danh và
  record treo trên đó là sổ sách của giáo xứ.
* **Chỉ ADMIN**, kể cả Ban học vụ cũng không — thêm một buổi bù là việc học
  vụ, đổi tuần nghỉ là dịch chuyển mẫu số điểm chuyên cần của cả ngàn em cùng
  lúc. Kiểm tra hai lớp: `@Roles` ở controller **và** trong service.

Phần thuần của nó (`year-calendar.ts`: liệt kê tuần, quyết định
tạo/nghỉ/mở lại) tách riêng và có test, cùng lý do như `scoring.ts` — đây là
mẫu số của mọi điểm chuyên cần, nên luật phải chốt được bằng test chứ không
phải tranh luận vào tháng 3.

### 14. Niên khóa: tạo, chuyển, ĐÓNG — và huynh trưởng chỉ thấy niên khóa hiện hành
Niên khóa là xương sống của schema — lớp, ghi danh, buổi học, điểm số đều
treo trên nó — nhưng **không có gì trong app tạo được một niên khóa**, chỉ có
seed script. Nên một giáo xứ đi tới tháng 9 năm thứ hai chỉ có một cách: kéo
dài `endDate` của niên khóa cũ ra. Kết quả là "niên khóa 2025-2026" dài tám
mươi tuần, và màn hình xem theo tuần ném cho huynh trưởng **mọi Chúa nhật kể
từ ngày cài app**.

`/academic-years` (ADMIN) sửa chuyện đó. Vòng đời đầy đủ:

1. **Tạo niên khóa mới cùng toàn bộ tuần của nó** (tháng 6) — **chưa gì thay
   đổi**, nó chưa phải hiện hành.
2. Lập lớp và ghi danh.
3. Tháng 9, **chuyển sang** — lúc này mọi thứ mới đổi.
4. Trong năm, sửa **tuần nghỉ** khi giáo xứ công bố (mục 13).
5. Cuối năm, **đóng niên khóa** — sổ điểm danh được lưu trữ.

Bước 1–2 cách bước 3 hàng tuần là **cố ý**. Gộp lại nghĩa là cách duy nhất để
chuẩn bị cho tháng 9 là đẩy cả giáo xứ sang một niên khóa rỗng rồi ngồi điền.

**Đúng MỘT niên khóa hiện hành.** Chuyển là một transaction xóa cờ ở mọi dòng
rồi mới đặt — `currentYear()` được gần như mọi service gọi, hai dòng
`is_current` nghĩa là nó trả về dòng nào tùy hôm đó Postgres thích.

**ĐÓNG NIÊN KHÓA là một biến cố thật, nên nó là một thao tác thật.** Không có
nó, "năm ngoái" chỉ là một năm tình cờ không ai mở ra — vẫn ghi được, chỉ cách
một `academicYearId` gõ nhầm là một bản sửa rơi vào tháng 9 của năm sai. `close`
khóa **mọi bảng chưa khóa** của niên khóa rồi đóng dấu nó; từ đó `assertYearOpen`
chặn mọi đường ghi, **kể cả override của Admin** — đó mới là cửa quan trọng,
vì nó là cửa được xây ra để với qua một bảng đã khóa. Đọc thì vẫn đọc đủ.

Niên khóa đã đóng **vẫn được là niên khóa hiện hành**: giáo xứ hết năm học
tháng 5 và tháng 8 mới tạo năm mới, mà bỏ cờ `is_current` thì suốt mùa hè mọi
màn hình báo "chưa có niên khóa hiện hành". Ngược lại, **không chuyển sang**
một niên khóa đã đóng được — huynh trưởng sẽ đứng trước một cuốn sổ từ chối
mọi thao tác.

`reopen` có thật, **bắt buộc ghi lý do**, vào cùng AuditLog. Đóng là thao tác
dứt khoát nhất ở màn hình này và chỉ cách một cú chạm.

**Không có endpoint xóa niên khóa, và sẽ không có.** Niên khóa là cha của mọi
bản ghi điểm danh bên trong nó.

**Ai thấy niên khóa nào** — luật nằm ở `ClassScopeService.canReadPastYears`,
cạnh mọi luật "bạn được xem gì" khác:

| | Niên khóa hiện hành | Niên khóa cũ |
|---|:-:|:-:|
| ADMIN, Ban học vụ (MANAGER), Cha xứ (OBSERVER) | ✅ | ✅ |
| Huynh trưởng (CATECHIST) | ✅ | ❌ |

Lọc **trong SQL** ở `/academic-years`, không phải lọc ở React: huynh trưởng
chỉ nhận về một dòng, nên ô chọn niên khóa trên màn hình xem theo tuần **tự
biến mất** với họ mà không file .tsx nào phải hỏi role. Gõ thẳng
`?academicYearId=` của niên khóa cũ thì nhận 403.

### 14 bis. Lập lớp — bước duy nhất trước đây chỉ có seed script làm được
Lớp thuộc về **đúng một niên khóa**: "Thiếu Nhi 1" của 2025-2026 và của
2026-2027 là hai bản ghi khác nhau, vì các em và huynh trưởng là những người
khác nhau. Điều đó đúng, và nó có một hệ quả không ai dựng: **mỗi tháng 9 phải
lập lại cả bộ lớp**, mà thứ duy nhất trên đời tạo được một lớp là
`seed-dev.ts`. Giáo xứ tạo được niên khóa, dựng được tuần, ghi danh được các
em — rồi không có chỗ nào để đặt các em vào.

`/classes/manage` + `POST/PATCH/DELETE /classes` (`ClassAdminService`) lấp chỗ
đó. Ba điều đáng nhớ:

* **Hai danh sách lớp, cố ý.** `GET /classes` trả lời *"Chúa nhật này tôi mở
  được lớp nào"* — lọc theo người gọi, niên khóa hiện hành, mọi điện thoại
  trong giáo xứ đọc mỗi tuần. `GET /classes/manage` trả lời *"niên khóa này có
  những lớp nào"* — tất cả, kèm ai đang phụ trách. Gộp hai câu hỏi vào một
  endpoint kèm một cờ là cách để danh sách Chúa nhật trả về cả giáo xứ vào ngày
  ai đó đặt sai giá trị mặc định của cờ.
* **Niên khóa luôn được NÊU TÊN, không suy ra từ `is_current`.** Lớp tháng 9
  được lập trong tháng 8, *trước khi* niên khóa đó thành hiện hành; một lệnh
  tạo âm thầm dùng "niên khóa đang chạy" sẽ nhét toàn bộ vào năm sắp kết thúc.
* **`DELETE` chỉ xóa được lớp CHƯA TỪNG có gì.** Không phải "không còn ghi danh
  nào" — mà là chưa từng, kể cả em nghỉ hồi tháng 11, kể cả một bảng điểm danh.
  Đó đúng một trường hợp: dòng gõ nhầm năm phút trước. Còn lại là sổ sách giáo
  xứ, và server **từ chối** chứ không cảnh báo. Cờ `deletable` được tính lại
  **trong transaction**, vì cờ mà màn hình được vẽ bằng là cờ của lúc tải trang.

Màn hình đọc từ trên xuống theo đúng thứ tự việc làm trong tháng 8: chọn niên
khóa (thường là **năm sau**, không phải năm đang chạy) → thêm lớp theo ngành →
rà xuống tìm dòng đỏ *"chưa có huynh trưởng"*. Câu cuối là câu cả danh sách
tồn tại để trả lời, nên nó nằm trên từng dòng chứ không nấp sau một cú chạm.

**Ngành (`divisions`) được seed bằng migration**, không phải bằng tay: bảng đã
tồn tại từ migration đầu tiên và chưa bao giờ có gì đổ vào ngoài seed dev. Vô
hại khi chưa có màn hình lập lớp; hết vô hại ngay khi có, vì ngành là khóa
ngoại bắt buộc chọn từ một danh sách — và trên database production sạch, danh
sách đó rỗng. `SeedDivisions` đổ năm ngành chuẩn với `ON CONFLICT DO NOTHING`,
nên máy nào đã có "Thiếu Nhi" thì giữ nguyên dòng cũ cùng id của nó.

### 15. NGƯỜI không thuộc niên khóa — GHI DANH mới thuộc
Sổ học viên trước đây được dựng từ bảng `enrollments`, nên "là học viên của
giáo xứ" âm thầm có nghĩa là "có lớp trong niên khóa hiện hành". Em nào nhập
vào tháng 8, trước khi xếp lớp, thì tồn tại trong database và **không xuất
hiện trên bất kỳ màn hình nào** — kể cả màn hình mà admin sẽ mở ra để xếp lớp
cho em.

Ba thứ tách bạch:

| | Thuộc về | Có thể thiếu? |
|---|---|---|
| `persons` + `student_profiles` / `catechist_profiles` | giáo xứ | không |
| `enrollments` (lớp nào, từ ngày nào) | **một niên khóa** | **có** |
| `study_sessions` (các tuần) | **một niên khóa** | có |

Nên sổ học viên bây giờ dựng từ `student_profiles` và LEFT JOIN ghi danh của
niên khóa hiện hành — giống hệt cách sổ huynh trưởng vẫn dựng từ
`catechist_profiles`. Kèm theo bộ lọc **"chưa xếp lớp"**, vì đó là câu hỏi mà
việc xếp lớp bắt đầu từ đó. Với huynh trưởng thì join vẫn là INNER: "mọi em
trong giáo xứ" không phải danh sách huynh trưởng được xem, và một em chưa có
lớp thì không thuộc lớp nào của họ.

Hệ quả bên trong: `create` và `assign` **không còn hỏi "niên khóa hiện hành"
là gì**. Ghi danh được viết vào niên khóa mà **lớp đó** thuộc về — id của lớp
đã nói rõ niên khóa rồi, hỏi lại cờ `is_current` chỉ có thể sinh ra câu trả
lời thứ hai, và hai câu sẽ đá nhau đúng vào lúc admin chuẩn bị lớp cho tháng 9
sang năm.

### 16. "Xóa" là hai thao tác khác nhau, và mặc định KHÔNG xóa gì
`docs/diem-danh.md` mục 13 nói kỹ. Tóm tắt:

* **Cho nghỉ** (mặc định, có thể hoàn tác): đóng ghi danh theo **ngày**, đặt
  `Person.status = INACTIVE`, và **với huynh trưởng thì khóa luôn tài khoản** —
  phần thứ ba này mới là phần thật sự chặn được một chiếc máy. Điểm danh,
  điểm số, nhận xét: **không đụng tới**.
* **Xóa hẳn**: chỉ cho hồ sơ **chưa có bất kỳ dữ liệu nào**.
  `PersonHistoryService` đếm và **quyết định**, không phải sự tự tin của admin
  và cũng không phải hộp thoại xác nhận thứ hai. Bị từ chối thì thông báo
  **kể tên** cái đang vướng ("đã có 2 bảng điểm danh, 2 bí tích") — "không xóa
  được" là câu dạy người ta rằng app hỏng.

Dòng AuditLog **sống lâu hơn người nó nói về**: `AuditLog.entityId` là varchar
không có khóa ngoại, đúng để "ai xóa hồ sơ em X" vẫn còn câu trả lời sau khi
em X biến mất — và nó chép cả tên, vì một id không tra được nữa thì không trả
lời gì.

**Ngày là nửa quan trọng còn lại.** Mọi sổ lớp trong app đều giải theo **ngày
của buổi học**, nên chuyển lớp không thể là `UPDATE class_group_id`: phải
**đóng cửa sổ cũ hôm trước và mở cửa sổ mới**. Ghi đè thì tháng 10 tự vẽ lại —
em biến mất khỏi lớp thật sự đã ngồi và xuất hiện, bị đánh vắng hàng tuần,
trong lớp chưa từng vào. Logic thuần nằm ở `enrolment-window.ts` và **có
test**, gồm cả ca sửa nhầm trong ngày.

---

## Hai bẫy đã được xử lý trong `packages/shared/src/scoring.ts`

**Bẫy 1 — mẫu số theo thời gian thực học.** Em nghỉ từ tháng 11 thì chỉ
tính các buổi trong `[effectiveFrom, effectiveTo]`. Lấy tổng số buổi cả năm
sẽ khiến em bị 0 điểm cho những buổi mà lúc đó em không còn là học viên.

**Bẫy 2 — buổi `CANCELLED` (nghỉ lễ/Tết) không vào mẫu số.**

Cả hai được xử lý trong `selectScorableSessions()`. Hàm thuần, không đụng
DB — nên khi cha xứ hỏi "sao con tôi được 7.5 điểm", bạn chạy lại được
đúng phép tính đó.

---

## Phân quyền

| Chức năng | ADMIN | MANAGER | CATECHIST | OBSERVER |
|---|:-:|:-:|:-:|:-:|
| Điểm danh, nhận xét, nhập điểm | ✅ mọi lớp | ✅ mọi lớp | ✅ lớp mình | ❌ |
| Submit bảng điểm danh | ✅ | ✅ | ✅ lớp mình | ❌ |
| Sửa bảng **đã khóa** | ✅ | ✅ | ❌ | ❌ |
| Import dữ liệu | ✅ | ✅ | ❌ | ❌ |
| Đánh giá giáo lý viên | ✅ | ✅ | ❌ | ❌ |
| Cấu hình, chốt học kỳ, cấp/truất quyền | ✅ | ❌ | ❌ | ❌ |
| **Thêm / xếp lớp / cho nghỉ học viên** | ✅ | ❌ | ❌ | ❌ |
| **Thêm / phân công lớp / cho nghỉ huynh trưởng** | ✅ | ❌ | ❌ | ❌ |
| Sửa hồ sơ học viên, huynh trưởng | ✅ | ✅ | ❌ | ❌ |
| **Tạo / đổi tên / chuyển niên khóa** | ✅ | ❌ | ❌ | ❌ |
| **Đóng / mở lại niên khóa** | ✅ | ❌ | ❌ | ❌ |
| **Xem niên khóa cũ** | ✅ | ✅ | ❌ | ✅ |
| **Khai báo tuần nghỉ của niên khóa** | ✅ | ❌ | ❌ | ❌ |
| **Lập lớp / sửa lớp / xóa lớp trống** | ✅ | ❌ | ❌ | ❌ |
| **Xem danh sách lớp của một niên khóa** | ✅ | ✅ | ❌ | ❌ |
| Thêm lẻ một buổi học (buổi bù) | ✅ | ✅ | ❌ | ❌ |
| Xem điểm danh theo tuần | ✅ mọi lớp | ✅ mọi lớp | ✅ lớp mình | ✅ |
| Xem toàn bộ báo cáo | ✅ | ✅ | lớp mình | ✅ |

`OBSERVER` dành cho cha xứ và trưởng xứ đoàn: xem tất cả, không sửa gì.
Nhóm được sửa công thức điểm và cấp/truất quyền nên càng ít người càng tốt.

**"Lớp mình" được kiểm HAI tầng, không phải một.** Tầng 1 hỏi *"được đụng vào
bảng này không"*; tầng 2 hỏi *"được đụng vào học viên này không"*. Tầng 1 một
mình là chưa đủ: `sheetId` và danh sách `studentId` cùng nằm trong một request
và mới chỉ `sheetId` được kiểm. Xem mục 7 của [docs/diem-danh.md](docs/diem-danh.md).

## Vòng đời bảng điểm danh

```
CN 08:00 ─── OPEN ──────────────► SUBMITTED ──┐
              │ HT/DT sửa tự do   (HT/DT chốt) │
              │                                 ▼
T7 23:59 ─────┴──── tự động ─────────────────► LOCKED
                    (nếu chưa submit,      chỉ ADMIN/MANAGER sửa
                     autoLocked = true)     mọi lần sửa → AuditLog
```

**Khóa được tính LƯỜI, không phụ thuộc cron.** Bảng bị khóa ngay khi có ai
chạm vào nó sau `lockAt` (`ensureLockState`), nên tính đúng đắn không phụ
thuộc vào một scheduler còn sống. Một bảng mở toang cả tuần vì job chết thì
tệ hơn nhiều so với một bảng khóa sớm một phút.

**Vẫn chưa làm, và vẫn bắt buộc phải có trước khi chạy thật:** cron **nhắc**
sáng thứ 5 và 20:00 thứ 7 cho các lớp chưa submit. Việc *khóa* thì đã đúng,
nhưng việc *nhắc trước hạn* chưa có gì thay thế — không có nó thì mỗi tuần sẽ
có vài lớp bị tự khóa với dữ liệu mặc định *toàn bộ vắng mặt*, hỏng dữ liệu
nghiêm trọng hơn cả việc không có app.

Chi tiết đầy đủ về điểm danh — phân quyền hai tầng, quy tắc trễ/đúng giờ,
tầng offline — nằm ở **[docs/diem-danh.md](docs/diem-danh.md)**.

## Danh sách học viên và hồ sơ cá nhân

Vào từ trang chính → **Danh sách học viên**.

* **Huynh trưởng / dự trưởng** thấy đúng lớp mình phụ trách trong niên khóa
  hiện hành. Chỉ có một lớp thì vào thẳng, không phải bấm qua danh sách một
  dòng.
* **Admin / quản lý / cha xứ** thấy mọi lớp, thêm "Tìm trong tất cả các lớp"
  — tìm theo tên thánh, họ tên hoặc **mã thẻ QR** (mã khớp chính xác, tên
  khớp gần đúng).
* Bấm vào một em → trang hồ sơ: thông tin cá nhân, liên hệ phụ huynh, bí
  tích, và **từng niên khóa là một panel gập/mở được** — niên khóa hiện hành
  mở sẵn, các năm cũ thu về một dòng.

**Gập theo niên khóa, và năm cũ không tải cho tới khi mở.** Em học năm thứ
năm là ~250 dòng Chúa nhật; hiện hết không chỉ dài mà còn **chôn mất năm nay**,
vốn là thứ gần như mọi lượt xem đều cần. Với một database được phép ngủ
(quyết định #10), việc *không hỏi* mới là tính năng.

Trong mỗi panel: **nhận xét niên khóa** (một ô cho cả năm, không phải mỗi buổi
một ô — xem [docs/diem-danh.md](docs/diem-danh.md) mục 4), điểm chuyên cần, và
danh sách buổi.

**Lọc bằng SQL, không lọc ở tầng UI.** Huynh trưởng không bao giờ *nhận được*
tên em lớp khác — kể cả khi bấm "tất cả các lớp", máy chủ trả về đúng lớp của
họ. Không có gì để màn hình phải giấu, nên cũng không có gì để nó quên giấu.

**Sửa: chỉ Admin/Quản lý.** Payload hồ sơ mang sẵn `canEdit` / `canViewContact`
do máy chủ tự quyết; màn hình chỉ vẽ theo, không tự suy ra từ chuỗi vai trò —
nếu không sẽ có hai bản luật phân quyền, và bản trong React là bản không ai
viết test.

| Thao tác | HT/DT lớp mình | Admin/Quản lý |
|---|:-:|:-:|
| Xem danh sách + hồ sơ | ✅ | ✅ mọi lớp |
| Xem SĐT phụ huynh | ✅ (ghi log) | ✅ (ghi log) |
| Sửa thông tin cá nhân | ❌ | ✅ → `AuditLog` |
| Sửa điểm danh từng buổi | ❌ | ✅ → `AuditLog`, **bắt buộc lý do** |
| Viết nhận xét niên khóa | ❌ | ✅ → `AuditLog` |

**Sửa điểm danh từ trang hồ sơ** đi theo *buổi học + học viên*, không theo
`sheetId`. Máy chủ tự tra em đó ngồi lớp nào **vào ngày đó** (chuyển lớp giữa
năm thì bản sửa tháng 10 phải rơi vào bảng của lớp cũ), và **tự tạo bảng nếu
tuần ấy chưa ai mở** — nếu không thì đúng những tuần cần sửa nhất lại là những
tuần không sửa được. Lý do là bắt buộc kể cả khi bảng còn `OPEN`: với lại vào
lớp từ ngoài màn hình điểm danh luôn là thao tác hành chính, và một nhật ký chỉ
phủ bảng đã khóa là nhật ký thủng đúng chỗ người ta cần dùng.

**Buổi chưa tới không vào mẫu số.** Lịch cả năm được tạo sẵn, buổi không có
bản ghi tính là vắng — cộng cả 50 Chúa nhật còn lại thì mọi em đều gần 0 điểm
từ tháng 9 tới tháng 5. Lọc ở tầng service chứ không ở `scoring.ts`: file đó
thuần, không đọc đồng hồ, và đó chính là thứ khiến phép tính điểm chạy lại
được.

## Điều hướng: thanh dưới trên điện thoại, cột trái trên màn lớn

**Mọi đích đến nằm trên một thanh điều hướng thường trực** (`lib/AppNav.tsx`):
*Trang chính · Điểm danh · Học viên / Quản lý · Cài đặt*. Một component,
hai hình dạng, và hình dạng do `index.css` quyết định chứ không phải do
JavaScript:

| | dưới 700px | từ 700px |
|---|---|---|
| hình dạng | thanh **cố định dưới đáy**, icon trên chữ dưới | **cột trái**, icon cạnh chữ, có tên app ở đầu |
| lý do | tầm với của ngón cái khi cầm một tay | chuột không có tầm với; thanh dưới chỉ ăn chiều cao |

Trước đó **cách duy nhất** để đi đâu là nút `⋮` ở **góc trên bên phải**: hai
lần chạm cho mọi màn hình, ở đúng góc xa ngón cái nhất, và danh sách nơi có thể
đến bị **giấu cho tới khi bung menu**. Giờ là một lần chạm, luôn ở cùng một
chỗ, và **mục đang đứng được tô sáng** mà không cần mở gì cả.

**Bốn mục cho tất cả mọi người.** Mục thứ ba đổi tên theo vai: huynh trưởng
thấy *Học viên* — sổ học viên, hết; ADMIN và Ban học vụ thấy *Quản lý*, mở ra
đúng sổ đó nhưng có thêm công tắc bốn phần ở phía trên (xem mục dưới). Cùng một
cú chạm, sau nó là thêm ba cánh cửa cho những người cần. API vẫn là thứ từ chối
(xem `CatechistsController`); ẩn mục chỉ để thanh điều hướng không phát 403.

### Quản lý: bốn cuốn sổ, một mục trên thanh
*Thiếu nhi · Huynh trưởng · Lớp học · Niên khóa* (`lib/ManageTabs.tsx`). Trước
đó chúng nằm ở ba nơi: hai mục trên thanh, còn niên khóa chôn trong Cài đặt.
Chúng **không phải ba chủ đề**. Chúng là bốn việc ban học vụ làm trong cùng một
tuần tháng 8, theo đúng thứ tự đó — không xếp được em nào vào một lớp chưa tồn
tại, và không lập được lớp trong một niên khóa chưa tồn tại.

Cùng khuôn với `AttendanceTabs`: **một mục trên thanh, một công tắc trên đầu,
các ROUTE riêng ở dưới.** Route riêng vì đây là bốn màn hình với bốn bộ query,
và vì nút Quay lại từ hồ sơ một em phải rơi đúng về sổ mà nó đi ra. Thanh dưới
coi cả bốn là "bạn đang ở Quản lý", nên bấm công tắc không làm nhảy vệt sáng.

**Niên khóa rời khỏi Cài đặt.** Nó không phải một tuỳ chọn — nó là cuốn sổ đầu
tiên, và ba cuốn còn lại đều treo trên nó. Đặt nó cạnh nút đổi giao diện là nói
điều ngược lại. Cài đặt giờ trở lại đúng nghĩa: **máy này và tài khoản này**.

**Ba thứ *không* được lên thanh:**

- ***Xem theo tuần*** — cùng một câu hỏi với *Điểm danh*, chỉ khác tuần. Nó
  thành **công tắc hai lựa chọn ngay trong màn điểm danh**
  (`lib/AttendanceTabs.tsx`): *Tuần này* ⇄ *Theo tuần*. Hai mục cạnh nhau cùng
  nói về điểm danh là thanh không ai ngắm trúng. Màn lớp vẫn **không có ô chọn
  tuần** — một dropdown năm mươi lựa chọn trước thao tác phải nhanh nhất sáng
  Chúa nhật là năm mươi cơ hội điểm danh nhầm tuần; một công tắc hai lựa chọn,
  mà không lựa chọn nào đổi ý nghĩa của cú chạm lên tên một em, thì không.
- ***Niên khóa*** (và các tuần điểm danh nằm trong nó) — việc của ban học vụ,
  vài lần một năm. Nó lùi vào **Cài đặt**.
- ***Đăng xuất*** — một hành động phá hủy mà có ghế cố định cạnh bốn thứ làm
  mỗi Chúa nhật là một cú chạm nhầm đang chờ xảy ra. Nó ở trong **Cài đặt**,
  kèm câu giải thích.

**Nút `⋮` vẫn còn, nhưng chỉ còn *việc của màn hình này*** (`lib/AppMenu.tsx`):
trên thực tế là màn điểm danh — *Gửi lên máy chủ*, *Tải lại*. Không có việc gì
thì **không vẽ nút**. Giữ thêm một bản sao của năm đích đến trong đó sẽ tệ hơn
cả hai phương án: hai danh sách cùng nội dung ở hai góc, phải giữ đồng bộ với
nhau. Ngoại lệ duy nhất là **đăng xuất trên màn điểm danh**, vì ở đó nó phải
hỏi trước — *còn điểm danh chưa gửi* — và câu hỏi ấy phải nằm trên nút mà người
đang cầm bảng với tới được.

**Nút Quay lại chỉ còn ở màn hình *bên trong*.** Nó trả lời câu hỏi khác — *bạn
từ đâu tới* — mà chỉ màn hình gửi bạn đi mới biết. Ở các màn cấp cao nhất thì
"Về trang chính" nay là **trùng lặp với thanh điều hướng**, và một nút back
trùng với một điều khiển thường trực sẽ dạy người dùng rằng back nghĩa là
"về nhà" — điều không còn đúng khi họ đi sâu thêm một tầng.

`lib/nav.tsx` giữ kiểu `Route` và context mang `go` xuống tận thanh điều hướng.
Vẫn **không có router** (xem `App.tsx`): không màn nào deep-link, và nút back
của trình duyệt trên một màn đang ôm điểm danh chưa gửi đúng là thứ cần tránh.
`AppNav` được render **ngoài** `screen()` để nó không unmount/remount mỗi lần
đổi route — một thanh tab vẽ lại mỗi lần điều hướng sẽ nháy trên đúng những
chiếc điện thoại mà app này nhắm tới.

**Trang chính chỉ còn hai cánh cửa.** Nó từng gánh hai đèn probe, access token
đã giải mã, JSON thô của `/auth/me` và cả khối chọn theme — toàn thứ viết ra
để **nhìn trong lúc dựng app**. Người mở app lúc 7h50 sáng Chúa nhật để điểm
danh không nên phải cuộn qua một cái JWT mới thấy chữ *Điểm danh*. Thứ duy
nhất được giữ lại là cảnh báo **mật khẩu tạm**: đó là một việc phải làm, không
phải một dòng trạng thái, và chôn một việc phải làm vào trang cài đặt là cách
để nó không bao giờ được làm.

## Cài đặt: một danh sách theo nhóm, không phải một chồng thẻ

**Mọi lựa chọn dồn về một trang** (`screens/SettingsScreen.tsx`). Trước đó câu
"đổi app sang tiếng Anh ở đâu" có câu trả lời khác nhau tùy đang đứng ở màn
nào.

Bản đầu của trang này trả lời bằng cách **xếp chồng bốn tấm thẻ** — tài khoản,
hiển thị, chẩn đoán (gập sẵn), đăng xuất — tất cả mở cùng lúc và **cùng một
sức nặng thị giác**. Bốn thì được. Nó hỏng ngay khi có thứ năm dọn vào: thêm
một panel mở sẵn nữa là thêm một màn hình phải cuộn hết.

**Thứ năm đó đã dọn đi lại.** *Niên khóa* ở đây một thời gian và đó là chỗ sai:
nó không phải một tuỳ chọn, nó là cuốn sổ đầu tiên trong bốn cuốn ban học vụ
lập đầu năm — giờ nó là một tab của *Quản lý*, cạnh lớp, huynh trưởng và thiếu
nhi vốn đều treo trên nó. Trang này trở lại đúng nghĩa: **máy này và tài khoản
này**.

Nên bây giờ nó là **danh sách hàng theo nhóm** (`lib/SettingsList.tsx`), đúng
hình dạng ai cũng đã biết từ app *Cài đặt* trên điện thoại của chính mình: hàng
ngắn, một icon để ngắm, **giá trị hiện tại nằm bên phải**, và dấu `›` ở đâu có
trang phía sau. Chi tiết nằm sâu một lần chạm, trên trang riêng có nút back,
chứ không tranh nhau trên một màn.

Giá trị bên phải **không phải trang trí**: nó là thứ khiến danh sách đáng đọc
mà không cần mở gì — *Hiển thị — Theo máy · Tiếng Việt* trả lời luôn câu hỏi mà
phần lớn người ta mở trang này để hỏi.

Phần **chẩn đoán hệ thống** giờ là **trang riêng** thay vì một mục gập trong
danh sách. Nó vẫn có ích (hai probe tách nhau là cách chứng minh health check
của nền tảng không chạm DB) nhưng người đọc nó là người quản trị, vài lần một
năm. Polling **chỉ chạy khi trang đó đang mở** — nay đơn giản là *khi component
còn mounted*: hai request mỗi ba giây, mãi mãi, cho một panel không ai bung ra
là pin trả không cho gì. Quay về danh sách là unmount, và request dừng.

Hai bản sao của khối chọn theme/ngôn ngữ vẫn còn ở **màn đăng nhập** và **màn
hướng dẫn cài PWA trên iOS** — cùng một component ở dạng `compact`. Cả hai đều
đứng **trước khi có phiên**, và bảo người không đọc được tiếng Việt hãy đăng
nhập trước rồi tự tìm trang cài đặt thì cũng như không nói gì.

## Giao diện: web view, dark mode, đa ngôn ngữ

Bốn thứ được thêm cùng lúc vì chúng chạm vào đúng một chỗ: cách app nói ra
màu sắc, kích thước và chữ nghĩa.

**Màu là token, không phải hex.** Toàn bộ bảng màu định nghĩa một lần trong
`src/index.css` dưới dạng custom property; `lib/ui.ts` giữ nguyên hình dạng
cũ nhưng mọi giá trị đổi thành `var(--…)`. Inline style **đọc** được custom
property (chỉ không **khai báo** được), nên dark mode không cần component nào
biết nó đang ở theme nào — và sửa một sắc độ chỉ có đúng một chỗ để tìm.

Chọn theme có **ba** trạng thái, mặc định là `Theo máy`. Điện thoại đặt lịch
tự động sẽ tự đổi lúc chiều tối; app lưu `light` cứng ngay lần đầu sẽ thành
hình chữ nhật sáng trưng duy nhất trong nhà thờ lúc 7h tối. Lựa chọn nằm ở
`localStorage` (thuộc về **máy**, không thuộc tài khoản) và có một đoạn script
chặn trong `<head>` đặt `data-theme` **trước khi vẽ** — React chạy effect thì
trình duyệt đã vẽ xong rồi, và cái nháy trắng đó là thứ dark mode sinh ra để
tránh.

**Đa ngôn ngữ: tiếng Việt là bản gốc.** `lib/i18n.tsx` là một object phẳng
key → chuỗi, không thư viện. Object tiếng Việt **là kiểu**; bản tiếng Anh khai
báo `Record<MessageKey, string>`, nên thêm key mà quên dịch là **lỗi biên
dịch** chứ không phải một màn hình lặng lẽ sai ngôn ngữ. Không dùng thư viện
i18n vì hai thứ nó thêm ở đây đều không cần: tiếng Việt không biến đổi số
nhiều, và 400 chuỗi ngắn còn nhẹ hơn cái loader đi tải chúng.

Ngôn ngữ máy chủ **vẫn là tiếng Việt** — thông báo lỗi từ API đi thẳng ra màn
hình như cũ. Đây là giới hạn có ý thức: luật nằm ở đâu thì câu chữ nằm ở đó,
và client không có từ điển cho chúng.

**Bảng cả lớp chỉ có trên laptop và tablet nằm ngang** (`lib/breakpoints.ts`,
mốc 900px). Trên điện thoại nó không phải lựa chọn tệ hơn mà là lựa chọn
**sai**: sáu cột nhét vào 390px nghĩa là một thanh cuộn ngang chen giữa ngón
tay và nút đánh dấu một đứa trẻ. Nút "Bảng" **biến mất** chứ không bị làm mờ —
một control xám mời người ta đoán xem phải làm gì để bật nó, mà câu trả lời
("cầm máy to hơn") thì không ai làm được. Xoay tablet về dọc giữa chừng sẽ tự
rơi về danh sách, chứ không bỏ người dùng mắc kẹt trên một lưới màn hình không
chứa nổi.

Mốc là **chiều rộng**, không phải `orientation`. Điện thoại xoay ngang cũng là
landscape và vẫn chỉ có 844px; thứ thực sự quyết định là sáu cột có vừa hay
không.

**Quẹt ngang để chuyển em** (`lib/use-swipe.ts`) là phím tắt, **không thay
thế** hai mũi tên: cử chỉ thì vô hình cho tới khi ai đó tình cờ phát hiện, và
không dùng được bằng bút hay tay đeo găng. Bốn thứ nó phải không được phá, và
cách xử lý từng thứ, ghi trong file đó — đáng nói ở đây là cái thứ hai: ngón
tay lướt ngang qua bốn nút trạng thái vẫn kết thúc bằng một `click` lên nút
nó nhấc lên khỏi. Cú click đó bị **nuốt** sau khi swipe đã ăn; không có nó thì
mỗi lần quẹt sang em kế tiếp là một lần đánh dấu nhầm em vừa rồi.

Quẹt hết em cuối thì **quay vòng về em đầu**, không nhảy sang danh sách. Một
cú quẹt là thao tác lỏng, làm bằng một tay, không nhìn — thừa một cái ở cuối
lớp không nên hất người dùng sang màn hình khác. Mũi tên thì ngược lại: nó là
cú bấm có chủ đích và vẫn kết thúc vòng điểm danh, nên trên thẻ cuối nó tự đổi
nhãn thành "Xong — xem lại cả lớp".

**Bảng đã chốt thì mọi thứ tắt.** `readOnly` giờ phủ cả ba view. Trước đó thẻ
"Từng em" vẫn còn bốn nút sống: chạm một cái là ghi vào IndexedDB một thay đổi
mà máy chủ chắc chắn từ chối, để lại cái máy ôm một sửa đổi không bao giờ đi
được và một dải cảnh báo vàng không bao giờ tắt. Trạng thái **đang chọn** vẫn
giữ nguyên màu khi khóa — đó là thông tin cả cái thẻ tồn tại để hiển thị — ba
cái còn lại mờ đi.

## Cache trên máy thuộc về một người, không thuộc về cái máy

**Đăng xuất cố ý KHÔNG xóa IndexedDB** — điểm danh chưa gửi thuộc về cái điện
thoại chứ không thuộc về phiên đăng nhập, và một huynh trưởng đăng xuất trên
đường về phải tìm lại được nguyên vẹn công việc sáng đó. Quyết định này đúng
và vẫn giữ.

Nhưng trên máy còn **hai** kho dữ liệu sống lâu hơn phiên đã tạo ra chúng, và
cả hai đều không ghi lại **của ai**:

1. **IndexedDB** — tầng điểm danh offline.
2. **React Query** — cache máy chủ trong bộ nhớ: `['my-classes']`,
   `['students', …]`, `['student', personId]`.

Hậu quả trên một máy dùng chung: người đăng nhập sau **thừa kế toàn bộ** cache
của người trước — đọc được tên và tình trạng điểm danh của trẻ trong lớp mình
không phụ trách, bấm đánh dấu được, và với React Query thì màn hình vẽ ra
**không cần một request nào**, nên không có cả cái 403 chặn lại.

**Máy chủ chưa bao giờ bị lừa.** Mọi route điểm danh đều tra lại phạm vi lớp
từ Enrollment của chính người gọi (`openSheet`, `getSheet`, `sync`, `submit`,
`override` — tất cả gọi `assertCanAccessClass` / `assertCanReadClass`) và trả
403. Không có gì ghi được. Đây là rò rỉ ở **tầng hiển thị**, mà với một sổ
điểm danh trẻ em thì như thế đã đủ tệ.

**Cách sửa, hai kho hai kiểu.** React Query không có ràng buộc gì nên **vứt
sạch** khi tài khoản đổi. IndexedDB thì không được vứt, nên **đánh phạm vi**:
mỗi sheet mang `ownerUserIds`, và `setCacheOwner` nói ai đang hỏi. Đăng xuất
đặt về `null` và cả cache đọc ra rỗng — không mất gì cả, chỉ là không ai ngoài
chủ nhân đọc được nữa. Cả hai nằm chung một effect trong `App.tsx`, chạy cho
đủ ba đường `user` đổi: đăng nhập, khôi phục phiên từ cookie lúc mở app, và
đăng xuất.

**Chỉ đánh dấu trên `sheets`, không đánh trên `students` và `attendance`.** Hai
bảng kia khóa theo `studentId` và `sheetId:studentId` — hai huynh trưởng cùng
một lớp dùng chung hàng — nên đóng dấu chủ sở hữu lên chúng sẽ khiến người này
tải về là đá người kia ra khỏi chính lớp của họ. Mọi đường vào hai bảng đó đều
đi qua một sheet, nên đánh phạm vi một cái là đủ cho cả ba.

`ownerUserIds` là **danh sách**, không phải một id: hai huynh trưởng chung lớp
là chuyện thường, và cả hai cùng tải trên cái máy dự phòng của giáo xứ thì cả
hai đều phải mở được.

**Sheet đã nằm sẵn trên máy trước khi có tính năng này** không thể quy cho ai —
chưa bao giờ có gì ghi lại người tải. Giấu đi thì kẹt mất điểm danh chưa gửi,
đúng cái thất bại mà cả tầng offline này sinh ra để tránh. Nên chúng mang nhãn
`LEGACY_OWNER` và **tài khoản đầu tiên đăng nhập sau khi nâng cấp** nhận hết.
Đúng trên cái máy phổ biến áp đảo — một điện thoại, một huynh trưởng — còn
trên máy dùng chung thì cũng không tệ hơn hành vi nó thay thế, đúng một lần,
ngay tại ranh giới nâng cấp. Từ lần tải sau trở đi quyền sở hữu là chính xác.
Việc nhận này là ghi cục bộ, **không cần mạng**: nâng cấp app rồi mở ra ở sân
nhà thờ sáng Chúa nhật không sóng vẫn thấy sheet tải tối qua.

## Dữ liệu nhạy cảm

`parentPhone` và `medicalNote` **không bao giờ** nằm trong payload hồ sơ
mặc định. Phải gọi endpoint riêng, kiểm ba điều kiện: người gọi là HT/DT
+ **cùng lớp** + **niên khóa hiện hành**. Mọi lần đọc ghi vào
`SensitiveAccessLog`.

Có cơ chế "phá kính": HT chủ nhiệm nghỉ, một em mệt, người trực khối phải
gọi ngay → GLV khác được xem nếu nhập lý do, log đánh dấu `outOfScope` và
báo Trưởng ban học vụ. Cho phép nhưng có dấu vết, tốt hơn là chặn rồi để
người ta đọc số cho nhau qua Zalo.

## Deployment

| Thành phần | Nơi chạy | Chi phí |
|---|---|---|
| `apps/web` (static) | Cloudflare Pages | 0đ |
| `apps/api` | Fly.io region `sin` | ~$3–5/tháng |
| PostgreSQL | Neon Singapore | 0đ |
| Tên miền | | ~280k/năm |

⚠️ **Bắt buộc cấu hình không cho ngủ:** `min_machines_running = 1`,
`auto_stop_machines = false`. Free tier nhiều nơi tự ngủ sau 15 phút và
đánh thức mất 30–60 giây. App nhàn rỗi 167 giờ/tuần rồi bị gọi đúng 8h00
Chúa nhật — người điểm danh đầu tiên sẽ ngồi chờ một phút trước màn hình
trắng, giữa sân nhà thờ.

Đặt `app.` và `api.` cùng một domain cha để refresh cookie dùng
`SameSite=Lax`, tránh toàn bộ rắc rối với Safari trên iPhone.

⚠️ **Web và API phải chung origin.** `apps/web/src/lib/api.ts` gọi `fetch` với
đường dẫn **tương đối** `/api/...`, nên trình duyệt phân giải nó theo host đã
phục vụ trang — web ở `app.x.org` sẽ gọi `app.x.org/api`, không bao giờ chạm
tới `api.x.org`. Hoặc để hosting tĩnh rewrite `/api/*` sang backend, hoặc phục
vụ luôn `apps/web/dist` từ chính tiến trình Nest (cách `main.ts` đang làm).

### Bản chạy thử để mời người khác test

Cloud Run `asia-southeast1`, một container chứa cả API lẫn SPA, database vẫn
Neon: xem [docs/trien-khai.md](docs/trien-khai.md). Đây **không phải** bản chạy
thật — quyết định #10 vẫn giữ nguyên. Ở giai đoạn này chưa có lịch nhắc nào nên
lý do loại Cloud Run chưa áp dụng, và cold start ~10 giây là cái người đi test
chịu được còn GLV sáng Chúa nhật thì không.

## Lộ trình

| GĐ | Nội dung | Trạng thái |
|---|---|---|
| 0 | Mô hình dữ liệu, auth, import Excel, phân lớp | khung đã dựng |
| 1 | Điểm danh thủ công offline-first + submit + khóa | **xong** — xem [docs/diem-danh.md](docs/diem-danh.md) |
| 1b | Màn hình xem điểm danh theo tuần | tiếp theo |
| 1c | Danh sách học viên theo lớp + trang hồ sơ cá nhân | **xong** |
| 1d | Web view cho desktop, dark mode, VI/EN, bảng điểm danh cả lớp | **xong** |
| 2 | Thẻ QR (sinh PDF để in), quét QR, avatar | |
| 3 | Điểm thi, nhận xét (hồ sơ cá nhân đã có ở 1c) | |
| 4 | Báo cáo điểm chuyên cần, xuất Excel/PDF | |

Ra mắt sau GĐ 1 với **2–3 lớp thí điểm** trong 3–4 tuần, **chạy song song
sổ giấy** trước khi mở cho cả 30 lớp.
