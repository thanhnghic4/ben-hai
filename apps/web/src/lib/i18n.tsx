import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useState,
  type ReactNode,
} from 'react';

/**
 * ════════════════════════════════════════════════════════════════
 *  TWO LANGUAGES, ONE DICTIONARY, NO LIBRARY
 * ════════════════════════════════════════════════════════════════
 *
 * VIETNAMESE IS THE SOURCE. It is what the parish speaks, it is what every
 * screen was written in, and it is the version a catechist will read on a
 * Sunday. English exists for the people who pass through — a visiting
 * seminarian, a volunteer, whoever is helping with the system — and it is a
 * translation OF the Vietnamese, never the other way round.
 *
 * Flat dot-separated keys, and the Vietnamese object is the TYPE. `en` is
 * declared as `Record<Key, string>`, so a key added to Vietnamese and
 * forgotten in English is a compile error rather than a screen that silently
 * shows the wrong language. There is no fallback path at runtime, because
 * there is no way to reach one.
 *
 * No i18n package. The whole feature is a lookup and a `{name}` substitution
 * — around thirty lines — and the two things a library would add here
 * (ICU plurals, lazy-loaded locale chunks) are things this app does not
 * need: Vietnamese has no plural inflection at all, and 400 short strings
 * are smaller than the loader that would fetch them.
 *
 * ON PLURALS IN ENGLISH: the English strings are written so the count reads
 * correctly at one AND at thirty — "3 changes not yet sent", "1 change not
 * yet sent" would both be handled by a plural rule, so where it matters the
 * wording avoids the problem instead ("unsynced: 3"). Reaching for a plural
 * engine for a handful of strings is the wrong trade.
 */
export type Lang = 'vi' | 'en';

const STORAGE_KEY = 'benhai-lang';

