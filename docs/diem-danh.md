# Điểm danh — Giai đoạn 1 (thủ công, offline-first)

> **Trạng thái:** đã làm xong phần thủ công. Quét QR là **giai đoạn 2** —
> `AttendanceMethod.QR` đã có sẵn trong enum để khỏi phải thêm migration sau,
> nhưng hiện server **từ chối** mọi mutation gửi `method: "QR"`.

---

## 1. Luồng một sáng Chúa nhật

```
Tối thứ 7, ở nhà, có WiFi           Sáng Chúa nhật, sân nhà thờ        Về nhà / có mạng
─────────────────────────           ──────────────────────────         ────────────────
POST /attendance/open       ──►     KHÔNG GỌI MẠNG LẦN NÀO      ──►    POST /attendance/sync
  · tạo bảng nếu chưa có              · THẺ từng em một                  · gửi cả hàng đợi 1 lần
  · tạo sẵn 1 record/học viên         · chọn 1 trong 5 trạng thái        · nhận về trạng thái THẬT
    mặc định VẮNG                     · lưu thẳng IndexedDB              POST .../submit
  · lưu toàn bộ vào IndexedDB         · tự tính trễ ngay trên máy          · chốt bảng
```

Quy tắc bất di bất dịch: **trong lúc điểm danh, app không gọi mạng.** Đã kiểm
chứng bằng cách bẫy `fetch`/`XHR` rồi chạm 3 học viên — 0 request.

### Chỉ tuần hiện tại

Màn hình chọn lớp **không có ô chọn buổi học**. Nó gọi `GET /sessions/current`
và làm đúng một việc: điểm danh **tuần này**. Một dropdown 55 Chúa nhật đặt
trước mặt người đang đứng giữa sân nhà thờ lúc 8h sáng là 54 cơ hội mở nhầm.

`POST /attendance/open` cũng **không gửi `sessionId`** — server tự xác định
buổi của tuần, nên máy và server không bao giờ bất đồng về "tuần nào".

Việc **xem lại các tuần trước** đã có màn hình riêng — xem mục 10 bis. Vào
bằng *Điểm danh → Theo tuần*, mở một lớp ở đó thì mới gửi `sessionId`.

Nếu tuần này là **tuần nghỉ**, `GET /sessions/current` vẫn trả về đúng buổi
đó (kèm `cancelReason`) và màn hình chọn lớp nói thẳng "Tuần này nghỉ — …".
Trả về tuần trước sẽ dẫn tới việc điểm danh nhầm Chúa nhật. Ngược lại, khi
hôm nay **không phải** ngày học, server lùi về buổi gần nhất **đã diễn ra và
không bị hủy** — trong kỳ nghỉ Tết không có bảng nào để làm nốt.

### Giao diện: THẺ từng em, không phải danh sách

Danh sách 30 dòng trên điện thoại nghĩa là phải cuộn, và cuộn bằng ngón cái
trong lúc mắt đang nhìn hàng các em là cách chạm nhầm dòng. Một thẻ hiện đúng
một em, tên đầy đủ, nút to đủ để bấm không cần nhìn — và ô đếm "Em thứ 3 / 8"
trả lời hộ câu "em này mình làm chưa" thay vì bắt giáo lý viên tự nhớ.

* Bấm **Có mặt** hoặc **Vắng không phép** → ghi xong **tự nhảy sang em kế**.
  Đây là hai trường hợp chiếm gần hết lớp, một chạm mỗi em.
* Bấm **Đi trễ / Vắng có phép** → **đứng lại**, hiện ô ghi chú hôm nay
  (không bắt buộc), tự bấm "Em sau" khi xong.
* Hết em cuối → màn hình **xem lại cả lớp**: danh sách gọn, chạm một dòng để
  quay lại thẻ của em đó, và nút Đồng bộ / Chốt nằm ở đây.
