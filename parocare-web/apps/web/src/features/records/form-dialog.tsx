'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import {
  Alert,
  Button,
  CheckboxField,
  Dialog,
  SelectField,
  TextAreaField,
  TextField,
} from '@parocare/ui';
import { useState, type ReactNode } from 'react';
import { Controller, useForm, type FieldValues } from 'react-hook-form';
import { toast } from 'sonner';
import type { z } from 'zod';

import { useWrite, type Write } from './api';

type Option = { value: string; label: string };

export type Field = { name: string; label: string; hint?: string } & (
  | { type?: 'text' | 'email' | 'tel' | 'date' | 'textarea' | 'checkbox' }
  | { type: 'select' | 'checks'; options: readonly Option[] }
);

type FormDialogProps<Values extends FieldValues> = {
  title: string;
  description?: string;
  trigger: ReactNode;
  fields: readonly Field[];
  schema: z.ZodType<Values, Values>;
  initial: Values;
  /** Turns the form's values into the request. */
  write: (values: Values) => Write;
  done: string;
  submit?: string;
  /** Shown above the fields, for example what the change will affect. */
  notice?: ReactNode;
};

type FormProps<Values extends FieldValues> = Omit<
  FormDialogProps<Values>,
  'title' | 'description' | 'trigger'
> & { close: () => void };

function Form<Values extends FieldValues>({
  fields,
  schema,
  initial,
  write,
  done,
  submit = 'Save',
  notice,
  close,
}: FormProps<Values>) {
  const save = useWrite();
  const form = useForm<FieldValues>({
    resolver: zodResolver(schema as z.ZodType<FieldValues, FieldValues>),
    defaultValues: initial,
  });
  const errorFor = (name: string) => form.formState.errors[name]?.message as string | undefined;

  return (
    <form
      noValidate
      className="flex flex-col gap-3"
      onSubmit={form.handleSubmit(async (values) => {
        try {
          await save.mutateAsync(write(values as Values));
          toast.success(done);
          close();
        } catch {
          // Shown from the mutation below.
        }
      })}
    >
      {notice}
      {save.error ? <Alert>{save.error.message}</Alert> : null}
      {fields.map((field) => {
        const { name, label, hint } = field;
        if (field.type === 'select') {
          return (
            <SelectField
              key={name}
              label={label}
              options={field.options}
              {...form.register(name)}
            />
          );
        }
        if (field.type === 'checks') {
          return (
            <Controller
              key={name}
              control={form.control}
              name={name}
              render={({ field: control }) => {
                const selected = (control.value ?? []) as string[];
                return (
                  <fieldset className="flex flex-col">
                    <legend className="text-sm font-medium">{label}</legend>
                    {field.options.length === 0 ? (
                      <p className="text-muted-foreground">Nothing to choose from yet</p>
                    ) : null}
                    {field.options.map((option) => (
                      <CheckboxField
                        key={option.value}
                        label={option.label}
                        checked={selected.includes(option.value)}
                        onChange={(event) =>
                          control.onChange(
                            event.target.checked
                              ? [...selected, option.value]
                              : selected.filter((value) => value !== option.value),
                          )
                        }
                      />
                    ))}
                  </fieldset>
                );
              }}
            />
          );
        }
        if (field.type === 'checkbox') {
          return <CheckboxField key={name} label={label} hint={hint} {...form.register(name)} />;
        }
        if (field.type === 'textarea') {
          return (
            <TextAreaField
              key={name}
              label={label}
              error={errorFor(name)}
              {...form.register(name)}
            />
          );
        }
        return (
          <TextField
            key={name}
            label={label}
            type={field.type ?? 'text'}
            {...(hint ? { hint } : {})}
            error={errorFor(name)}
            {...form.register(name)}
          />
        );
      })}
      <div className="flex justify-end gap-2">
        <Button variant="outline" onClick={close}>
          Cancel
        </Button>
        <Button type="submit" loading={save.isPending}>
          {submit}
        </Button>
      </div>
    </form>
  );
}

/** A create or edit form in a dialog. Each opening starts from `initial`. */
export function FormDialog<Values extends FieldValues>({
  title,
  description,
  trigger,
  ...form
}: FormDialogProps<Values>) {
  const [open, setOpen] = useState(false);
  return (
    <Dialog
      title={title}
      {...(description ? { description } : {})}
      trigger={trigger}
      open={open}
      onOpenChange={setOpen}
    >
      <Form {...form} close={() => setOpen(false)} />
    </Dialog>
  );
}
