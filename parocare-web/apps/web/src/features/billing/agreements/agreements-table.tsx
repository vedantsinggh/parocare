'use client';

import { DataTable, EmptyState } from '@parocare/ui';
import Link from 'next/link';

import { useRecord } from '../../records/api';
import { Loaded } from '../../records/query-state';
import { AddAgreement, EditAgreement, dates, terms, type Agreement } from './agreement-form';

/** All agreements, or one client's with a button to add more. */
export function AgreementsTable({ clientId }: { clientId?: string }) {
  const agreements = useRecord<Agreement[]>(
    `/billing/agreements${clientId ? `?clientId=${clientId}` : ''}`,
  );
  return (
    <>
      {clientId ? <AddAgreement clientId={clientId} /> : null}
      <Loaded query={agreements}>
        {(items) =>
          items.length === 0 ? (
            <EmptyState
              title="No billing agreements"
              message={
                clientId
                  ? 'You need one before you can bill this client.'
                  : 'Add one from a client’s Billing tab.'
              }
            />
          ) : (
            <DataTable
              caption="Billing agreements"
              rows={items}
              rowKey={(item) => item.id}
              columns={[
                ...(clientId
                  ? []
                  : [
                      {
                        header: 'Client',
                        cell: (item: Agreement) => (
                          <Link
                            href={`/clients/${item.clientId}`}
                            className="text-primary underline"
                          >
                            {item.clientName}
                          </Link>
                        ),
                      },
                    ]),
                { header: 'Dates', cell: dates },
                { header: 'Terms', cell: terms },
                { header: 'Notes', cell: (item) => item.notes ?? '—' },
                { header: 'Actions', cell: (item) => <EditAgreement agreement={item} /> },
              ]}
            />
          )
        }
      </Loaded>
    </>
  );
}