* Bấm **Chốt** hiện một thẻ xác nhận **ngay trong trang**, không phải
  `window.confirm()`. Trình duyệt được phép chặn hộp thoại native và trả về
  `false` mà không hiện gì — webview nhúng chặn sẵn, còn trình duyệt để bàn
  thì chặn ngay khi người dùng tick "đừng cho trang này tạo hộp thoại nữa".
  Khi đó nút Chốt **không làm gì cả, mãi mãi**, không báo lỗi, không có gì
  trên màn hình giải thích. Giáo lý viên sẽ kết luận app hỏng, và lớp đó bị
  tự khóa tối thứ 7 với dữ liệu mặc định toàn bộ vắng mặt.

**KHÔNG có ô lý do đi trễ, và không có luật đồng hồ nào.** Xem mục 4.

## 2. Mặc định là VẮNG

Khi mở bảng, server tạo sẵn một `AttendanceRecord` trạng thái `ABSENT` cho
**mọi** học viên trong sổ lớp. Giáo lý viên chỉ chạm vào những em **có đến** —
danh sách ngắn hơn, và quan trọng hơn là nó **hỏng theo hướng an toàn**: quên
chạm thì em bị ghi vắng, sẽ có người thắc mắc; nếu mặc định là có mặt thì quên
chạm nghĩa là điểm danh khống, và không ai phát hiện ra.

Việc tạo sẵn record được chạy lại **mỗi lần mở bảng** (`ON CONFLICT DO
NOTHING`), nên một em được xếp vào lớp hôm thứ 6 vẫn xuất hiện trong bảng sáng
Chúa nhật mà không phải tạo lại gì.

## 3. Sổ lớp tính theo NGÀY CỦA BUỔI HỌC, không phải hôm nay

```sql
e.effective_from <= :ngay_buoi_hoc
AND (e.effective_to IS NULL OR e.effective_to >= :ngay_buoi_hoc)
```

Em nghỉ học từ tháng 11 **không** được xuất hiện trong bảng tháng 12, nhưng
**vẫn phải** có trong bảng tháng 10 khi Ban học vụ mở ra sửa. Dùng
`CURRENT_DATE` ở đây sẽ âm thầm xóa em khỏi bảng cũ — tức là sửa lại lịch sử.

Danh sách sắp theo **tên**, không phải theo họ (`substring(full_name from
'[^ ]+$')`). Lớp 30 em mà nửa lớp họ Nguyễn thì sắp theo họ là vô dụng.

## 4. Trạng thái do GIÁO LÝ VIÊN quyết, không do đồng hồ

Chạm gì lưu nấy. Không có luật nào tự sửa lựa chọn của giáo lý viên.

Trước đây có: "Có mặt" chạm sau `onTimeUntil` bị hạ thành "Đi trễ", cộng một
cờ `keepAsMarked` để chạm lần hai thì giữ nguyên. Đã gỡ cả hai — xem quyết
định #6 trong README. Ngắn gọn: giáo lý viên đứng trong lớp, đồng hồ thì
không, và phần mềm ghi đè phán đoán con người tạo ra cuộc cãi vã phải thắng
hai lần.

### Đi trễ KHÔNG cần lý do

Chỉ còn **một** trạng thái trễ. Trước đây có "trễ có phép" và "trễ không
phép", phân biệt bằng việc giáo lý viên có chấp nhận lý do hay không — nhưng
cách phân biệt đó mô tả một quyết định không ai thực sự làm như vậy: **nếu
việc trễ là ngoài ý muốn thì giáo lý viên đánh dấu "Có mặt"**, thế là xong.
Cái còn lại — "Đi trễ" — chính là phán đoán của giáo lý viên rằng em đó đến
muộn và điều đó bị tính.

Hệ quả: không còn ô lý do nào để điền. Không gì thúc giáo lý viên gõ một câu
biện minh cho quyết định họ đã đưa ra, và không gì cho phép một dòng chữ âm
thầm đổi trạng thái.

