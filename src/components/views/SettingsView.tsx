import React, { useState } from 'react';
import {
  Building2,
  CheckCircle2,
  FileSpreadsheet,
  FileText,
  KeyRound,
  LogOut,
  Pencil,
  Plus,
  RefreshCw,
  Shield,
  Trash2,
  Trees,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import type {
  AccreditedUser,
  ActiveSession,
  UserRole,
  UserStatus,
  WoodSpeciesRecord,
} from '../../types/sawmill';
import {
  formatAoa,
  formatDatePt,
  formatPct,
  generateFirestoreSafeId,
  roundTo,
  todayIsoDate,
} from '../../utils/calculations';
import { exportSingleSheetXlsx } from '../../utils/xlsxService';
import { exportStructuredPdf } from '../../utils/pdfService';

interface SettingsViewProps {
  sawmillName: string;
  exchangeRate: number;
  lastSyncIso: string | null;
  activeSession: ActiveSession;
  accreditedUsers: AccreditedUser[];
  woodSpecies: WoodSpeciesRecord[];
  isOnline: boolean;
  isSyncing: boolean;
  hasGoogleAuth: boolean;
  onUpdateGeneralSettings: (sawmillName: string, exchangeRate: number) => Promise<void>;
  onAddAccreditedUser: (user: AccreditedUser) => Promise<void>;
  onUpdateAccreditedUser: (userId: string, patch: Partial<AccreditedUser>) => Promise<void>;
  onDeleteAccreditedUser: (userId: string) => Promise<void>;
  onAddWoodSpecies: (species: WoodSpeciesRecord) => Promise<void>;
  onDeleteWoodSpecies: (speciesId: string) => Promise<void>;
  onTriggerSync: () => Promise<void>;
  onLogout: () => Promise<void>;
}

const ROLES: UserRole[] = ['Administrador', 'Gestor de Produção', 'Operador de Stock'];

export const SettingsView: React.FC<SettingsViewProps> = ({
  sawmillName,
  exchangeRate,
  lastSyncIso,
  activeSession,
  accreditedUsers,
  woodSpecies,
  isOnline,
  isSyncing,
  hasGoogleAuth,
  onUpdateGeneralSettings,
  onAddAccreditedUser,
  onUpdateAccreditedUser,
  onDeleteAccreditedUser,
  onAddWoodSpecies,
  onDeleteWoodSpecies,
  onTriggerSync,
  onLogout,
}) => {
  const isAdmin = activeSession.role === 'Administrador';

  // General Sawmill Settings
  const [nameInput, setNameInput] = useState(sawmillName);
  const [rateInput, setRateInput] = useState(exchangeRate.toFixed(2));
  const [savingSettings, setSavingSettings] = useState(false);

  // Accredit New User Form
  const [nome, setNome] = useState('');
  const [email, setEmail] = useState('');
  const [role, setRole] = useState<UserRole>('Operador de Stock');
  const [estado, setEstado] = useState<UserStatus>('Ativo');
  const [localPin, setLocalPin] = useState('');
  const [formError, setFormError] = useState<string | null>(null);
  const [formSuccess, setFormSuccess] = useState<string | null>(null);
  const [submittingUser, setSubmittingUser] = useState(false);

  // Edit User Modal State
  const [editingUser, setEditingUser] = useState<AccreditedUser | null>(null);
  const [editNome, setEditNome] = useState('');
  const [editEmail, setEditEmail] = useState('');
  const [editRole, setEditRole] = useState<UserRole>('Operador de Stock');
  const [editEstado, setEditEstado] = useState<UserStatus>('Ativo');
  const [editPinEnabled, setEditPinEnabled] = useState(false);
  const [editPin, setEditPin] = useState('');
  const [editError, setEditError] = useState<string | null>(null);
  const [savingEditUser, setSavingEditUser] = useState(false);

  // New Wood Species Form
  const [spNome, setSpNome] = useState('');
  const [spCientifico, setSpCientifico] = useState('');
  const [spLogCost, setSpLogCost] = useState('125000');
  const [spSawnPrice, setSpSawnPrice] = useState('230000');
  const [spTargetYield, setSpTargetYield] = useState('65.0');
  const [spError, setSpError] = useState<string | null>(null);
  const [submittingSpecies, setSubmittingSpecies] = useState(false);

  const activeAdminCount = accreditedUsers.filter(
    (u) => u.role === 'Administrador' && u.estado === 'Ativo'
  ).length;

  const handleSaveGeneral = async (e: React.FormEvent) => {
    e.preventDefault();
    const parsedRate = parseFloat(rateInput);
    if (!nameInput.trim() || !Number.isFinite(parsedRate) || parsedRate <= 0) return;
    setSavingSettings(true);
    try {
      await onUpdateGeneralSettings(nameInput.trim(), parsedRate);
    } finally {
      setSavingSettings(false);
    }
  };

  const handleCreateUser = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    setFormSuccess(null);

    const cleanName = nome.trim();
    const cleanEmail = email.trim().toLowerCase();
    const cleanPin = localPin.trim();

    if (cleanName.length < 2) {
      setFormError('Indique o nome completo do utilizador (mínimo 2 caracteres).');
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      setFormError('Indique um endereço de email válido.');
      return;
    }
    if (accreditedUsers.some((u) => u.email.trim().toLowerCase() === cleanEmail)) {
      setFormError('Já existe um utilizador credenciado com este email.');
      return;
    }
    if (cleanPin && !/^\d{4}$/.test(cleanPin)) {
      setFormError('O PIN local deve conter exatamente 4 dígitos numéricos.');
      return;
    }

    setSubmittingUser(true);
    try {
      const nowIso = new Date().toISOString();
      const newUser: AccreditedUser = {
        id: generateFirestoreSafeId('usr'),
        nome: cleanName,
        email: cleanEmail,
        role,
        estado,
        pinEnabled: cleanPin.length === 4,
        localPin: cleanPin.length === 4 ? cleanPin : undefined,
        syncStatus: 'pending',
        createdAtIso: nowIso,
        updatedAtIso: nowIso,
      };
      await onAddAccreditedUser(newUser);
      setNome('');
      setEmail('');
      setRole('Operador de Stock');
      setEstado('Ativo');
      setLocalPin('');
      setFormSuccess(`Utilizador "${cleanName}" credenciado com sucesso.`);
    } finally {
      setSubmittingUser(false);
    }
  };

  const openEditUserModal = (usr: AccreditedUser) => {
    setEditingUser(usr);
    setEditNome(usr.nome);
    setEditEmail(usr.email);
    setEditRole(usr.role);
    setEditEstado(usr.estado);
    setEditPinEnabled(Boolean(usr.pinEnabled));
    setEditPin(usr.localPin || '');
    setEditError(null);
  };

  const handleSaveEditedUser = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingUser) return;
    setEditError(null);

    const cleanName = editNome.trim();
    const cleanEmail = editEmail.trim().toLowerCase();
    const cleanPin = editPin.trim();

    if (cleanName.length < 2) {
      setEditError('Indique o nome completo do utilizador (mínimo 2 caracteres).');
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      setEditError('Indique um endereço de email válido.');
      return;
    }
    if (
      accreditedUsers.some(
        (u) => u.id !== editingUser.id && u.email.trim().toLowerCase() === cleanEmail
      )
    ) {
      setEditError('Já existe outro utilizador credenciado com este email.');
      return;
    }
    if (editPinEnabled && !/^\d{4}$/.test(cleanPin)) {
      setEditError('Quando o PIN está ativo, deve conter exatamente 4 dígitos numéricos.');
      return;
    }

    setSavingEditUser(true);
    try {
      await onUpdateAccreditedUser(editingUser.id, {
        nome: cleanName,
        email: cleanEmail,
        role: editRole,
        estado: editEstado,
        pinEnabled: editPinEnabled,
        localPin: editPinEnabled ? cleanPin : undefined,
      });
      setEditingUser(null);
    } finally {
      setSavingEditUser(false);
    }
  };

  const handleCreateSpecies = async (e: React.FormEvent) => {
    e.preventDefault();
    setSpError(null);
    const cleanName = spNome.trim();
    if (cleanName.length < 2) {
      setSpError('Indique o nome da espécie florestal.');
      return;
    }
    if (woodSpecies.some((s) => s.nome.trim().toLowerCase() === cleanName.toLowerCase())) {
      setSpError('Já existe uma espécie cadastrada com este nome.');
      return;
    }
    setSubmittingSpecies(true);
    try {
      const nowIso = new Date().toISOString();
      await onAddWoodSpecies({
        id: generateFirestoreSafeId('sp'),
        nome: cleanName,
        nomeCientifico: spCientifico.trim(),
        defaultLogCostAoaPerM3: roundTo(parseFloat(spLogCost) || 120000, 2),
        defaultSawnPriceAoaPerM3: roundTo(parseFloat(spSawnPrice) || 220000, 2),
        targetYieldPct: roundTo(Math.min(100, Math.max(10, parseFloat(spTargetYield) || 65)), 1),
        syncStatus: 'pending',
        createdAtIso: nowIso,
        updatedAtIso: nowIso,
      });
      setSpNome('');
      setSpCientifico('');
    } finally {
      setSubmittingSpecies(false);
    }
  };

  const handleExportSettingsXlsx = () => {
    exportSingleSheetXlsx({
      sawmillName,
      exchangeRate,
      sheetName: 'Utilizadores_Credenciados',
      rows: accreditedUsers.map((u) => ({
        Nome: u.nome,
        Email: u.email,
        Perfil: u.role,
        PIN_Ativo: u.pinEnabled ? 'Sim' : 'Nao',
        Estado: u.estado,
      })),
      extraSheets: [
        {
          sheetName: 'Especies_Florestais',
          rows: woodSpecies.map((sp) => ({
            Especie: sp.nome,
            NomeCientifico: sp.nomeCientifico,
            'Custo Toro (AOA/m3)': sp.defaultLogCostAoaPerM3,
            'Preco Serrado (AOA/m3)': sp.defaultSawnPriceAoaPerM3,
            'Rendimento Alvo (%)': sp.targetYieldPct,
          })),
        },
      ],
      fileName: `Mapa_Definicoes_Utilizadores_Especies_${todayIsoDate()}.xlsx`,
    });
  };

  const handleExportSettingsPdf = () => {
    void exportStructuredPdf({
      sawmillName,
      title: 'Mapa de Definições — Utilizadores Credenciados & Espécies Florestais',
      subtitle: `${accreditedUsers.length} utilizador(es) • ${woodSpecies.length} espécie(s) configuradas`,
      exchangeRate,
      kpis: [
        { label: 'Utilizadores Ativos', value: String(accreditedUsers.filter((u) => u.estado === 'Ativo').length) },
        { label: 'Espécies Florestais', value: String(woodSpecies.length) },
        { label: 'Taxa de Câmbio', value: `1 USD = ${exchangeRate.toFixed(2)} Kz` },
      ],
      head: ['Secção', 'Nome / Espécie', 'Email / Científico', 'Perfil / Custo Toro', 'Estado / Preço Serrado'],
      body: [
        ...accreditedUsers.map((u) => [
          'Utilizador',
          u.nome,
          u.email,
          u.role,
          `${u.estado}${u.pinEnabled ? ' (PIN)' : ''}`,
        ]),
        ...woodSpecies.map((sp) => [
          'Espécie',
          sp.nome,
          sp.nomeCientifico || '—',
          `${formatAoa(sp.defaultLogCostAoaPerM3)}/m³`,
          `${formatAoa(sp.defaultSawnPriceAoaPerM3)}/m³ (${formatPct(sp.targetYieldPct)})`,
        ]),
      ],
      filename: `Mapa_Definicoes_${todayIsoDate()}.pdf`,
    });
  };

  return (
    <div className="flex flex-col gap-6">
      {/* Page Header */}
      <section className="glass-surface border border-light-outline-variant/80 rounded-xl p-4 lg:p-6 shadow-sm flex flex-col xl:flex-row xl:items-center xl:justify-between gap-4">
        <div>
          <h1 className="font-headline text-2xl font-bold text-light-on-surface">
            Definições &amp; Credenciação de Utilizadores
          </h1>
          <p className="text-sm text-light-on-surface-variant mt-0.5">
            Gestão de acessos, cadastro de espécies florestais, parâmetros gerais e controlo de sessão.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleExportSettingsXlsx}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-white/85 border border-light-outline-variant text-xs font-bold text-light-primary hover:bg-white cursor-pointer"
          >
            <FileSpreadsheet className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Exportar XLSX</span>
          </button>

          <button
            type="button"
            onClick={handleExportSettingsPdf}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-white/85 border border-light-outline-variant text-xs font-bold text-light-secondary hover:bg-white cursor-pointer"
          >
            <FileText className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Exportar PDF</span>
          </button>

          <button
            type="button"
            onClick={onLogout}
            className="inline-flex items-center justify-center gap-2 px-4 py-2 rounded-lg bg-light-error text-light-on-error text-sm font-bold hover:opacity-90 whitespace-nowrap shrink-0 cursor-pointer shadow-sm"
          >
            <LogOut className="w-4 h-4" aria-hidden="true" />
            <span>Terminar Sessão (Logout)</span>
          </button>
        </div>
      </section>

      {/* Row 1: Current Session + Sawmill General Settings */}
      <section className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-stretch">
        {/* Active Session Card */}
        <article className="glass-card border border-light-outline-variant/80 rounded-xl p-6 shadow-sm flex flex-col justify-between gap-4">
          <div className="flex flex-col gap-3">
            <div className="flex items-center justify-between border-b border-light-outline-variant/70 pb-3">
              <h2 className="font-headline text-xl font-semibold text-light-on-surface flex items-center gap-2">
                <Shield className="w-5 h-5 text-light-primary" aria-hidden="true" />
                <span>Sessão Ativa</span>
              </h2>
              <span className="px-2.5 py-0.5 rounded-full text-xs font-bold bg-success-container text-on-success-container">
                {activeSession.mode === 'google' ? 'Google Cloud' : 'Operador Local'}
              </span>
            </div>

            <div className="glass-subtle border border-light-outline-variant/70 rounded-lg p-4 flex flex-col gap-1">
              <div className="text-base font-bold text-light-on-surface">{activeSession.nome}</div>
              <div className="font-mono text-xs text-light-on-surface-variant">{activeSession.email}</div>
              <div className="text-xs font-bold text-light-primary mt-1">
                Perfil: {activeSession.role}
              </div>
              <div className="text-xs text-light-on-surface-variant mt-1">
                {lastSyncIso
                  ? `Última sincronização: ${formatDatePt(lastSyncIso)}`
                  : 'Dados guardados em IndexedDB local'}
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 pt-2">
            {hasGoogleAuth && (
              <button
                type="button"
                disabled={!isOnline || isSyncing}
                onClick={onTriggerSync}
                className="flex-1 inline-flex items-center justify-center gap-2 px-4 py-2 rounded-lg border border-light-outline-variant bg-white/85 text-xs font-bold text-light-primary hover:bg-white disabled:opacity-50 cursor-pointer"
              >
                <RefreshCw className={`w-4 h-4 ${isSyncing ? 'animate-spin' : ''}`} aria-hidden="true" />
                <span>{isSyncing ? 'A sincronizar...' : 'Sincronizar Cloud Agora'}</span>
              </button>
            )}
            <button
              type="button"
              onClick={onLogout}
              className="inline-flex items-center justify-center gap-2 px-4 py-2 rounded-lg border border-light-error/40 bg-light-error-container text-light-on-error-container text-xs font-bold hover:opacity-90 cursor-pointer"
            >
              <LogOut className="w-4 h-4" aria-hidden="true" />
              <span>Logout / Trocar Utilizador</span>
            </button>
          </div>
        </article>

        {/* General Sawmill Settings */}
        <form
          onSubmit={handleSaveGeneral}
          className="glass-card border border-light-outline-variant/80 rounded-xl p-6 shadow-sm flex flex-col justify-between gap-4"
        >
          <div className="flex flex-col gap-4">
            <div className="flex items-center justify-between border-b border-light-outline-variant/70 pb-3">
              <h2 className="font-headline text-xl font-semibold text-light-on-surface flex items-center gap-2">
                <Building2 className="w-5 h-5 text-light-secondary" aria-hidden="true" />
                <span>Parâmetros da Serração</span>
              </h2>
            </div>

            <label className="flex flex-col gap-1">
              <span className="text-xs font-bold text-light-on-surface">Nome da Serração</span>
              <input
                type="text"
                required
                value={nameInput}
                onChange={(e) => setNameInput(e.target.value)}
                className="rounded-lg border border-light-outline-variant bg-white/85 px-3 py-2 text-sm text-light-on-surface focus:border-light-primary focus:outline-none"
              />
            </label>

            <label className="flex flex-col gap-1">
              <span className="text-xs font-bold text-light-on-surface">
                Taxa de Câmbio Predefinida (1 USD = X Kz)
              </span>
              <input
                type="number"
                step="0.50"
                min="1"
                required
                value={rateInput}
                onChange={(e) => setRateInput(e.target.value)}
                className="rounded-lg border border-light-outline-variant bg-white/85 px-3 py-2 font-mono text-sm text-light-on-surface tabular-nums focus:border-light-primary focus:outline-none"
              />
            </label>
          </div>

          <div className="flex justify-end pt-2">
            <button
              type="submit"
              disabled={savingSettings}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-light-primary text-light-on-primary text-sm font-bold hover:bg-light-primary-container disabled:opacity-50 cursor-pointer"
            >
              <CheckCircle2 className="w-4 h-4" aria-hidden="true" />
              <span>{savingSettings ? 'A guardar...' : 'Guardar Definições'}</span>
            </button>
          </div>
        </form>
      </section>

      {/* Row 2: Accredit New User Form */}
      <section className="glass-surface border border-light-outline-variant/80 rounded-xl p-6 shadow-sm flex flex-col gap-4">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-light-outline-variant/70 pb-3">
          <div>
            <h2 className="font-headline text-xl font-semibold text-light-on-surface flex items-center gap-2">
              <UserPlus className="w-5 h-5 text-light-primary" aria-hidden="true" />
              <span>Credenciar Novo Utilizador</span>
            </h2>
            <p className="text-xs text-light-on-surface-variant mt-0.5">
              Adicione colaboradores autorizados para acesso Google Cloud ou operador local com PIN opcional.
            </p>
          </div>
          {!isAdmin && (
            <span className="px-3 py-1 rounded-full bg-warning-container text-on-warning-container text-xs font-bold">
              Apenas Administradores podem credenciar utilizadores
            </span>
          )}
        </div>

        {formError && (
          <div className="rounded-lg bg-light-error-container text-light-on-error-container px-4 py-2.5 text-xs font-bold">
            {formError}
          </div>
        )}
        {formSuccess && (
          <div className="rounded-lg bg-success-container text-on-success-container px-4 py-2.5 text-xs font-bold">
            {formSuccess}
          </div>
        )}

        <form onSubmit={handleCreateUser} className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4 items-end">
          <label className="flex flex-col gap-1">
            <span className="text-xs font-bold text-light-on-surface">Nome Completo</span>
            <input
              type="text"
              required
              disabled={!isAdmin}
              placeholder="Ex: João Manuel"
              value={nome}
              onChange={(e) => setNome(e.target.value)}
              className="rounded-lg border border-light-outline-variant bg-white/85 px-3 py-2 text-sm text-light-on-surface disabled:opacity-60"
            />
          </label>

          <label className="flex flex-col gap-1">
            <span className="text-xs font-bold text-light-on-surface">Email</span>
            <input
              type="email"
              required
              disabled={!isAdmin}
              placeholder="operador@zcarpgest.ao"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="rounded-lg border border-light-outline-variant bg-white/85 px-3 py-2 text-sm text-light-on-surface disabled:opacity-60"
            />
          </label>

          <label className="flex flex-col gap-1">
            <span className="text-xs font-bold text-light-on-surface">Função / Perfil</span>
            <select
              value={role}
              disabled={!isAdmin}
              onChange={(e) => setRole(e.target.value as UserRole)}
              className="rounded-lg border border-light-outline-variant bg-white/85 px-3 py-2 text-sm text-light-on-surface disabled:opacity-60"
            >
              {ROLES.map((r) => (
                <option key={r} value={r}>
                  {r}
                </option>
              ))}
            </select>
          </label>

          <label className="flex flex-col gap-1">
            <span className="text-xs font-bold text-light-on-surface flex items-center gap-1">
              <KeyRound className="w-3.5 h-3.5 text-light-secondary" aria-hidden="true" />
              <span>PIN Local (4 dígitos, opc.)</span>
            </span>
            <input
              type="password"
              inputMode="numeric"
              maxLength={4}
              disabled={!isAdmin}
              placeholder="Ex: 4321"
              value={localPin}
              onChange={(e) => setLocalPin(e.target.value.replace(/\D/g, '').slice(0, 4))}
              className="rounded-lg border border-light-outline-variant bg-white/85 px-3 py-2 font-mono text-sm text-light-on-surface tabular-nums disabled:opacity-60"
            />
          </label>

          <button
            type="submit"
            disabled={!isAdmin || submittingUser}
            className="inline-flex items-center justify-center gap-2 px-4 py-2 rounded-lg bg-light-primary text-light-on-primary text-sm font-bold hover:bg-light-primary-container disabled:opacity-50 cursor-pointer h-[38px]"
          >
            <UserPlus className="w-4 h-4" aria-hidden="true" />
            <span>{submittingUser ? 'A credenciar...' : 'Credenciar'}</span>
          </button>
        </form>
      </section>

      {/* Row 3: Accredited Users Directory Table */}
      <section className="glass-surface border border-light-outline-variant/80 rounded-xl p-4 lg:p-6 shadow-sm flex flex-col gap-4">
        <div className="flex items-center justify-between">
          <h2 className="font-headline text-xl font-semibold text-light-on-surface flex items-center gap-2">
            <Users className="w-5 h-5 text-light-primary" aria-hidden="true" />
            <span>Utilizadores Credenciados</span>
          </h2>
          <span className="font-mono text-xs font-bold text-light-on-surface-variant tabular-nums">
            {accreditedUsers.length} utilizador(es)
          </span>
        </div>

        <div className="w-full overflow-x-auto glass-card border border-light-outline-variant/80 rounded-xl">
          <table className="w-full text-left border-collapse">
            <thead className="glass-subtle border-b border-light-outline-variant/80">
              <tr>
                <th scope="col" className="px-4 py-2.5 text-xs font-bold text-light-on-surface-variant">
                  Nome &amp; Email
                </th>
                <th scope="col" className="px-4 py-2.5 text-xs font-bold text-light-on-surface-variant">
                  Perfil / Função
                </th>
                <th scope="col" className="px-4 py-2.5 text-xs font-bold text-light-on-surface-variant text-center">
                  PIN Offline
                </th>
                <th scope="col" className="px-4 py-2.5 text-xs font-bold text-light-on-surface-variant text-center">
                  Estado
                </th>
                <th scope="col" className="px-4 py-2.5 text-xs font-bold text-light-on-surface-variant text-right">
                  Ações
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-light-outline-variant/70">
              {accreditedUsers.map((usr) => {
                const isSelf =
                  usr.email.trim().toLowerCase() === activeSession.email.trim().toLowerCase();
                const isLastActiveAdmin =
                  usr.role === 'Administrador' && usr.estado === 'Ativo' && activeAdminCount <= 1;

                return (
                  <tr key={usr.id} className="hover:bg-white/50 transition-colors">
                    <td className="px-4 py-3">
                      <div className="text-sm font-bold text-light-on-surface flex items-center gap-2">
                        <span>{usr.nome}</span>
                        {isSelf && (
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-light-primary text-light-on-primary">
                            Sessão Atual
                          </span>
                        )}
                      </div>
                      <div className="font-mono text-xs text-light-on-surface-variant">
                        {usr.email}
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      <select
                        aria-label={`Perfil de ${usr.nome}`}
                        disabled={!isAdmin || isLastActiveAdmin}
                        value={usr.role}
                        onChange={(e) =>
                          onUpdateAccreditedUser(usr.id, { role: e.target.value as UserRole })
                        }
                        className="rounded border border-light-outline-variant bg-white/85 px-2.5 py-1 text-xs font-bold text-light-on-surface disabled:opacity-60"
                      >
                        {ROLES.map((r) => (
                          <option key={r} value={r}>
                            {r}
                          </option>
                        ))}
                      </select>
                    </td>
                    <td className="px-4 py-3 text-center">
                      <span
                        className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-bold ${
                          usr.pinEnabled
                            ? 'bg-warning-container text-on-warning-container'
                            : 'bg-offline-container text-on-offline-container'
                        }`}
                      >
                        {usr.pinEnabled ? 'PIN Ativo' : 'Sem PIN'}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-center">
                      <button
                        type="button"
                        disabled={!isAdmin || isSelf || isLastActiveAdmin}
                        onClick={() =>
                          onUpdateAccreditedUser(usr.id, {
                            estado: usr.estado === 'Ativo' ? 'Suspenso' : 'Ativo',
                          })
                        }
                        className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-bold cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed ${
                          usr.estado === 'Ativo'
                            ? 'bg-success-container text-on-success-container'
                            : 'bg-light-error-container text-light-on-error-container'
                        }`}
                      >
                        {usr.estado}
                      </button>
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="inline-flex items-center justify-end gap-1.5">
                        <button
                          type="button"
                          disabled={!isAdmin}
                          onClick={() => openEditUserModal(usr)}
                          title={
                            isAdmin
                              ? 'Editar dados, perfil e PIN do utilizador'
                              : 'Apenas Administradores podem editar utilizadores'
                          }
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-light-outline-variant bg-white/85 text-xs font-bold text-light-primary hover:bg-white disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
                        >
                          <Pencil className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>Editar</span>
                        </button>
                        <button
                          type="button"
                          disabled={!isAdmin || isSelf || isLastActiveAdmin}
                          onClick={() => onDeleteAccreditedUser(usr.id)}
                          title={
                            isSelf
                              ? 'Não pode remover o utilizador da sessão atual'
                              : isLastActiveAdmin
                                ? 'É necessário pelo menos um Administrador ativo'
                                : 'Remover credenciação'
                          }
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-light-outline-variant bg-white/85 text-xs font-bold text-light-error hover:bg-light-error-container disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>Remover</span>
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      {/* Row 4: Wood Species Registration & Catalog */}
      <section className="glass-surface border border-light-outline-variant/80 rounded-xl p-4 lg:p-6 shadow-sm flex flex-col gap-4">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-light-outline-variant/70 pb-3">
          <div>
            <h2 className="font-headline text-xl font-semibold text-light-on-surface flex items-center gap-2">
              <Trees className="w-5 h-5 text-light-secondary" aria-hidden="true" />
              <span>Espécies Florestais Cadastradas</span>
            </h2>
            <p className="text-xs text-light-on-surface-variant mt-0.5">
              Adicione novas espécies madeireiras com custo base de toro, preço serrado e rendimento alvo.
            </p>
          </div>
          <span className="font-mono text-xs font-bold text-light-on-surface-variant tabular-nums">
            {woodSpecies.length} espécie(s)
          </span>
        </div>

        {spError && (
          <div className="rounded-lg bg-light-error-container text-light-on-error-container px-4 py-2 text-xs font-bold">
            {spError}
          </div>
        )}

        <form onSubmit={handleCreateSpecies} className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 items-end">
          <label className="flex flex-col gap-1">
            <span className="text-xs font-bold text-light-on-surface">Nome da Espécie *</span>
            <input
              type="text"
              required
              placeholder="Ex: Pau-Ferro"
              value={spNome}
              onChange={(e) => setSpNome(e.target.value)}
              className="rounded-lg border border-light-outline-variant bg-white/85 px-3 py-2 text-sm text-light-on-surface"
            />
          </label>
          <label className="flex flex-col gap-1">
            <span className="text-xs font-bold text-light-on-surface">Nome Científico</span>
            <input
              type="text"
              placeholder="Ex: Swartzia madagascariensis"
              value={spCientifico}
              onChange={(e) => setSpCientifico(e.target.value)}
              className="rounded-lg border border-light-outline-variant bg-white/85 px-3 py-2 text-sm italic text-light-on-surface"
            />
          </label>
          <label className="flex flex-col gap-1">
            <span className="text-xs font-bold text-light-on-surface">Custo Toro (Kz/m³)</span>
            <input
              type="number"
              min="0"
              step="1000"
              value={spLogCost}
              onChange={(e) => setSpLogCost(e.target.value)}
              className="rounded-lg border border-light-outline-variant bg-white/85 px-3 py-2 font-mono text-sm text-light-on-surface tabular-nums"
            />
          </label>
          <label className="flex flex-col gap-1">
            <span className="text-xs font-bold text-light-on-surface">Preço Serrado (Kz/m³)</span>
            <input
              type="number"
              min="0"
              step="1000"
              value={spSawnPrice}
              onChange={(e) => setSpSawnPrice(e.target.value)}
              className="rounded-lg border border-light-outline-variant bg-white/85 px-3 py-2 font-mono text-sm text-light-on-surface tabular-nums"
            />
          </label>
          <div className="flex gap-2">
            <label className="flex flex-col gap-1 flex-1">
              <span className="text-xs font-bold text-light-on-surface">Alvo (%)</span>
              <input
                type="number"
                min="10"
                max="100"
                step="0.5"
                value={spTargetYield}
                onChange={(e) => setSpTargetYield(e.target.value)}
                className="rounded-lg border border-light-outline-variant bg-white/85 px-3 py-2 font-mono text-sm text-light-on-surface tabular-nums w-full"
              />
            </label>
            <button
              type="submit"
              disabled={submittingSpecies}
              className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-lg bg-light-primary text-light-on-primary text-xs font-bold hover:bg-light-primary-container disabled:opacity-50 cursor-pointer h-[38px] shrink-0"
            >
              <Plus className="w-4 h-4" aria-hidden="true" />
              <span>{submittingSpecies ? 'A guardar...' : 'Adicionar'}</span>
            </button>
          </div>
        </form>

        <div className="w-full overflow-x-auto glass-card border border-light-outline-variant/80 rounded-xl">
          <table className="w-full text-left border-collapse">
            <thead className="glass-subtle border-b border-light-outline-variant/80">
              <tr>
                <th scope="col" className="px-4 py-2.5 text-xs font-bold text-light-on-surface-variant">
                  Espécie &amp; Nome Científico
                </th>
                <th scope="col" className="px-4 py-2.5 text-xs font-bold text-light-on-surface-variant text-right">
                  Custo Toro Base
                </th>
                <th scope="col" className="px-4 py-2.5 text-xs font-bold text-light-on-surface-variant text-right">
                  Preço Serrado Base
                </th>
                <th scope="col" className="px-4 py-2.5 text-xs font-bold text-light-on-surface-variant text-right">
                  Rendimento Alvo
                </th>
                <th scope="col" className="px-4 py-2.5 text-xs font-bold text-light-on-surface-variant text-right">
                  Ações
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-light-outline-variant/70">
              {woodSpecies.map((sp) => (
                <tr key={sp.id} className="hover:bg-white/50 transition-colors">
                  <td className="px-4 py-3">
                    <div className="text-sm font-bold text-light-on-surface">{sp.nome}</div>
                    <div className="text-xs italic text-light-on-surface-variant">
                      {sp.nomeCientifico || 'Sem designação científica'}
                    </div>
                  </td>
                  <td className="px-4 py-3 text-right font-mono text-xs font-semibold text-light-on-surface tabular-nums">
                    {formatAoa(sp.defaultLogCostAoaPerM3)} / m³
                  </td>
                  <td className="px-4 py-3 text-right font-mono text-xs font-semibold text-light-primary tabular-nums">
                    {formatAoa(sp.defaultSawnPriceAoaPerM3)} / m³
                  </td>
                  <td className="px-4 py-3 text-right font-mono text-xs font-bold text-success tabular-nums">
                    {formatPct(sp.targetYieldPct)}
                  </td>
                  <td className="px-4 py-3 text-right">
                    <button
                      type="button"
                      disabled={woodSpecies.length <= 1}
                      onClick={() => onDeleteWoodSpecies(sp.id)}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-light-outline-variant bg-white/85 text-xs font-bold text-light-error hover:bg-light-error-container disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Remover</span>
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Edit Accredited User Modal */}
      {editingUser && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="edit-user-modal-title"
        >
          <div className="w-full max-w-lg rounded-2xl glass-surface border border-white/70 p-6 shadow-2xl">
            <div className="flex items-start justify-between gap-4 pb-3 border-b border-light-outline-variant/80">
              <div>
                <h3 id="edit-user-modal-title" className="font-headline text-lg font-bold text-light-on-surface">
                  Editar Utilizador Credenciado
                </h3>
                <p className="text-xs text-light-on-surface-variant mt-0.5">
                  Atualize os dados, permissões ou PIN local de acesso offline.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEditingUser(null)}
                aria-label="Fechar janela de edição"
                className="p-1.5 rounded text-light-on-surface-variant hover:bg-white/70 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {editError && (
              <div className="mt-4 rounded-lg bg-light-error-container text-light-on-error-container px-4 py-2.5 text-xs font-bold">
                {editError}
              </div>
            )}

            <form onSubmit={handleSaveEditedUser} className="mt-4 flex flex-col gap-4">
              <label className="flex flex-col gap-1">
                <span className="text-xs font-bold text-light-on-surface">Nome Completo</span>
                <input
                  type="text"
                  required
                  value={editNome}
                  onChange={(e) => setEditNome(e.target.value)}
                  className="rounded-lg border border-light-outline-variant bg-white/90 px-3 py-2 text-sm text-light-on-surface focus:border-light-primary focus:outline-none"
                />
              </label>

              <label className="flex flex-col gap-1">
                <span className="text-xs font-bold text-light-on-surface">Email</span>
                <input
                  type="email"
                  required
                  value={editEmail}
                  onChange={(e) => setEditEmail(e.target.value)}
                  className="rounded-lg border border-light-outline-variant bg-white/90 px-3 py-2 text-sm text-light-on-surface focus:border-light-primary focus:outline-none"
                />
              </label>

              {(() => {
                const isEditingSelf =
                  editingUser.email.trim().toLowerCase() === activeSession.email.trim().toLowerCase();
                const isEditingLastAdmin =
                  editingUser.role === 'Administrador' &&
                  editingUser.estado === 'Ativo' &&
                  activeAdminCount <= 1;

                return (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <label className="flex flex-col gap-1">
                      <span className="text-xs font-bold text-light-on-surface">Função / Perfil</span>
                      <select
                        value={editRole}
                        disabled={isEditingLastAdmin}
                        onChange={(e) => setEditRole(e.target.value as UserRole)}
                        className="rounded-lg border border-light-outline-variant bg-white/90 px-3 py-2 text-sm text-light-on-surface disabled:opacity-60"
                      >
                        {ROLES.map((r) => (
                          <option key={r} value={r}>
                            {r}
                          </option>
                        ))}
                      </select>
                    </label>

                    <label className="flex flex-col gap-1">
                      <span className="text-xs font-bold text-light-on-surface">Estado</span>
                      <select
                        value={editEstado}
                        disabled={isEditingSelf || isEditingLastAdmin}
                        onChange={(e) => setEditEstado(e.target.value as UserStatus)}
                        className="rounded-lg border border-light-outline-variant bg-white/90 px-3 py-2 text-sm text-light-on-surface disabled:opacity-60"
                      >
                        <option value="Ativo">Ativo</option>
                        <option value="Suspenso">Suspenso</option>
                      </select>
                    </label>
                  </div>
                );
              })()}

              <div className="rounded-xl border border-light-outline-variant/80 bg-white/70 p-3.5 flex flex-col gap-3">
                <label className="flex items-center gap-2 text-xs font-bold text-light-on-surface cursor-pointer">
                  <input
                    type="checkbox"
                    checked={editPinEnabled}
                    onChange={(e) => {
                      const next = e.target.checked;
                      setEditPinEnabled(next);
                      if (!next) setEditPin('');
                    }}
                    className="rounded border-light-outline-variant accent-light-primary"
                  />
                  <span>Exigir PIN Local de 4 dígitos no acesso offline</span>
                </label>

                {editPinEnabled && (
                  <label className="flex flex-col gap-1">
                    <span className="text-xs font-bold text-light-on-surface flex items-center gap-1">
                      <KeyRound className="w-3.5 h-3.5 text-light-secondary" aria-hidden="true" />
                      <span>Novo PIN (4 dígitos numéricos)</span>
                    </span>
                    <input
                      type="text"
                      inputMode="numeric"
                      maxLength={4}
                      required
                      placeholder="Ex: 1234"
                      value={editPin}
                      onChange={(e) => setEditPin(e.target.value.replace(/\D/g, '').slice(0, 4))}
                      className="rounded-lg border border-light-outline-variant bg-white px-3 py-2 font-mono text-sm tracking-[0.3em] text-light-on-surface tabular-nums focus:border-light-primary focus:outline-none"
                    />
                  </label>
                )}
              </div>

              <div className="mt-2 flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setEditingUser(null)}
                  className="px-4 py-2 rounded-lg border border-light-outline-variant bg-white/85 text-sm font-bold text-light-on-surface hover:bg-white cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={savingEditUser}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-light-primary text-light-on-primary text-sm font-bold hover:bg-light-primary-container disabled:opacity-50 cursor-pointer"
                >
                  <CheckCircle2 className="w-4 h-4" aria-hidden="true" />
                  <span>{savingEditUser ? 'A guardar...' : 'Guardar Alterações'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
