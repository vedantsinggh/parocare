'use client';

import { Can, Permission, useCan } from '@parocare/permissions';
import {
  Button,
  Details,
  NoAccessState,
  PageHeader,
  StatusBadge,
  Tabs,
  type Tab,
} from '@parocare/ui';
import Link from 'next/link';

import { useRecord } from '../../records/api';
import { FormDialog } from '../../records/form-dialog';
import { Loaded } from '../../records/query-state';
import { AccountPanel } from './account-panel';
import { AvailabilityTab } from './availability-tab';
import { CredentialsTab } from './credentials-tab';
import { EngagementsTab } from './engagements-tab';
import { profileBody, profileFields, profileSchema, profileValues } from './forms';
import { hours, STATUSES, type Caregiver } from './model';
import { TimeOffTab } from './time-off';

function ProfileTab({ caregiver }: { caregiver: Caregiver }) {
  const canLink = useCan(Permission.identity.accounts.update);
  return (
    <>
      <Details
        items={[
          ['Full name', caregiver.name],
          ['Email', caregiver.email],
          ['Phone', caregiver.phone],
          ['Skills', caregiver.skills.join(', ')],
          ['Preferred weekly hours', hours(caregiver.preferredWeeklyMinutes)],
        ]}
      />
      {canLink ? <AccountPanel caregiver={caregiver} /> : null}
    </>
  );
}

function Detail({ id }: { id: string }) {
  const caregiver = useRecord<Caregiver>(`/caregivers/${id}`);
  const canEngagements = useCan(Permission.caregivers.engagements.read);
  const canCredentials = useCan(Permission.caregivers.credentials.read);
  const canAvailability = useCan(Permission.caregivers.availability.read);
  const canTimeOff = useCan(Permission.caregivers.timeOff.read);

  return (
    <Loaded query={caregiver}>
      {(record) => {
        const tabs: Array<Tab | false> = [
          { value: 'profile', label: 'Profile', content: <ProfileTab caregiver={record} /> },
          canEngagements && {
            value: 'engagement',
            label: 'Engagement',
            content: <EngagementsTab caregiverId={id} />,
          },
          canCredentials && {
            value: 'credentials',
            label: 'Credentials',
            content: <CredentialsTab caregiverId={id} />,
          },
          canAvailability && {
            value: 'availability',
            label: 'Availability',
            content: <AvailabilityTab caregiverId={id} />,
          },
          canTimeOff && {
            value: 'timeOff',
            label: 'Time off',
            content: <TimeOffTab caregiverId={id} />,
          },
        ];
        return (
          <>
            <PageHeader
              title={record.name}
              action={
                <Can need={Permission.caregivers.profiles.update}>
                  <FormDialog
                    title="Edit profile"
                    trigger={<Button>Edit profile</Button>}
                    schema={profileSchema}
                    fields={profileFields}
                    initial={profileValues(record)}
                    write={(values) => ({
                      method: 'PATCH',
                      path: `/caregivers/${id}`,
                      body: { ...profileBody(values), version: record.version },
                    })}
                    done="Profile saved"
                  />
                </Can>
              }
            />
            <div>
              <StatusBadge tone={STATUSES[record.status].tone}>
                {STATUSES[record.status].label}
              </StatusBadge>
            </div>
            <Tabs label="Caregiver record" tabs={tabs.filter((tab) => tab !== false)} />
          </>
        );
      }}
    </Loaded>
  );
}

export function CaregiverDetail({ id }: { id: string }) {
  const canRead = useCan(Permission.caregivers.profiles.read);
  return (
    <>
      <Link href="/caregivers" className="text-primary underline">
        Back to caregivers
      </Link>
      {canRead ? <Detail id={id} /> : <NoAccessState />}
    </>
  );
}