**Nhận xét của giáo lý viên nằm ở NIÊN KHÓA, không ở từng buổi.** Ghi chú
theo buổi (`AttendanceRecord.note`) là "chuyện xảy ra hôm đó" — về sớm vì
sốt. Còn "em này năm nay thế nào" là `Enrollment.noteForYear`, mỗi niên khóa
một ô, sửa ở trang hồ sơ. Nhận xét theo từng buổi chỉ được viết bởi người
tình cờ đang mở buổi đó ra xem, mà gần như không ai làm vậy.

### Không tin đồng hồ điện thoại

Máy gửi `deviceCheckInAt` + `clockOffsetMs` (đo lúc tải dữ liệu, khi còn mạng).
Server dựng lại `serverCheckInAt` rồi mới so.

**Nếu thiếu `clockOffsetMs`, server coi như KHÔNG XÉT ĐƯỢC** (`serverCheckInAt
= null`) và giữ nguyên lựa chọn của giáo lý viên. Dựng lại từ đồng hồ máy thô
còn tệ hơn không xét: máy chậm 4 phút sẽ lọt qua như đúng giờ mà màn hình
không nói gì. Có test cho đúng tình huống này.

## 5. Hai máy cùng điểm danh một lớp

Chuyện bình thường, không phải lỗi. Trộn **theo từng học viên**, ai ghi sau
thắng, so bằng `clientUpdatedAt`. Máy thua nhận về `SKIPPED_STALE` kèm trạng
thái đang thực sự có hiệu lực, để màn hình tự sửa lại.

Trong một lô, các mutation được **sắp theo `clientUpdatedAt` tăng dần** trước
khi áp. Nếu áp theo thứ tự mảng thì cái nằm cuối hàng đợi sẽ thắng — thường
trùng nhau, nhưng không phải luôn luôn.

## 6. Vòng đời bảng và chuyện tự khóa

```
Mở bảng ─── OPEN ──────────────► SUBMITTED ──┐
             │ GLV sửa tự do     (GLV chốt)   │
             │                                 ▼
23:59 T7 ────┴──── quá hạn ──────────────────► LOCKED
                   autoLocked = true       chỉ ADMIN/MANAGER, qua endpoint
                   (nếu chưa chốt)         override, bắt buộc nhập lý do
```

**Khóa được tính LƯỜI (lazy), không phụ thuộc cron.** Cron nhắc-và-khóa mô tả
trong README chưa được viết. Thay vì để một bảng mở toang cả tuần vì không có
job nào chạy, bảng bị khóa ngay khi có ai đó chạm vào nó sau `lockAt`
(`ensureLockState`). Tính đúng đắn **không** phụ thuộc vào scheduler còn sống;
cron khi làm chỉ còn nhiệm vụ **nhắc trước hạn**.

`autoLocked` vẫn là `false` nếu bảng đã được chốt trước khi khóa. Cờ này có
nghĩa là *"khóa với dữ liệu mặc định toàn vắng, không tin được"* và phải phân
biệt được trong báo cáo gửi Trưởng ban học vụ.

`isSheetEditable()` **cố ý không nhận vai trò**. Admin sửa bảng đã chốt/đã
khóa **không** đi qua đường này mà qua endpoint override. Cho quyền hạn
đi tắt qua chỗ này sẽ khiến một lần sync bình thường của Ban học vụ ghi đè
bảng đã khóa mà không để lại dấu vết nào — đúng thứ mà yêu cầu AuditLog sinh
ra để ngăn.

## 7. Phân quyền — HAI tầng kiểm tra, không phải một

Đây là phần dễ làm sai nhất, nên viết rõ.

**Tầng 1 — "được đụng vào BẢNG này không?"** `ClassScopeService.canAccessClass`
tra `Enrollment` **mỗi request**, ba điều kiện: là giáo lý viên **+ đúng lớp**
**+ niên khóa hiện hành**, và phân công chưa hết hạn. `classGroupId` **không
bao giờ** nằm trong JWT — refresh token sống 90 ngày, một phân công lớp nhét
vào token sẽ tiếp tục cấp quyền ba tháng sau khi giáo lý viên đã chuyển lớp.

