import { Injectable } from '@nestjs/common';
import { DateTime } from 'luxon';
import { AttendanceSetting } from '../../entities/attendance-setting.entity';
import { StudySession } from '../../entities/study-session.entity';

export const APP_TZ = 'Asia/Ho_Chi_Minh';

/**
 * ════════════════════════════════════════════════════════════════
 *  WHERE THE RULES GET FROZEN
 * ════════════════════════════════════════════════════════════════
 *
 * This is the only place in the entire system that reads AttendanceSetting.
 * Once a session has been created, every other piece of logic (attendance,
 * lateness, sheet locking, attendance scoring) reads from StudySession alone
 * and never consults the configuration again.
 *
 * Consequence: an admin lowering onTimeMinutes from 15 to 5 in March will NOT
 * turn students who were on time back in September into latecomers.
 *
 * It is also why a future extension (per-division or per-class settings) is
 * nearly free: only THIS function has to change.
 */
@Injectable()
export class SessionFactoryService {
  /**
   * @param date  the session date as YYYY-MM-DD, in Vietnam local time
   */
  buildSnapshot(
    date: string,
    setting: AttendanceSetting,
  ): Pick<StudySession, 'startAt' | 'onTimeUntil' | 'qrUntil' | 'lockAt'> {
    const [h, m] = setting.defaultStartTime.split(':').map(Number);

    // Always build in the Vietnam timezone first, then convert to UTC for
    // storage. Using new Date() directly would put a server running in
    // Singapore (UTC+8) an hour off from the time at the church.
    const startAt = DateTime.fromISO(date, { zone: APP_TZ }).set({
      hour: h,
      minute: m,
      second: 0,
      millisecond: 0,
    });

    const onTimeUntil = startAt.plus({ minutes: setting.onTimeMinutes });
    const qrUntil = startAt.plus({ minutes: setting.qrWindowMinutes });
    const lockAt = this.resolveLockAt(startAt, setting);

    return {
      startAt: startAt.toJSDate(),
      onTimeUntil: onTimeUntil.toJSDate(),
      qrUntil: qrUntil.toJSDate(),
      lockAt: lockAt.toJSDate(),
    };
  }

  /**
   * The submission deadline: 23:59 on the FOLLOWING Saturday.
   * A Sunday session is therefore due six days later.
   *
   * Luxon numbers weekdays 1 = Monday … 7 = Sunday, while the config uses the
   * JavaScript convention 0 = Sunday … 6 = Saturday, so it needs converting.
   */
  private resolveLockAt(
    startAt: DateTime,
    setting: AttendanceSetting,
  ): DateTime {
    const [lh, lm] = setting.lockTime.split(':').map(Number);
    const targetLuxonWeekday = setting.lockWeekday === 0 ? 7 : setting.lockWeekday;

    let cursor = startAt.plus({ days: 1 });
    // At most 7 iterations — a match is always found, but bound it anyway.
    for (let i = 0; i < 7; i++) {
      if (cursor.weekday === targetLuxonWeekday) break;
      cursor = cursor.plus({ days: 1 });
    }

    return cursor.set({ hour: lh, minute: lm, second: 59, millisecond: 0 });
  }
}
