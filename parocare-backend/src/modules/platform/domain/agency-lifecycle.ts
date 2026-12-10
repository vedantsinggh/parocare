export type AgencyLifecycleStatus = 'active' | 'suspended';

export type AgencyLifecycleState = {
  id: string;
  name: string;
  status: AgencyLifecycleStatus;
  updatedAt: Date;
  updatedBy: string | null;
  version: number;
};

export type AgencyLifecycleView = Omit<AgencyLifecycleState, 'updatedAt'> & {
  updatedAt: string;
};

export interface AgencyLifecycleRepository {
  findForUpdate(id: string): Promise<AgencyLifecycleState | null>;
  updateStatus(input: {
    id: string;
    expectedVersion: number;
    status: AgencyLifecycleStatus;
    updatedBy: string;
    updatedAt: Date;
  }): Promise<AgencyLifecycleView | null>;
}