**Tầng 2 — "được đụng vào HỌC VIÊN này không?"**
`ClassScopeService.assertStudentsInRoster`. Tầng 1 **chưa đủ**: `sheetId` và
danh sách `studentId` cùng nằm trong một body và mới chỉ `sheetId` được kiểm.
Thiếu tầng 2 thì một hàng đợi offline cũ, từ lớp mà giáo lý viên đã được
chuyển đi, sẽ ghi điểm danh cho những em họ không còn dạy — **vào bảng mà họ
sở hữu hợp lệ**. Không cần ác ý, chỉ cần một cái điện thoại chưa đồng bộ.

Lỗi trả về **không** liệt kê lại các id: người gửi không có quyền biết bất cứ
điều gì về học viên ngoài lớp mình, kể cả việc một id nào đó có tồn tại.

| | ADMIN | MANAGER | CATECHIST | OBSERVER |
|---|:-:|:-:|:-:|:-:|
| `GET /attendance/my-classes` | mọi lớp | mọi lớp | lớp mình | mọi lớp |
| `POST /attendance/open` | ✅ | ✅ | lớp mình | ❌ |
| `GET /attendance/sheets/:id` | ✅ | ✅ | lớp mình | ✅ chỉ xem |
| `POST /attendance/sync` | ✅ | ✅ | lớp mình | ❌ |
| `POST .../submit` | ✅ | ✅ | lớp mình | ❌ |
| `POST .../override` | ✅ | ✅ | ❌ | ❌ |

## 8. Sửa bảng đã chốt / đã khóa

`POST /api/attendance/sheets/:sheetId/override`

* Chỉ ADMIN/MANAGER (chặn ở cả `@Roles` lẫn trong service).
* **Bắt buộc `reason` tối thiểu 5 ký tự** — schema Zod chặn, không phải UI.
* Ghi `AuditLog` với `before`/`after`/`reason`/`ipAddress` **trước khi** trả về.
* Vẫn kiểm tầng 2 (học viên phải thuộc lớp đó).
* **Một học viên mỗi lần gọi.** Đây là hành động sửa sai có cân nhắc, không
  phải thao tác hàng loạt; bắt trả giá một request mỗi em giữ cho nó đúng bản
  chất như vậy.

## 9. Tầng offline trên máy

`apps/web/src/db/offline-db.ts`, Dexie version **2**.

**Bảng `syncQueue` đã bị bỏ.** Nó lặp lại đúng thứ mà bảng `attendance` đã
giữ, và phình vô hạn: sửa một em bốn lần là bốn dòng hàng đợi cho cùng một
người, ba trong số đó server sẽ trả về `SKIPPED_STALE`. Nó cũng khiến câu hỏi
"máy này đang nghĩ gì" có hai câu trả lời khác nhau.

Hàng đợi bây giờ **chính là** `attendance` lọc theo `synced = 0` — một dòng
mỗi học viên, lần chạm mới đè lần cũ, `syncAttempts`/`lastError` nằm ngay trên
dòng đó.

> `synced` là `0 | 1` chứ không phải boolean vì **IndexedDB không index được
> boolean**: `where('synced').equals(false)` lặng lẽ không khớp gì cả, và một
> cái điện thoại đầy thay đổi mà nó tưởng đã gửi rồi là kịch bản tệ nhất.

Tải lại bảng khi có WiFi **không xóa** những thay đổi chưa gửi: chỉ các dòng
đã `synced` mới bị bản của server ghi đè.

## 10 bis. TUẦN ĐIỂM DANH THUỘC VỀ NIÊN KHÓA

Điểm chuyên cần = (điểm đạt được) / (số tuần được tính). Tử số thì cả app lo;
**mẫu số thì trước đây không ai sở hữu.**

Lỗi cũ thứ nhất: buổi học chỉ được tạo lẻ từng cái qua `POST /sessions`, và
một tuần nghỉ chỉ loại ra được nếu đặt `sessionType: CANCELLED` **ngay lúc
tạo**. Không có đường nào tắt một tuần **sau đó**. Khai báo nghỉ Tết trễ hai
tuần là tuần đó vẫn tính: cả giáo xứ bị một buổi vắng không phép, in thẳng lên
phiếu điểm, và không có màn hình nào sửa được.

