import 'reflect-metadata';
import { DateTime } from 'luxon';
import { nanoid } from 'nanoid';
import * as argon2 from 'argon2';
import {
  CatechistLevel,
  EnrollmentRole,
  Gender,
  UserRole,
} from '@benhai/shared';
import { AppDataSource } from '../config/data-source';
import { AcademicYear } from '../entities/academic-year.entity';
import { AttendanceSetting } from '../entities/attendance-setting.entity';
import { CatechistProfile } from '../entities/catechist-profile.entity';
import { ClassGroup } from '../entities/class-group.entity';
import { Division } from '../entities/division.entity';
import { Enrollment } from '../entities/enrollment.entity';
import { Person } from '../entities/person.entity';
import { StudentProfile } from '../entities/student-profile.entity';
import { StudySession } from '../entities/study-session.entity';
import { User } from '../entities/user.entity';
import { SessionFactoryService, APP_TZ } from '../modules/sessions/session-factory.service';

/**
 * DEVELOPMENT SEED — never run against production.
 *
 * Enough of a parish to exercise the class-scope rules end to end: two
 * classes with different catechists, so that "catechist A cannot touch class
 * B" is something you can actually try rather than only read about.
 *
 *   pnpm seed:dev
 */
const TEMP_PASSWORD = 'matkhau123';

/** The five TNTT ngành, in the order they are always listed. */
const DIVISIONS = ['Chiên Con', 'Ấu Nhi', 'Thiếu Nhi', 'Nghĩa Sĩ', 'Hiệp Sĩ'];

const CLASSES = [
  {
    name: 'Thiếu Nhi 1',
    catechist: { username: 'ht.an', saintName: 'Phêrô', fullName: 'Nguyễn Văn An' },
    students: [
      ['Maria', 'Trần Thị Bình'],
      ['Giuse', 'Lê Minh Cường'],
      ['Anna', 'Phạm Thị Dung'],
      ['Phaolô', 'Hoàng Văn Em'],
      ['Têrêsa', 'Vũ Thị Giang'],
      ['Gioan', 'Đỗ Văn Hải'],
      ['Cecilia', 'Bùi Thị Kim'],
      ['Máccô', 'Ngô Văn Long'],
    ],
  },
  {
    name: 'Thiếu Nhi 2',
    catechist: { username: 'ht.binh', saintName: 'Maria', fullName: 'Trần Thị Bích' },
    students: [
      ['Luca', 'Đặng Văn Minh'],
      ['Martha', 'Lý Thị Nga'],
      ['Anrê', 'Trịnh Văn Phúc'],
      ['Lucia', 'Cao Thị Quyên'],
      ['Tôma', 'Dương Văn Sơn'],
      ['Agnes', 'Hồ Thị Trang'],
    ],
  },
];

