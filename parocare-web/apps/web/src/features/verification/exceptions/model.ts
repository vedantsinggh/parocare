import type { Data } from '../../records/api';

export type Checked = Data<'/api/v1/verification/exceptions'>[number];
export type Detail = Data<'/api/v1/verification/visits/{id}'>;

export const ACTIONS: Record<Detail['history'][number]['action'], string> = {
  accepted: 'Accepted as clocked',
  corrected: 'Times corrected',
  notWorked: 'Not worked',
};
