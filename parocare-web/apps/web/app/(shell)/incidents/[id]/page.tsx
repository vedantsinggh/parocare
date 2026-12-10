import { IncidentPage } from '@/features/incidents/records/incident-page';

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  return <IncidentPage id={(await params).id} />;
}
