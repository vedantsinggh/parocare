import { CaregiverDetail } from '@/features/caregivers/profiles/caregiver-detail';

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  return <CaregiverDetail id={(await params).id} />;
}
