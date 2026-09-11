import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, In, Repository } from 'typeorm';
import {
  AttendanceMethod,
  AttendanceStatus,
  SheetStatus,
  UserRole,
  isSheetEditable,
  resolveServerCheckInAt,
  type AttendanceRosterEntry,
  type AttendanceSheetPayload,
  type AttendanceSyncItemResult,
  type AttendanceSyncResponse,
  type AttendanceMutationDto,
  type AttendanceAuditEntry,
  type AttendanceAuditHistory,
  type MyClassSummary,
  type OpenSheetDto,
  type OverrideAttendanceDto,
  type SyncAttendanceDto,
  type EditStudentAttendanceDto,
} from '@benhai/shared';
import { AttendanceRecord } from '../../entities/attendance-record.entity';
import { AttendanceSheet } from '../../entities/attendance-sheet.entity';
import { AuditLog } from '../../entities/audit-log.entity';
import { ClassGroup } from '../../entities/class-group.entity';
import { StudySession } from '../../entities/study-session.entity';
import { AcademicYearsService } from '../academic-years/academic-years.service';
import { ClassScopeService } from '../access/class-scope.service';
import { ClassesService } from '../classes/classes.service';
import { SessionsService } from '../sessions/sessions.service';
import type { JwtPayload } from '../auth/jwt-payload';

/** A row of the roster query — persons joined to their enrollment in the class. */
interface RosterRow {
  studentId: string;
  publicCode: string;
  saintName: string;
  fullName: string;
  avatarUrl: string | null;
}

@Injectable()
export class AttendanceService {
  private readonly logger = new Logger(AttendanceService.name);

  constructor(
    @InjectRepository(AttendanceSheet)
    private readonly sheets: Repository<AttendanceSheet>,
    @InjectRepository(AttendanceRecord)
    private readonly records: Repository<AttendanceRecord>,
    @InjectRepository(ClassGroup)
    private readonly classGroups: Repository<ClassGroup>,
    private readonly classes: ClassesService,
    @InjectRepository(AuditLog)
    private readonly auditLogs: Repository<AuditLog>,
    private readonly scope: ClassScopeService,
    private readonly sessions: SessionsService,
    private readonly years: AcademicYearsService,
    private readonly dataSource: DataSource,
  ) {}

  // ───────────────────────────────────────────────────────────────
  //  THE CLASS LIST
  // ───────────────────────────────────────────────────────────────

  /**
   * The classes this user may open. Delegated to ClassesService, which the
   * roster screen calls too — the two must never be able to disagree about
   * which classes a catechist runs.
   */
  async listMyClasses(user: JwtPayload): Promise<MyClassSummary[]> {
    return this.classes.listAccessible(user);
  }

  // ───────────────────────────────────────────────────────────────
  //  OPENING A SHEET
  // ───────────────────────────────────────────────────────────────

  /**
   * Open (creating it if needed) the sheet for one class in one session, and
   * return EVERYTHING the phone needs to work offline from then on.
   *
   * This is the only networked step of a Sunday. It is meant to be done at
   * home on WiFi; after it, attendance touches IndexedDB only.
   */
  async openSheet(
    user: JwtPayload,
    dto: OpenSheetDto,
  ): Promise<AttendanceSheetPayload> {
    await this.scope.assertCanAccessClass(user, dto.classGroupId);

    const session = dto.sessionId
      ? await this.sessions.findById(dto.sessionId)
      : await this.sessions.resolveCurrentSession();

    // A cancelled session (Tet, a parish feast) has no attendance to take, and
    // it is excluded from scoring anyway. Failing here beats letting a
    // catechist fill in a sheet that will never count for anything.
    if (session.sessionType === 'CANCELLED') {
      throw new ConflictException(
        `Buổi ${session.date} đã bị hủy${session.cancelReason ? `: ${session.cancelReason}` : ''}`,
      );
    }

    /**
     * A CLOSED YEAR IS STILL READABLE — it is just not writable.
     *
     * Its sheets were all locked when it closed, so an existing one comes
     * back through the normal path as a read-only payload and nothing more
     * needs saying. What must NOT happen is the other half of this method:
     * materialising a brand-new sheet and a roster of all-absent records
     * into a register that was archived. Refusing there is refusing to add a
     * row to a closed book.
     */
    const closed = await this.years.isClosed(session.academicYearId);
    if (closed) {
      const existing = await this.sheets.findOne({
        where: { sessionId: session.id, classGroupId: dto.classGroupId },
      });
      if (!existing) {
        throw new ConflictException(
          'Niên khóa đã đóng — không mở được bảng điểm danh mới. Hồ sơ đã lưu trữ.',
        );
      }
      return this.buildPayload(user, existing, session);
    }

    const sheet = await this.findOrCreateSheet(session.id, dto.classGroupId);
    await this.ensureRosterRecords(sheet, session);
    // Opening an old session must report it as LOCKED, not as an OPEN sheet
    // that happens to reject every edit — the phone caches this payload and
    // would show an editable-looking screen for a week.
    await this.ensureLockState(sheet, session, new Date());

    return this.buildPayload(user, sheet, session);
  }

