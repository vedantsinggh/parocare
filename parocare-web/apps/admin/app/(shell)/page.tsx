import { EmptyState, PageHeader } from '@parocare/ui';

export default function HomePage() {
  return (
    <>
      <PageHeader title="Parocare Admin" description="Platform console" />
      <EmptyState title="No screens yet" message="Agency management arrives in a later subphase." />
    </>
  );
}
