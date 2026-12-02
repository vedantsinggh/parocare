'use client';

import { Permission, useCan } from '@parocare/permissions';
import { EmptyState, PageHeader } from '@parocare/ui';

import { MySchedule } from '@/features/me/my-schedule';

/** Office staff get the operations home; caregivers get their own schedule. */
export function Home() {
  const office = useCan(Permission.reporting.dashboard.read);
  const caregiver = useCan(Permission.selfService.schedule.read);
  if (caregiver && !office) {
    return <MySchedule />;
  }
  return (
    <>
      <PageHeader title="Operations home" description="What needs attention today" />
      <EmptyState title="Nothing to show yet" message="The action queue arrives with reporting." />
    </>
  );
}
