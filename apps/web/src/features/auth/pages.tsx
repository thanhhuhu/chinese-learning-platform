import { useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { supabase } from '@/lib/supabase';
import { Button } from '@/components/ui/button';
import { FieldError, Input, Label } from '@/components/ui/input';
import { AuthLayout } from './AuthLayout';

const emailSchema = z.email();
const passwordSchema = z.string().min(8);

function GoogleButton() {
  const { t } = useTranslation();
  return (
    <Button
      type="button"
      variant="outline"
      className="w-full"
      onClick={() =>
        void supabase.auth.signInWithOAuth({ provider: 'google', options: { redirectTo: `${window.location.origin}/` } }).then(({ error }) => {
          if (error) toast.error(error.message);
        })
      }
    >
      <svg viewBox="0 0 24 24" aria-hidden className="size-4">
        <path fill="#EA4335" d="M12 10.2v3.9h5.4c-.2 1.3-1.6 3.9-5.4 3.9-3.3 0-5.9-2.7-5.9-6s2.7-6 5.9-6c1.9 0 3.1.8 3.8 1.5l2.6-2.5C16.8 3.4 14.6 2.4 12 2.4 6.7 2.4 2.4 6.7 2.4 12s4.3 9.6 9.6 9.6c5.5 0 9.2-3.9 9.2-9.4 0-.6-.1-1.1-.2-1.6H12z" />
      </svg>
      {t('auth.google')}
    </Button>
  );
}

function Divider() {
  const { t } = useTranslation();
  return (
    <div className="my-4 flex items-center gap-3 text-xs text-muted-foreground">
      <span className="h-px flex-1 bg-border" />
      {t('auth.or')}
      <span className="h-px flex-1 bg-border" />
    </div>
  );
}

const loginSchema = z.object({ email: emailSchema, password: z.string().min(1) });

export function LoginPage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const location = useLocation();
  const from = (location.state as { from?: string } | null)?.from ?? '/';
  const form = useForm({ resolver: zodResolver(loginSchema), defaultValues: { email: '', password: '' } });

  const onSubmit = form.handleSubmit(async (v) => {
    const { error } = await supabase.auth.signInWithPassword(v);
    if (error) return void toast.error(error.message);
    navigate(from, { replace: true });
  });

  return (
    <AuthLayout title={t('auth.signIn')}>
      <GoogleButton />
      <Divider />
      <form onSubmit={onSubmit} className="space-y-4" noValidate>
        <div className="space-y-1.5">
          <Label htmlFor="email">{t('auth.email')}</Label>
          <Input id="email" type="email" autoComplete="email" aria-invalid={!!form.formState.errors.email} {...form.register('email')} />
          <FieldError message={form.formState.errors.email?.message} />
        </div>
        <div className="space-y-1.5">
          <div className="flex items-center justify-between">
            <Label htmlFor="password">{t('auth.password')}</Label>
            <Link to="/forgot-password" className="text-xs text-primary hover:underline">
              {t('auth.forgot')}
            </Link>
          </div>
          <Input id="password" type="password" autoComplete="current-password" {...form.register('password')} />
        </div>
        <Button type="submit" className="w-full" disabled={form.formState.isSubmitting}>
          {t('auth.signIn')}
        </Button>
      </form>
      <p className="mt-4 text-center text-sm text-muted-foreground">
        {t('auth.noAccount')}{' '}
        <Link to="/register" className="text-primary hover:underline">
          {t('auth.signUp')}
        </Link>
      </p>
    </AuthLayout>
  );
}

const registerSchema = z.object({ displayName: z.string().trim().max(80).optional(), email: emailSchema, password: passwordSchema });

