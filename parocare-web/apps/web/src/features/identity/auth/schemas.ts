import { z } from 'zod';

const email = z.email('Enter a valid email');
const newPassword = z.string().min(12, 'Use at least 12 characters').max(72, 'Use at most 72');

export const loginSchema = z.object({
  email,
  password: z.string().min(1, 'Enter your password'),
});

export const forgotSchema = z.object({ email });

const passwordPair = { password: newPassword, confirm: z.string() };

const matching = (value: { password: string; confirm: string }) => value.password === value.confirm;
const mismatch = { path: ['confirm'], message: 'The passwords do not match' };

export const activateSchema = z
  .object({ name: z.string().trim().min(1, 'Enter your name').max(200), ...passwordPair })
  .refine(matching, mismatch);

export const resetSchema = z.object(passwordPair).refine(matching, mismatch);
