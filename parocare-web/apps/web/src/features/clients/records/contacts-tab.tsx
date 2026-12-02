'use client';

import { Can, Permission } from '@parocare/permissions';
import { Alert, Button, DataTable, EmptyState } from '@parocare/ui';

import { useRecord, useWrite } from '../../records/api';
import { FormDialog } from '../../records/form-dialog';
import { Loaded } from '../../records/query-state';
import { contactBody, contactFields, contactSchema, contactValues } from './forms';
import type { Contact } from './model';

export function ContactsTab({ clientId }: { clientId: string }) {
  const path = `/clients/${clientId}/contacts`;
  const contacts = useRecord<Contact[]>(path);
  const remove = useWrite();

  return (
    <>
      <Can need={Permission.clients.contacts.create}>
        <div>
          <FormDialog
            title="Add contact"
            trigger={<Button variant="outline">Add contact</Button>}
            schema={contactSchema}
            fields={contactFields}
            initial={contactValues()}
            write={(values) => ({ method: 'POST', path, body: contactBody(values) })}
            done="Contact added"
          />
        </div>
      </Can>
      {remove.error ? <Alert>{remove.error.message}</Alert> : null}
      <Loaded query={contacts}>
        {(items) =>
          items.length === 0 ? (
            <EmptyState title="No contacts recorded" />
          ) : (
            <DataTable
              caption="Contacts"
              rows={items}
              rowKey={(contact) => contact.id}
              columns={[
                {
                  header: 'Name',
                  cell: (contact) => `${contact.name}${contact.isPrimary ? ' (primary)' : ''}`,
                },
                { header: 'Relationship', cell: (contact) => contact.relationship ?? '—' },
                { header: 'Phone', cell: (contact) => contact.phone ?? '—' },
                { header: 'Email', cell: (contact) => contact.email ?? '—' },
                {
                  header: 'Authority',
                  cell: (contact) =>
                    contact.canAuthorize ? (contact.authorityNote ?? 'Can decide') : 'None',
                },
                {
                  header: 'Actions',
                  cell: (contact) => (
                    <div className="flex gap-2">
                      <Can need={Permission.clients.contacts.update}>
                        <FormDialog
                          title="Edit contact"
                          trigger={
                            <Button
                              variant="outline"
                              size="small"
                              aria-label={`Edit ${contact.name}`}
                            >
                              Edit
                            </Button>
                          }
                          schema={contactSchema}
                          fields={contactFields}
                          initial={contactValues(contact)}
                          write={(values) => ({
                            method: 'PATCH',
                            path: `${path}/${contact.id}`,
                            body: { ...contactBody(values), version: contact.version },
                          })}
                          done="Contact saved"
                        />
                      </Can>
                      <Can need={Permission.clients.contacts.delete}>
                        <Button
                          variant="ghost"
                          size="small"
                          aria-label={`Remove ${contact.name}`}
                          onClick={() => {
                            if (window.confirm(`Remove ${contact.name} from this client?`)) {
                              remove.mutate({ method: 'DELETE', path: `${path}/${contact.id}` });
                            }
                          }}
                        >
                          Remove
                        </Button>
                      </Can>
                    </div>
                  ),
                },
              ]}
            />
          )
        }
      </Loaded>
    </>
  );
}