async function main() {
  const ds = await AppDataSource.initialize();
  const factory = new SessionFactoryService();
  const today = DateTime.now().setZone(APP_TZ);

  /**
   * IDEMPOTENT AND ADDITIVE. Never deletes.
   *
   * A development database accumulates half-finished state — a year with no
   * sessions, a class with no students — and a seed that bails out on the
   * first thing it finds leaves you stuck with it. This one fills in whatever
   * is missing and leaves whatever is there, so it is safe to re-run after
   * every schema change.
   */
  await ds.transaction(async (m) => {
    /*
      THE YEAR'S DATES ARE SUNDAYS, because they are its first and last WEEK
      — see AcademicYear.startDate. A seed that wrote "two months ago" here
      would produce a year whose range starts on a Tuesday, which the app then
      reads as a Tuesday calendar.
    */
    let year = await m.findOne(AcademicYear, { where: { isCurrent: true } });
    if (!year) {
      year = await m.save(
        m.create(AcademicYear, {
          name: `${today.year}-${today.year + 1}`,
          startDate: nextSunday(today.minus({ months: 2 })),
          endDate: previousSunday(today.plus({ months: 8 })),
          sessionWeekday: 0,
          isCurrent: true,
          closedAt: null,
        }),
      );
      console.log(`+ niên khóa ${year.name}`);
    } else {
      console.log(`= dùng lại niên khóa ${year.name}`);
    }

    /*
      A year that ended before today makes every session out of range and the
      attendance screen unusable. In the app the end date is fixed for good
      reason (it is the denominator of every score); a DEVELOPMENT database
      that has gone stale is the one place extending it beats failing with a
      message nobody would connect back to a date field.
    */
    const todayIso = today.toISODate() as string;
    if (year.endDate < todayIso) {
      const endDate = previousSunday(today.plus({ months: 8 }));
      console.log(`! niên khóa kết thúc ${year.endDate} < hôm nay — gia hạn tới ${endDate}`);
      year.endDate = endDate;
      await m.save(year);
    }

    let setting = await m.findOne(AttendanceSetting, {
      where: { academicYearId: year.id },
    });
    if (!setting) {
      setting = await m.save(
        m.create(AttendanceSetting, {
          academicYearId: year.id,
          defaultStartTime: '08:00',
          onTimeMinutes: 15,
          qrWindowMinutes: 15,
          lockWeekday: 6,
          lockTime: '23:59',
        }),
      );
      console.log('+ cấu hình điểm danh (08:00, đúng giờ 15 phút)');
    }

    // ── Sundays, from the start of the year to four weeks out ──
    const known = new Set(
      (
        await m.find(StudySession, {
          where: { academicYearId: year.id },
          select: { date: true },
        })
      ).map((s) => s.date),
    );

    /*
      EVERY Sunday of the year, not four weeks out. A year created through the
      app now gets its whole calendar in the same transaction that creates it
      (see AcademicYearsService.create), and a seeded database that only went
      a month ahead would not look like anything the app can produce.
    */
    let cursor = DateTime.fromISO(year.startDate, { zone: APP_TZ });
    while (cursor.weekday !== 7) cursor = cursor.plus({ days: 1 });

    const lastSunday = DateTime.fromISO(year.endDate, { zone: APP_TZ });
    const sessions: StudySession[] = [];
    while (cursor <= lastSunday) {
      const date = cursor.toISODate() as string;
      if (!known.has(date)) {
        sessions.push(
          m.create(StudySession, {
            academicYearId: year.id,
            date,
            sessionType: 'REGULAR',
            title: null,
            ...factory.buildSnapshot(date, setting),
          }),
        );
      }
      cursor = cursor.plus({ weeks: 1 });
    }
    if (sessions.length > 0) {
      await m.save(sessions);
      console.log(`+ ${sessions.length} buổi học (Chúa nhật)`);
    }

    /*
      ALL FIVE NGÀNH, not just the one the seeded classes use.

      A division is a row an admin picks from when creating a class, and the
      screen that does that cannot invent them — so a database seeded with a
      single division makes the class form look broken. These five are the
      standard TNTT ngành; a parish renames or adds to them from the same
      table.
    */
    const divisions = new Map<string, Division>();
    for (const [order, name] of DIVISIONS.entries()) {
      let row = await m.findOne(Division, { where: { name } });
      if (!row) {
        row = await m.save(m.create(Division, { name, displayOrder: order + 1 }));
        console.log(`+ ngành ${name}`);
      }
      divisions.set(name, row);
    }
    const division = divisions.get('Thiếu Nhi') as Division;

    const passwordHash = await argon2.hash(TEMP_PASSWORD, { type: argon2.argon2id });

    // An admin with no class at all: proves classGroupId is nullable for a
    // reason, and gives you an account that can hit the override endpoint.
    await ensureUser(m, {
      saintName: 'Giuse',
      fullName: 'Quản trị viên',
      username: 'admin',
      role: UserRole.ADMIN,
      passwordHash,
    });

    for (const [index, spec] of CLASSES.entries()) {
      let classGroup = await m.findOne(ClassGroup, {
        where: { academicYearId: year.id, name: spec.name },
      });
      if (!classGroup) {
        classGroup = await m.save(
          m.create(ClassGroup, {
            academicYearId: year.id,
            divisionId: division.id,
            name: spec.name,
            displayOrder: index + 1,
          }),
        );
        console.log(`+ lớp ${spec.name}`);
      }

      const catechist = await ensureUser(m, {
        ...spec.catechist,
        role: UserRole.CATECHIST,
        passwordHash,
      });
      await m.save(
        m.create(CatechistProfile, {
          personId: catechist.id,
          level: CatechistLevel.HUYNH_TRUONG,
          joinedAt: year.startDate,
          phone: null,
        }),
      );
      await ensureEnrollment(m, {
        personId: catechist.id,
        academicYearId: year.id,
        classGroupId: classGroup.id,
        role: EnrollmentRole.HUYNH_TRUONG,
        isPrimary: true,
        effectiveFrom: year.startDate,
      });

      for (const [saintName, fullName] of spec.students) {
        const existing = await m.findOne(Person, { where: { fullName } });
        const student =
          existing ??
          (await m.save(
            m.create(Person, {
              publicCode: nanoid(12),
              // The card code and the parent's slip code are separate
              // secrets — see Person.parentCode. Seeded together so a dev
              // can open the parent portal without running the migration's
              // backfill by hand.
              parentCode: nanoid(16),
              saintName,
              fullName,
              gender: fullName.includes('Thị') ? Gender.FEMALE : Gender.MALE,
              dateOfBirth: null,
            }),
          ));

        await m.save(
          m.create(StudentProfile, {
            personId: student.id,
            parentName: `Phụ huynh ${fullName}`,
            parentPhone: '0900000000',
          }),
        );
        await ensureEnrollment(m, {
          personId: student.id,
          academicYearId: year.id,
          classGroupId: classGroup.id,
          role: EnrollmentRole.STUDENT,
          isPrimary: false,
          effectiveFrom: year.startDate,
        });
      }
    }
  });

  console.log('\nSeed xong. Tài khoản:');
  console.log(`  admin    / ${TEMP_PASSWORD}   (ADMIN, không lớp)`);
  for (const c of CLASSES) {
    console.log(`  ${c.catechist.username.padEnd(8)} / ${TEMP_PASSWORD}   (CATECHIST, ${c.name})`);
  }
  await AppDataSource.destroy();
}

