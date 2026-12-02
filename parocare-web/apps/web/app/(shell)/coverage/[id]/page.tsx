import { CoverVisit } from '@/features/coverage/queue/cover-visit';

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  return <CoverVisit id={(await params).id} />;
}