const vi = {
  // ── shared across screens ──────────────────────────────────────
  'common.appName': 'TNTT - GX Bến Hải',
  'common.back': 'Quay lại',
  'common.backHome': 'Về trang chính',
  'common.loading': 'Đang tải…',
  'common.cancel': 'Hủy',
  'common.saving': 'Đang lưu…',
  'common.saveFailed': 'Lưu thất bại',
  'common.view': 'Xem',
  'common.open': 'Mở',
  'common.search': 'Tìm',
  'common.noServer': 'Không kết nối được máy chủ.',
  'common.students': 'học viên',
  'common.close': 'Đóng',

  // ── the edit history of one child's attendance ─────────────────
  'audit.button': 'Nhật ký chỉnh sửa',
  'audit.buttonFor': 'Nhật ký chỉnh sửa của {name}',
  'audit.title': 'Nhật ký chỉnh sửa điểm danh',
  'audit.session': 'Buổi {date}',
  'audit.by': '{name} · {at}',
  'audit.reason': 'Lý do',
  'audit.noRecord': 'chưa có',
  'audit.unknownActor': 'Tài khoản đã xóa',
  'audit.empty':
    'Chưa có ai sửa điểm danh của em này — bảng vẫn đúng như huynh trưởng đã ghi.',
  'audit.failed': 'Không đọc được nhật ký: {reason}',
  'role.ADMIN': 'Quản trị viên',
  'role.MANAGER': 'Ban học vụ',
  'role.CATECHIST': 'Huynh trưởng',
  'role.OBSERVER': 'Quan sát',

  // ── the appearance / language control ──────────────────────────
  'settings.title': 'Hiển thị',
  'settings.theme': 'Giao diện',
  'settings.theme.system': 'Theo máy',
  'settings.theme.light': 'Sáng',
  'settings.theme.dark': 'Tối',
  'settings.language': 'Ngôn ngữ',
  'settings.lang.vi': 'Tiếng Việt',
  'settings.lang.en': 'English',

  // ── the iOS install gate ───────────────────────────────────────
  'install.title': 'Cần thêm vào Màn hình chính',
  'install.body':
    'Trên iPhone, Safari sẽ xóa dữ liệu điểm danh đã tải sau 7 ngày không mở. Vì lớp học chỉ diễn ra mỗi Chúa nhật, bạn cần cài ứng dụng vào Màn hình chính để dữ liệu không bị mất.',
  'install.step1': 'Bấm nút Chia sẻ ở thanh dưới Safari',
  'install.step2': 'Chọn',
  'install.step2b': 'Thêm vào MH chính',
  'install.step3': 'Mở ứng dụng từ biểu tượng vừa tạo',

  'app.restoring': 'Đang khôi phục phiên…',
  'app.savedSession': '(phiên đã lưu)',

  // ── login ──────────────────────────────────────────────────────
  'login.subtitle': 'Đăng nhập để tiếp tục hoặc truy cập ',
  'login.username': 'Tài khoản',
  'login.password': 'Mật khẩu',
  'login.submit': 'Đăng nhập',
  'login.submitting': 'Đang đăng nhập…',
  'login.tooMany': 'Bạn thử quá nhiều lần. Chờ một phút rồi thử lại.',
  'login.parentPortal': 'Cổng phụ huynh',
  'login.showPassword': 'Hiện mật khẩu',
  'login.hidePassword': 'Ẩn mật khẩu',

  // ── home ───────────────────────────────────────────────────────
  'home.welcome': 'Chào',
  'home.pickTask': 'Hôm nay bạn cần làm gì?',
  'home.tempPassword':
    'Tài khoản này đang dùng mật khẩu tạm. Cần đổi mật khẩu trước khi dùng tiếp — màn hình đổi mật khẩu chưa làm.',
  'home.attendance': 'Điểm danh',
  'home.attendanceHint': 'Chọn lớp và điểm danh buổi hôm nay',
  'home.students': 'Danh sách học viên',
  'home.studentsHint': 'Tra cứu hồ sơ, điểm và phép bí tích',
  'home.catechists': 'Quản lý huynh trưởng',
  'home.catechistsHint': 'Hồ sơ, phân công lớp và tài khoản đăng nhập',

  // ── the menu that sits on every screen ─────────────────────────
  'menu.label': 'Menu',
  'menu.logout': 'Đăng xuất',

  // ── the settings page ──────────────────────────────────────────
  'settings.pageTitle': 'Cài đặt',
  'settings.account': 'Tài khoản',
  'settings.accountName': 'Tài khoản',
  'settings.accountRole': 'Vai trò',
  'settings.logout': 'Đăng xuất khỏi máy này',
  'settings.logoutHint':
    'Điểm danh chưa gửi vẫn nằm trong máy và còn nguyên ở lần đăng nhập sau.',
  'settings.diagnostics': 'Chẩn đoán hệ thống',
  'settings.diagnosticsHint':
    'Dành cho người quản trị. Mở ra để xem trạng thái máy chủ và nội dung token.',

  // ── the diagnostics, moved off the home screen ─────────────────
  'diag.systemStatus': 'Trạng thái hệ thống',
  'diag.probeProcess': 'tiến trình',
  'diag.probeDatabase': 'database',
  'diag.probeHint':
    'Thử `docker stop benhai-pg`: ô trên phải vẫn xanh, ô dưới chuyển đỏ. Đó là lý do health check của nền tảng không được chạm DB.',
  'diag.tokenClaims': 'Claim trong access token',
  'diag.claimBad': '❌ Token có classGroupId — sai, xem quyết định (b)',
  'diag.claimGood':
    '✅ Không có classGroupId — phạm vi lớp tra từ Enrollment mỗi request',

  // ── picking a class to take attendance for ─────────────────────
  'classes.title': 'Điểm danh',
  'classes.resolvingSession': 'Đang xác định buổi học…',
  'classes.session': 'Buổi',
  'classes.startsAt': 'bắt đầu',
  'classes.noSession':
    'Chưa xác định được buổi học của tuần này. Admin cần tạo niên khóa và lịch buổi học trước.',
  'classes.wifiLead': 'Tải dữ liệu khi còn WiFi.',
  'classes.wifiBody':
    'Sau khi tải xong, việc điểm danh không cần mạng — mọi thao tác lưu thẳng vào máy và chỉ gửi lên khi bấm đồng bộ.',
  'classes.noneCached':
    'Không tải được danh sách lớp, và máy chưa có dữ liệu lớp nào. Cần mạng để tải lần đầu.',
  'classes.noAssignment':
    'Bạn chưa được phân công lớp nào trong niên khóa hiện hành.',
  'classes.downloadOpen': 'Tải & mở',
  'classes.downloading': 'Đang tải…',
  'classes.studentCount': '{count} học viên',
  'classes.pendingRow': '{count} thay đổi chưa đồng bộ',
  'classes.openFailed': 'Không tải được dữ liệu lớp. Kiểm tra kết nối mạng.',
  'classes.pushed': '{className}: đã gửi {count} thay đổi lên máy chủ.',
  'classes.pushedStale':
    '{className}: đã gửi {count} thay đổi, {stale} bị bỏ qua vì máy khác đã ghi bản mới hơn.',
  'classes.downloaded':
    '{className}: đã tải dữ liệu mới. Các thay đổi chưa đồng bộ vẫn được giữ nguyên.',
  'classes.discarded':
    '{className}: đã bỏ thay đổi trên máy và lấy lại bản của máy chủ.',
  'classes.actionFailed': '{className}: {reason}. Dữ liệu trên máy không bị thay đổi.',
  'classes.pendingLead': '{count} thay đổi chưa đồng bộ.',
  'classes.pendingBody': 'Chỉ có trên máy này — Ban học vụ chưa thấy.',
  'classes.doSync': 'Đồng bộ — gửi {count} thay đổi lên máy chủ',
  'classes.doDownload': 'Chỉ tải dữ liệu — giữ nguyên thay đổi trên máy',
  'classes.doDiscard': 'Hủy đồng bộ và tải dữ liệu',
  'classes.discardConfirm':
    'Bỏ hẳn {count} thay đổi của lớp {className}? Không lấy lại được.',
  'classes.discardGo': 'Bỏ và tải lại',
  'sheet.OPEN': 'đang mở',
  'sheet.SUBMITTED': 'đã chốt',
  'sheet.LOCKED': 'đã khóa',

  // ── the attendance screen ──────────────────────────────────────
  'att.unsyncedTitle': 'Chưa đồng bộ lên máy chủ',
  'att.unsyncedShort': 'Chưa đồng bộ',
  'att.notDownloaded':
    'Lớp này chưa được tải về máy. Quay lại và bấm Tải & mở khi còn WiFi.',
  'att.sessionOn': 'Buổi {date}',
  'att.menu.table': 'Bảng cả lớp',
  'att.menu.push': 'Gửi lên máy chủ',
  'att.menu.pushPending': '{count} chưa đồng bộ',
  'att.menu.pushClean': 'đã đồng bộ',
  'att.menu.reload': 'Tải lại từ máy chủ',
  'att.menu.classes': 'Danh sách lớp',
  'att.op.sync': 'Đồng bộ',
  'att.op.reload': 'Tải lại',
  'att.op.push': 'Gửi thay đổi',
  'att.op.submit': 'Chốt bảng',
  'att.pushed': 'Đã gửi {count} thay đổi.',
  'att.pushedStale':
    'Đã gửi {count} thay đổi — {stale} bị bỏ qua vì máy khác đã ghi bản mới hơn.',
  'att.reloaded': 'Đã tải lại dữ liệu mới nhất từ máy chủ.',
  'att.markedMany': 'Đã ghi {count} em — “{status}”.',
  'att.writeFailed': 'Không ghi được vào bộ nhớ máy',
  'att.discarded':
    'Đã hủy thay đổi của {name} — trở lại “{status}” như trên máy chủ.',
  'att.discardFailed':
    'Không hủy được: máy chưa có bản gốc từ máy chủ cho {name}. Bấm Tải lại rồi thử lại.',
  'att.pushedOne': 'Đã gửi thay đổi của {name}.',
  'att.pushedOneStale':
    '{name}: máy khác đã ghi bản mới hơn — giữ theo bản trên máy chủ.',
  'att.netFailed':
    '{label} thất bại: {reason}. Dữ liệu vẫn nằm an toàn trên máy, thử lại khi có mạng.',
  'att.logoutConfirm': 'Đăng xuất khi còn {count} thay đổi chưa đồng bộ?',
  'att.logoutBody':
    'Các thay đổi vẫn nằm trên máy này và sẽ còn nguyên khi bạn đăng nhập lại — nhưng Ban học vụ chưa thấy cho tới khi bạn gửi lên.',
  'att.logoutPushFirst': 'Gửi lên rồi đăng xuất sau',
  'att.logoutAnyway': 'Vẫn đăng xuất',
  'att.markWholeClass': 'Điểm danh cả lớp',
  'att.markLatecomer': 'Điểm danh lẻ',
  'att.sum.attended': 'có mặt/đi trễ',
  'att.sum.excused': 'vắng có phép',
  'att.sum.absent': 'vắng không phép',
  'att.submit': 'Chốt bảng điểm danh',
  'att.submitting': 'Đang chốt…',
  'att.submitConfirm': 'Chốt bảng lớp {className} — buổi {date}?',
  'att.submitWarning':
    'Sau khi chốt bạn không sửa được nữa — phải nhờ Ban học vụ.',
  'att.submitGo': 'Xác nhận chốt',
  'att.submitted': 'Đã chốt bảng điểm danh.',
  'att.bannerSubmitted': 'Bảng đã chốt — chỉ xem. Cần sửa thì liên hệ Ban học vụ.',
  'att.bannerLocked':
    'Bảng đã khóa — chỉ Admin/Quản lý sửa được, và mọi lần sửa đều được ghi lại.',
  /*
    THE SAME TWO STATES, READ BY SOMEONE WHO CAN ACTUALLY DO SOMETHING.
    The two lines above tell a catechist to go and ask the office. Shown to
    the office itself they were worse than useless: they named the person
    with the power to fix the sheet and then told them to go and find that
    person. This one says what the buttons on this screen will now do.
  */
  'att.bannerOverride':
    'Bảng đã đóng, nhưng bạn (Admin/Quản lý) vẫn sửa được. Bấm trạng thái của một em rồi xác nhận — mọi thay đổi đều được ghi vào nhật ký.',
  'att.override.title': 'Sửa bảng đã đóng',
  'att.override.target': '{name} — đổi thành “{status}”',
  'att.override.was': 'Đang ghi: “{status}”',
  'att.override.reason': 'Lý do sửa',
  'att.override.reasonOptional': '(không bắt buộc)',
  'att.override.reasonPlaceholder': 'Ví dụ: phụ huynh xác nhận em đi lễ nơi khác',
  'att.override.keepsNote': 'Ghi chú của buổi học được giữ nguyên.',
  'att.override.logged':
    'Mọi thay đổi đều được ghi vào nhật ký — ai sửa, lúc nào, từ trạng thái nào sang trạng thái nào.',
  'att.override.go': 'Lưu và ghi nhật ký',
  'att.override.saving': 'Đang lưu…',
  'att.override.done': 'Đã sửa {name} thành “{status}” và ghi vào nhật ký.',
  /*
    NOT att.netFailed. That one promises the change is safe on the phone and
    will go up later, which is true of every other network action here and
    false of this one — an override is never queued (see overrideStudent), so
    a failure means nothing was written anywhere.
  */
  'att.override.failed':
    'Không lưu được: {reason}. Chưa có gì thay đổi — kiểm tra mạng rồi bấm lưu lại.',
  'att.override.op': 'Sửa điểm danh',
  'att.bannerPendingLead': '{count} thay đổi chưa đồng bộ.',
  'att.bannerPendingBody':
    'Vẫn an toàn trong máy. Mở menu ⋮ cạnh tên lớp rồi bấm Gửi lên máy chủ khi có mạng — chưa đồng bộ thì Ban học vụ chưa thấy.',
  'att.clockDrift':
    'Đồng hồ máy lệch {minutes} phút so với máy chủ. Đã tự bù trừ, giờ đúng/trễ vẫn tính theo giờ máy chủ.',
  'att.pushRow': 'Gửi thay đổi của {name}',
  'att.discardRow': 'Hủy thay đổi của {name}',

  'att.late.title': 'Điểm danh lẻ',
  'att.late.hint':
    'Cho em đến sau khi lớp đã điểm danh. Chọn một hoặc nhiều em rồi bấm trạng thái.',
  'att.late.placeholder': 'Tên, tên thánh hoặc mã thẻ — gõ không dấu cũng được',
  'att.late.matches': '{count} em khớp “{query}”',
  'att.late.absentLeft': '{count} em đang ghi vắng — gõ tên để tìm cả lớp',
  'att.late.noMatch': 'Không có em nào khớp. Thử bớt chữ, hoặc gõ mã thẻ.',
  'att.late.allDone': 'Cả lớp đã được điểm danh.',
  'att.late.applyTo': 'Đánh dấu {count} em đã chọn',
  'att.late.clear': 'Bỏ chọn',

  /*
    ── THE STATUS PANEL OPENED FROM A ROW OF THE LIST ──────────────
    Tapping a name used to jump into the card walk. It now raises the four
    status buttons over the list, so a correction costs no place in the
    class — see QuickMarkSheet.
  */
  'att.list.hint': 'Bấm vào tên em để điểm danh ngay tại đây.',
  'att.quick.open': 'Điểm danh cho {name}',
  'att.quick.openCard': 'Mở thẻ em này',

  'att.card.position': 'Em thứ {index} / {total}',
  'att.card.push': 'Gửi thay đổi',
  'att.card.pushing': 'Đang gửi…',
  'att.card.discard': 'Hủy thay đổi',
  'att.card.noteLabel': 'Ghi chú hôm nay',
  'att.card.noteOptional': '(không bắt buộc)',
  'att.card.notePlaceholder': 'vd: về sớm vì sốt',
  'att.card.prev': 'Em trước',
  'att.card.next': 'Em sau',
  'att.card.swipeHint': 'Quẹt ngang để chuyển em',
  /**
   * The forward arrow ON THE LAST CARD. It does not go to another child, so
   * it must not say "Em sau" — and "Danh sách" names a destination without
   * saying it is the end of the pass.
   */
  'att.card.finish': 'Xong — xem lại cả lớp',

  // ── the whole-class table ──────────────────────────────────────
  'att.view.label': 'Kiểu xem',
  'att.view.card': 'Từng em',
  'att.view.list': 'Danh sách',
  'att.view.table': 'Bảng',
  'att.table.hint':
    'Cả lớp trên một bảng — bấm thẳng vào trạng thái để sửa, không cần mở từng em.',
  'att.table.col.index': 'STT',
  'att.table.col.student': 'Học viên',
  'att.table.col.code': 'Mã thẻ',
  'att.table.col.status': 'Trạng thái',
  'att.table.col.note': 'Ghi chú',
  'att.table.col.sync': 'Đồng bộ',
  'att.table.filterAll': 'Tất cả',
  'att.table.filterUnsynced': 'Chưa đồng bộ',
  'att.table.search': 'Lọc theo tên hoặc mã thẻ',
  'att.table.empty': 'Không có em nào khớp bộ lọc đang chọn.',
  'att.table.showing': 'Hiện {count}/{total} em',
  'att.table.notePlaceholder': 'ghi chú…',
  'att.table.synced': 'đã gửi',
  'att.table.setStatus': 'Đặt {name} thành {status}',

  // ── the student roster ─────────────────────────────────────────
  'students.title': 'Danh sách học viên',
  'students.pickClass': 'Chọn lớp để xem danh sách.',
  'students.visibleClasses': 'Lớp bạn xem được',
  'students.loadClassesFailed':
    'Không tải được danh sách lớp. Kiểm tra kết nối mạng rồi thử lại.',
  'students.homeroom': 'chủ nhiệm',
  'students.searchAllClasses': 'Tìm trong tất cả các lớp',
  'students.allTitle': 'Tất cả học viên',
  'students.pickAnother': 'Chọn lớp khác',
  'students.range': '{from}–{to} trong {total} học viên',
  'students.noMatch': 'Không có học viên nào khớp.',
  'students.searchPlaceholder': 'Tên thánh, họ tên hoặc mã thẻ',
  'students.filteringBy': 'Đang lọc theo “{term}”',
  'students.clearFilter': 'xóa bộ lọc',
  'students.loadFailed':
    'Không tải được danh sách. Kiểm tra kết nối mạng rồi thử lại.',
  'students.emptySearch':
    'Không tìm thấy học viên nào. Thử bớt chữ, hoặc nhập mã thẻ.',
  'students.emptyClass': 'Lớp này chưa có học viên nào trong niên khóa hiện hành.',
  'students.prevPage': 'Trang trước',
  'students.nextPage': 'Trang sau',
  'students.page': 'Trang {page}',

  // ── one child's profile ────────────────────────────────────────
  'profile.loading': 'Đang tải hồ sơ…',
  'profile.forbidden':
    'Bạn chỉ xem được học viên thuộc lớp mình phụ trách trong niên khóa hiện hành.',
  'profile.notFound': 'Không tìm thấy học viên này.',
  'profile.loadFailed': 'Không tải được hồ sơ. Kiểm tra kết nối mạng rồi thử lại.',
  'profile.notEnrolledNow': 'chưa ghi danh niên khóa hiện hành',
  'profile.inactive': 'Hồ sơ đang ở trạng thái ngưng hoạt động.',
  'profile.personal': 'Thông tin cá nhân',
  'profile.f.saintName': 'Tên thánh',
  'profile.f.fullName': 'Họ và tên',
  'profile.f.gender': 'Giới tính',
  'profile.f.male': 'Nam',
  'profile.f.female': 'Nữ',
  'profile.f.dob': 'Ngày sinh',
  'profile.f.code': 'Mã thẻ',
  'profile.f.parent': 'Phụ huynh',
  'profile.f.relation': 'Quan hệ',
  'profile.f.phone': 'Điện thoại',
  'profile.f.altPhone': 'Điện thoại khác',
  'profile.f.medical': 'Lưu ý sức khỏe',
  'profile.f.status': 'Trạng thái',
  'profile.f.active': 'Đang hoạt động',
  'profile.f.inactive': 'Ngưng hoạt động',
  'profile.f.parentName': 'Tên phụ huynh',
  'profile.f.parentPhone': 'Điện thoại phụ huynh',
  'profile.notRecorded': 'Chưa ghi nhận',
  'profile.generalNote': 'Ghi chú chung',
  'profile.editDetails': 'Sửa thông tin',
  'profile.byYear': 'Theo niên khóa',
  'profile.byYearHint': 'Bấm vào một niên khóa để xem điểm danh và nhận xét.',
  'profile.noYears': 'Chưa ghi danh niên khóa nào.',
  'profile.currentYear': 'hiện hành',
  'profile.noClassYet': 'chưa xếp lớp',
  'profile.hasNote': 'có nhận xét',
  'profile.yearNote': 'Nhận xét niên khóa',
  'profile.yearNoteFor': 'Nhận xét niên khóa {year}',
  'profile.noYearNote': 'Chưa có nhận xét cho niên khóa này.',
  'profile.editNote': 'Sửa nhận xét',
  'profile.writeNote': 'Viết nhận xét',
  'profile.notePlaceholder':
    'vd: Ngoan, tham gia sinh hoạt đều, cần cố gắng phần giáo lý.',
  'profile.saveNote': 'Lưu nhận xét',
  'profile.publishNote': 'Cho phụ huynh xem nhận xét này',
  'profile.publishNoteHint':
    'Phụ huynh đọc được nguyên văn ở trang tra cứu. Không tick thì nhận xét chỉ dành cho ban giáo lý.',
  'profile.noteIsPublic': 'Phụ huynh đọc được nhận xét này',
  'profile.parentCode': 'Mã tra cứu của phụ huynh',
  'profile.parentCodeHint':
    'In lên phiếu gửi về gia đình. Khác với mã QR trên thẻ của em — mã đó dùng để điểm danh.',
  'profile.parentCodeNone': 'Chưa có mã. Bấm “Cấp mã mới” để tạo.',
  'profile.rotateParentCode': 'Cấp mã mới',
  'profile.rotateParentCodeConfirm':
    'Mã cũ mất tác dụng ngay, phiếu đã phát về nhà sẽ không dùng được nữa. Cấp mã mới?',
  'profile.attendance': 'Điểm danh',
  'profile.loadingAttendance': 'Đang tải điểm danh…',
  'profile.attendanceFailed': 'Không tải được lịch sử điểm danh.',
  'profile.scoreLabel': 'Điểm chuyên cần',
  'profile.scoreDetail': '{earned}/{max} điểm thô trên {sessions} buổi được tính',
  'profile.noSessions': 'Niên khóa này chưa có buổi học nào.',
  'profile.holiday': 'Nghỉ lễ',
  'profile.notMarked': 'Chưa điểm danh',
  'profile.session': 'Buổi học',
  'profile.outsideTerm': 'ngoài thời gian học',
  'profile.editReason': 'Lý do sửa',
  'profile.editReasonPlaceholder': 'Ghi vào nhật ký, bắt buộc',
  'profile.saveChange': 'Lưu thay đổi',
  'profile.contact': 'Liên hệ phụ huynh',
  'profile.noPhoneOnFile': 'Hồ sơ chưa có số điện thoại phụ huynh.',
  'profile.viewLoggedOutOfScope':
    'Lượt xem này được ghi nhận là NGOÀI PHẠM VI và đã báo Ban học vụ.',
  'profile.viewLogged': 'Lượt xem đã được ghi vào nhật ký truy cập.',
  'profile.contactHidden':
    'Số điện thoại và lưu ý sức khỏe không hiển thị sẵn. Mỗi lần xem đều được ghi lại kèm tên người xem.',
  'profile.outOfScopeWarn':
    'Bạn không phụ trách lớp của em này. Vẫn xem được nếu thật sự cần — nhập lý do, lượt xem sẽ bị đánh dấu ngoài phạm vi và báo Ban học vụ.',
  'profile.reasonPlaceholder': 'Lý do (vd: em mệt, HT chủ nhiệm nghỉ)',
  'profile.revealing': 'Đang mở…',
  'profile.reveal': 'Xem số điện thoại phụ huynh',
  'profile.readFailed': 'Không đọc được thông tin',
  'profile.editTitle': 'Sửa thông tin học viên',
  'profile.relationPlaceholder': 'Cha / Mẹ / Người bảo hộ',
  'profile.keepPhone': 'Để trống = giữ nguyên số đang có',
  'profile.keepValue': 'Để trống = giữ nguyên',
  'profile.noChanges': 'Chưa có thay đổi nào để lưu.',
  'profile.save': 'Lưu',
  'profile.gapYears': '{from}-{to}: không theo học',

  // ── the staff register (quản lý huynh trưởng) ──────────────────
  'catechists.title': 'Quản lý huynh trưởng',
  'catechists.searchPlaceholder': 'Tên, số điện thoại hoặc tài khoản…',
  'catechists.filterLevel': 'Cấp',
  'catechists.filterAssignment': 'Phân công',
  'catechists.filterStatus': 'Tình trạng',
  'catechists.level.all': 'Mọi cấp',
  'catechists.assignment.ANY': 'Mọi phân công',
  'catechists.assignment.ASSIGNED': 'Đang có lớp',
  'catechists.assignment.UNASSIGNED': 'Chưa có lớp',
  'catechists.status.all': 'Cả đang và đã nghỉ',
  'catechists.range': '{from}–{to} trong {total} người',
  'catechists.noMatch': 'Không có ai khớp bộ lọc',
  'catechists.empty': 'Chưa có ai trong danh sách này.',
  'catechists.loadFailed': 'Không tải được danh sách huynh trưởng.',
  'catechists.new': 'Thêm huynh trưởng',
  'catechists.newTitle': 'Thêm huynh trưởng mới',
  'catechists.create': 'Tạo hồ sơ',
  'catechists.creating': 'Đang tạo…',
  'catechists.noClass': 'chưa có lớp',
  'catechists.noAccount': 'Chưa có tài khoản đăng nhập',
  'catechists.accountDisabled': 'Tài khoản {username} đã bị vô hiệu hóa',
  'level.HUYNH_TRUONG': 'Huynh trưởng',
  'level.DU_TRUONG': 'Dự trưởng',

  // ── one catechist ──────────────────────────────────────────────
  'cat.forbidden': 'Bạn không có quyền xem hồ sơ giáo lý viên.',
  'cat.notFound': 'Không tìm thấy hồ sơ giáo lý viên này.',
  'cat.loadFailed': 'Không tải được hồ sơ.',
  'cat.inactiveBanner':
    'Người này đang ở trạng thái đã nghỉ. Phân công lớp và tài khoản đăng nhập KHÔNG tự đóng theo — cần xử lý riêng ở hai mục dưới.',
  'cat.personal': 'Thông tin cá nhân',
  'cat.f.saintName': 'Tên thánh',
  'cat.f.fullName': 'Họ và tên',
  'cat.f.level': 'Cấp',
  'cat.f.gender': 'Giới tính',
  'cat.f.male': 'Nam',
  'cat.f.female': 'Nữ',
  'cat.f.dob': 'Ngày sinh',
  'cat.f.joinedAt': 'Ngày vào ban',
  'cat.f.phone': 'Số điện thoại',
  'cat.f.status': 'Tình trạng',
  'cat.f.active': 'Đang phục vụ',
  'cat.f.inactive': 'Đã nghỉ',
  'cat.f.note': 'Ghi chú',
  'cat.edit': 'Sửa thông tin',
  'cat.editTitle': 'Sửa thông tin giáo lý viên',
  'cat.save': 'Lưu',
  'cat.noChanges': 'Không có thay đổi nào để lưu',
  'cat.statusHint':
    'Đánh dấu "đã nghỉ" chỉ đổi trạng thái trong danh sách. Muốn ngừng quyền vào lớp thì kết thúc phân công; muốn chặn đăng nhập thì vô hiệu hóa tài khoản.',
  'cat.levelChangeHint':
    'Đổi cấp sẽ cập nhật luôn các phân công trong niên khóa hiện hành. Các niên khóa trước giữ nguyên.',

  // ── class postings ─────────────────────────────────────────────
  'cat.assignments': 'Phân công lớp',
  'cat.assignmentsHint':
    'Đây là thứ quyết định huynh trưởng mở được lớp nào — xem được học viên, điểm danh và số điện thoại phụ huynh của lớp đó.',
  'cat.noCurrent': 'Niên khóa này chưa có phân công nào.',
  'cat.pastYears': 'Các niên khóa trước',
  'cat.homeroom': 'Phụ trách lớp',
  'cat.assistant': 'Phụ lớp',
  'cat.studentCount': '{count} học viên',
  'cat.window': 'Từ {from} đến {to}',
  'cat.ongoing': 'nay',
  'cat.ended': 'đã kết thúc',
  'cat.end': 'Kết thúc phân công',
  'cat.endHint':
    'Phân công được đóng theo NGÀY, không xóa: các bảng điểm danh đã ghi vẫn giữ nguyên. Từ ngày này trở đi người đó không mở được lớp nữa.',
  'cat.endOn': 'Kết thúc từ ngày',
  'cat.endConfirm': 'Xác nhận kết thúc',
  'cat.assign': 'Phân công vào lớp',
  'cat.assignClass': 'Lớp',
  'cat.assignLater': 'Chưa phân lớp (thêm sau)',
  'cat.assignFrom': 'Bắt đầu từ ngày',
  'cat.assignPrimary': 'Là huynh trưởng phụ trách lớp',
  'cat.assignPrimaryHint':
    'Mỗi lớp chỉ có một người phụ trách — người đang giữ vai trò này sẽ được chuyển thành phụ lớp.',
  'cat.assignSubmit': 'Lưu phân công',
  'cat.pickClass': 'Chọn lớp',

  // ── the login ──────────────────────────────────────────────────
  'cat.account': 'Tài khoản đăng nhập',
  'cat.accountNoneHint':
    'Người này chưa có tài khoản. Không có tài khoản vẫn có thể đứng lớp — chỉ là không tự mở ứng dụng được.',
  'cat.accountUsername': 'Tên đăng nhập',
  'cat.accountRole': 'Vai trò',
  'cat.accountState': 'Trạng thái',
  'cat.accountActive': 'Đang hoạt động',
  'cat.accountOff': 'Đã vô hiệu hóa',
  'cat.accountLastLogin': 'Đăng nhập lần cuối',
  'cat.accountNever': 'chưa bao giờ',
  'cat.mustChange': 'Đang dùng mật khẩu tạm, cần đổi ở lần đăng nhập tới.',
  'cat.offBanner':
    'Tài khoản này không đăng nhập được, và các máy đang đăng nhập sẵn cũng bị đẩy ra ở lần làm mới phiên kế tiếp.',
  'cat.createAccount': 'Cấp tài khoản',
  'cat.createAccountSubmit': 'Cấp tài khoản',
  'cat.usernamePlaceholder': 'ví dụ: ht.an',
  'cat.passwordGenerated':
    'Mật khẩu do hệ thống tạo và chỉ hiện MỘT LẦN ngay sau khi bấm nút.',
  'cat.roleHint':
    'Đổi vai trò có hiệu lực trong vòng 15 phút (thời hạn của access token).',
  'cat.resetPassword': 'Đặt lại mật khẩu',
  'cat.resetTitle': 'Đặt lại mật khẩu?',
  'cat.resetHint':
    'Mật khẩu cũ mất hiệu lực ngay. Lưu ý: các máy đang đăng nhập sẵn KHÔNG bị đẩy ra — nếu cần chặn một máy, hãy vô hiệu hóa tài khoản.',
  'cat.resetConfirm': 'Đặt lại',
  'cat.disable': 'Vô hiệu hóa',
  'cat.enable': 'Bật lại',
  'cat.adminOnly': 'Chỉ Admin mới thay đổi được tài khoản.',
  'cat.tempTitle': 'Mật khẩu tạm',
  'cat.tempHint': 'Cho tài khoản {username}. Đọc cho chủ tài khoản ngay bây giờ.',
  'cat.tempOnce':
    'Đóng bảng này là mất — không xem lại được. Cần nữa thì phải đặt lại mật khẩu lần khác.',
  'cat.tempDone': 'Đã ghi lại, đóng',

  // ── xem lại điểm danh theo tuần ────────────────────────────────
  'weeks.title': 'Điểm danh theo tuần',
  'weeks.subtitle': 'Tuần nào đã điểm danh, tuần nào còn thiếu.',
  'weeks.empty': 'Niên khóa này chưa có buổi học nào đã diễn ra.',
  'weeks.loadFailed': 'Không tải được danh sách tuần. Kiểm tra kết nối mạng.',
  'weeks.expand': 'Xem lớp',
  'weeks.collapse': 'Thu lại',
  'weeks.cancelled': 'Nghỉ — {reason}',
  'weeks.noReason': 'không ghi lý do',
  'weeks.done': 'Đủ {total} lớp đã chốt',
  'weeks.open': '{count}/{total} lớp đã mở nhưng chưa chốt',
  'weeks.missing': 'Còn {count}/{total} lớp chưa điểm danh',
  'weeks.missingLate': 'Quá hạn — {count}/{total} lớp không điểm danh',
  'weeks.neverOpened': 'Chưa ai mở bảng điểm danh cho lớp này',
  'weeks.notSubmitted': 'Đã mở nhưng chưa chốt',
  'weeks.autoLocked': 'Tự khóa khi chưa chốt — số liệu có thể là mặc định vắng',
  'weeks.submittedBy': 'Chốt bởi {name}',
  'weeks.tagMissing': 'Chưa mở',
  'weeks.tagAutoLocked': 'Tự khóa',

  // ── tuần nghỉ của một niên khóa (chỉ Admin) ────────────────────
  'yearWeeks.backToYears': '← Danh sách niên khóa',
  'yearWeeks.lead': 'Đây là mẫu số của điểm chuyên cần.',
  'yearWeeks.leadBody':
    'Mỗi tuần trong niên khóa là một buổi được tính điểm. Tuần nghỉ phải khai báo ở đây, nếu không cả giáo xứ bị tính vắng tuần đó.',
  'yearWeeks.loadFailed': 'Không tải được danh sách tuần của niên khóa.',
  'yearWeeks.rangeFixed':
    'Tuần bắt đầu, tuần kết thúc và thứ trong tuần đã chốt từ lúc tạo niên khóa và không sửa được. Ở đây chỉ đổi tuần nghỉ.',
  'yearWeeks.closedNotice':
    'Niên khóa đã đóng — hồ sơ điểm danh đã lưu trữ, chỉ xem chứ không sửa được.',
  'yearWeeks.notCurrentYear':
    'Đây không phải niên khóa đang chạy. Sửa tuần nghỉ ở đây không ảnh hưởng tới việc điểm danh hiện tại.',
  'yearWeeks.weeksTitle': '{count} tuần trong niên khóa',
  'yearWeeks.counted': 'Tính điểm: {counted} tuần · Nghỉ: {off} tuần',
  'yearWeeks.staleNotice':
    'Đã sửa. Bấm “Xem trước thay đổi” để biết sẽ thay đổi những gì trước khi lưu.',
  'yearWeeks.weekLabel': 'Tuần {index} ·',
  'yearWeeks.isHeld': 'Có học',
  'yearWeeks.isOff': 'Nghỉ',
  'yearWeeks.reasonPlaceholder': 'Lý do nghỉ (bắt buộc) — ví dụ: nghỉ Tết',
  'yearWeeks.reasonRequired': 'Mỗi tuần nghỉ phải ghi lý do mới lưu được.',
  'yearWeeks.hasSheets': 'đã có {count} bảng điểm danh',
  'yearWeeks.actionCreate': 'sẽ tạo mới',
  'yearWeeks.actionCancel': 'sẽ chuyển thành nghỉ',
  'yearWeeks.actionReopen': 'sẽ học lại (bỏ nghỉ)',
  'yearWeeks.actionKeep': 'giữ nguyên',
  'yearWeeks.preview': 'Xem trước thay đổi',
  'yearWeeks.save': 'Lưu tuần nghỉ',
  'yearWeeks.confirmTitle': 'Xác nhận đổi tuần nghỉ',
  'yearWeeks.confirmCancel': 'Chuyển {count} tuần thành nghỉ',
  'yearWeeks.confirmReopen': 'Mở lại {count} tuần đã nghỉ',
  'yearWeeks.confirmOff': 'Tổng cộng {count} tuần nghỉ trong niên khóa',
  'yearWeeks.confirmCounted': 'Sau khi lưu: {count} tuần được tính điểm chuyên cần',
  'yearWeeks.confirmSheets':
    'Có {count} bảng điểm danh nằm trong các tuần chuyển thành nghỉ. Dữ liệu KHÔNG bị xóa, nhưng các tuần đó thôi không tính vào điểm.',
  'yearWeeks.confirmGo': 'Lưu tuần nghỉ',
  'yearWeeks.saved':
    'Đã lưu: nghỉ {cancelled}, mở lại {reopened}. Còn {counted} tuần được tính điểm.',
  'yearWeeks.straysTitle': 'Buổi nằm ngoài lịch tuần',
  'yearWeeks.straysBody':
    'Buổi bù, lễ trọng dời ngày. Lịch tuần không đụng tới, nhưng vẫn được tính điểm — sửa từng buổi tại đây.',
  'yearWeeks.strayCancel': 'Cho nghỉ',
  'yearWeeks.strayCancelGo': 'Xác nhận cho nghỉ',
  'yearWeeks.strayReopen': 'Học lại',

  'weekday.0': 'Chúa nhật',
  'weekday.1': 'Thứ hai',
  'weekday.2': 'Thứ ba',
  'weekday.3': 'Thứ tư',
  'weekday.4': 'Thứ năm',
  'weekday.5': 'Thứ sáu',
  'weekday.6': 'Thứ bảy',

  // ── the bottom bar on a phone, the rail on a screen (AppNav) ────
  'nav.label': 'Điều hướng chính',
  'nav.home': 'Trang chính',
  'nav.attendance': 'Điểm danh',
  'nav.students': 'Học viên',
  'nav.settings': 'Cài đặt',
  'nav.manage': 'Quản lý',

  // ── quản lý: bốn cuốn sổ ban học vụ lập đầu năm ────────────────
  'manage.title': 'Quản lý',
  'manage.subtitle': 'Bốn cuốn sổ ban học vụ lập và giữ trong năm.',
  'manage.groupRegister': 'Danh bạ',
  'manage.groupStructure': 'Cơ cấu',
  'manage.groupStructureHint':
    'Niên khóa có trước: lớp học nào cũng thuộc về một niên khóa, nên mỗi năm phải lập lại lớp.',
  /* Nhãn nút quay lại trên cả bốn màn hình con — giống 'settings.backToList'. */
  'manage.backToList': 'Quản lý',
  'manage.students': 'Thiếu nhi',
  'manage.catechists': 'Huynh trưởng',
  'manage.classes': 'Lớp học',
  'manage.years': 'Niên khóa',
  'manage.loadFailed': 'Không tải được danh sách.',
  'manage.year': 'Niên khóa',
  'manage.yearsTitle': 'Niên khóa',
  'manage.yearsSubtitle': 'Tạo niên khóa, khai tuần nghỉ, chuyển và đóng niên khóa.',
  'manage.yearsWeeksSubtitle': 'Tuần nghỉ — niên khóa {year}',
  'manage.classesTitle': 'Lớp học',
  'manage.classesSubtitle': 'Niên khóa {year} · {count} lớp',
  'manage.notCurrentYear':
    'Đây không phải niên khóa đang chạy. Lập lớp trước cho năm sau là bình thường — chỉ cần chắc là đang chọn đúng niên khóa.',
  'manage.yearClosed': 'Niên khóa đã đóng — không thêm hay sửa lớp được nữa.',
  'manage.emptyTitle': 'Niên khóa này chưa có lớp nào.',
  'manage.emptyBody':
    'Lớp thuộc về một niên khóa, nên mỗi năm phải lập lại. Thêm lớp ở nút bên dưới rồi mới xếp thiếu nhi và phân công huynh trưởng.',
  'manage.studentCount': '{count} thiếu nhi',
  'manage.noCatechist': 'Chưa có huynh trưởng — lớp này không điểm danh được',
  'manage.add': 'Thêm lớp',
  'manage.edit': 'Sửa',
  'manage.division': 'Ngành',
  'manage.className': 'Tên lớp',
  'manage.classNamePlaceholder': 'Ví dụ: Thiếu Nhi 1',
  'manage.save': 'Lưu',
  'manage.created': 'Đã thêm lớp {name} vào niên khóa {year}.',
  'manage.saved': 'Đã lưu lớp {name}.',
  'manage.remove': 'Xóa lớp',
  'manage.removeTitle': 'Xóa lớp {name}?',
  'manage.removeBody':
    'Lớp này chưa từng có ghi danh hay bảng điểm danh nào, nên xóa được. Lớp đã có dữ liệu thì không — đó là sổ sách của giáo xứ.',
  'manage.removeGo': 'Xóa lớp',
  'manage.removed': 'Đã xóa lớp {name}.',
  'manage.noDivisions':
    'Chưa có ngành nào trong hệ thống nên chưa lập lớp được. Liên hệ người quản trị kỹ thuật.',

  // ── the two halves of điểm danh (AttendanceTabs) ────────────────
  'att.tab.label': 'Tuần cần xem',
  'att.tab.today': 'Tuần này',
  'att.tab.weeks': 'Theo tuần',

  // ── the settings list and its sub-pages ────────────────────────
  'settings.groupGeneral': 'Chung',
  'settings.groupSystem': 'Hệ thống',
  'settings.displayHint':
    'Giao diện sáng hay tối, và ngôn ngữ của ứng dụng.',
  'settings.accountHint': 'Tài khoản đang đăng nhập trên máy này.',
  'settings.backToList': 'Cài đặt',
  'classes.cancelledWeek': 'Tuần này nghỉ — {reason}. Không điểm danh và không tính điểm.',

  // ── niên khóa (một tab của Quản lý, chỉ Admin) ─────────────────
  'years.lead': 'Mỗi lớp, mỗi bảng điểm danh, mỗi điểm số đều treo trên một niên khóa.',
  'years.leadBody':
    'Tạo niên khóa kèm tuần bắt đầu, tuần kết thúc và tuần nghỉ (chưa ảnh hưởng gì), lập lớp cho nó, rồi mới chuyển sang khi tới ngày. Cuối năm thì đóng lại.',
  'years.current': 'Đang chạy',
  'years.closed': 'Đã đóng',
  'years.closedBody':
    'Đóng ngày {at}. Hồ sơ điểm danh đã lưu trữ: mọi bảng đã khóa, không ai ghi thêm được — kể cả Admin.',
  'years.counted': 'tính điểm {count} tuần',
  'years.cancelled': '{count} tuần nghỉ',
  'years.classes': '{count} lớp',
  'years.noClasses': 'Niên khóa này chưa có lớp nào — vào tab Lớp học để lập.',
  'years.editName': 'Sửa tên',
  'years.weeks': 'Tuần nghỉ',
  'years.makeCurrent': 'Chuyển sang niên khóa này',
  'years.close': 'Đóng niên khóa',
  'years.reopen': 'Mở lại niên khóa',
  'years.add': 'Thêm niên khóa',
  'years.addTitle': 'Niên khóa mới',
  'years.addGo': 'Tạo niên khóa & lịch tuần',
  'years.name': 'Tên niên khóa',
  'years.namePlaceholder': 'Ví dụ: 2026-2027',
  'years.start': 'Tuần bắt đầu (chọn đúng ngày của buổi đầu tiên)',
  'years.end': 'Tuần kết thúc (chọn đúng ngày của buổi cuối cùng)',
  'years.weekdayIs': 'Cả niên khóa sẽ học vào {weekday}.',
  'years.badRange': 'Tuần bắt đầu phải trước tuần kết thúc.',
  'years.badWeekday': 'Tuần kết thúc phải rơi vào cùng thứ với tuần bắt đầu.',
  'years.tooManyWeeks':
    'Khoảng này ra {count} tuần — kiểm tra lại tuần kết thúc (tối đa {max} tuần).',
  'years.datesFixed':
    'Tuần bắt đầu và tuần kết thúc chỉ khai một lần, sau này KHÔNG sửa được. Tuần nghỉ thì đổi lúc nào cũng được.',
  'years.skipsHint':
    'Bấm “Có học” để chuyển tuần đó thành nghỉ. Khai được bao nhiêu thì khai, còn lại bổ sung sau ở mục Tuần nghỉ.',
  'years.save': 'Lưu',
  'years.created':
    'Đã tạo niên khóa {year} cùng {weeks} tuần. Chưa chuyển sang — lập lớp trước.',
  'years.savedEdit': 'Đã đổi tên niên khóa thành {year}.',
  'years.switched': 'Đang chạy niên khóa {year}.',
  'years.closedDone': 'Đã đóng niên khóa {year}. Hồ sơ điểm danh đã lưu trữ.',
  'years.reopened': 'Đã mở lại niên khóa {year}.',
  'years.currentConfirmTitle': 'Chuyển sang niên khóa {year}?',
  'years.currentConfirmBody':
    'Toàn bộ app sẽ đổi theo: danh sách lớp, bảng điểm danh, sổ học viên, điểm chuyên cần — và huynh trưởng sẽ chỉ còn xem được niên khóa này.',
  'years.currentConfirmGo': 'Chuyển sang',
  'years.confirmEmpty':
    'Niên khóa này chưa có lớp nào. Chuyển sang bây giờ nghĩa là cả giáo xứ không điểm danh được cho tới khi bổ sung.',
  'years.closeConfirmTitle': 'Đóng niên khóa {year}?',
  'years.closeConfirmBody':
    'Mọi bảng điểm danh chưa khóa sẽ được khóa lại và cả niên khóa thành chỉ đọc: không ai ghi thêm điểm danh, không sửa được tuần nghỉ, kể cả Admin. Số liệu vẫn xem được đầy đủ.',
  'years.closeConfirmCurrent':
    'Đây đang là niên khóa hiện hành. Đóng xong, huynh trưởng vẫn thấy niên khóa này nhưng không điểm danh được nữa — chỉ đóng khi năm học đã thật sự kết thúc.',
  'years.closeConfirmGo': 'Đóng niên khóa',
  'years.reopenConfirmTitle': 'Mở lại niên khóa {year}?',
  'years.reopenConfirmBody':
    'Niên khóa ghi được trở lại. Các bảng đã khóa vẫn khóa — sửa từng em bằng chức năng sửa điểm danh có ghi lý do. Lý do mở lại được lưu vào nhật ký.',
  'years.reopenReason': 'Lý do mở lại (bắt buộc)',
  'years.reopenConfirmGo': 'Mở lại',
  'weeks.subtitleYear': 'Niên khóa {year} — tuần nào đã điểm danh, tuần nào còn thiếu.',
  'weeks.yearPicker': 'Niên khóa',
  'weeks.yearCurrent': '{year} (đang chạy)',
  'weeks.pastYear': 'Đang xem niên khóa cũ. Chỉ để tra cứu.',

  // ── sổ đăng ký: thêm, xếp lớp, cho nghỉ (chỉ Admin) ────────────
  'roster.title': 'Quản lý hồ sơ',
  'roster.addStudent': 'Thêm học viên',
  'roster.addCatechist': 'Thêm huynh trưởng',
  'roster.addGo': 'Thêm vào sổ',
  'roster.saintName': 'Tên thánh',
  'roster.fullName': 'Họ và tên',
  'roster.gender': 'Giới tính',
  'roster.male': 'Nam',
  'roster.female': 'Nữ',
  'roster.dateOfBirth': 'Ngày sinh',
  'roster.classOptional': 'Lớp (có thể để trống)',
  'roster.classLater': 'Chưa xếp lớp — xếp sau',
  'roster.parentName': 'Tên phụ huynh',
  'roster.parentPhone': 'Số điện thoại phụ huynh',
  'roster.pick': 'Chọn để xếp lớp',
  'roster.pickingDone': 'Xong ({count} em)',
  'roster.clearSelection': 'Bỏ chọn hết',
  'roster.showUnassigned': 'Chỉ xem em chưa có lớp',
  'roster.showAll': 'Xem tất cả',
  'roster.assignTitle': 'Xếp {count} em vào lớp',
  'roster.assignClass': 'Xếp vào lớp',
  'roster.assignPickClass': '— chọn lớp —',
  'roster.assignFrom': 'Áp dụng từ ngày',
  'roster.assignFromHint':
    'Các buổi trước ngày này giữ nguyên lớp cũ. Chọn ngày trong quá khứ nghĩa là sửa lại cả những Chúa nhật đó.',
  'roster.assignGo': 'Xếp lớp',
  'roster.assigned': 'Đã xếp {moved} em vào {className}. {unchanged} em đã ở lớp này từ trước.',
  'roster.isInactive': 'Hồ sơ này đang ở trạng thái đã nghỉ — không còn trong lớp nào.',
  'roster.restore': 'Nhận lại vào sổ',
  'roster.restored': 'Đã nhận lại {name}.',
  'roster.restoreHint': 'Mới chỉ nhận lại hồ sơ. Muốn vào lớp thì xếp lớp thêm một bước nữa.',
  'roster.archiveStudent': 'Cho nghỉ học',
  'roster.archiveStudentHint':
    'Đóng lớp của em từ một ngày, giữ nguyên toàn bộ điểm danh, điểm số và nhận xét đã có. Có thể nhận lại.',
  'roster.archiveCatechist': 'Cho nghỉ',
  'roster.archiveCatechistHint':
    'Đóng mọi phân công và KHÓA luôn tài khoản đăng nhập. Các bảng điểm danh đã ghi vẫn giữ nguyên.',
  'roster.archived': 'Đã cho {name} nghỉ.',
  'roster.reason': 'Lý do (bắt buộc)',
  'roster.reasonPlaceholder': 'Ví dụ: gia đình chuyển xứ',
  'roster.effectiveTo': 'Nghỉ từ ngày',
  'roster.effectiveToHint':
    'Thường là ngày trong quá khứ. Ghi đúng ngày thì những Chúa nhật sau đó không bị tính vắng.',
  'roster.delete': 'Xóa hẳn hồ sơ',
  'roster.deleteHint':
    'Chỉ dùng cho hồ sơ vừa nhập nhầm. Máy chủ từ chối nếu đã có bất kỳ dữ liệu nào — điểm danh, điểm số, nhận xét, tài khoản.',
  'roster.deleteConfirm': 'Xóa hẳn hồ sơ {name}?',
  'roster.deleteConfirmHint': 'Không khôi phục được. Nếu chỉ là nghỉ học, hãy dùng “Cho nghỉ”.',
  'roster.deleteGo': 'Xóa hẳn',
  'roster.deleted': 'Đã xóa hẳn hồ sơ {name}.',
  'roster.transfer': 'Chuyển lớp',
  'roster.transferHint': 'Đóng lớp hiện tại và mở lớp mới từ ngày đã chọn.',
  'students.noClass': 'Chưa xếp lớp',

  // ── enums the server sends as codes ────────────────────────────
  'status.PRESENT': 'Có mặt',
  'status.LATE': 'Đi trễ',
  'status.ABSENT_EXCUSED': 'Vắng có phép',
  'status.ABSENT': 'Vắng không phép',
  'sacrament.BAPTISM': 'Rửa tội',
  'sacrament.FIRST_COMMUNION': 'Rước lễ',
  'sacrament.CONFIRMATION': 'Thêm sức',
  'sacrament.MARRIAGE': 'Hôn phối',
  'sacrament.OTHER': 'Khác',
  'enrollment.ENROLLED': 'đang học',
  'enrollment.COMPLETED': 'hoàn thành',
  'enrollment.RETAINED': 'ở lại lớp',
  'enrollment.DROPPED_OUT': 'nghỉ học',
  'enrollment.TRANSFERRED_OUT': 'chuyển xứ',
} as const;

