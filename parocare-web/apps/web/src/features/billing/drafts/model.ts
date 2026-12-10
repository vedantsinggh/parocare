import type { paths } from '@parocare/api';
import type { StatusTone } from '@parocare/ui';

import type { Data } from '../../records/api';

export type Draft = Data<'/api/v1/billing/drafts'>[number];
export type DraftDetail = Data<'/api/v1/billing/drafts/{id}'>;
export type Created =
  paths['/api/v1/billing/drafts']['post']['responses'][201]['content']['application/json']['data'];

export const STATUSES: Record<Draft['status'], { label: string; tone: StatusTone }> = {
  draft: { label: 'Draft', tone: 'neutral' },
  ready: { label: 'Ready to send', tone: 'success' },
  void: { label: 'Void', tone: 'error' },
};

export const draftNumber = (draft: { number: number }) => `INV-${draft.number}`;
