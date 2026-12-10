'use client';

import { Permission, useCan } from '@parocare/permissions';

import { MySchedule } from '@/features/me/my-schedule';
import { ReportingDashboard } from '@/features/reporting/dashboard/dashboard';

/** Office staff get the operations home; caregivers get their own schedule. */
export function Home() {
  const office = useCan(Permission.reporting.dashboard.read);
  const caregiver = useCan(Permission.selfService.schedule.read);
  if (caregiver && !office) {
    return <MySchedule />;
  }
  return (
    <ReportingDashboard />
  );
}