export type MessageKey = keyof typeof vi;

/**
 * The parish's own words are left in English where English has no better
 * one: "Ban học vụ" is the academic board, "niên khóa" is the academic year,
 * "tên thánh" is the saint name a Vietnamese Catholic is baptised with.
 * Where a term is a role in this parish rather than a generic office, the
 * translation says what it does rather than inventing a title nobody uses.
 */
const en: Record<MessageKey, string> = {
  'common.appName': 'EYM - Ben Hai Chapter',
  'common.back': 'Back',
  'common.backHome': 'Home',
  'common.loading': 'Loading…',
  'common.cancel': 'Cancel',
  'common.saving': 'Saving…',
  'common.saveFailed': 'Could not save',
  'common.view': 'View',
  'common.open': 'Open',
  'common.search': 'Search',
  'common.noServer': 'Could not reach the server.',
  'common.students': 'students',
  'common.close': 'Close',

  'audit.button': 'Edit history',
  'audit.buttonFor': 'Edit history for {name}',
  'audit.title': 'Attendance edit history',
  'audit.session': 'Session of {date}',
  'audit.by': '{name} · {at}',
  'audit.reason': 'Reason',
  'audit.noRecord': 'no record',
  'audit.unknownActor': 'Deleted account',
  'audit.empty':
    'Nobody has edited this student\u2019s attendance — the sheet still says what the catechist recorded.',
  'audit.failed': 'Could not read the history: {reason}',
  'role.ADMIN': 'Administrator',
  'role.MANAGER': 'Office',
  'role.CATECHIST': 'Catechist',
  'role.OBSERVER': 'Observer',

  'settings.title': 'Display',
  'settings.theme': 'Theme',
  'settings.theme.system': 'System',
  'settings.theme.light': 'Light',
  'settings.theme.dark': 'Dark',
  'settings.language': 'Language',
  'settings.lang.vi': 'Tiếng Việt',
  'settings.lang.en': 'English',

  'install.title': 'Add this to your Home Screen first',
  'install.body':
    'On iPhone, Safari erases downloaded attendance data after 7 days without opening the app. Class only meets on Sundays, so you must install the app to your Home Screen or the data will be gone.',
  'install.step1': 'Tap the Share button in Safari’s bottom bar',
  'install.step2': 'Choose',
  'install.step2b': 'Add to Home Screen',
  'install.step3': 'Open the app from the icon you just made',

  'app.restoring': 'Restoring your session…',
  'app.savedSession': '(saved session)',

  'login.subtitle': 'Sign in to continue or access',
  'login.username': 'Username',
  'login.password': 'Password',
  'login.submit': 'Sign in',
  'login.submitting': 'Signing in…',
  'login.tooMany': 'Too many attempts. Wait a minute and try again.',
  'login.parentPortal' : 'the Parent portal',
  'login.showPassword': 'Show password',
  'login.hidePassword': 'Hide password',

  'home.welcome': 'Hello',
  'home.pickTask': 'What do you need to do today?',
  'home.tempPassword':
    'This account is on a temporary password and must change it before going further — the change-password screen is not built yet.',
  'home.attendance': 'Attendance',
  'home.attendanceHint': "Pick a class and mark today's session",
  'home.students': 'Students',
  'home.studentsHint': 'Look up profiles, scores and sacraments',
  'home.catechists': 'Catechists',
  'home.catechistsHint': 'Records, class assignments and logins',

  'menu.label': 'Menu',
  'menu.logout': 'Sign out',

  'settings.pageTitle': 'Settings',
  'settings.account': 'Account',
  'settings.accountName': 'Username',
  'settings.accountRole': 'Role',
  'settings.logout': 'Sign out of this device',
  'settings.logoutHint':
    'Attendance that has not been sent stays on the phone and is still there at the next sign-in.',
  'settings.diagnostics': 'System diagnostics',
  'settings.diagnosticsHint':
    'For whoever runs the system. Open it to see the server probes and what is in the token.',

  'diag.systemStatus': 'System status',
  'diag.probeProcess': 'process',
  'diag.probeDatabase': 'database',
  'diag.probeHint':
    'Try `docker stop benhai-pg`: the top light must stay green and the bottom one turn red. That is why the platform health check must never touch the DB.',
  'diag.tokenClaims': 'Access token claims',
  'diag.claimBad': '❌ Token carries classGroupId — wrong, see decision (b)',
  'diag.claimGood':
    '✅ No classGroupId — class scope is read from Enrollment on every request',

  'classes.title': 'Attendance',
  'classes.resolvingSession': 'Working out which session this is…',
  'classes.session': 'Session',
  'classes.startsAt': 'starts',
  'classes.noSession':
    'No session found for this week. An admin has to create the academic year and its session calendar first.',
  'classes.wifiLead': 'Download while you still have WiFi.',
  'classes.wifiBody':
    'Once downloaded, taking attendance needs no network at all — every tap is saved on this device and only goes up when you press sync.',
  'classes.noneCached':
    'Could not load your classes, and this device has no class data cached. The first download needs a network.',
  'classes.noAssignment': 'You are not assigned to any class this academic year.',
  'classes.downloadOpen': 'Download & open',
  'classes.downloading': 'Downloading…',
  'classes.studentCount': '{count} students',
  'classes.pendingRow': 'not yet synced: {count}',
  'classes.openFailed': 'Could not download this class. Check your connection.',
  'classes.pushed': '{className}: sent {count} change(s) to the server.',
  'classes.pushedStale':
    '{className}: sent {count} change(s); {stale} skipped because another device wrote a newer version.',
  'classes.downloaded':
    '{className}: fresh data downloaded. Your unsynced changes were kept.',
  'classes.discarded':
    '{className}: local changes dropped and the server’s version restored.',
  'classes.actionFailed': '{className}: {reason}. Nothing on this device was changed.',
  'classes.pendingLead': 'Not yet synced: {count}.',
  'classes.pendingBody': 'They exist only on this device — the office cannot see them.',
  'classes.doSync': 'Sync — send {count} change(s) to the server',
  'classes.doDownload': 'Download only — keep the changes on this device',
  'classes.doDiscard': 'Drop the changes and download',
  'classes.discardConfirm':
    'Permanently drop {count} change(s) for {className}? This cannot be undone.',
  'classes.discardGo': 'Drop and re-download',
  'sheet.OPEN': 'open',
  'sheet.SUBMITTED': 'submitted',
  'sheet.LOCKED': 'locked',

  'att.unsyncedTitle': 'Not yet sent to the server',
  'att.unsyncedShort': 'Not synced',
  'att.notDownloaded':
    'This class is not on the device yet. Go back and press Download & open while you have WiFi.',
  'att.sessionOn': 'Session of {date}',
  'att.menu.table': 'Class table',
  'att.menu.push': 'Send to the server',
  'att.menu.pushPending': 'not synced: {count}',
  'att.menu.pushClean': 'all synced',
  'att.menu.reload': 'Re-download from the server',
  'att.menu.classes': 'Class list',
  'att.op.sync': 'Sync',
  'att.op.reload': 'Re-download',
  'att.op.push': 'Send change',
  'att.op.submit': 'Submit sheet',
  'att.pushed': 'Sent {count} change(s).',
  'att.pushedStale':
    'Sent {count} change(s) — {stale} skipped because another device wrote a newer version.',
  'att.reloaded': 'Latest data downloaded from the server.',
  'att.markedMany': 'Recorded {count} student(s) as “{status}”.',
  'att.writeFailed': 'Could not write to this device’s storage',
  'att.discarded':
    'Change to {name} discarded — back to “{status}” as held on the server.',
  'att.discardFailed':
    'Cannot discard: this device has no server copy for {name}. Press Re-download and try again.',
  'att.pushedOne': 'Change to {name} sent.',
  'att.pushedOneStale':
    '{name}: another device wrote a newer version — the server’s copy was kept.',
  'att.netFailed':
    '{label} failed: {reason}. Your data is still safe on this device; try again when you have a network.',
  'att.logoutConfirm': 'Sign out with {count} change(s) still unsynced?',
  'att.logoutBody':
    'The changes stay on this device and will still be here when you sign back in — but the office cannot see them until you send them up.',
  'att.logoutPushFirst': 'Send first, then sign out',
  'att.logoutAnyway': 'Sign out anyway',
  'att.markWholeClass': 'Mark the whole class',
  'att.markLatecomer': 'Mark a latecomer',
  'att.sum.attended': 'present/late',
  'att.sum.excused': 'excused',
  'att.sum.absent': 'unexcused',
  'att.submit': 'Submit the attendance sheet',
  'att.submitting': 'Submitting…',
  'att.submitConfirm': 'Submit {className} — session of {date}?',
  'att.submitWarning':
    'After submitting you can no longer edit it — you would have to ask the office.',
  'att.submitGo': 'Yes, submit',
  'att.submitted': 'Attendance sheet submitted.',
  'att.bannerSubmitted':
    'Submitted — read only. Contact the office if something needs changing.',
  'att.bannerLocked':
    'Locked — only an admin or manager can edit it, and every edit is recorded.',
  'att.bannerOverride':
    'This sheet is closed, but you (admin or manager) can still edit it. Press a status for one student and confirm — every change goes into the audit log.',
  'att.override.title': 'Edit a closed sheet',
  'att.override.target': '{name} — change to “{status}”',
  'att.override.was': 'Currently recorded: “{status}”',
  'att.override.reason': 'Reason for the edit',
  'att.override.reasonOptional': '(optional)',
  'att.override.reasonPlaceholder': 'e.g. the parent confirmed they went to Mass elsewhere',
  'att.override.keepsNote': 'The note for that day is kept as it is.',
  'att.override.logged':
    'Every change is recorded in the audit log — who, when, and from which status to which.',
  'att.override.go': 'Save and record it',
  'att.override.saving': 'Saving…',
  'att.override.done': 'Changed {name} to “{status}” and recorded it in the audit log.',
  'att.override.failed':
    'Could not save: {reason}. Nothing has changed — check the network and press save again.',
  'att.override.op': 'Attendance edit',
  'att.bannerPendingLead': 'Not yet synced: {count}.',
  'att.bannerPendingBody':
    'Still safe on this device. Open the ⋮ menu beside the class name and press Send to the server once you have a network — until then the office cannot see them.',
  'att.clockDrift':
    'This device’s clock is {minutes} minute(s) off the server. It has been compensated for; on-time and late are still judged by server time.',
  'att.pushRow': 'Send the change for {name}',
  'att.discardRow': 'Discard the change for {name}',

  'att.late.title': 'Mark a latecomer',
  'att.late.hint':
    'For a student who arrives after the class was marked. Select one or more, then press a status.',
  'att.late.placeholder': 'Name, saint name or card code — accents optional',
  'att.late.matches': '{count} match “{query}”',
  'att.late.absentLeft': '{count} still marked absent — type a name to search the class',
  'att.late.noMatch': 'Nobody matches. Try fewer letters, or type the card code.',
  'att.late.allDone': 'The whole class has been marked.',
  'att.late.applyTo': 'Mark the {count} selected',
  'att.late.clear': 'Clear selection',

  'att.list.hint': 'Tap a name to mark that child right here.',
  'att.quick.open': 'Mark {name}',
  'att.quick.openCard': 'Open this card',

  'att.card.position': 'Student {index} of {total}',
  'att.card.push': 'Send change',
  'att.card.pushing': 'Sending…',
  'att.card.discard': 'Discard change',
  'att.card.noteLabel': 'Note for today',
  'att.card.noteOptional': '(optional)',
  'att.card.notePlaceholder': 'e.g. went home early, fever',
  'att.card.prev': 'Previous student',
  'att.card.next': 'Next student',
  'att.card.swipeHint': 'Swipe sideways to change student',
  'att.card.finish': 'Done — review the whole class',

  'att.view.label': 'View',
  'att.view.card': 'One by one',
  'att.view.list': 'List',
  'att.view.table': 'Table',
  'att.table.hint':
    'The whole class on one table — press a status directly, no need to open each student.',
  'att.table.col.index': '#',
  'att.table.col.student': 'Student',
  'att.table.col.code': 'Card code',
  'att.table.col.status': 'Status',
  'att.table.col.note': 'Note',
  'att.table.col.sync': 'Sync',
  'att.table.filterAll': 'All',
  'att.table.filterUnsynced': 'Not synced',
  'att.table.search': 'Filter by name or card code',
  'att.table.empty': 'Nobody matches the current filter.',
  'att.table.showing': 'Showing {count} of {total}',
  'att.table.notePlaceholder': 'note…',
  'att.table.synced': 'sent',
  'att.table.setStatus': 'Mark {name} as {status}',

  'students.title': 'Students',
  'students.pickClass': 'Pick a class to see its roster.',
  'students.visibleClasses': 'Classes you can see',
  'students.loadClassesFailed':
    'Could not load your classes. Check your connection and try again.',
  'students.homeroom': 'homeroom',
  'students.searchAllClasses': 'Search across all classes',
  'students.allTitle': 'All students',
  'students.pickAnother': 'Pick another class',
  'students.range': '{from}–{to} of {total} students',
  'students.noMatch': 'No student matches.',
  'students.searchPlaceholder': 'Saint name, full name or card code',
  'students.filteringBy': 'Filtered by “{term}”',
  'students.clearFilter': 'clear the filter',
  'students.loadFailed': 'Could not load the roster. Check your connection and try again.',
  'students.emptySearch': 'No student found. Try fewer letters, or enter the card code.',
  'students.emptyClass': 'This class has nobody enrolled this academic year.',
  'students.prevPage': 'Previous',
  'students.nextPage': 'Next',
  'students.page': 'Page {page}',

  'profile.loading': 'Loading the profile…',
  'profile.forbidden':
    'You can only see students in the classes you teach this academic year.',
  'profile.notFound': 'No such student.',
  'profile.loadFailed': 'Could not load the profile. Check your connection and try again.',
  'profile.notEnrolledNow': 'not enrolled this academic year',
  'profile.inactive': 'This profile is marked inactive.',
  'profile.personal': 'Personal details',
  'profile.f.saintName': 'Saint name',
  'profile.f.fullName': 'Full name',
  'profile.f.gender': 'Gender',
  'profile.f.male': 'Male',
  'profile.f.female': 'Female',
  'profile.f.dob': 'Date of birth',
  'profile.f.code': 'Card code',
  'profile.f.parent': 'Parent',
  'profile.f.relation': 'Relation',
  'profile.f.phone': 'Phone',
  'profile.f.altPhone': 'Other phone',
  'profile.f.medical': 'Medical note',
  'profile.f.status': 'Status',
  'profile.f.active': 'Active',
  'profile.f.inactive': 'Inactive',
  'profile.f.parentName': 'Parent’s name',
  'profile.f.parentPhone': 'Parent’s phone',
  'profile.notRecorded': 'Not recorded',
  'profile.generalNote': 'General note',
  'profile.editDetails': 'Edit details',
  'profile.byYear': 'By academic year',
  'profile.byYearHint': 'Open a year to see its attendance and the year’s assessment.',
  'profile.noYears': 'Not enrolled in any academic year yet.',
  'profile.currentYear': 'current',
  'profile.noClassYet': 'no class assigned',
  'profile.hasNote': 'has an assessment',
  'profile.yearNote': 'Assessment for the year',
  'profile.yearNoteFor': 'Assessment for {year}',
  'profile.noYearNote': 'No assessment written for this year yet.',
  'profile.editNote': 'Edit the assessment',
  'profile.writeNote': 'Write an assessment',
  'profile.notePlaceholder':
    'e.g. Well behaved, attends regularly, needs to work on the catechism.',
  'profile.saveNote': 'Save the assessment',
  'profile.publishNote': 'Let the parents read this assessment',
  'profile.publishNoteHint':
    'Parents see it word for word on the lookup page. Left unticked, it stays with the academic board.',
  'profile.noteIsPublic': 'The parents can read this assessment',
  'profile.parentCode': 'Parent lookup code',
  'profile.parentCodeHint':
    'Printed on the slip sent home. NOT the QR code on the child’s card — that one is for taking attendance.',
  'profile.parentCodeNone': 'No code yet. Use “Issue a new code” to create one.',
  'profile.rotateParentCode': 'Issue a new code',
  'profile.rotateParentCodeConfirm':
    'The old code stops working immediately and any slip already sent home becomes useless. Issue a new one?',
  'profile.attendance': 'Attendance',
  'profile.loadingAttendance': 'Loading attendance…',
  'profile.attendanceFailed': 'Could not load the attendance history.',
  'profile.scoreLabel': 'Attendance score',
  'profile.scoreDetail': '{earned}/{max} raw points over {sessions} counted sessions',
  'profile.noSessions': 'This year has no sessions yet.',
  'profile.holiday': 'Holiday',
  'profile.notMarked': 'Not marked',
  'profile.session': 'Session',
  'profile.outsideTerm': 'outside term time',
  'profile.editReason': 'Reason for the edit',
  'profile.editReasonPlaceholder': 'Goes into the audit log — required',
  'profile.saveChange': 'Save the change',
  'profile.contact': 'Parent contact',
  'profile.noPhoneOnFile': 'No parent phone number on file.',
  'profile.viewLoggedOutOfScope':
    'This view was recorded as OUT OF SCOPE and reported to the office.',
  'profile.viewLogged': 'This view was written to the access log.',
  'profile.contactHidden':
    'The phone number and medical note are not shown by default. Every view is logged against the name of whoever opened it.',
  'profile.outOfScopeWarn':
    'You do not teach this student’s class. You can still look if you genuinely need to — give a reason, and the view will be flagged out of scope and reported to the office.',
  'profile.reasonPlaceholder': 'Reason (e.g. child unwell, their catechist is away)',
  'profile.revealing': 'Opening…',
  'profile.reveal': 'Show the parent’s phone number',
  'profile.readFailed': 'Could not read the details',
  'profile.editTitle': 'Edit student details',
  'profile.relationPlaceholder': 'Father / Mother / Guardian',
  'profile.keepPhone': 'Leave empty = keep the number already on file',
  'profile.keepValue': 'Leave empty = keep as is',
  'profile.noChanges': 'Nothing has changed.',
  'profile.save': 'Save',
  'profile.gapYears': '{from}-{to}: not enrolled',

  'catechists.title': 'Catechists',
  'catechists.searchPlaceholder': 'Name, phone or username…',
  'catechists.filterLevel': 'Rank',
  'catechists.filterAssignment': 'Assignment',
  'catechists.filterStatus': 'Standing',
  'catechists.level.all': 'Any rank',
  'catechists.assignment.ANY': 'Any assignment',
  'catechists.assignment.ASSIGNED': 'Has a class',
  'catechists.assignment.UNASSIGNED': 'No class yet',
  'catechists.status.all': 'Serving and retired',
  'catechists.range': '{from}–{to} of {total}',
  'catechists.noMatch': 'Nobody matches these filters',
  'catechists.empty': 'Nobody in this list yet.',
  'catechists.loadFailed': 'Could not load the catechist list.',
  'catechists.new': 'Add a catechist',
  'catechists.newTitle': 'Add a catechist',
  'catechists.create': 'Create record',
  'catechists.creating': 'Creating…',
  'catechists.noClass': 'no class',
  'catechists.noAccount': 'No login yet',
  'catechists.accountDisabled': 'Login {username} is switched off',
  'level.HUYNH_TRUONG': 'Huynh trưởng (catechist)',
  'level.DU_TRUONG': 'Dự trưởng (assistant)',

  'cat.forbidden': 'You may not view catechist records.',
  'cat.notFound': 'No catechist record found.',
  'cat.loadFailed': 'Could not load this record.',
  'cat.inactiveBanner':
    'This person is marked retired. Their class assignment and their login do NOT close with it — handle both in the sections below.',
  'cat.personal': 'Personal details',
  'cat.f.saintName': 'Saint name',
  'cat.f.fullName': 'Full name',
  'cat.f.level': 'Rank',
  'cat.f.gender': 'Gender',
  'cat.f.male': 'Male',
  'cat.f.female': 'Female',
  'cat.f.dob': 'Date of birth',
  'cat.f.joinedAt': 'Joined the team',
  'cat.f.phone': 'Phone',
  'cat.f.status': 'Standing',
  'cat.f.active': 'Serving',
  'cat.f.inactive': 'Retired',
  'cat.f.note': 'Note',
  'cat.edit': 'Edit details',
  'cat.editTitle': 'Edit catechist details',
  'cat.save': 'Save',
  'cat.noChanges': 'Nothing changed',
  'cat.statusHint':
    'Marking somebody retired only changes their standing in this list. To stop their access to a class, end the assignment; to stop them signing in, switch off the login.',
  'cat.levelChangeHint':
    'Changing the rank also rewrites this academic year\u2019s assignments. Earlier years are left as they were.',

  'cat.assignments': 'Class assignments',
  'cat.assignmentsHint':
    'This is what decides which class a catechist can open — its students, its attendance and its parent phone numbers.',
  'cat.noCurrent': 'No assignment in this academic year yet.',
  'cat.pastYears': 'Earlier years',
  'cat.homeroom': 'Homeroom',
  'cat.assistant': 'Assisting',
  'cat.studentCount': '{count} students',
  'cat.window': 'From {from} to {to}',
  'cat.ongoing': 'now',
  'cat.ended': 'ended',
  'cat.end': 'End this assignment',
  'cat.endHint':
    'An assignment is closed by DATE, never deleted: the attendance already taken under it stays intact. From that date the person can no longer open the class.',
  'cat.endOn': 'Ends on',
  'cat.endConfirm': 'Confirm',
  'cat.assign': 'Assign to a class',
  'cat.assignClass': 'Class',
  'cat.assignLater': 'No class yet (add later)',
  'cat.assignFrom': 'Starts on',
  'cat.assignPrimary': 'Homeroom catechist for this class',
  'cat.assignPrimaryHint':
    'One homeroom catechist per class — whoever holds it now becomes an assistant.',
  'cat.assignSubmit': 'Save assignment',
  'cat.pickClass': 'Pick a class',

  'cat.account': 'Login',
  'cat.accountNoneHint':
    'No login yet. Somebody can teach a class without one — they just cannot open the app themselves.',
  'cat.accountUsername': 'Username',
  'cat.accountRole': 'Role',
  'cat.accountState': 'State',
  'cat.accountActive': 'Active',
  'cat.accountOff': 'Switched off',
  'cat.accountLastLogin': 'Last signed in',
  'cat.accountNever': 'never',
  'cat.mustChange': 'On a temporary password; it must be changed at next sign-in.',
  'cat.offBanner':
    'This login cannot sign in, and phones already signed in are turned out at their next session refresh.',
  'cat.createAccount': 'Create a login',
  'cat.createAccountSubmit': 'Create login',
  'cat.usernamePlaceholder': 'e.g. ht.an',
  'cat.passwordGenerated':
    'The password is generated by the server and shown ONCE, right after you press the button.',
  'cat.roleHint':
    'A role change takes effect within 15 minutes (one access-token lifetime).',
  'cat.resetPassword': 'Reset password',
  'cat.resetTitle': 'Reset this password?',
  'cat.resetHint':
    'The old password stops working immediately. Note that phones already signed in are NOT turned out — to lock a device out, switch the login off instead.',
  'cat.resetConfirm': 'Reset',
  'cat.disable': 'Switch off',
  'cat.enable': 'Switch on',
  'cat.adminOnly': 'Only an administrator can change a login.',
  'cat.tempTitle': 'Temporary password',
  'cat.tempHint': 'For {username}. Read it to them now.',
  'cat.tempOnce':
    'Closing this panel loses it — there is no way to look it up again, only to reset it once more.',
  'cat.tempDone': 'Written down, close',

  // ── the weekly review ──────────────────────────────────────────
  'weeks.title': 'Attendance by week',
  'weeks.subtitle': 'Which weeks were marked, and which were missed.',
  'weeks.empty': 'This academic year has no sessions yet.',
  'weeks.loadFailed': 'Could not load the weeks. Check your connection.',
  'weeks.expand': 'Show classes',
  'weeks.collapse': 'Hide',
  'weeks.cancelled': 'Week off — {reason}',
  'weeks.noReason': 'no reason recorded',
  'weeks.done': 'All {total} classes submitted',
  'weeks.open': 'opened but not submitted: {count}/{total} classes',
  'weeks.missing': 'still unmarked: {count}/{total} classes',
  'weeks.missingLate': 'Past the deadline — {count}/{total} classes never marked',
  'weeks.neverOpened': 'Nobody ever opened a sheet for this class',
  'weeks.notSubmitted': 'Opened but not submitted',
  'weeks.autoLocked': 'Auto-locked unsubmitted — the figures may be the all-absent default',
  'weeks.submittedBy': 'Submitted by {name}',
  'weeks.tagMissing': 'No sheet',
  'weeks.tagAutoLocked': 'Auto-locked',

  // ── one year's weeks off (admin only) ──────────────────────────
  'yearWeeks.backToYears': '← Academic years',
  'yearWeeks.lead': 'This is the denominator of every attendance score.',
  'yearWeeks.leadBody':
    'Each week of the year is a session that counts. A week off has to be declared here, or the whole parish is marked absent for it.',
  'yearWeeks.loadFailed': 'Could not load this year\u2019s weeks.',
  'yearWeeks.rangeFixed':
    'The first week, the last week and the weekday were settled when the year was created and cannot be changed. Only the weeks off are edited here.',
  'yearWeeks.closedNotice':
    'This year is closed — its attendance register is archived and can only be read.',
  'yearWeeks.notCurrentYear':
    'This is not the year currently running. Changing the weeks off here does not affect attendance being taken now.',
  'yearWeeks.weeksTitle': '{count} weeks in this year',
  'yearWeeks.counted': 'Counted: {counted} weeks · Off: {off} weeks',
  'yearWeeks.staleNotice':
    'Something has been edited. Press “Preview the changes” to see what would happen before saving.',
  'yearWeeks.weekLabel': 'Week {index} ·',
  'yearWeeks.isHeld': 'Held',
  'yearWeeks.isOff': 'Off',
  'yearWeeks.reasonPlaceholder': 'Reason for the break (required) — e.g. Tet holiday',
  'yearWeeks.reasonRequired': 'Every week off needs a reason before this can be saved.',
  'yearWeeks.hasSheets': 'already has {count} attendance sheets',
  'yearWeeks.actionCreate': 'will be created',
  'yearWeeks.actionCancel': 'will become a week off',
  'yearWeeks.actionReopen': 'will be held again',
  'yearWeeks.actionKeep': 'unchanged',
  'yearWeeks.preview': 'Preview the changes',
  'yearWeeks.save': 'Save the weeks off',
  'yearWeeks.confirmTitle': 'Confirm the weeks off',
  'yearWeeks.confirmCancel': 'Turn {count} weeks off',
  'yearWeeks.confirmReopen': 'Bring {count} weeks back',
  'yearWeeks.confirmOff': '{count} weeks off in this year in total',
  'yearWeeks.confirmCounted': 'After saving: {count} weeks count towards attendance scores',
  'yearWeeks.confirmSheets':
    '{count} attendance sheets fall in the weeks being turned off. The data is NOT deleted, but those weeks stop counting towards any score.',
  'yearWeeks.confirmGo': 'Save the weeks off',
  'yearWeeks.saved':
    'Saved: {cancelled} turned off, {reopened} brought back. {counted} weeks now count.',
  'yearWeeks.straysTitle': 'Sessions outside the weekly pattern',
  'yearWeeks.straysBody':
    'A make-up class, a feast day moved. The weekly pattern leaves these alone, but they still count — edit them one at a time here.',
  'yearWeeks.strayCancel': 'Turn off',
  'yearWeeks.strayCancelGo': 'Confirm turning it off',
  'yearWeeks.strayReopen': 'Hold it again',

  'weekday.0': 'Sunday',
  'weekday.1': 'Monday',
  'weekday.2': 'Tuesday',
  'weekday.3': 'Wednesday',
  'weekday.4': 'Thursday',
  'weekday.5': 'Friday',
  'weekday.6': 'Saturday',

  'nav.label': 'Main navigation',
  'nav.home': 'Home',
  'nav.attendance': 'Attendance',
  'nav.students': 'Students',
  'nav.settings': 'Settings',
  'nav.manage': 'Manage',

  'manage.title': 'Manage',
  'manage.subtitle': 'The four registers the academic board sets up and keeps.',
  'manage.groupRegister': 'People',
  'manage.groupStructure': 'Structure',
  'manage.groupStructureHint':
    'The year comes first: every class belongs to one academic year, so each year needs its own classes.',
  'manage.backToList': 'Manage',
  'manage.students': 'Students',
  'manage.catechists': 'Catechists',
  'manage.classes': 'Classes',
  'manage.years': 'Years',
  'manage.loadFailed': 'Could not load the list.',
  'manage.year': 'Academic year',
  'manage.yearsTitle': 'Academic years',
  'manage.yearsSubtitle':
    'Create a year, declare its weeks off, switch over and close it.',
  'manage.yearsWeeksSubtitle': 'Weeks off — {year}',
  'manage.classesTitle': 'Classes',
  'manage.classesSubtitle': '{year} · {count} classes',
  'manage.notCurrentYear':
    'This is not the year currently running. Setting up next year in advance is normal — just make sure the right year is selected.',
  'manage.yearClosed': 'This year is closed — classes can no longer be added or edited.',
  'manage.emptyTitle': 'This year has no classes yet.',
  'manage.emptyBody':
    'A class belongs to one academic year, so every year needs its own. Add them below, then sort the children in and post the catechists.',
  'manage.studentCount': '{count} students',
  'manage.noCatechist': 'No catechist — this class cannot take attendance',
  'manage.add': 'Add a class',
  'manage.edit': 'Edit',
  'manage.division': 'Division',
  'manage.className': 'Class name',
  'manage.classNamePlaceholder': 'e.g. Thiếu Nhi 1',
  'manage.save': 'Save',
  'manage.created': '{name} added to {year}.',
  'manage.saved': '{name} saved.',
  'manage.remove': 'Delete the class',
  'manage.removeTitle': 'Delete {name}?',
  'manage.removeBody':
    'This class has never held an enrolment or an attendance sheet, so it can be deleted. One that holds data cannot — that is the parish register.',
  'manage.removeGo': 'Delete the class',
  'manage.removed': '{name} deleted.',
  'manage.noDivisions':
    'There are no divisions in the system, so no class can be created. Contact whoever administers the installation.',

  'att.tab.label': 'Which week',
  'att.tab.today': 'This week',
  'att.tab.weeks': 'By week',

  'settings.groupGeneral': 'General',
  'settings.groupSystem': 'System',
  'settings.displayHint': 'Light or dark, and the language of the app.',
  'settings.accountHint': 'The account signed in on this device.',
  'settings.backToList': 'Settings',
  'classes.cancelledWeek': 'This week is off — {reason}. No attendance, and it does not count.',

  // ── academic years (a tab of Manage, admin only) ───────────────
  'years.lead': 'Every class, sheet and score hangs off one academic year.',
  'years.leadBody':
    'Create the year with its first week, last week and weeks off (nothing moves), set up its classes, then switch over when the term starts. Close it at the end.',
  'years.current': 'Running',
  'years.closed': 'Closed',
  'years.closedBody':
    'Closed on {at}. The attendance register is archived: every sheet is locked and nobody — not even an admin — can write to it.',
  'years.counted': '{count} weeks counted',
  'years.cancelled': '{count} weeks off',
  'years.classes': '{count} classes',
  'years.noClasses': 'This year has no classes yet — set them up under the Classes tab.',
  'years.editName': 'Rename',
  'years.weeks': 'Weeks off',
  'years.makeCurrent': 'Switch to this year',
  'years.close': 'Close the year',
  'years.reopen': 'Reopen the year',
  'years.add': 'Add an academic year',
  'years.addTitle': 'New academic year',
  'years.addGo': 'Create the year & its weeks',
  'years.name': 'Name',
  'years.namePlaceholder': 'e.g. 2026-2027',
  'years.start': 'First week (the exact date of the first session)',
  'years.end': 'Last week (the exact date of the last session)',
  'years.weekdayIs': 'Every week of this year falls on {weekday}.',
  'years.badRange': 'The first week must come before the last week.',
  'years.badWeekday': 'The last week must fall on the same weekday as the first.',
  'years.tooManyWeeks':
    'That range produces {count} weeks — check the last week (at most {max}).',
  'years.datesFixed':
    'The first and last week are stated once and can NEVER be changed afterwards. The weeks off can be changed at any time.',
  'years.skipsHint':
    'Press “Held” to turn a week off. Declare what you know now; the rest can be added later under Weeks off.',
  'years.save': 'Save',
  'years.created':
    '{year} created, with {weeks} weeks. Not switched to yet — set up its classes first.',
  'years.savedEdit': 'Renamed to {year}.',
  'years.switched': '{year} is now the running year.',
  'years.closedDone': '{year} is closed. Its attendance register is archived.',
  'years.reopened': '{year} is open again.',
  'years.currentConfirmTitle': 'Switch to {year}?',
  'years.currentConfirmBody':
    'The whole app follows: the class list, the sheets, the student roster, the attendance scores — and catechists will see this year only.',
  'years.currentConfirmGo': 'Switch',
  'years.confirmEmpty':
    'This year has no classes yet. Switching now means nobody in the parish can take attendance until that is filled in.',
  'years.closeConfirmTitle': 'Close {year}?',
  'years.closeConfirmBody':
    'Every sheet still unlocked will be locked and the whole year becomes read-only: no attendance, no corrections, no changes to the weeks off, not even for an admin. All of the figures stay fully readable.',
  'years.closeConfirmCurrent':
    'This is the year currently running. Once it is closed, catechists still see it but can no longer take attendance — close it only when the school year has genuinely ended.',
  'years.closeConfirmGo': 'Close the year',
  'years.reopenConfirmTitle': 'Reopen {year}?',
  'years.reopenConfirmBody':
    'The year becomes writable again. Sheets already locked stay locked — fix individual children with the attendance correction, which records a reason. The reason for reopening goes into the audit log.',
  'years.reopenReason': 'Reason for reopening (required)',
  'years.reopenConfirmGo': 'Reopen',
  'weeks.subtitleYear': '{year} — which weeks were marked, and which were missed.',
  'weeks.yearPicker': 'Academic year',
  'weeks.yearCurrent': '{year} (running)',
  'weeks.pastYear': 'Viewing a past year. Read-only reference.',

  // ── the register: add, sort into classes, take off (admin only) ─
  'roster.title': 'Manage this record',
  'roster.addStudent': 'Add a student',
  'roster.addCatechist': 'Add a catechist',
  'roster.addGo': 'Add to the register',
  'roster.saintName': 'Saint name',
  'roster.fullName': 'Full name',
  'roster.gender': 'Gender',
  'roster.male': 'Male',
  'roster.female': 'Female',
  'roster.dateOfBirth': 'Date of birth',
  'roster.classOptional': 'Class (may be left empty)',
  'roster.classLater': 'No class yet - assign later',
  'roster.parentName': 'Parent name',
  'roster.parentPhone': 'Parent phone',
  'roster.pick': 'Select for class sorting',
  'roster.pickingDone': 'Done ({count} selected)',
  'roster.clearSelection': 'Clear selection',
  'roster.showUnassigned': 'Only those with no class',
  'roster.showAll': 'Show everyone',
  'roster.assignTitle': 'Put {count} students into a class',
  'roster.assignClass': 'Into class',
  'roster.assignPickClass': '- pick a class -',
  'roster.assignFrom': 'Effective from',
  'roster.assignFromHint':
    'Sessions before this date keep the old class. A date in the past rewrites which class they sat in on those Sundays.',
  'roster.assignGo': 'Assign',
  'roster.assigned': '{moved} moved into {className}. {unchanged} were already there.',
  'roster.isInactive': 'This record is archived - not in any class.',
  'roster.restore': 'Bring back onto the register',
  'roster.restored': '{name} is back on the register.',
  'roster.restoreHint': 'The record only. Putting them in a class is a separate step.',
  'roster.archiveStudent': 'Mark as left',
  'roster.archiveStudentHint':
    'Closes their class from a date and keeps every attendance record, score and note. Reversible.',
  'roster.archiveCatechist': 'Mark as left',
  'roster.archiveCatechistHint':
    'Closes every posting AND switches off the login. The attendance sheets already taken stay exactly as they are.',
  'roster.archived': '{name} marked as left.',
  'roster.reason': 'Reason (required)',
  'roster.reasonPlaceholder': 'e.g. the family moved parish',
  'roster.effectiveTo': 'Left on',
  'roster.effectiveToHint':
    'Usually a date in the past. Getting it right is what stops the Sundays after it counting as absences.',
  'roster.delete': 'Delete the record',
  'roster.deleteHint':
    'For a record just typed in by mistake. The server refuses it if anything at all has been recorded - attendance, scores, notes, a login.',
  'roster.deleteConfirm': 'Delete {name} permanently?',
  'roster.deleteConfirmHint': 'Cannot be undone. If they simply left, use Mark as left.',
  'roster.deleteGo': 'Delete',
  'roster.deleted': '{name} deleted.',
  'roster.transfer': 'Move to another class',
  'roster.transferHint': 'Closes the current class and opens the new one from the date you pick.',
  'students.noClass': 'No class yet',

  'status.PRESENT': 'Present',
  'status.LATE': 'Late',
  'status.ABSENT_EXCUSED': 'Excused absence',
  'status.ABSENT': 'Unexcused absence',
  'sacrament.BAPTISM': 'Baptism',
  'sacrament.FIRST_COMMUNION': 'First Communion',
  'sacrament.CONFIRMATION': 'Confirmation',
  'sacrament.MARRIAGE': 'Marriage',
  'sacrament.OTHER': 'Other',
  'enrollment.ENROLLED': 'enrolled',
  'enrollment.COMPLETED': 'completed',
  'enrollment.RETAINED': 'repeating the year',
  'enrollment.DROPPED_OUT': 'left',
  'enrollment.TRANSFERRED_OUT': 'transferred to another parish',
};