  async getSheet(user: JwtPayload, sheetId: string): Promise<AttendanceSheetPayload> {
    const { sheet, session } = await this.loadSheet(sheetId);
    await this.scope.assertCanReadClass(user, sheet.classGroupId);
    await this.ensureLockState(sheet, session, new Date());
    return this.buildPayload(user, sheet, session);
  }

  /**
   * Unique(sessionId, classGroupId) is the real guard here, not this lookup.
   * Two catechists of the same class opening the app at the same moment race
   * each other; the loser catches the constraint violation and re-reads the
   * row the winner created. Checking first and inserting after would leave a
   * window between the two.
   */
  private async findOrCreateSheet(
    sessionId: string,
    classGroupId: string,
  ): Promise<AttendanceSheet> {
    const existing = await this.sheets.findOne({
      where: { sessionId, classGroupId },
    });
    if (existing) return existing;

    try {
      return await this.sheets.save(
        this.sheets.create({ sessionId, classGroupId, status: SheetStatus.OPEN }),
      );
    } catch (error) {
      const again = await this.sheets.findOne({
        where: { sessionId, classGroupId },
      });
      if (again) return again;
      throw error;
    }
  }

  /**
   * Materialise one ABSENT record per student on the roster.
   *
   * ABSENT BY DEFAULT is the specified behaviour, and creating the rows up
   * front is what makes it true offline: the phone shows the whole class
   * already marked absent and the catechist only touches the ones who came.
   *
   * ON CONFLICT DO NOTHING, and re-run every time the sheet is opened, so a
   * child enrolled into the class on Friday appears on Sunday's sheet without
   * anyone having to re-create it.
   */
  private async ensureRosterRecords(
    sheet: AttendanceSheet,
    session: StudySession,
  ): Promise<void> {
    const roster = await this.loadRoster(sheet.classGroupId, session);
    if (roster.length === 0) return;

    await this.dataSource
      .createQueryBuilder()
      .insert()
      .into(AttendanceRecord)
      .values(
        roster.map((r) => ({
          sheetId: sheet.id,
          studentId: r.studentId,
          status: AttendanceStatus.ABSENT,
        })),
      )
      .orIgnore()
      .execute();
  }

  /**
   * The roster AS OF THE SESSION DATE — not as of today.
   *
   * A child who left in November must not appear on a December sheet, but
   * must still appear when a manager fixes October's. Using CURRENT_DATE here
   * would quietly drop them from the old sheet and change history.
   */
  private async loadRoster(
    classGroupId: string,
    session: StudySession,
  ): Promise<RosterRow[]> {
    return this.dataSource
      .createQueryBuilder()
      .select([
        'p.id AS "studentId"',
        'p.public_code AS "publicCode"',
        'p.saint_name AS "saintName"',
        'p.full_name AS "fullName"',
        'p.avatar_url AS "avatarUrl"',
      ])
      .from('enrollments', 'e')
      .innerJoin('persons', 'p', 'p.id = e.person_id')
      .where('e.class_group_id = :classGroupId', { classGroupId })
      .andWhere('e.academic_year_id = :yearId', { yearId: session.academicYearId })
      .andWhere("e.role = 'STUDENT'")
      .andWhere("e.status = 'ENROLLED'")
      .andWhere('e.effective_from <= :date', { date: session.date })
      .andWhere('(e.effective_to IS NULL OR e.effective_to >= :date)', {
        date: session.date,
      })
      // Vietnamese names are sorted by the GIVEN name, which is the last word
      // — "Nguyễn Văn An" files under "An". Sorting on the whole string would
      // group the class by surname, which is useless when half of them are
      // Nguyễn.
      .orderBy(`substring(p.full_name from '[^ ]+$')`, 'ASC')
      .addOrderBy('p.full_name', 'ASC')
      .getRawMany<RosterRow>();
  }

