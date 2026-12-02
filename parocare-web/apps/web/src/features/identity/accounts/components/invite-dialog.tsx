'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { Alert, Button, Dialog, SelectField, TextField } from '@parocare/ui';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { toast } from 'sonner';
import { z } from 'zod';

import { useInvite, useRoles } from '../api/accounts';

const schema = z.object({
  name: z.string().trim().min(1, 'Enter a name').max(200),
  email: z.email('Enter a valid email'),
  role: z.enum(['owner', 'admin', 'scheduler', 'caregiver']),
});
type Values = z.infer<typeof schema>;

function InviteForm({ onDone }: { onDone: () => void }) {
  const roles = useRoles();
  const invite = useInvite();
  // One key per form, so sending again after a lost response cannot invite twice.
  const [idempotencyKey] = useState(() => crypto.randomUUID());
  const form = useForm<Values>({
    resolver: zodResolver(schema),
    defaultValues: { role: 'scheduler' },
  });
  const { errors } = form.formState;

  return (
    <form
      noValidate
      className="flex flex-col gap-3"
      onSubmit={form.handleSubmit(({ name, email, role }) =>
        invite.mutate(
          { name, email, roles: [role], extraPermissions: [], idempotencyKey },
          {
            onSuccess: () => {
              toast.success(`Invitation sent to ${email}`);
              onDone();
            },
          },
        ),
      )}
    >
      {invite.error ? <Alert>{invite.error.message}</Alert> : null}
      <TextField label="Full name" error={errors.name?.message} {...form.register('name')} />
      <TextField
        label="Email"
        type="email"
        error={errors.email?.message}
        {...form.register('email')}
      />
      {roles.data ? (
        <SelectField
          label="Role"
          options={roles.data.map((role) => ({ value: role.key, label: role.label }))}
          {...form.register('role')}
        />
      ) : null}
      <div className="flex justify-end gap-2">
        <Button variant="outline" onClick={onDone}>
          Cancel
        </Button>
        <Button type="submit" loading={invite.isPending} disabled={!roles.data}>
          Send invite
        </Button>
      </div>
    </form>
  );
}

export function InviteDialog() {
  const [open, setOpen] = useState(false);
  return (
    <Dialog
      title="Invite staff member"
      description="Sends a secure activation email"
      open={open}
      onOpenChange={setOpen}
      trigger={<Button>Invite staff</Button>}
    >
      <InviteForm onDone={() => setOpen(false)} />
    </Dialog>
  );
}
