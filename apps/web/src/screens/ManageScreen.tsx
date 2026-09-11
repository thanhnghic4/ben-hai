import { UserRole } from '@benhai/shared';
import { HubGroup, HubRow, HubScreen } from '../lib/HubList';
import { useT } from '../lib/i18n';
import {
  BadgeIcon,
  CalendarIcon,
  ClassroomIcon,
  PeopleIcon,
} from '../lib/icons';
import { useNav } from '../lib/nav';

/**
 * ════════════════════════════════════════════════════════════════
 *  QUẢN LÝ — THE FRONT DOOR, NOT A SWITCH
 * ════════════════════════════════════════════════════════════════
 *
 * Thiếu nhi, huynh trưởng, lớp học and niên khóa are the four registers an
 * academic board sets up in August. Until now they were a segmented control
 * pinned across the top of all four screens; they are now four rows on a
 * page of their own, the same grouped list Cài đặt has always been. The full
 * argument for the change — and for the shared pieces both screens are built
 * from — is in lib/HubList.tsx.
 *
 * THE TWO GROUPS ARE THE ORDER THE WORK HAPPENS IN, backwards. You cannot
 * enrol a child in a class that does not exist, and you cannot make a class
 * in a year that does not exist — so cơ cấu is the September job and danh bạ
 * is the one done every week after. Danh bạ is first because that is the
 * group people come here for; the footer under cơ cấu says which of its two
 * rows comes first, which is the one thing a new secretary has to be told
 * and the one thing a segmented switch had nowhere to say.
 *
 * WHO SEES WHICH ROW. Niên khóa is ADMIN alone — it decides the shape of
 * everything else. The other three are ADMIN and MANAGER, the two tiers who
 * run the register. As always the check that matters is the server's; hiding
 * a row only keeps it from handing out a 403.
 *
 * NO COUNTS ON THE ROWS. `value` is what earns its keep on the Cài đặt list
 * — the current theme, the current language — because those are one cheap
 * read of state already in memory. "38 thiếu nhi · 12 lớp" would be four
 * queries fired to draw a menu, on a phone, so the counts stay on the
 * screens that were going to load them anyway.
 */
export function ManageScreen() {
  const t = useT();
  const { go, role } = useNav();

  return (
    <HubScreen title={t('manage.title')} subtitle={t('manage.subtitle')}>
      <HubGroup title={t('manage.groupRegister')}>
        <HubRow
          icon={<PeopleIcon />}
          label={t('manage.students')}
          /*
            The picker, not a remembered class. Coming back to this row is
            coming back to the top of the roster; a row that reopened
            whichever class was last looked at would make "where am I" depend
            on a week ago.
          */
          onClick={() => go({ name: 'students', scope: { kind: 'picker' } })}
        />
        <HubRow
          icon={<BadgeIcon />}
          label={t('manage.catechists')}
          onClick={() => go({ name: 'catechists' })}
        />
      </HubGroup>

      <HubGroup
        title={t('manage.groupStructure')}
        footer={t('manage.groupStructureHint')}
      >
        <HubRow
          icon={<ClassroomIcon />}
          label={t('manage.classes')}
          onClick={() => go({ name: 'manageClasses' })}
        />
        {role === UserRole.ADMIN && (
          <HubRow
            icon={<CalendarIcon />}
            label={t('manage.years')}
            onClick={() => go({ name: 'manageYears' })}
          />
        )}
      </HubGroup>
    </HubScreen>
  );
}