  // ───────────────────────────────────────────────────────────────
  //  SYNCING THE OFFLINE QUEUE
  // ───────────────────────────────────────────────────────────────

  /**
   * Push a whole phone's queue in ONE request.
   *
   * Two access checks, and both are needed:
   *   1. may this user touch this SHEET  (assertCanAccessClass)
   *   2. is every student named in the batch ON THIS SHEET'S ROSTER
   *
   * Check 1 alone is not enough. The sheet id and the student ids arrive in
   * the same body and only the sheet id has been verified; without check 2 a
   * stale offline queue from a class the catechist was moved off would write
   * records for children they no longer teach, onto a sheet they do own.
   */
  async sync(
    user: JwtPayload,
    dto: SyncAttendanceDto,
  ): Promise<AttendanceSyncResponse> {
    const { sheet, session } = await this.loadSheet(dto.sheetId);
    await this.scope.assertCanAccessClass(user, sheet.classGroupId);
    // Before anything else: an archived year takes no writes at all. Said
    // here rather than left to the LOCKED status below, so the phone is told
    // WHY its queue will never drain.
    await this.years.assertOpen(session.academicYearId);

    const now = new Date();
    await this.ensureLockState(sheet, session, now);

    // Note: NOT relaxed for admins. A manager who needs to change a submitted
    // or locked sheet uses the override endpoint, which records a reason.
    if (!isSheetEditable(sheet.status, session.lockAt, now)) {
      throw new ConflictException({
        message:
          sheet.status === SheetStatus.SUBMITTED
            ? 'Bảng điểm danh đã được chốt. Liên hệ Ban học vụ để sửa.'
            : 'Bảng điểm danh đã khóa. Chỉ Admin/Quản lý mới sửa được.',
        sheetStatus: sheet.status,
      });
    }

    const roster = await this.scope.resolveClassRosterIds(
      sheet.classGroupId,
      session.academicYearId,
      session.date,
    );
    this.scope.assertStudentsInRoster(
      roster,
      dto.mutations.map((m) => m.studentId),
    );

    const results = await this.applyMutations(user, sheet, session, dto.mutations, now);

    return {
      sheetId: sheet.id,
      sheetStatus: sheet.status,
      serverTime: now.toISOString(),
      results,
    };
  }

  /**
   * Applies a batch, oldest edit first.
   *
   * Sorting by clientUpdatedAt is what makes "the newer edit wins" hold when
   * the same child appears twice in one queue — the catechist tapped absent,
   * then present. Applying them in array order would leave whichever happened
   * to be queued last, which is usually but not always the same thing.
   */
  private async applyMutations(
    user: JwtPayload,
    sheet: AttendanceSheet,
    session: StudySession,
    mutations: AttendanceMutationDto[],
    now: Date,
  ): Promise<AttendanceSyncItemResult[]> {
    const ordered = [...mutations].sort((a, b) =>
      a.clientUpdatedAt.localeCompare(b.clientUpdatedAt),
    );

    const existing = await this.records.find({
      where: {
        sheetId: sheet.id,
        studentId: In([...new Set(ordered.map((m) => m.studentId))]),
      },
    });
    const byStudent = new Map(existing.map((r) => [r.studentId, r]));

    const results: AttendanceSyncItemResult[] = [];
    const toSave: AttendanceRecord[] = [];

    for (const mutation of ordered) {
      const record = byStudent.get(mutation.studentId);
      if (!record) {
        // The roster check passed, so the child does belong here; the record
        // row is simply missing. Create it rather than dropping the edit.
        const created = this.records.create({
          sheetId: sheet.id,
          studentId: mutation.studentId,
          status: AttendanceStatus.ABSENT,
        });
        byStudent.set(mutation.studentId, created);
      }

      const target = byStudent.get(mutation.studentId) as AttendanceRecord;
      const outcome = this.mergeInto(target, mutation, session, user, now);
      results.push(outcome);
      if (outcome.outcome !== 'SKIPPED_STALE') toSave.push(target);
    }

    if (toSave.length > 0) await this.records.save(toSave);
    return results;
  }

