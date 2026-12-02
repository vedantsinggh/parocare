import { MyVisit } from '@/features/me/my-visit';

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  return <MyVisit id={(await params).id} />;
}
