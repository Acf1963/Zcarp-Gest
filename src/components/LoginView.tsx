import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  Cloud,
  CloudOff,
  KeyRound,
  Lock,
  ShieldCheck,
  UserCheck,
} from 'lucide-react';
import type { AccreditedUser } from '../types/sawmill';
import { isFirebaseConfigured } from '../firebase/firebaseClient';

interface LoginViewProps {
  sawmillName: string;
  isOnline: boolean;
  accreditedUsers: AccreditedUser[];
  onGoogleLogin: () => Promise<void>;
  onLocalLogin: (user: AccreditedUser, pin?: string) => string | null;
  authError: string | null;
}

export const LoginView: React.FC<LoginViewProps> = ({
  sawmillName,
  isOnline,
  accreditedUsers,
  onGoogleLogin,
  onLocalLogin,
  authError,
}) => {
  const activeUsers = React.useMemo(() => {
    const active = accreditedUsers.filter((u) => u.estado === 'Ativo');
    // Sort so Gestor de Produção is first (default selected)
    return [...active].sort((a, b) => {
      if (a.role === 'Gestor de Produção' && b.role !== 'Gestor de Produção') return -1;
      if (a.role !== 'Gestor de Produção' && b.role === 'Gestor de Produção') return 1;
      return a.nome.localeCompare(b.nome);
    });
  }, [accreditedUsers]);

  const defaultUser = activeUsers.find((u) => u.role === 'Gestor de Produção') || activeUsers[0];
  const [selectedUserId, setSelectedUserId] = useState<string>(defaultUser?.id || '');
  const [pinInput, setPinInput] = useState('');
  const [localError, setLocalError] = useState<string | null>(null);
  const [googleLoading, setGoogleLoading] = useState(false);

  useEffect(() => {
    if (!activeUsers.some((u) => u.id === selectedUserId)) {
      const preferred = activeUsers.find((u) => u.role === 'Gestor de Produção') || activeUsers[0];
      setSelectedUserId(preferred?.id || '');
      setPinInput('');
    }
  }, [activeUsers, selectedUserId]);

  const selectedUser = activeUsers.find((u) => u.id === selectedUserId) || null;

  const handleGoogleClick = async () => {
    setLocalError(null);
    setGoogleLoading(true);
    try {
      await onGoogleLogin();
    } finally {
      setGoogleLoading(false);
    }
  };

  const handleLocalSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setLocalError(null);
    if (!selectedUser) {
      setLocalError('Nenhum utilizador ativo disponível para acesso local.');
      return;
    }
    const err = onLocalLogin(selectedUser, pinInput);
    if (err) {
      setLocalError(err);
    }
  };

  const displayError = localError || authError;

  return (
    <div className="min-h-screen wood-backdrop flex flex-col items-center justify-center p-4 sm:p-6">
      <div className="w-full max-w-4xl grid grid-cols-1 lg:grid-cols-5 glass-surface border border-white/60 rounded-2xl shadow-2xl overflow-hidden">
        {/* Brand & Status Left Panel */}
        <div className="lg:col-span-2 bg-light-primary/90 text-light-on-primary p-6 sm:p-8 flex flex-col justify-between gap-6 backdrop-blur-md">
          <div className="flex flex-col gap-4">
            <div className="flex items-center gap-3">
              <img
                src={`${import.meta.env.BASE_URL}assets/aistudio/Lgtp_ZC_01_36e3ef70.jpg`}
                alt="Logotipo Zcarp Gest"
                referrerPolicy="no-referrer"
                className="w-12 h-12 object-contain rounded-xl bg-white p-1 shadow-md shrink-0"
              />
              <div>
                <h1 className="font-headline text-2xl font-bold leading-tight text-white">
                  {sawmillName}
                </h1>
                <p className="text-xs text-light-on-primary-container">
                  Gestão de Serração • PWA Offline-First
                </p>
              </div>
            </div>

            <p className="text-sm text-light-on-primary-container/90 leading-relaxed pt-2">
              Controlo de entrada de toros em m³, rendimento de corte, inventário serrado e faturação em Kwanza (AOA) e USD.
            </p>
          </div>

          <div className="flex flex-col gap-3 pt-4 border-t border-white/15">
            <div className="flex items-center gap-2 text-xs font-bold">
              {isOnline ? (
                <>
                  <Cloud className="w-4 h-4 text-success-container shrink-0" aria-hidden="true" />
                  <span className="text-success-container">Ligação Online • Cloud Sync disponível</span>
                </>
              ) : (
                <>
                  <CloudOff className="w-4 h-4 text-warning-container shrink-0" aria-hidden="true" />
                  <span className="text-warning-container">Modo Offline • Acesso Local Ativo</span>
                </>
              )}
            </div>
            <div className="flex items-center gap-2 text-xs text-light-on-primary-container/80">
              <ShieldCheck className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>Acesso restrito a utilizadores credenciados.</span>
            </div>
          </div>
        </div>

        {/* Login Form & Operator Selection Right Panel */}
        <div className="lg:col-span-3 p-6 sm:p-8 flex flex-col gap-6">
          <div>
            <h2 className="font-headline text-xl font-bold text-light-on-surface">
              Iniciar Sessão
            </h2>
            <p className="text-xs text-light-on-surface-variant mt-0.5">
              Selecione o operador no menu abaixo ou entre com a sua conta Google.
            </p>
          </div>

          {displayError && (
            <div
              role="alert"
              className="flex items-start gap-2.5 rounded-lg bg-light-error-container text-light-on-error-container px-4 py-3 text-xs font-bold border border-light-error/30"
            >
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
              <span>{displayError}</span>
            </div>
          )}

          {/* Single Card with Dropdown Login Form */}
          <div className="glass-card border border-light-outline-variant/80 rounded-xl p-5 flex flex-col gap-4 shadow-sm">
            <div className="flex items-center justify-between border-b border-light-outline-variant/70 pb-3">
              <span className="text-xs font-bold uppercase tracking-wide text-light-on-surface-variant flex items-center gap-1.5">
                <UserCheck className="w-4 h-4 text-light-primary" aria-hidden="true" />
                <span>Acesso Local / Operador</span>
              </span>
              <span className="text-[11px] font-bold text-light-primary bg-light-primary/10 px-2.5 py-0.5 rounded-full">
                Gestor de Produção (Predefinido)
              </span>
            </div>

            <form onSubmit={handleLocalSubmit} className="flex flex-col gap-4">
              <label className="flex flex-col gap-1.5">
                <span className="text-xs font-bold text-light-on-surface">
                  Selecionar Utilizador (Drop-down)
                </span>
                <select
                  value={selectedUserId}
                  onChange={(e) => {
                    setSelectedUserId(e.target.value);
                    setPinInput('');
                    setLocalError(null);
                  }}
                  className="rounded-lg border border-light-outline-variant bg-white px-3.5 py-2.5 text-sm font-bold text-light-on-surface focus:border-light-primary focus:outline-none cursor-pointer shadow-sm"
                >
                  {activeUsers.length === 0 ? (
                    <option value="">Sem utilizadores ativos</option>
                  ) : (
                    activeUsers.map((u) => (
                      <option key={u.id} value={u.id}>
                        {u.nome} ({u.role}) — {u.email}
                      </option>
                    ))
                  )}
                </select>
              </label>

              {selectedUser && (
                <div className="glass-subtle border border-light-outline-variant/70 rounded-lg px-3.5 py-2.5 flex items-center justify-between gap-2 text-xs">
                  <div>
                    <div className="font-bold text-light-on-surface">{selectedUser.nome}</div>
                    <div className="text-light-on-surface-variant font-mono">{selectedUser.email}</div>
                  </div>
                  <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-success-container text-on-success-container font-bold whitespace-nowrap">
                    {selectedUser.pinEnabled && <Lock className="w-3 h-3" aria-hidden="true" />}
                    {selectedUser.role}
                  </span>
                </div>
              )}

              {selectedUser?.pinEnabled && (
                <label className="flex flex-col gap-1.5">
                  <span className="text-xs font-bold text-light-on-surface flex items-center gap-1.5">
                    <KeyRound className="w-4 h-4 text-light-secondary" aria-hidden="true" />
                    <span>PIN Local (4 dígitos)</span>
                  </span>
                  <input
                    type="password"
                    inputMode="numeric"
                    maxLength={4}
                    required
                    value={pinInput}
                    onChange={(e) => setPinInput(e.target.value.replace(/\D/g, '').slice(0, 4))}
                    placeholder="••••"
                    className="rounded-lg border border-light-outline-variant bg-white px-3 py-2.5 font-mono text-base tracking-[0.4em] text-light-on-surface focus:border-light-primary focus:outline-none tabular-nums"
                  />
                </label>
              )}

              <button
                type="submit"
                disabled={!selectedUser}
                className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-light-primary text-light-on-primary text-sm font-bold hover:bg-light-primary-container disabled:opacity-50 cursor-pointer transition-colors shadow-sm"
              >
                <span>
                  {selectedUser
                    ? `Entrar como ${selectedUser.role}`
                    : 'Entrar'}
                </span>
                <ArrowRight className="w-4 h-4" aria-hidden="true" />
              </button>
            </form>
          </div>

          {/* Google Cloud Auth */}
          <div className="pt-2 border-t border-light-outline-variant/70 flex flex-col gap-2">
            <button
              type="button"
              disabled={!isOnline || googleLoading || !isFirebaseConfigured}
              onClick={handleGoogleClick}
              className="w-full inline-flex items-center justify-center gap-2 px-3 py-2.5 rounded-lg border border-light-outline-variant bg-white/85 hover:bg-white text-xs font-bold text-light-on-surface disabled:opacity-50 cursor-pointer transition-colors shadow-sm"
            >
              <Cloud className="w-4 h-4 text-light-primary" aria-hidden="true" />
              <span>
                {!isFirebaseConfigured
                  ? 'Cloud não configurado'
                  : googleLoading
                    ? 'A autenticar com Google...'
                    : 'Entrar com Conta Google (Cloud Sync)'}
              </span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