  /** Merges ONE mutation into ONE record. Pure decision-making plus assignment. */
  private mergeInto(
    record: AttendanceRecord,
    mutation: AttendanceMutationDto,
    session: StudySession,
    user: JwtPayload,
    now: Date,
  ): AttendanceSyncItemResult {
    const incomingAt = new Date(mutation.clientUpdatedAt);

    // LAST WRITE WINS, per student. Two catechists splitting a class between
    // two phones is the normal case, not an error — the loser is told which
    // status actually stands so their screen can correct itself.
    if (record.clientUpdatedAt && record.clientUpdatedAt >= incomingAt) {
      return {
        studentId: record.studentId,
        status: record.status,
        outcome: 'SKIPPED_STALE',
        message: 'Có bản ghi mới hơn từ máy khác',
      };
    }

    if (mutation.method && mutation.method !== AttendanceMethod.MANUAL) {
      // Phase 1 is manual only. The server does not verify QR check-ins yet,
      // so accepting method=QR would file unverified data as if it had been.
      throw new BadRequestException(
        'Giai đoạn 1 chỉ hỗ trợ điểm danh thủ công (MANUAL)',
      );
    }

    const deviceCheckInAt = mutation.deviceCheckInAt
      ? new Date(mutation.deviceCheckInAt)
      : null;

    /**
     * Recorded, not judged. With no offset there is nothing to correct the
     * device clock by, so there is no trustworthy moment to store — better
     * null than a time that is silently four minutes out.
     *
     * THE STATUS IS NOT DERIVED FROM THIS. The catechist decides; see
     * attendance.ts in @benhai/shared.
     */
    const serverCheckInAt =
      deviceCheckInAt && mutation.clockOffsetMs != null
        ? resolveServerCheckInAt(deviceCheckInAt, mutation.clockOffsetMs)
        : null;

    record.status = mutation.status;
    record.method = AttendanceMethod.MANUAL;
    record.deviceCheckInAt = deviceCheckInAt;
    record.clockOffsetMs = mutation.clockOffsetMs ?? null;
    record.serverCheckInAt = serverCheckInAt;
    record.note = mutation.note ?? null;
    record.clientUpdatedAt = incomingAt;
    record.decidedById = user.sub;
    record.decidedAt = now;

    return {
      studentId: record.studentId,
      status: record.status,
      outcome: 'APPLIED',
    };
  }

  // ───────────────────────────────────────────────────────────────
  //  SUBMIT
  // ───────────────────────────────────────────────────────────────

  /**
   * The catechist declares the sheet finished. After this THEY can no longer
   * edit it — that is the point of the state, not a side effect.
   */
  async submit(user: JwtPayload, sheetId: string): Promise<AttendanceSheetPayload> {
    const { sheet, session } = await this.loadSheet(sheetId);
    await this.scope.assertCanAccessClass(user, sheet.classGroupId);
    await this.years.assertOpen(session.academicYearId);

    const now = new Date();
    await this.ensureLockState(sheet, session, now);

    if (sheet.status === SheetStatus.SUBMITTED) {
      throw new ConflictException('Bảng điểm danh đã được chốt trước đó');
    }
    if (!isSheetEditable(sheet.status, session.lockAt, now)) {
      throw new ConflictException(
        'Bảng điểm danh đã khóa, không chốt được. Liên hệ Admin/Quản lý.',
      );
    }

    sheet.status = SheetStatus.SUBMITTED;
    sheet.submittedById = user.sub;
    sheet.submittedAt = now;
    await this.sheets.save(sheet);

    return this.buildPayload(user, sheet, session);
  }