Lỗi cũ thứ hai, và là lý do của lần sửa này: lịch được dựng ở **một màn hình
khác** với chỗ tạo niên khóa. Hai màn hình, hai lần vào, và ở giữa là một niên
khóa nhìn rất bình thường trong danh sách mà **không có Chúa nhật nào trong
đó**. Cách phát hiện duy nhất là sáng Chúa nhật, khi cả giáo xứ được báo "chưa
có buổi học nào".

**Bây giờ tuần là một phần của niên khóa.** *Quản lý → Niên khóa* (chỉ ADMIN):

```
TẠO NIÊN KHÓA (một transaction duy nhất)
  tên + tuần bắt đầu + tuần kết thúc + các tuần nghỉ (kèm lý do)
        │        └── thứ trong tuần LẤY TỪ tuần bắt đầu, không hỏi riêng
        ▼
  niên khóa  +  attendance_settings  +  TOÀN BỘ study_sessions của năm
```

Ba thứ được khai **một lần và không sửa được**: tuần bắt đầu, tuần kết thúc,
thứ trong tuần. Chúng là hình dạng của niên khóa; dời chúng sau khi các lớp đã
điểm danh là thêm/bớt tuần vào mẫu số của mọi em mà không ai yêu cầu. `PATCH
/academic-years/:id` **chỉ còn sửa tên**.

Thứ **luôn sửa được** là tuần nghỉ — *Quản lý → Niên khóa → Tuần nghỉ*:

```
  danh sách N tuần  ──  mỗi tuần bật/tắt "Nghỉ" + LÝ DO (bắt buộc)
        │
        ▼
  Xem trước thay đổi  →  server trả về tắt mấy tuần, mở lại mấy tuần, còn mấy
        │                 tuần được tính điểm, và tuần sắp tắt đã có bao nhiêu
        ▼                 bảng điểm danh
  PUT /academic-years/:id/attendance-weeks  →  1 dòng AuditLog cho cả lần lưu
```

`PUT` chứ không phải `PATCH`: body là **toàn bộ** danh sách tuần nghỉ, và một
tuần được học lại bằng cách **rời khỏi danh sách**. Vì vậy màn hình mở ra trên
các tuần nghỉ đang có chứ không phải form trống — form trống mà bấm lưu là bật
lại mọi kỳ nghỉ trong năm.

Ba luật giữ nó an toàn:

1. **Xem trước rồi mới lưu.** Preview và lưu chạy **cùng một hàm** trên server
   (`YearCalendarService.buildPlan`), nên bảng xác nhận không thể lệch với
   việc thực sự làm.
2. **KHÔNG BAO GIỜ XÓA.** Tuần rời khỏi lịch thì bị `CANCELLED`, không bị xóa.
   Bảng điểm danh và record treo trên đó là sổ sách của giáo xứ; chúng thôi
   được **tính điểm**, chứ không biến mất.
