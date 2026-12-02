import { StaffDetail } from '@/features/identity/accounts/components/staff-detail';

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  return <StaffDetail id={(await params).id} />;
}
