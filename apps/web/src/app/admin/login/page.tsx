'use client';

import React, { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { Card, Button, Input, Spinner, StatusIndicator } from '../../../components/ui';
import { BrandLogo } from '../../../components/brand/BrandLogo';
import { adminLogin, clearAdminSession, getAdminSession, getStoredAdminToken } from '../../../lib/admin-client';

export default function AdminLoginPage() {
  const router = useRouter();
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [isCheckingAuth, setIsCheckingAuth] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  useEffect(() => {
    const token = getStoredAdminToken();
    if (!token) {
      setIsCheckingAuth(false);
      return;
    }

    let active = true;
    getAdminSession()
      .then(() => {
        if (active) router.replace('/admin');
      })
      .catch(() => {
        clearAdminSession();
        if (active) setIsCheckingAuth(false);
      });

    return () => {
      active = false;
    };
  }, [router]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);

    if (!username.trim() || !password) {
      setErrorMessage('Please enter both username and password.');
      return;
    }

    setIsLoading(true);
    try {
      await adminLogin(username.trim(), password);
      router.push('/admin');
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Invalid credentials or access denied';
      setErrorMessage(msg);
    } finally {
      setIsLoading(false);
    }
  };

  if (isCheckingAuth) {
    return (
      <div className="min-h-[100dvh] bg-n1-bg flex items-center justify-center p-4">
        <div className="flex flex-col items-center gap-3">
          <Spinner size="lg" />
          <span className="text-xs text-n1-text-secondary font-mono tracking-wider uppercase">
            Verifying encrypted session...
          </span>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-[100dvh] -mt-24 -mb-16 bg-n1-bg text-n1-text-primary flex flex-col items-center justify-center p-4 relative overflow-hidden">
      <div className="w-full max-w-md relative z-10 space-y-5">
        <div className="flex items-center justify-between gap-2">
          <BrandLogo size="sm" />
          <StatusIndicator status="warning" label="Restricted Access" compact />
        </div>

        <Card variant="raised" className="p-6 sm:p-8 border-n1-border shadow-md">
          <div className="mb-6 space-y-2">
            <h1 className="type-section text-n1-text-primary">System Administration</h1>
            <p className="text-xs text-n1-text-secondary leading-relaxed">
              Authenticate to inspect telemetry metrics, moderate abuse reports, and manage ephemeral storage.
            </p>
          </div>

          {errorMessage && (
            <div
              role="alert"
              className="mb-5 p-3.5 rounded-lg bg-n1-error-soft border border-n1-error-border text-n1-error-text text-xs flex items-start gap-2.5 animate-fade-in"
            >
              <svg className="w-4 h-4 shrink-0 mt-0.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" aria-hidden="true">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8v4m0 4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
              </svg>
              <span>{errorMessage}</span>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            <Input
              label="Admin Username"
              type="text"
              placeholder="admin"
              value={username}
              onChange={e => setUsername(e.target.value)}
              required
              autoFocus
              autoComplete="username"
              disabled={isLoading}
            />

            <Input
              label="Passphrase Key"
              type="password"
              placeholder="••••••••••••"
              value={password}
              onChange={e => setPassword(e.target.value)}
              required
              autoComplete="current-password"
              disabled={isLoading}
            />

            <Button
              type="submit"
              variant="primary"
              size="lg"
              isLoading={isLoading}
              className="w-full mt-2"
            >
              {isLoading ? 'Authenticating...' : 'Enter Admin Portal →'}
            </Button>
          </form>

          <div className="mt-6 pt-4 border-t border-n1-border-subtle text-center">
            <p className="text-[11px] text-n1-text-muted font-mono">
              Audit logging active • Actions recorded with salted SHA-256 IP hashes.
            </p>
          </div>
        </Card>
      </div>
    </div>
  );
}
