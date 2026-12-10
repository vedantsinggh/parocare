import { DraftPage } from '@/features/billing/drafts/draft-page';

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  return <DraftPage id={(await params).id} />;
}
