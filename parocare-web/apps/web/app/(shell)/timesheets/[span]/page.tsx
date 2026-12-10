import { PeriodPage } from '@/features/timesheets/periods/period-page';

export default async function Page({ params }: { params: Promise<{ span: string }> }) {
  return <PeriodPage span={(await params).span} />;
}