export function RegisterPage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [sent, setSent] = useState(false);
  const form = useForm({ resolver: zodResolver(registerSchema), defaultValues: { displayName: '', email: '', password: '' } });

  const onSubmit = form.handleSubmit(async (v) => {
    const { data, error } = await supabase.auth.signUp({
      email: v.email,
      password: v.password,
      options: { data: { full_name: v.displayName || undefined }, emailRedirectTo: `${window.location.origin}/onboarding` },
    });
    if (error) return void toast.error(error.message);
    if (data.session) navigate('/onboarding', { replace: true });
    else setSent(true);
  });

  return (
    <AuthLayout title={t('auth.signUp')}>
      {sent ? (
        <p className="text-sm">{t('auth.checkEmail')}</p>
      ) : (
        <>
          <GoogleButton />
          <Divider />
          <form onSubmit={onSubmit} className="space-y-4" noValidate>
            <div className="space-y-1.5">
              <Label htmlFor="displayName">
                {t('auth.displayName')} <span className="font-normal text-muted-foreground">({t('common.optional')})</span>
              </Label>
              <Input id="displayName" autoComplete="nickname" {...form.register('displayName')} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="email">{t('auth.email')}</Label>
              <Input id="email" type="email" autoComplete="email" aria-invalid={!!form.formState.errors.email} {...form.register('email')} />
              <FieldError message={form.formState.errors.email?.message} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="password">{t('auth.password')}</Label>
              <Input id="password" type="password" autoComplete="new-password" aria-invalid={!!form.formState.errors.password} {...form.register('password')} />
              <p className="text-xs text-muted-foreground">{t('auth.passwordHint')}</p>
            </div>
            <Button type="submit" className="w-full" disabled={form.formState.isSubmitting}>
              {t('auth.signUp')}
            </Button>
          </form>
        </>
      )}
      <p className="mt-4 text-center text-sm text-muted-foreground">
        {t('auth.haveAccount')}{' '}
        <Link to="/login" className="text-primary hover:underline">
          {t('auth.signIn')}
        </Link>
      </p>
    </AuthLayout>
  );
}

export function ForgotPasswordPage() {
  const { t } = useTranslation();
  const [sent, setSent] = useState(false);
  const form = useForm({ resolver: zodResolver(z.object({ email: emailSchema })), defaultValues: { email: '' } });
  const onSubmit = form.handleSubmit(async ({ email }) => {
    const { error } = await supabase.auth.resetPasswordForEmail(email, { redirectTo: `${window.location.origin}/reset-password` });
    if (error) return void toast.error(error.message);
    setSent(true);
  });
  return (
    <AuthLayout title={t('auth.resetTitle')}>
      {sent ? (
        <p className="text-sm">{t('auth.resetSent')}</p>
      ) : (
        <form onSubmit={onSubmit} className="space-y-4" noValidate>
          <div className="space-y-1.5">
            <Label htmlFor="email">{t('auth.email')}</Label>
            <Input id="email" type="email" autoComplete="email" {...form.register('email')} />
            <FieldError message={form.formState.errors.email?.message} />
          </div>
          <Button type="submit" className="w-full" disabled={form.formState.isSubmitting}>
            {t('auth.resetSend')}
          </Button>
        </form>
      )}
      <p className="mt-4 text-center text-sm">
        <Link to="/login" className="text-primary hover:underline">
          {t('common.back')}
        </Link>
      </p>
    </AuthLayout>
  );
}

/** Supabase signs the user in from the email link; they then choose a new password. */
export function ResetPasswordPage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const form = useForm({ resolver: zodResolver(z.object({ password: passwordSchema })), defaultValues: { password: '' } });
  const onSubmit = form.handleSubmit(async ({ password }) => {
    const { error } = await supabase.auth.updateUser({ password });
    if (error) return void toast.error(error.message);
    toast.success(t('auth.passwordUpdated'));
    navigate('/', { replace: true });
  });
  return (
    <AuthLayout title={t('auth.resetTitle')}>
      <form onSubmit={onSubmit} className="space-y-4" noValidate>
        <div className="space-y-1.5">
          <Label htmlFor="password">{t('auth.newPassword')}</Label>
          <Input id="password" type="password" autoComplete="new-password" {...form.register('password')} />
          <p className="text-xs text-muted-foreground">{t('auth.passwordHint')}</p>
        </div>
        <Button type="submit" className="w-full" disabled={form.formState.isSubmitting}>
          {t('auth.updatePassword')}
        </Button>
      </form>
    </AuthLayout>
  );
}