/** Enrolment is unique on (person, year, class, role) — re-running must not duplicate. */
async function ensureEnrollment(
  m: import('typeorm').EntityManager,
  input: {
    personId: string;
    academicYearId: string;
    classGroupId: string;
    role: EnrollmentRole;
    isPrimary: boolean;
    effectiveFrom: string;
  },
): Promise<void> {
  const existing = await m.findOne(Enrollment, {
    where: {
      personId: input.personId,
      academicYearId: input.academicYearId,
      classGroupId: input.classGroupId,
      role: input.role,
    },
  });
  if (existing) return;
  await m.save(m.create(Enrollment, input));
}

async function ensureUser(
  m: import('typeorm').EntityManager,
  input: {
    saintName: string;
    fullName: string;
    username: string;
    role: UserRole;
    passwordHash: string;
  },
): Promise<Person> {
  const existing = await m.findOne(User, { where: { username: input.username } });
  if (existing) {
    return m.findOneOrFail(Person, { where: { id: existing.personId } });
  }

  const person = await m.save(
    m.create(Person, {
      publicCode: nanoid(12),
      saintName: input.saintName,
      fullName: input.fullName,
      gender: Gender.MALE,
    }),
  );
  await m.save(
    m.create(User, {
      personId: person.id,
      username: input.username,
      passwordHash: input.passwordHash,
      role: input.role,
      mustChangePassword: false,
    }),
  );
  return person;
}

void main().catch((error) => {
  console.error(error);
  process.exit(1);
});

/** The first Sunday on or after `d`, as YYYY-MM-DD. Luxon: 7 = Sunday. */
function nextSunday(d: DateTime): string {
  let cursor = d;
  while (cursor.weekday !== 7) cursor = cursor.plus({ days: 1 });
  return cursor.toISODate() as string;
}

/** The last Sunday on or before `d`. */
function previousSunday(d: DateTime): string {
  let cursor = d;
  while (cursor.weekday !== 7) cursor = cursor.minus({ days: 1 });
  return cursor.toISODate() as string;
}