  // ───────────────────────────────────────────────────────────────
  //  OVERRIDE — EDITING A SUBMITTED OR LOCKED SHEET
  // ───────────────────────────────────────────────────────────────

  /**
   * ADMIN/MANAGER edit of a sheet that is no longer open. A reason is
   * mandatory (enforced by the schema) and the before/after goes to AuditLog.
   *
   * NON-NEGOTIABLE, per the schema comment on AuditLog: without a trail there
   * will come a day when "who changed my child's attendance?" has no answer.
   * One student per call — this is a deliberate, considered correction, not a
   * bulk operation, and pricing it at one request each keeps it that way.
   */
  async override(
    user: JwtPayload,
    sheetId: string,
    dto: OverrideAttendanceDto,
    ipAddress: string | null,
  ): Promise<AttendanceSyncItemResult> {
    this.assertMayOverride(user);

    const { sheet, session } = await this.loadSheet(sheetId);
    /*
      THE OVERRIDE IS THE ONE THAT MATTERS HERE. Everything else stops at a
      locked sheet on its own; this is the door that was built to reach past
      a locked sheet, so without this line "đã lưu trữ" would mean nothing to
      the exact role most able to change an archived register.
    */
    await this.years.assertOpen(session.academicYearId);
    await this.ensureLockState(sheet, session, new Date());

    const roster = await this.scope.resolveClassRosterIds(
      sheet.classGroupId,
      session.academicYearId,
      session.date,
    );
    this.scope.assertStudentsInRoster(roster, [dto.studentId]);

    return this.applyOverride(user, sheet, session, dto.studentId, dto, ipAddress);
  }

  /**
   * THE SAME EDIT, REACHED FROM THE CHILD'S SIDE.
   *
   * The profile screen knows a person and a Sunday; it does not know a sheet,
   * and it must not have to. Everything between the two is resolved here:
   *
   *  - WHICH CLASS the child sat in ON THAT DATE — not the class they are in
   *    now. A child moved from 4A to 4B in January must have October's
   *    correction land on 4A's sheet, where the rest of that week lives.
   *  - THE SHEET MAY NOT EXIST. A class whose catechist never opened the app
   *    that week has no sheet and no records, and the child reads as absent
   *    by default. Refusing to edit that would leave the one case most in
   *    need of correction as the only one that cannot be corrected, so the
   *    sheet and its all-absent roster are materialised first — exactly as
   *    opening it on Sunday would have done.
   *
   * The reason is mandatory and the AuditLog entry is written whatever state
   * the sheet is in, including OPEN. Reaching into a class from outside its
   * own screen is an administrative act every time; a trail that only covers
   * locked sheets has its hole precisely where someone would use it.
   */
  async overrideForStudentSession(
    user: JwtPayload,
    sessionId: string,
    studentId: string,
    dto: EditStudentAttendanceDto,
    ipAddress: string | null,
  ): Promise<AttendanceSyncItemResult> {
    this.assertMayOverride(user);

    const session = await this.sessions.findById(sessionId);
    // Same rule as `override`, reached from the child's side instead of the
    // sheet's. This path can CREATE a sheet, so an archived year would
    // otherwise gain new rows through it.
    await this.years.assertOpen(session.academicYearId);
    if (session.sessionType === 'CANCELLED') {
      throw new ConflictException(
        `Buổi ${session.date} đã bị hủy — không tính điểm danh`,
      );
    }

    const classGroupId = await this.scope.resolveStudentClassOnDate(
      studentId,
      session.academicYearId,
      session.date,
    );
    if (!classGroupId) {
      throw new BadRequestException(
        `Học viên không thuộc lớp nào vào ngày ${session.date}`,
      );
    }

    const sheet = await this.findOrCreateSheet(session.id, classGroupId);
    await this.ensureRosterRecords(sheet, session);
    await this.ensureLockState(sheet, session, new Date());

    return this.applyOverride(
      user,
      sheet,
      session,
      studentId,
      {
        // No device time and no offset: this edit was typed at a desk days
        // later, so there is no check-in to judge and the human decision
        // stands unmodified. Inventing a timestamp here would let the
        // late/on-time rule silently rewrite a correction someone made on
        // purpose (see reconcileAttendanceStatus).
        status: dto.status,
        reason: dto.reason,
      },
      ipAddress,
    );
  }