3. **Snapshot vẫn đứng vững** (quyết định #3 trong README). Buổi mới tạo mới
   lấy 4 mốc thời gian từ `AttendanceSetting`. Tắt rồi bật lại một tuần vào
   tháng 3 **không** tính lại giờ giấc của tháng 9.

### Đóng niên khóa — hồ sơ điểm danh được lưu trữ

`POST /academic-years/:id/close` (chỉ ADMIN, có AuditLog) làm hai việc trong
một transaction:

1. **Khóa mọi bảng điểm danh chưa khóa** của niên khóa đó. Vòng đời bảng vốn
   đã có `LOCKED` là trạng thái cuối (mục 6); đóng niên khóa chỉ là đưa cả sổ
   tới đó cùng lúc. **Không** đặt cờ `autoLocked` — cờ đó nghĩa là "khóa khi
   còn nguyên mặc định vắng vì không ai chốt", và trộn hai chuyện đó lại là
   bỏ dữ liệu rác chung rổ với việc đã làm xong.
2. **Đóng dấu niên khóa.** Từ đó `assertYearOpen` chặn **mọi** đường ghi vào
   nó: điểm danh, chốt bảng, **kể cả override của Ban học vụ/Admin**, sửa tuần
   nghỉ, sửa một buổi. Đọc thì vẫn đọc được đầy đủ — đó mới là lý do giữ sổ.

Niên khóa đã đóng **vẫn có thể là niên khóa hiện hành**. Giáo xứ kết thúc năm
học vào tháng 5 và tới tháng 8 mới tạo niên khóa mới; nếu đóng mà buộc bỏ cờ
`is_current` thì suốt mùa hè mọi màn hình sẽ báo "chưa có niên khóa hiện hành".

`POST /academic-years/:id/reopen` là đường về, **bắt buộc ghi lý do** vào
AuditLog. Đóng là thao tác dứt khoát nhất ở đây và chỉ cách một cú chạm; giáo
xứ đóng nhầm khi còn một lớp chưa chốt không được phép phải mở console database
vào sáng Chúa nhật. Mở lại **không** mở khóa các bảng — sửa từng em bằng
override, nơi có ghi ai sửa và vì sao.

### Những cửa còn lại

`PATCH /sessions/:id` là cửa cho **một buổi**: Chúa nhật bị hủy lúc 9h tối thứ
7 vì có tang lễ. Cũng chỉ ADMIN, cũng ghi AuditLog, bắt buộc có lý do khi hủy.

Buổi **nằm ngoài nhịp tuần** (buổi bù ngày thứ 7, lễ trọng dời ngày) được liệt
kê riêng và lịch tuần **không đụng vào** — xóa một quyết định ai đó cố ý đặt
ngoài nhịp thì tệ hơn là để nó đó. Nhưng chúng **vẫn được tính điểm**, nên số
"tuần được tính" trên màn hình đã cộng cả chúng vào.

Niên khóa của **tháng 9 sang năm** vẫn dựng được trước khi nó thành hiện hành —
đó là cả điểm của việc tạo niên khóa mà không tự động chuyển sang. Màn hình Tuần
nghỉ nói rõ khi đang sửa một niên khóa **không** phải hiện hành.

## 10 ter. XEM ĐIỂM DANH THEO TUẦN

*Điểm danh → Theo tuần*. Mở cho mọi người, phạm vi **theo lớp của người xem**:
giáo lý viên thấy lớp mình, ban học vụ thấy tất cả. Server tự giới hạn, y hệt
mọi chỗ đọc khác.

**Một niên khóa mỗi lần, mặc định là niên khóa đang chạy.** Trước đây màn hình
liệt kê mọi buổi học trong database — sống được chỉ vì cả hệ thống mới có một
niên khóa, mà có một là vì không gì tạo được cái thứ hai (quyết định #14 trong
README). Huynh trưởng mở lên là nhận mọi Chúa nhật kể từ ngày cài app.

Danh sách niên khóa gửi về **đã lọc sẵn ở server**: huynh trưởng nhận đúng một
dòng, nên ô chọn niên khóa không hiện ra với họ, và không component React nào
phải hỏi role. Gõ thẳng `?academicYearId=` của niên khóa cũ thì nhận 403.

Vì sao nó quan trọng hơn vẻ ngoài: bảng **không ai mở** không nằm im — 23:59
thứ 7 nó tự khóa với dữ liệu mặc định **toàn vắng**, và đó trở thành sổ sách.
Một tuần bị bỏ quên không phải là ô trống, nó là cả một lớp bị đánh vắng.
Nên màn hình dẫn đầu bằng cái **còn thiếu**, không phải cái đã xong:

* `Quá hạn — 3/12 lớp không điểm danh` (đỏ, sau `lockAt`)
* `Còn 3/12 lớp chưa điểm danh` (vàng, còn hạn)
* `Đủ 12 lớp đã chốt` (xanh)

Mở một tuần ra thì thấy từng lớp: ai chốt, chốt lúc nào, số liệu bốn trạng
thái — và **`chưa mở` khác hẳn `0 có mặt`**. Một bảng tự khóa mà không ai chốt
được tô màu như vắng mặt chứ không như đã xong, vì đúng là như vậy.

Cả hai màn hình đều **không cache xuống IndexedDB**. Đây là câu hỏi hỏi ở bàn
làm việc, có mạng — và một câu trả lời cũ cho "có tuần nào bị bỏ sót không"
còn tệ hơn là không trả lời.

## 13. SỔ ĐĂNG KÝ: THÊM, XẾP LỚP, CHO NGHỈ — CHỈ ADMIN

### Người không thuộc niên khóa

`persons` thuộc về **giáo xứ**. `enrollments` (lớp nào, từ ngày nào) thuộc về
**một niên khóa**, và **được phép không có**. Thêm học viên không cần chọn lớp:
em nhập vào tháng 8 nằm trong sổ, hiện dưới bộ lọc *"chưa xếp lớp"*, và được
xếp cùng lượt với cả khối vào buổi chiều xếp lớp.

Khi có chọn lớp thì ghi danh được viết vào **niên khóa của chính lớp đó**,
không phải "niên khóa hiện hành" — id của lớp đã nói rõ niên khóa rồi.

### Xếp lớp: đóng cửa sổ cũ, mở cửa sổ mới

```
                  chuyển lớp ngày 01/12
                          │
   4A  ├────────────────┤ │                    effective_to = 30/11
   4B                     │ ├───────────────►  effective_from = 01/12
       Chúa nhật tháng 10 nằm bên trái  →  bảng điểm danh tháng 10 KHÔNG đổi
```

`POST /students/assign` nhận **một danh sách**: hồ sơ cá nhân gửi danh sách
một em, màn hình sổ gửi cả khối. Một endpoint, nên luật đóng-mở chỉ có **một**
bản hiện thực. Xếp lại đúng lớp cũ trả về `UNCHANGED` và **không ghi gì** —
chạy lại giữa chừng là chuyện thường, mà đóng rồi mở lại sẽ tạo một ngày trống
và em rơi khỏi sổ lớp Chúa nhật đó.

Ca sửa nhầm **trong ngày** (chọn nhầm lớp lúc 9h, sửa lúc 9h05) từng làm em
xuất hiện ở **cả hai** sổ lớp: cửa sổ cũ bị kẹp lại thành `[hôm nay, hôm nay]`
nằm cạnh `[hôm nay, …]`. Bây giờ cửa sổ cũ đóng ở **hôm trước, không kẹp** —
kết thúc trước cả ngày bắt đầu, tức là "phân công này không phủ buổi nào", và
đó đúng là sự thật. Logic thuần ở `enrolment-window.ts`, có test.

### "Xóa" là hai thao tác

| | Cho nghỉ | Xóa hẳn |
|---|---|---|
| Ghi danh | đóng theo ngày | xóa |
| Điểm danh, điểm số, nhận xét | **giữ nguyên** | phải chưa có gì |
| Tài khoản (huynh trưởng) | **khóa** | phải chưa có |
| Hoàn tác được | ✅ | ❌ |
| Ai quyết định được phép | admin | **`PersonHistoryService`** |

Nút to, mặc định, có thể hoàn tác là **Cho nghỉ**. Nút nhỏ, đỏ, là *Xóa hẳn* —
và **màn hình không tự đoán có được phép hay không**: server đếm rồi từ chối
kèm câu kể tên cái đang vướng. Một phán đoán phía client về việc xóa có an
toàn không là phán đoán hết hạn ngay giữa lúc vẽ và lúc chạm.

**Lý do là bắt buộc** khi cho nghỉ. "Vì sao em X biến mất khỏi lớp hồi tháng
11" là câu năm nào cũng bị hỏi.

**Ngày nghỉ thường nằm trong quá khứ.** "Em nghỉ từ tháng 11" được nhập vào
tháng 1; đóng theo hôm nay thay vì tháng 11 sẽ tính hai tháng vắng cho một em
đã nghỉ từ lâu. Ngược với chuyển lớp, cho nghỉ **có kẹp** ngày: cửa sổ không
được kết thúc trước khi bắt đầu, vì làm vậy sẽ xóa em khỏi những Chúa nhật em
đã thật sự ngồi.

**Cho huynh trưởng nghỉ là ba việc trong một transaction:** đóng mọi phân
công, **khóa tài khoản**, đặt người thành INACTIVE. Việc giữa mới là việc thật
sự chặn được một chiếc máy — một người bị đánh dấu INACTIVE mà tài khoản vẫn
sống thì vẫn đăng nhập và mở được mọi lớp họ từng phụ trách. *Nhận lại* thì
**không** tự bật lại tài khoản: âm thầm khôi phục một credential là thứ không
ai phát hiện cho tới lúc đi soát vì sao nó vẫn dùng được.

## 11. Còn thiếu trước khi chạy thật

- [ ] **Cron nhắc sáng thứ 5 và 20:00 thứ 7** cho các lớp chưa chốt. Không có
      nó thì mỗi tuần vài lớp sẽ tự khóa với dữ liệu toàn vắng. Việc khóa thì
      đã đúng nhờ lazy lock, nhưng **nhắc** thì chưa có gì thay thế.
- [ ] Báo cáo `autoLocked` gửi Trưởng ban học vụ.
- [x] **Màn hình xem điểm danh theo tuần** — mục 10 ter.
- [x] **Màn hình khai báo lịch điểm danh cho ADMIN** — mục 10 bis.
- [x] **Quản lý niên khóa cho ADMIN** — Quản lý → Niên khóa, quyết định #14.
- [x] **Lập lớp cho ADMIN** — Quản lý → Lớp học, quyết định #14 bis. Trước đó
      chỉ `seed-dev.ts` tạo được một lớp, nên mỗi tháng 9 là một ngõ cụt.
- [ ] Màn hình cho ADMIN/MANAGER gọi endpoint override (hiện chỉ có API).
- [x] **Thêm / xếp lớp / cho nghỉ học viên và huynh trưởng** — mục 13.
- [ ] **Xếp lớp hàng loạt bằng file** (import Excel). Hiện xếp được 200 em một
      lượt bằng tay trên màn hình sổ, chưa có đường nhập từ file.
- [ ] Đổi mật khẩu lần đầu (`mustChangePassword` đang bị bỏ qua).

## 12. Giai đoạn 2 — quét QR

Những chỗ đã chừa sẵn, đừng thiết kế lại:

* `Person.publicCode` — nanoid 12 ký tự, đã có, unique, in lên thẻ.
* `AttendanceMethod.QR` — đã có trong enum; server đang trả 400 nếu nhận.
* `StudySession.qrUntil` — đã snapshot sẵn; quá giờ này thì QR hết tác dụng,
  người đến trễ phải điểm danh tay.
* `CachedStudent.publicCode` + `avatarUrl` — đã nằm sẵn trong cache offline,
  nên việc quét cũng sẽ chạy offline.

Chống gian lận (mượn thẻ bạn) **không** đến từ mật mã mà từ giao diện: quét
xong màn hình hiện ảnh + tên thánh + họ tên, giáo lý viên nhìn mặt em rồi mới
xác nhận.

## 12. Chạy thử tại máy

```bash
pnpm db:up && pnpm migration:run && pnpm seed:dev && pnpm dev
```

`seed:dev` **cộng thêm, không bao giờ xóa** — chạy lại bao nhiêu lần cũng được.
Nó dựng hai lớp với hai giáo lý viên khác nhau, để chuyện "giáo lý viên A
không đụng được lớp B" là thứ bấm thử được chứ không chỉ đọc trong tài liệu.

| Tài khoản | Mật khẩu | Vai trò |
|---|---|---|
| `admin` | `matkhau123` | ADMIN, không lớp |
| `ht.an` | `matkhau123` | CATECHIST, Thiếu Nhi 1 |
| `ht.binh` | `matkhau123` | CATECHIST, Thiếu Nhi 2 |