const DICTIONARIES: Record<Lang, Record<MessageKey, string>> = { vi, en };

export type Translate = (
  key: MessageKey,
  params?: Record<string, string | number>,
) => string;

interface I18nValue {
  lang: Lang;
  setLang: (lang: Lang) => void;
  t: Translate;
}

const I18nContext = createContext<I18nValue | null>(null);

/**
 * Vietnamese unless the device says otherwise, and English only for a device
 * that asks for English by name. Everything else in the world — a phone in
 * French, a browser with no language header — lands on Vietnamese, because
 * that is the language of the parish this is for, not because it is a
 * fallback we could not do better than.
 */
function detectLang(): Lang {
  try {
    const stored = localStorage.getItem(STORAGE_KEY);
    if (stored === 'vi' || stored === 'en') return stored;
  } catch {
    // Storage unavailable; fall through to the device's own preference.
  }
  const preferred = typeof navigator !== 'undefined' ? navigator.languages ?? [] : [];
  for (const tag of preferred) {
    if (tag.toLowerCase().startsWith('vi')) return 'vi';
    if (tag.toLowerCase().startsWith('en')) return 'en';
  }
  return 'vi';
}

export function I18nProvider({ children }: { children: ReactNode }) {
  const [lang, setLangState] = useState<Lang>(detectLang);

  const setLang = useCallback((next: Lang) => {
    setLangState(next);
    document.documentElement.lang = next;
    try {
      localStorage.setItem(STORAGE_KEY, next);
    } catch {
      // The choice holds for this session; only the memory of it is lost.
    }
  }, []);

  const t = useMemo<Translate>(() => {
    const dictionary = DICTIONARIES[lang];
    return (key, params) => {
      const template = dictionary[key];
      if (!params) return template;
      return template.replace(/\{(\w+)\}/g, (whole, name: string) =>
        name in params ? String(params[name]) : whole,
      );
    };
  }, [lang]);

  const value = useMemo(() => ({ lang, setLang, t }), [lang, setLang, t]);

  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export function useI18n(): I18nValue {
  const value = useContext(I18nContext);
  if (!value) throw new Error('useI18n must be used inside <I18nProvider>');
  return value;
}

/** The common case: a component that only needs to translate. */
export function useT(): Translate {
  return useI18n().t;
}

/**
 * A status's name, for a status that came from the DATABASE or the SERVER.
 *
 * `t()` is typed against the dictionary, so `t(\`status.${s}\`)` is safe
 * only while `s` is one of the four the enum defines. Given anything else —
 * a value cached before an enum changed, or one a newer server knows about —
 * it looks up a key that is not there and returns `undefined`, which React
 * renders as an empty tag: a row with a colour and no word.
 *
 * So an unrecognised status shows its RAW CODE. It is ugly, and that is the
 * point: it says "the app does not know this one" to whoever is looking at
 * it, instead of quietly showing a blank where a child's attendance goes.
 */
const STATUS_KEYS: Record<string, MessageKey> = {
  PRESENT: 'status.PRESENT',
  LATE: 'status.LATE',
  ABSENT_EXCUSED: 'status.ABSENT_EXCUSED',
  ABSENT: 'status.ABSENT',
};

export function statusLabel(t: Translate, status: string): string {
  const key = STATUS_KEYS[status];
  return key ? t(key) : status;
}

/**
 * A role's name, for a role that came from the SERVER — same reasoning as
 * statusLabel: an unknown code shows itself rather than rendering blank.
 */
const ROLE_KEYS: Record<string, MessageKey> = {
  ADMIN: 'role.ADMIN',
  MANAGER: 'role.MANAGER',
  CATECHIST: 'role.CATECHIST',
  OBSERVER: 'role.OBSERVER',
};

export function roleLabel(t: Translate, role: string): string {
  const key = ROLE_KEYS[role];
  return key ? t(key) : role;
}