  /** ADMIN/MANAGER. Checked here as well as by @Roles — see the controller. */
  private assertMayOverride(user: JwtPayload): void {
    if (user.role !== UserRole.ADMIN && user.role !== UserRole.MANAGER) {
      throw new ForbiddenException(
        'Chỉ Admin/Quản lý mới sửa được bảng đã chốt hoặc đã khóa',
      );
    }
  }

  /**
   * Write the record and the AuditLog entry. The two belong in one place:
   * the day a second caller writes the record and forgets the log is the day
   * "ai sửa điểm danh của con tôi?" stops having an answer.
   */
  private async applyOverride(
    user: JwtPayload,
    sheet: AttendanceSheet,
    session: StudySession,
    studentId: string,
    edit: {
      status: AttendanceStatus;
      note?: string | null;
      /**
       * OPTIONAL — the AuditLog row is not. See overrideAttendanceSchema:
       * what answers "ai sửa điểm danh của con tôi?" is who, when and
       * from-what-to-what, all of which are written whether or not anybody
       * typed a sentence. A required box produced the word "sửa", not a
       * reason.
       */
      reason?: string | null;
      deviceCheckInAt?: string | null;
      clockOffsetMs?: number | null;
    },
    ipAddress: string | null,
  ): Promise<AttendanceSyncItemResult> {
    const now = new Date();

    let record = await this.records.findOne({
      where: { sheetId: sheet.id, studentId },
    });
    if (!record) {
      record = this.records.create({
        sheetId: sheet.id,
        studentId,
        status: AttendanceStatus.ABSENT,
      });
    }

    const before = snapshotRecord(record);

    // An override is an explicit human decision made after the fact, so it is
    // never rejected as stale — it must beat whatever is stored.
    record.clientUpdatedAt = null;
    const outcome = this.mergeInto(
      record,
      {
        studentId,
        status: edit.status,
        method: AttendanceMethod.MANUAL,
        deviceCheckInAt: edit.deviceCheckInAt ?? null,
        clockOffsetMs: edit.clockOffsetMs ?? null,
        note: edit.note ?? null,
        clientUpdatedAt: now.toISOString(),
      },
      session,
      user,
      now,
    );
    await this.records.save(record);

    await this.auditLogs.save(
      this.auditLogs.create({
        actorId: user.sub,
        action: 'attendance.override',
        entity: 'attendance_records',
        entityId: record.id,
        before,
        after: snapshotRecord(record),
        reason: edit.reason?.trim() || null,
        ipAddress,
      }),
    );

    this.logger.warn(
      `Override sheet=${sheet.id} student=${studentId} by=${user.sub} reason="${edit.reason ?? ''}"`,
    );

    return outcome;
  }

  // ───────────────────────────────────────────────────────────────
  //  READING THE TRAIL BACK
  // ───────────────────────────────────────────────────────────────

