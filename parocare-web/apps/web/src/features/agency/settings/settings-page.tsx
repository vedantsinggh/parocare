'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { Permission, useCan } from '@parocare/permissions';
import {
  Alert,
  Button,
  ErrorState,
  LoadingState,
  NoAccessState,
  PageHeader,
  SelectField,
  TextField,
} from '@parocare/ui';
import { useForm } from 'react-hook-form';

import { useSaveSettings, useSettings, type Settings } from './api';
import { fromForm, settingsSchema, toForm, type SettingsForm, PERIODS } from './form-values';

function timezoneOptions(current: string) {
  const zones = Intl.supportedValuesOf('timeZone');
  return (zones.includes(current) ? zones : [current, ...zones]).map((zone) => ({
    value: zone,
    label: zone,
  }));
}

function Form({ settings }: { settings: Settings }) {
  const canUpdate = useCan(Permission.agency.settings.update);
  const save = useSaveSettings();
  const form = useForm<SettingsForm>({
    resolver: zodResolver(settingsSchema),
    defaultValues: toForm(settings),
  });
  const { errors } = form.formState;

  return (
    <form
      noValidate
      className="max-w-xl"
      onSubmit={form.handleSubmit((values) =>
        save.mutate({ ...fromForm(values), version: settings.version }),
      )}
    >
      <fieldset disabled={!canUpdate} className="flex flex-col gap-4 rounded-lg border bg-card p-4">
        {save.error ? <Alert>{save.error.message}</Alert> : null}
        <TextField
          label="Agency display name"
          error={errors.name?.message}
          {...form.register('name')}
        />
        <SelectField
          label="Timezone"
          options={timezoneOptions(settings.timezone)}
          {...form.register('timezone')}
        />
        <TextField
          label="Operations email"
          type="email"
          hint="Replies to Parocare email go here"
          error={errors.opsEmail?.message}
          {...form.register('opsEmail')}
        />
        <TextField
          label="Default offer deadline (hours)"
          inputMode="decimal"
          hint="Leave blank until your agency has decided"
          error={errors.offerDeadlineHours?.message}
          {...form.register('offerDeadlineHours')}
        />
        <TextField
          label="Visit tolerance (minutes)"
          inputMode="numeric"
          hint="How far a visit may run off schedule before it needs review"
          error={errors.tolerance?.message}
          {...form.register('tolerance')}
        />
        <SelectField label="Pay period" options={PERIODS} {...form.register('timesheetPeriod')} />
        <TextField
          label="Pay periods count from"
          type="date"
          hint="A Monday. Used for weekly and two-weekly periods"
          error={errors.timesheetAnchor?.message}
          {...form.register('timesheetAnchor')}
        />
        {canUpdate ? (
          <div>
            <Button type="submit" loading={save.isPending}>
              Save changes
            </Button>
          </div>
        ) : null}
      </fieldset>
    </form>
  );
}

function Loaded() {
  const settings = useSettings();
  if (settings.isError) {
    return <ErrorState message={settings.error.message} onRetry={() => void settings.refetch()} />;
  }
  if (!settings.data) {
    return <LoadingState label="Loading settings" />;
  }
  // Remounting on a new version resets the fields to what was saved.
  return <Form key={settings.data.version} settings={settings.data} />;
}

export function SettingsPage() {
  const canRead = useCan(Permission.agency.settings.read);
  return (
    <>
      <PageHeader title="Agency settings" description="How your agency works in Parocare" />
      {canRead ? <Loaded /> : <NoAccessState />}
    </>
  );
}
