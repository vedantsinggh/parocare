import { notFound } from 'next/navigation';

import { Preview } from '@/features/dev/preview';

/** Development only: exercises the shell and API client before the real screens exist. */
export default function PreviewPage() {
  if (process.env.NODE_ENV === 'production') {
    notFound();
  }
  return <Preview />;
}