  /**
   * ════════════════════════════════════════════════════════════════
   *  EVERY EDIT EVER MADE TO ONE CHILD'S ATTENDANCE
   * ════════════════════════════════════════════════════════════════
   *
   * The AuditLog has been written since the first override and read by
   * nobody: answering "ai sửa điểm danh của con tôi?" meant someone with a
   * psql prompt. A trail that only exists in the database is a trail the
   * parish cannot use, which is most of the way to not having one.
   *
   * WIDER THAN THE PERMISSION TO WRITE, on purpose. Only ADMIN and MANAGER
   * may override a closed sheet — but the person who will be asked about it
   * in the churchyard on Sunday is the CATECHIST, and telling them "the
   * office changed it, ask them" is how a register stops being believed.
   * Scoped exactly like every other read of a child (assertCanReadStudent):
   * their own class this year for a catechist, everyone for the office and
   * the priest.
   *
   * RESOLVED THROUGH attendance_records, not through the child: the log
   * stores the RECORD id, and a record belongs to a sheet, which belongs to
   * a session and a class. That is also what gives each entry the Sunday it
   * changed and the class the child sat in that day, rather than the class
   * they are in now.
   */
  async auditHistoryForStudent(
    user: JwtPayload,
    studentId: string,
  ): Promise<AttendanceAuditHistory> {
    await this.scope.assertCanReadStudent(user, studentId);

    const rows = await this.dataSource
      .createQueryBuilder()
      .select([
        'l.id AS "id"',
        'l.created_at AS "at"',
        'l.reason AS "reason"',
        `l.before ->> 'status' AS "from"`,
        `l.after ->> 'status' AS "to"`,
        'ss.id AS "sessionId"',
        // to_char, not the bare column: node-postgres hands a `date` back as a
        // JS Date at local midnight, which serialises to the PREVIOUS day in
        // UTC — the history would show every edit against the Saturday.
        `to_char(ss.date, 'YYYY-MM-DD') AS "date"`,
        'cg.name AS "className"',
        'ap.full_name AS "actorFullName"',
        'ap.saint_name AS "actorSaintName"',
        'u.username AS "actorUsername"',
        'u.role AS "actorRole"',
      ])
      .from('audit_logs', 'l')
      // ::text because entityId is a varchar column shared by every entity
      // in the system — it holds ids that are not uuids elsewhere.
      .innerJoin('attendance_records', 'r', 'r.id::text = l.entity_id')
      .innerJoin('attendance_sheets', 'sh', 'sh.id = r.sheet_id')
      .innerJoin('study_sessions', 'ss', 'ss.id = sh.session_id')
      .innerJoin('class_groups', 'cg', 'cg.id = sh.class_group_id')
      // LEFT, all the way down the actor: an account may be deleted, and an
      // edit whose author is gone is still an edit that happened. Dropping
      // the row would take the change out of the history along with the name.
      .leftJoin('users', 'u', 'u.id = l.actor_id')
      .leftJoin('persons', 'ap', 'ap.id = u.person_id')
      .where('l.entity = :entity', { entity: 'attendance_records' })
      .andWhere('r.student_id = :studentId', { studentId })
      .orderBy('l.created_at', 'DESC')
      // Newest first and capped: a child accumulates a handful of these in a
      // year, and an unbounded list is a query somebody's phone pays for.
      .limit(200)
      .getRawMany<{
        id: string;
        at: Date;
        reason: string | null;
        from: string | null;
        to: string | null;
        sessionId: string;
        date: string;
        className: string;
        actorFullName: string | null;
        actorSaintName: string | null;
        actorUsername: string | null;
        actorRole: string | null;
      }>();

    const entries: AttendanceAuditEntry[] = rows.map((row) => ({
      id: row.id,
      at: row.at.toISOString(),
      sessionId: row.sessionId,
      date: row.date,
      className: row.className,
      from: (row.from as AttendanceStatus | null) ?? null,
      to: (row.to as AttendanceStatus | null) ?? null,
      reason: row.reason,
      /**
       * The name people know them by, falling back to the login. A user row
       * with no person attached is a service or a pre-enrolment account, and
       * "admin" is a better answer there than an empty cell.
       */
      actorName:
        row.actorFullName
          ? `${row.actorSaintName ? `${row.actorSaintName} ` : ''}${row.actorFullName}`
          : row.actorUsername,
      actorRole: row.actorRole,
    }));

    return { personId: studentId, entries };
  }

  // ───────────────────────────────────────────────────────────────
  //  SHARED INTERNALS
  // ───────────────────────────────────────────────────────────────

  private async loadSheet(
    sheetId: string,
  ): Promise<{ sheet: AttendanceSheet; session: StudySession }> {
    // relations named explicitly — never lazy loading. A forgotten relation
    // here reads as `undefined` with no TypeScript warning (decision #8), and
    // session.onTimeUntil being undefined would silently mark nobody late.
    const sheet = await this.sheets.findOne({
      where: { id: sheetId },
      relations: { session: true },
    });
    if (!sheet) throw new NotFoundException('Không tìm thấy bảng điểm danh');
    if (!sheet.session) {
      throw new NotFoundException('Bảng điểm danh không gắn với buổi học nào');
    }
    return { sheet, session: sheet.session };
  }

  /**
   * LAZY AUTO-LOCK.
   *
   * The reminder-and-lock cron described in the README does not exist yet.
   * Rather than let a sheet stay editable for weeks because no job ran, the
   * lock is applied the moment anyone touches a sheet whose lockAt has
   * passed. Correctness therefore does not depend on a scheduler being alive
   * — the cron, when it arrives, only needs to nag people BEFORE the deadline.
   *
   * autoLocked stays false for a sheet that was submitted first: the flag
   * means "locked with untrustworthy all-absent defaults", and that has to
   * stay distinguishable in the report to the academic board.
   */
  private async ensureLockState(
    sheet: AttendanceSheet,
    session: StudySession,
    now: Date,
  ): Promise<void> {
    if (sheet.status === SheetStatus.LOCKED) return;
    if (now.getTime() <= session.lockAt.getTime()) return;

    sheet.autoLocked = sheet.status !== SheetStatus.SUBMITTED;
    sheet.status = SheetStatus.LOCKED;
    sheet.lockedAt = now;
    await this.sheets.save(sheet);

    if (sheet.autoLocked) {
      this.logger.warn(
        `Sheet ${sheet.id} (lớp ${sheet.classGroupId}, buổi ${session.date}) tự khóa khi CHƯA chốt — dữ liệu có thể là mặc định vắng mặt`,
      );
    }
  }

  private async buildPayload(
    user: JwtPayload,
    sheet: AttendanceSheet,
    session: StudySession,
  ): Promise<AttendanceSheetPayload> {
    const [roster, records, classGroup] = await Promise.all([
      this.loadRoster(sheet.classGroupId, session),
      this.records.find({ where: { sheetId: sheet.id } }),
      this.classGroups.findOne({ where: { id: sheet.classGroupId } }),
    ]);

    const byStudent = new Map(records.map((r) => [r.studentId, r]));
    const now = new Date();

    const entries: AttendanceRosterEntry[] = roster.map((r) => {
      const record = byStudent.get(r.studentId);
      return {
        studentId: r.studentId,
        publicCode: r.publicCode,
        saintName: r.saintName,
        fullName: r.fullName,
        avatarUrl: r.avatarUrl,
        // No row yet means nobody has touched this child — which IS absent,
        // by specification. The default lives in one place, not two.
        status: record?.status ?? AttendanceStatus.ABSENT,
        note: record?.note ?? null,
        clientUpdatedAt: record?.clientUpdatedAt?.toISOString() ?? null,
      };
    });

    return {
      sheetId: sheet.id,
      sessionId: session.id,
      classGroupId: sheet.classGroupId,
      className: classGroup?.name ?? '',
      date: session.date,
      sessionType: session.sessionType,
      title: session.title,
      startAt: session.startAt.toISOString(),
      onTimeUntil: session.onTimeUntil.toISOString(),
      qrUntil: session.qrUntil.toISOString(),
      lockAt: session.lockAt.toISOString(),
      status: sheet.status,
      autoLocked: sheet.autoLocked,
      canEdit:
        user.role !== UserRole.OBSERVER &&
        isSheetEditable(sheet.status, session.lockAt, now),
      canOverride:
        user.role === UserRole.ADMIN || user.role === UserRole.MANAGER,
      serverTime: now.toISOString(),
      roster: entries,
    };
  }
}

/** What goes into AuditLog.before / .after — the fields a dispute is ever about. */
function snapshotRecord(record: AttendanceRecord): Record<string, unknown> {
  return {
    status: record.status,
    note: record.note,
    serverCheckInAt: record.serverCheckInAt?.toISOString() ?? null,
    decidedById: record.decidedById,
  };
}
