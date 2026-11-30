import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  BarChart3,
  ChevronDown,
  Cloud,
  CloudOff,
  Coins,
  FileSpreadsheet,
  FileText,
  Hammer,
  LayoutDashboard,
  Leaf,
  LogOut,
  Menu,
  Package,
  RefreshCw,
  Search,
  Settings,
  ShieldCheck,
  Trees,
  Truck,
  Upload,
  UserCircle2,
  X,
} from 'lucide-react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import {
  db as dexieDb,
  getAppSettings,
  insertNewItemsWithoutDuplicates,
  seedInitialDataIfEmpty,
  updateAppSettings,
} from './db/dexieDb';
import {
  auth,
  deleteAccreditedUserFromFirestore,
  deleteClientFromFirestore,
  deleteWoodSpeciesFromFirestore,
  isFirebaseConfigured,
  signInWithGoogle,
  signOutFirebase,
  syncWithFirestore,
  testConnection,
} from './firebase/firebaseClient';
import { useOnlineStatus } from './hooks/useOnlineStatus';
import { usePWAInstall } from './hooks/usePWAInstall';
import type {
  AccreditedUser,
  ActiveSession,
  ClientRecord,
  LogIntake,
  NavSection,
  ParsedImportResult,
  ProductionBatch,
  SaleOrder,
  SaleStatus,
  StockItem,
  SyncBadgeState,
  WoodSpeciesRecord,
} from './types/sawmill';
import {
  DEFAULT_EXCHANGE_RATE,
  WOOD_SPECIES_CATALOG,
  formatDatePt,
  generateFirestoreSafeId,
  roundTo,
} from './utils/calculations';
import { exportWorkbookToXlsx } from './utils/xlsxService';
import { exportFullOperationalPdf, preloadPdfLogo } from './utils/pdfService';
import { ErrorBoundary } from './components/ErrorBoundary';
import { PWAInstallButton } from './components/PWAInstallButton';
import { ImportExportModal } from './components/ImportExportModal';
import { NewSaleModal } from './components/NewSaleModal';
import { NewSpeciesModal } from './components/NewSpeciesModal';
import { LoginView } from './components/LoginView';
import { DashboardView } from './components/views/DashboardView';
import { IntakeProductionView } from './components/views/IntakeProductionView';
import { StockView } from './components/views/StockView';
import { SpeciesView } from './components/views/SpeciesView';
import { SalesClientsView } from './components/views/SalesClientsView';
import { ReportsView } from './components/views/ReportsView';
import { SettingsView } from './components/views/SettingsView';

const ACTIVE_SESSION_KEY = 'zcarp_active_session_v1';

function readStoredSession(): ActiveSession | null {
  try {
    if (typeof localStorage === 'undefined') return null;
    const raw = localStorage.getItem(ACTIVE_SESSION_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as ActiveSession;
    if (parsed && parsed.email && parsed.nome && parsed.role) {
      return parsed;
    }
    return null;
  } catch {
    return null;
  }
}

function persistSession(session: ActiveSession | null): void {
  if (typeof localStorage === 'undefined') return;
  if (!session) {
    localStorage.removeItem(ACTIVE_SESSION_KEY);
  } else {
    localStorage.setItem(ACTIVE_SESSION_KEY, JSON.stringify(session));
  }
}

function SawmillAppShell() {
  const isOnline = useOnlineStatus();

  const [activeSession, setActiveSession] = useState<ActiveSession | null>(() => readStoredSession());
  const isAdmin = activeSession?.role === 'Administrador';
  const pwaInstall = usePWAInstall(isAdmin);
  const [authError, setAuthError] = useState<string | null>(null);
  const [accountMenuOpen, setAccountMenuOpen] = useState(false);
  const accountMenuRef = useRef<HTMLDivElement>(null);

  const [activeSection, setActiveSection] = useState<NavSection>('dashboard');
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');

  const [sawmillName, setSawmillName] = useState('Zcarp Gest');
  const [exchangeRate, setExchangeRate] = useState<number>(DEFAULT_EXCHANGE_RATE);
  const [exchangeRateInput, setExchangeRateInput] = useState<string>(
    DEFAULT_EXCHANGE_RATE.toFixed(2)
  );
  const [lastSyncIso, setLastSyncIso] = useState<string | null>(null);

  const [logIntakes, setLogIntakes] = useState<LogIntake[]>([]);
  const [productions, setProductions] = useState<ProductionBatch[]>([]);
  const [stockItems, setStockItems] = useState<StockItem[]>([]);
  const [sales, setSales] = useState<SaleOrder[]>([]);
  const [accreditedUsers, setAccreditedUsers] = useState<AccreditedUser[]>([]);
  const [clients, setClients] = useState<ClientRecord[]>([]);
  const [woodSpecies, setWoodSpecies] = useState<WoodSpeciesRecord[]>([]);
  const [loadingDb, setLoadingDb] = useState(true);

  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [isSyncing, setIsSyncing] = useState(false);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  const [ioModalOpen, setIoModalOpen] = useState(false);
  const [ioModalTab, setIoModalTab] = useState<'import' | 'export'>('import');
  const [newSaleModalOpen, setNewSaleModalOpen] = useState(false);
  const [newSpeciesModalOpen, setNewSpeciesModalOpen] = useState(false);
  const [preselectedStockId, setPreselectedStockId] = useState<string | null>(null);

  const showToast = useCallback((msg: string) => {
    setToastMessage(msg);
    setTimeout(() => {
      setToastMessage((prev) => (prev === msg ? null : prev));
    }, 4500);
  }, []);

  const refreshLocalData = useCallback(async () => {
    const [settings, logs, prods, stocks, allSales, users, allClients, allSpecies] = await Promise.all([
      getAppSettings(),
      dexieDb.logIntakes.toArray(),
      dexieDb.productions.toArray(),
      dexieDb.stockItems.toArray(),
      dexieDb.sales.toArray(),
      dexieDb.accreditedUsers.toArray(),
      dexieDb.clients.toArray(),
      dexieDb.woodSpecies.toArray(),
    ]);
    setSawmillName(settings.sawmillName);
    setExchangeRate(settings.exchangeRate);
    setExchangeRateInput(settings.exchangeRate.toFixed(2));
    setLastSyncIso(settings.lastSyncIso);

    setLogIntakes(logs.sort((a, b) => b.dataEntrada.localeCompare(a.dataEntrada)));
    setProductions(prods.sort((a, b) => b.dataProducao.localeCompare(a.dataProducao)));
    setStockItems(stocks.sort((a, b) => b.volumeM3 - a.volumeM3));
    setSales(allSales.sort((a, b) => b.dataVenda.localeCompare(a.dataVenda)));
    setAccreditedUsers(users.sort((a, b) => a.nome.localeCompare(b.nome)));
    setClients(allClients.sort((a, b) => a.nome.localeCompare(b.nome)));
    setWoodSpecies(allSpecies.sort((a, b) => a.nome.localeCompare(b.nome)));
  }, []);

  // Close account dropdown when clicking outside
  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (accountMenuRef.current && !accountMenuRef.current.contains(event.target as Node)) {
        setAccountMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  // Boot sequence: preload PDF logo, seed IndexedDB, test Firestore connection, subscribe to auth
  useEffect(() => {
    let mounted = true;
    preloadPdfLogo();
    (async () => {
      try {
        await seedInitialDataIfEmpty();
        if (mounted) await refreshLocalData();
      } catch (err) {
        console.error('Erro ao inicializar base de dados local:', err);
        if (mounted) {
          const nowIso = new Date().toISOString();
          setAccreditedUsers((prev) =>
            prev.length > 0
              ? prev
              : [
                  {
                    id: 'usr_admin_principal',
                    nome: 'Administrador Zcarp',
                    email: 'acfernandes.ia@gmail.com',
                    role: 'Administrador',
                    estado: 'Ativo',
                    pinEnabled: false,
                    syncStatus: 'pending',
                    createdAtIso: nowIso,
                    updatedAtIso: nowIso,
                  },
                ]
          );
        }
      } finally {
        if (mounted) setLoadingDb(false);
      }
      await testConnection();
    })();

    const unsub = auth
      ? onAuthStateChanged(auth, (user) => {
          if (mounted) setFirebaseUser(user);
        })
      : () => {};

    return () => {
      mounted = false;
      unsub();
    };
  }, [refreshLocalData]);

  const runCloudSync = useCallback(
    async (userOverride?: User | null) => {
      const targetUser = userOverride ?? firebaseUser;
      if (!targetUser || !isOnline || isSyncing) return;
      setIsSyncing(true);
      try {
        const { pushed, pulled } = await syncWithFirestore(targetUser);
        await refreshLocalData();
        if (pushed > 0 || pulled > 0) {
          showToast(`Sincronizado: ${pushed} enviado(s), ${pulled} recebido(s).`);
        }
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Falha na sincronização cloud.';
        if (msg === 'FIRESTORE_OFFLINE') {
          showToast('Servidor Cloud indisponível; dados guardados localmente.');
        } else {
          showToast(msg.length > 140 ? 'Erro de sincronização Firestore.' : msg);
        }
      } finally {
        setIsSyncing(false);
      }
    },
    [firebaseUser, isOnline, isSyncing, refreshLocalData, showToast]
  );

  // Automatic sync when coming back online or signing in
  useEffect(() => {
    if (isOnline && firebaseUser && activeSession) {
      runCloudSync(firebaseUser);
    }
  }, [isOnline, firebaseUser, activeSession]); // eslint-disable-line react-hooks/exhaustive-deps

  const handleExchangeRateChange = async (raw: string) => {
    setExchangeRateInput(raw);
    const parsed = parseFloat(raw);
    if (Number.isFinite(parsed) && parsed > 0) {
      setExchangeRate(parsed);
      await updateAppSettings({ exchangeRate: parsed });
    }
  };

  const handleGoogleSignIn = async () => {
    setAuthError(null);
    try {
      const user = await signInWithGoogle();
      const emailLower = (user.email || '').trim().toLowerCase();
      const existingList = await dexieDb.accreditedUsers.toArray();
      let matched = existingList.find((u) => u.email.trim().toLowerCase() === emailLower);

      if (matched && matched.estado === 'Suspenso') {
        await signOutFirebase();
        const msg = 'Acesso suspenso para este utilizador. Contacte o Administrador.';
        setAuthError(msg);
        showToast(msg);
        return;
      }

      if (!matched && emailLower) {
        const nowIso = new Date().toISOString();
        matched = {
          id: generateFirestoreSafeId('usr'),
          nome: user.displayName || emailLower.split('@')[0] || 'Administrador',
          email: emailLower,
          role: 'Administrador',
          estado: 'Ativo',
          pinEnabled: false,
          syncStatus: 'pending',
          createdAtIso: nowIso,
          updatedAtIso: nowIso,
        };
        await dexieDb.accreditedUsers.put(matched);
      }

      const nextSession: ActiveSession = {
        mode: 'google',
        uid: user.uid,
        nome: matched?.nome || user.displayName || 'Utilizador Google',
        email: matched?.email || user.email || '',
        role: matched?.role || 'Administrador',
      };
      setActiveSession(nextSession);
      persistSession(nextSession);
      await refreshLocalData();
      showToast(`Sessão iniciada como ${nextSession.nome}`);
      await runCloudSync(user);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Não foi possível autenticar com Google.';
      setAuthError(msg);
      showToast(msg);
    }
  };

  const handleLocalLogin = (user: AccreditedUser, pin?: string): string | null => {
    setAuthError(null);
    if (user.estado !== 'Ativo') {
      return 'Este utilizador encontra-se suspenso.';
    }
    if (user.pinEnabled && (pin || '') !== (user.localPin || '')) {
      return 'PIN local incorreto. Verifique os 4 dígitos e tente novamente.';
    }
    const nextSession: ActiveSession = {
      mode: 'local',
      nome: user.nome,
      email: user.email,
      role: user.role,
    };
    setActiveSession(nextSession);
    persistSession(nextSession);
    showToast(`Bem-vindo, ${user.nome} (${user.role}).`);
    return null;
  };

  const handleLogout = async () => {
    setAccountMenuOpen(false);
    setSidebarOpen(false);
    setAuthError(null);
    if (firebaseUser) {
      try {
        await signOutFirebase();
      } catch {
        // Ignore offline signout edge errors
      }
    }
    persistSession(null);
    setActiveSession(null);
    setActiveSection('dashboard');
    showToast('Sessão terminada com sucesso.');
  };

  const handleUpdateGeneralSettings = async (nextName: string, nextRate: number) => {
    const updated = await updateAppSettings({
      sawmillName: nextName,
      exchangeRate: nextRate,
    });
    setSawmillName(updated.sawmillName);
    setExchangeRate(updated.exchangeRate);
    setExchangeRateInput(updated.exchangeRate.toFixed(2));
    showToast('Definições da serração atualizadas.');
    if (isOnline && firebaseUser) {
      await runCloudSync();
    }
  };

  const handleAddAccreditedUser = async (user: AccreditedUser) => {
    await dexieDb.accreditedUsers.put(user);
    await refreshLocalData();
    showToast(`Utilizador ${user.nome} credenciado.`);
    if (isOnline && firebaseUser) {
      await runCloudSync();
    }
  };

  const handleUpdateAccreditedUser = async (
    userId: string,
    patch: Partial<AccreditedUser>
  ) => {
    const existing = await dexieDb.accreditedUsers.get(userId);
    await dexieDb.accreditedUsers.update(userId, {
      ...patch,
      syncStatus: 'pending',
      updatedAtIso: new Date().toISOString(),
    });
    if (
      existing &&
      activeSession &&
      existing.email.trim().toLowerCase() === activeSession.email.trim().toLowerCase()
    ) {
      const updatedSession: ActiveSession = {
        ...activeSession,
        nome: patch.nome ?? activeSession.nome,
        email: patch.email ?? activeSession.email,
        role: patch.role ?? activeSession.role,
      };
      setActiveSession(updatedSession);
      persistSession(updatedSession);
    }
    await refreshLocalData();
    showToast('Dados do utilizador atualizados.');
    if (isOnline && firebaseUser) {
      await runCloudSync();
    }
  };

  const handleDeleteAccreditedUser = async (userId: string) => {
    await dexieDb.accreditedUsers.delete(userId);
    await refreshLocalData();
    if (isOnline && firebaseUser) {
      try {
        await deleteAccreditedUserFromFirestore(firebaseUser, userId);
      } catch {
        // Record might not exist on cloud yet
      }
    }
    showToast('Credenciação de utilizador removida.');
  };

  const handleAddClient = async (client: ClientRecord) => {
    await dexieDb.clients.put(client);
    await refreshLocalData();
    showToast(`Cliente "${client.nome}" cadastrado.`);
    if (isOnline && firebaseUser) {
      await runCloudSync();
    }
  };

  const handleDeleteClient = async (clientId: string) => {
    await dexieDb.clients.delete(clientId);
    await refreshLocalData();
    if (isOnline && firebaseUser) {
      try {
        await deleteClientFromFirestore(firebaseUser, clientId);
      } catch {
        // Ignore if not yet synced
      }
    }
    showToast('Cliente removido da carteira.');
  };

  const handleAddWoodSpecies = async (species: WoodSpeciesRecord) => {
    await dexieDb.woodSpecies.put(species);
    await refreshLocalData();
    showToast(`Espécie "${species.nome}" cadastrada.`);
    if (isOnline && firebaseUser) {
      await runCloudSync();
    }
  };

  const handleDeleteWoodSpecies = async (speciesId: string) => {
    await dexieDb.woodSpecies.delete(speciesId);
    await refreshLocalData();
    if (isOnline && firebaseUser) {
      try {
        await deleteWoodSpeciesFromFirestore(firebaseUser, speciesId);
      } catch {
        // Ignore if not yet synced
      }
    }
    showToast('Espécie removida do catálogo.');
  };

  const handleAddLogIntake = async (item: LogIntake) => {
    await dexieDb.logIntakes.put(item);
    await refreshLocalData();
    showToast(`Lote ${item.loteCode} registado (${item.volumeM3.toFixed(2)} m³).`);
    if (isOnline && firebaseUser) {
      await runCloudSync();
    }
  };

  const handleAddProduction = async (item: ProductionBatch, addToStock: boolean) => {
    const nowIso = new Date().toISOString();
    await dexieDb.transaction(
      'rw',
      [dexieDb.productions, dexieDb.stockItems, dexieDb.logIntakes],
      async () => {
        await dexieDb.productions.put(item);

        // Mark referenced log intake as Processado if matched
        if (item.sourceLogLoteCode) {
          const matchedLog = await dexieDb.logIntakes
            .where('loteCode')
            .equals(item.sourceLogLoteCode)
            .first();
          if (matchedLog && matchedLog.estado !== 'Processado') {
            await dexieDb.logIntakes.update(matchedLog.id, {
              estado: 'Processado',
              syncStatus: 'pending',
              updatedAtIso: nowIso,
            });
          }
        }

        // Increment or create stock item
        if (addToStock) {
          const bitolaLabel = `${item.espessuraMm} × ${item.larguraMm} × ${item.comprimentoMm}`;
          const existingStock = (await dexieDb.stockItems.toArray()).find(
            (s) =>
              s.especie.toLowerCase() === item.especie.toLowerCase() &&
              s.bitolaLabel === bitolaLabel
          );

          if (existingStock) {
            const nextVol = roundTo(existingStock.volumeM3 + item.volumeSerradoM3, 2);
            const nextPecas = existingStock.pecas + item.pecas;
            await dexieDb.stockItems.update(existingStock.id, {
              pecas: nextPecas,
              volumeM3: nextVol,
              valorStockAoa: roundTo(nextVol * existingStock.precoUnitarioAoa, 2),
              syncStatus: 'pending',
              updatedAtIso: nowIso,
            });
          } else {
            const price =
              woodSpecies.find((c) => c.nome.toLowerCase() === item.especie.toLowerCase())
                ?.defaultSawnPriceAoaPerM3 ??
              WOOD_SPECIES_CATALOG.find((c) => c.name.toLowerCase() === item.especie.toLowerCase())
                ?.defaultSawnPriceAoaPerM3 ??
              220000;
            const sku = `STK-${item.especie.slice(0, 3).toUpperCase()}-${item.espessuraMm}${item.larguraMm}`;
            await dexieDb.stockItems.put({
              id: generateFirestoreSafeId('stk'),
              sku,
              especie: item.especie,
              produto: item.produto,
              espessuraMm: item.espessuraMm,
              larguraMm: item.larguraMm,
              comprimentoMm: item.comprimentoMm,
              bitolaLabel,
              pecas: item.pecas,
              volumeM3: item.volumeSerradoM3,
              precoUnitarioAoa: price,
              valorStockAoa: roundTo(item.volumeSerradoM3 * price, 2),
              localizacao: 'Armazém A',
              syncStatus: 'pending',
              createdAtIso: nowIso,
              updatedAtIso: nowIso,
            });
          }
        }
      }
    );

    await refreshLocalData();
    showToast(
      `Produção ${item.loteCode} registada (${item.volumeSerradoM3.toFixed(2)} m³ • ${item.rendimentoPct.toFixed(1)}%).`
    );
    if (isOnline && firebaseUser) {
      await runCloudSync();
    }
  };

  const handleCreateSale = async (
    sale: SaleOrder,
    deductStockId: string,
    deductM3: number,
    deductPecas: number
  ) => {
    const nowIso = new Date().toISOString();
    await dexieDb.transaction('rw', [dexieDb.sales, dexieDb.stockItems], async () => {
      await dexieDb.sales.put(sale);
      if (deductStockId) {
        const stk = await dexieDb.stockItems.get(deductStockId);
        if (stk) {
          const nextVol = roundTo(Math.max(0, stk.volumeM3 - deductM3), 2);
          const nextPecas = Math.max(0, stk.pecas - deductPecas);
          await dexieDb.stockItems.update(stk.id, {
            volumeM3: nextVol,
            pecas: nextPecas,
            valorStockAoa: roundTo(nextVol * stk.precoUnitarioAoa, 2),
            syncStatus: 'pending',
            updatedAtIso: nowIso,
          });
        }
      }
    });

    await refreshLocalData();
    showToast(`Venda ${sale.faturaCode} registada para ${sale.clienteNome}.`);
    if (isOnline && firebaseUser) {
      await runCloudSync();
    }
  };

  const handleUpdateSaleStatus = async (saleId: string, nextStatus: SaleStatus) => {
    await dexieDb.sales.update(saleId, {
      estado: nextStatus,
      syncStatus: 'pending',
      updatedAtIso: new Date().toISOString(),
    });
    await refreshLocalData();
    showToast(`Estado da fatura atualizado para "${nextStatus}".`);
    if (isOnline && firebaseUser) {
      await runCloudSync();
    }
  };

  const handleConfirmImport = async (parsed: ParsedImportResult) => {
    const res = await insertNewItemsWithoutDuplicates({
      logIntakes: parsed.logIntakes
        .filter((r) => !r.isDuplicate && !r.error)
        .map((r) => r.item),
      productions: parsed.productions
        .filter((r) => !r.isDuplicate && !r.error)
        .map((r) => r.item),
      stockItems: parsed.stockItems
        .filter((r) => !r.isDuplicate && !r.error)
        .map((r) => r.item),
      sales: parsed.sales
        .filter((r) => !r.isDuplicate && !r.error)
        .map((r) => r.item),
    });

    if (parsed.detectedExchangeRate) {
      setExchangeRate(parsed.detectedExchangeRate);
      setExchangeRateInput(parsed.detectedExchangeRate.toFixed(2));
      await updateAppSettings({ exchangeRate: parsed.detectedExchangeRate });
    }

    await refreshLocalData();
    if (isOnline && firebaseUser) {
      await runCloudSync();
    }
    return res;
  };

  const pendingSyncCount = useMemo(() => {
    return (
      logIntakes.filter((r) => r.syncStatus === 'pending').length +
      productions.filter((r) => r.syncStatus === 'pending').length +
      stockItems.filter((r) => r.syncStatus === 'pending').length +
      sales.filter((r) => r.syncStatus === 'pending').length +
      accreditedUsers.filter((r) => r.syncStatus === 'pending').length +
      clients.filter((r) => r.syncStatus === 'pending').length +
      woodSpecies.filter((r) => r.syncStatus === 'pending').length
    );
  }, [logIntakes, productions, stockItems, sales, accreditedUsers, clients, woodSpecies]);

  const badgeState: SyncBadgeState = !isOnline
    ? 'offline'
    : isSyncing
      ? 'syncing'
      : 'online';

  const nextInvoiceCode = useMemo(() => {
    const nextNum = 120 + sales.length;
    return `#VD-2026-${String(nextNum).padStart(3, '0')}`;
  }, [sales.length]);

  const navItems: Array<{ id: NavSection; label: string; icon: React.ReactNode }> = [
    { id: 'dashboard', label: 'Dashboard / Resumo', icon: <LayoutDashboard className="w-5 h-5" /> },
    { id: 'intake', label: 'Entrada de Toros', icon: <Trees className="w-5 h-5" /> },
    { id: 'production', label: 'Produção / Corte', icon: <Hammer className="w-5 h-5" /> },
    { id: 'stock', label: 'Stock de Madeira', icon: <Package className="w-5 h-5" /> },
    { id: 'species', label: 'Espécies de Madeira', icon: <Leaf className="w-5 h-5" /> },
    { id: 'sales', label: 'Vendas & Clientes', icon: <Truck className="w-5 h-5" /> },
    { id: 'reports', label: 'Relatórios', icon: <BarChart3 className="w-5 h-5" /> },
    { id: 'settings', label: 'Definições', icon: <Settings className="w-5 h-5" /> },
  ];

  const openIoModal = (tab: 'import' | 'export') => {
    setIoModalTab(tab);
    setIoModalOpen(true);
  };

  const lastSyncLabel = lastSyncIso
    ? `Última sinc.: ${formatDatePt(lastSyncIso)}`
    : 'Armazenamento local ativo';

  if (loadingDb) {
    return (
      <div className="min-h-screen wood-backdrop flex items-center justify-center p-6">
        <div className="glass-surface border border-white/60 rounded-2xl p-8 text-center text-sm font-bold text-light-on-surface shadow-xl">
          A carregar base de dados local IndexedDB...
        </div>
      </div>
    );
  }

  if (!activeSession) {
    return (
      <>
        <LoginView
          sawmillName={sawmillName}
          isOnline={isOnline}
          accreditedUsers={accreditedUsers}
          onGoogleLogin={handleGoogleSignIn}
          onLocalLogin={handleLocalLogin}
          authError={authError}
        />
        {toastMessage && (
          <div
            role="status"
            className="fixed bottom-4 right-4 z-50 max-w-sm rounded-lg bg-light-primary text-light-on-primary px-4 py-2.5 text-xs font-bold shadow-xl border border-light-primary-container"
          >
            {toastMessage}
          </div>
        )}
      </>
    );
  }

  return (
    <div className="min-h-screen flex flex-col wood-backdrop">
      {/* Top Utility Bar */}
      <header className="sticky top-0 z-30 glass-surface border-b border-light-outline-variant/80 shadow-sm px-4 lg:px-6 py-2">
        <div className="flex flex-wrap items-center justify-between gap-3">
          {/* Brand & Mobile Drawer Trigger */}
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={() => setSidebarOpen((v) => !v)}
              aria-label="Abrir menu de navegação"
              className="lg:hidden inline-flex items-center justify-center w-10 h-10 rounded-lg bg-white/80 border border-light-outline-variant text-light-on-surface hover:bg-white cursor-pointer"
            >
              <Menu className="w-5 h-5" aria-hidden="true" />
            </button>
            <div className="flex items-center gap-2.5">
              <img
                src={`${import.meta.env.BASE_URL}assets/aistudio/Lgtp_ZC_01_36e3ef70.jpg`}
                alt="Logotipo Zcarp Gest"
                referrerPolicy="no-referrer"
                className="w-10 h-10 object-contain rounded-lg bg-white p-0.5 border border-light-outline-variant shadow-sm shrink-0"
              />
              <div>
                <div className="font-headline text-base font-bold text-light-on-surface leading-tight whitespace-nowrap">
                  {sawmillName}
                </div>
                <div className="text-xs text-light-on-surface-variant whitespace-nowrap">
                  Gestão de Serração • PWA
                </div>
              </div>
            </div>
          </div>

          {/* Quick Search */}
          <div className="hidden xl:flex flex-1 max-w-xs">
            <label className="relative flex items-center w-full">
              <Search
                className="w-4 h-4 absolute left-3 text-light-outline pointer-events-none"
                aria-hidden="true"
              />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Pesquisar lote, espécie ou cliente..."
                className="w-full rounded-lg border border-light-outline-variant bg-white/85 pl-9 pr-3 py-1.5 text-sm text-light-on-surface placeholder:text-light-outline focus:border-light-primary focus:outline-none"
              />
            </label>
          </div>

          {/* Exchange Rate, Sync, Import/Export & Login Account Menu */}
          <div className="flex flex-wrap items-center gap-2">
            {/* Editable Persistent Exchange Rate Setting */}
            <div className="flex items-center gap-1.5 bg-white/85 border border-light-outline-variant rounded-lg px-2.5 py-1 shadow-sm">
              <Coins className="w-4 h-4 text-light-secondary shrink-0" aria-hidden="true" />
              <span className="text-xs font-bold text-light-on-surface-variant whitespace-nowrap">
                1 USD =
              </span>
              <input
                type="number"
                value={exchangeRateInput}
                onChange={(e) => handleExchangeRateChange(e.target.value)}
                step="0.50"
                min="1"
                aria-label="Taxa de câmbio USD para Kwanza"
                className="w-20 border-0 border-b border-light-outline-variant bg-transparent p-0 text-right font-mono text-sm font-semibold text-light-on-surface focus:border-light-primary focus:outline-none tabular-nums"
              />
              <span className="font-mono text-xs text-light-on-surface-variant">Kz</span>
            </div>

            {/* Live Online / Offline / Syncing Badge */}
            <button
              type="button"
              onClick={() => {
                if (!isFirebaseConfigured) {
                  showToast('Modo local ativo (configure VITE_FIREBASE_* para Cloud Sync).');
                } else if (isOnline && firebaseUser) {
                  runCloudSync();
                } else if (isOnline && !firebaseUser) {
                  handleGoogleSignIn();
                }
              }}
              title={
                !isFirebaseConfigured
                  ? 'Armazenamento local IndexedDB ativo'
                  : firebaseUser
                    ? 'Clique para sincronizar agora'
                    : 'Clique para ligar a sincronização cloud Google/Firebase'
              }
              role="status"
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-bold whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                badgeState === 'online'
                  ? 'bg-success-container text-on-success-container'
                  : badgeState === 'syncing'
                    ? 'bg-warning-container text-on-warning-container'
                    : 'bg-offline-container text-on-offline-container'
              }`}
            >
              {badgeState === 'syncing' ? (
                <RefreshCw className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
              ) : badgeState === 'offline' ? (
                <CloudOff className="w-3.5 h-3.5" aria-hidden="true" />
              ) : (
                <span className="w-2 h-2 rounded-full bg-success" aria-hidden="true" />
              )}
              <span>
                {badgeState === 'syncing'
                  ? 'A Sincronizar'
                  : badgeState === 'offline'
                    ? 'Offline'
                    : firebaseUser
                      ? 'Online • Cloud'
                      : 'Online'}
              </span>
            </button>

            {/* Import / Export Actions */}
            <div className="hidden md:flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => openIoModal('import')}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-light-primary text-light-on-primary text-xs font-bold hover:bg-light-primary-container whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Upload className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Importar XLSX</span>
              </button>
              <button
                type="button"
                onClick={() =>
                  exportWorkbookToXlsx({
                    sawmillName,
                    exchangeRate,
                    logIntakes,
                    productions,
                    stockItems,
                    sales,
                    clients,
                    woodSpecies,
                  })
                }
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/85 text-light-on-surface border border-light-outline-variant text-xs font-bold hover:bg-white whitespace-nowrap shrink-0 cursor-pointer"
              >
                <FileSpreadsheet className="w-3.5 h-3.5 text-light-primary" aria-hidden="true" />
                <span>Exportar XLSX</span>
              </button>
              <button
                type="button"
                onClick={() =>
                  exportFullOperationalPdf({
                    sawmillName,
                    exchangeRate,
                    logIntakes,
                    productions,
                    stockItems,
                    sales,
                  })
                }
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/85 text-light-on-surface border border-light-outline-variant text-xs font-bold hover:bg-white whitespace-nowrap shrink-0 cursor-pointer"
              >
                <FileText className="w-3.5 h-3.5 text-light-secondary" aria-hidden="true" />
                <span>Exportar PDF</span>
              </button>
            </div>

            {/* Login / Account Menu Dropdown */}
            <div className="relative" ref={accountMenuRef}>
              <button
                type="button"
                onClick={() => setAccountMenuOpen((v) => !v)}
                aria-expanded={accountMenuOpen}
                aria-haspopup="menu"
                className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg bg-white/85 border border-light-outline-variant text-xs font-bold text-light-on-surface hover:bg-white cursor-pointer shadow-sm"
              >
                <UserCircle2 className="w-4 h-4 text-light-primary shrink-0" aria-hidden="true" />
                <span className="max-w-[110px] truncate hidden sm:inline">{activeSession.nome}</span>
                <ChevronDown className="w-3.5 h-3.5 text-light-on-surface-variant" aria-hidden="true" />
              </button>

              {accountMenuOpen && (
                <div
                  role="menu"
                  className="absolute right-0 mt-2 w-64 glass-surface border border-white/70 rounded-xl shadow-2xl p-3 flex flex-col gap-2 z-50"
                >
                  <div className="glass-card border border-light-outline-variant/70 rounded-lg p-2.5">
                    <div className="text-xs font-bold text-light-on-surface truncate">
                      {activeSession.nome}
                    </div>
                    <div className="font-mono text-[11px] text-light-on-surface-variant truncate">
                      {activeSession.email}
                    </div>
                    <div className="inline-flex items-center gap-1 mt-1 px-2 py-0.5 rounded-full bg-success-container text-on-success-container text-[10px] font-bold">
                      <ShieldCheck className="w-3 h-3" aria-hidden="true" />
                      <span>{activeSession.role}</span>
                    </div>
                  </div>

                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setAccountMenuOpen(false);
                      setActiveSection('settings');
                    }}
                    className="w-full flex items-center gap-2 px-3 py-2 rounded-lg text-xs font-bold text-light-on-surface hover:bg-white/75 text-left cursor-pointer"
                  >
                    <Settings className="w-4 h-4 text-light-primary" aria-hidden="true" />
                    <span>Definições &amp; Credenciar Utilizadores</span>
                  </button>

                  {!firebaseUser && isOnline && isFirebaseConfigured && (
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setAccountMenuOpen(false);
                        handleGoogleSignIn();
                      }}
                      className="w-full flex items-center gap-2 px-3 py-2 rounded-lg text-xs font-bold text-light-primary hover:bg-white/75 text-left cursor-pointer"
                    >
                      <Cloud className="w-4 h-4" aria-hidden="true" />
                      <span>Ligar Cloud Sync (Google)</span>
                    </button>
                  )}

                  <div className="border-t border-light-outline-variant/70 pt-1">
                    <button
                      type="button"
                      role="menuitem"
                      onClick={handleLogout}
                      className="w-full flex items-center gap-2 px-3 py-2 rounded-lg text-xs font-bold text-light-error hover:bg-light-error-container text-left cursor-pointer"
                    >
                      <LogOut className="w-4 h-4" aria-hidden="true" />
                      <span>Terminar Sessão (Logout)</span>
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      </header>

      {/* Body: Sidebar + Main Workspace */}
      <div className="flex flex-1 relative">
        {/* Mobile Backdrop */}
        {sidebarOpen && (
          <div
            className="fixed inset-0 z-30 bg-black/40 lg:hidden"
            onClick={() => setSidebarOpen(false)}
          />
        )}

        {/* Left Navigation Sidebar */}
        <aside
          className={`fixed inset-y-0 left-0 z-40 w-64 glass-surface border-r border-light-outline-variant/80 flex flex-col justify-between transform transition-transform duration-200 lg:translate-x-0 lg:static ${
            sidebarOpen ? 'translate-x-0' : '-translate-x-full'
          }`}
        >
          <div className="p-4 flex flex-col gap-2">
            <div className="flex items-center justify-between lg:hidden pb-2 mb-2 border-b border-light-outline-variant/80">
              <span className="font-headline text-base font-bold text-light-on-surface">
                Navegação
              </span>
              <button
                type="button"
                onClick={() => setSidebarOpen(false)}
                aria-label="Fechar menu"
                className="p-1 rounded text-light-on-surface-variant hover:bg-white/60 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <nav aria-label="Navegação Principal" className="flex flex-col gap-1">
              {navItems.map((item) => {
                const isActive = activeSection === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setActiveSection(item.id);
                      setSidebarOpen(false);
                    }}
                    className={`w-full flex items-center gap-3 px-3.5 py-2.5 rounded-lg text-sm font-bold text-left whitespace-nowrap cursor-pointer transition-colors ${
                      isActive
                        ? 'bg-light-primary text-light-on-primary shadow-sm'
                        : 'text-light-on-surface-variant hover:bg-white/65 hover:text-light-on-surface'
                    }`}
                  >
                    {item.icon}
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </nav>

            {/* Mobile Quick Import/Export */}
            <div className="md:hidden pt-3 mt-2 border-t border-light-outline-variant/80 flex flex-col gap-1.5">
              <button
                type="button"
                onClick={() => {
                  setSidebarOpen(false);
                  openIoModal('import');
                }}
                className="w-full flex items-center gap-2 px-3 py-2 rounded-lg bg-light-primary text-light-on-primary text-xs font-bold cursor-pointer"
              >
                <Upload className="w-4 h-4" />
                <span>Importar XLSX</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setSidebarOpen(false);
                  openIoModal('export');
                }}
                className="w-full flex items-center gap-2 px-3 py-2 rounded-lg border border-light-outline-variant bg-white/85 text-xs font-bold text-light-on-surface cursor-pointer"
              >
                <FileSpreadsheet className="w-4 h-4 text-light-primary" />
                <span>Exportar XLSX / PDF</span>
              </button>
            </div>
          </div>

          {/* PWA Install, Cloud Sync & Logout Footer Card */}
          <div className="p-4 border-t border-light-outline-variant/80 glass-subtle flex flex-col gap-3">
            <div>
              <div className="text-xs font-bold text-light-on-surface">PWA Instalável</div>
              <div className="text-xs text-light-on-surface-variant mt-0.5">{lastSyncLabel}</div>
            </div>

            <PWAInstallButton canInstall={isAdmin} pwaState={pwaInstall} />

            {firebaseUser ? (
              <div className="pt-2 border-t border-light-outline-variant/80 flex flex-col gap-1.5">
                <div className="text-xs text-light-on-surface-variant truncate">
                  Cloud: <strong className="text-light-on-surface">{firebaseUser.email}</strong>
                </div>
                <button
                  type="button"
                  disabled={!isOnline || isSyncing}
                  onClick={() => runCloudSync()}
                  className="w-full inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-light-outline-variant bg-white/85 text-xs font-bold text-light-primary hover:bg-white disabled:opacity-50 cursor-pointer"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${isSyncing ? 'animate-spin' : ''}`} />
                  <span>{pendingSyncCount > 0 ? `Sinc. (${pendingSyncCount})` : 'Sincronizar Cloud'}</span>
                </button>
              </div>
            ) : isFirebaseConfigured ? (
              <button
                type="button"
                disabled={!isOnline}
                onClick={handleGoogleSignIn}
                className="w-full inline-flex items-center justify-center gap-2 px-3 py-2 rounded-lg border border-light-outline-variant bg-white/85 text-xs font-bold text-light-on-surface hover:bg-white disabled:opacity-50 cursor-pointer"
              >
                <Cloud className="w-4 h-4 text-light-secondary" aria-hidden="true" />
                <span>Ligar Cloud Sync (Google)</span>
              </button>
            ) : (
              <div className="text-[11px] text-light-on-surface-variant bg-white/60 border border-light-outline-variant/70 rounded-lg px-2.5 py-1.5">
                Modo local IndexedDB ativo
              </div>
            )}

            <button
              type="button"
              onClick={handleLogout}
              className="w-full inline-flex items-center justify-center gap-2 px-3 py-2 rounded-lg border border-light-error/30 bg-light-error-container text-light-on-error-container text-xs font-bold hover:opacity-90 cursor-pointer"
            >
              <LogOut className="w-4 h-4" aria-hidden="true" />
              <span>Terminar Sessão (Logout)</span>
            </button>
          </div>
        </aside>

        {/* Main Workspace Content */}
        <main className="flex-1 p-4 lg:p-6 max-w-7xl w-full mx-auto">
          {activeSection === 'dashboard' && (
            <DashboardView
              sawmillName={sawmillName}
              searchQuery={searchQuery}
              exchangeRate={exchangeRate}
              logIntakes={logIntakes}
              productions={productions}
              stockItems={stockItems}
              sales={sales}
              woodSpecies={woodSpecies}
            />
          )}

          {(activeSection === 'intake' || activeSection === 'production') && (
            <IntakeProductionView
              sawmillName={sawmillName}
              activeSubTab={activeSection === 'production' ? 'production' : 'intake'}
              onSwitchSubTab={(tab) =>
                setActiveSection(tab === 'production' ? 'production' : 'intake')
              }
              searchQuery={searchQuery}
              exchangeRate={exchangeRate}
              logIntakes={logIntakes}
              productions={productions}
              woodSpecies={woodSpecies}
              onAddLogIntake={handleAddLogIntake}
              onAddProduction={handleAddProduction}
              onAddWoodSpecies={handleAddWoodSpecies}
            />
          )}

          {activeSection === 'stock' && (
            <StockView
              searchQuery={searchQuery}
              exchangeRate={exchangeRate}
              sawmillName={sawmillName}
              stockItems={stockItems}
              sales={sales}
              woodSpecies={woodSpecies}
              onOpenNewSale={(stkId) => {
                setPreselectedStockId(stkId ?? null);
                setNewSaleModalOpen(true);
              }}
              onOpenNewSpecies={() => setNewSpeciesModalOpen(true)}
            />
          )}

          {activeSection === 'species' && (
            <SpeciesView
              sawmillName={sawmillName}
              searchQuery={searchQuery}
              exchangeRate={exchangeRate}
              woodSpecies={woodSpecies}
              logIntakes={logIntakes}
              productions={productions}
              stockItems={stockItems}
              onAddWoodSpecies={handleAddWoodSpecies}
              onDeleteWoodSpecies={handleDeleteWoodSpecies}
            />
          )}

          {activeSection === 'sales' && (
            <SalesClientsView
              searchQuery={searchQuery}
              exchangeRate={exchangeRate}
              sawmillName={sawmillName}
              sales={sales}
              clients={clients}
              onOpenNewSale={() => {
                setPreselectedStockId(null);
                setNewSaleModalOpen(true);
              }}
              onUpdateSaleStatus={handleUpdateSaleStatus}
              onAddClient={handleAddClient}
              onDeleteClient={handleDeleteClient}
            />
          )}

          {activeSection === 'reports' && (
            <ReportsView
              sawmillName={sawmillName}
              exchangeRate={exchangeRate}
              logIntakes={logIntakes}
              productions={productions}
              stockItems={stockItems}
              sales={sales}
              clients={clients}
              woodSpecies={woodSpecies}
            />
          )}

          {activeSection === 'settings' && (
            <SettingsView
              sawmillName={sawmillName}
              exchangeRate={exchangeRate}
              lastSyncIso={lastSyncIso}
              activeSession={activeSession}
              accreditedUsers={accreditedUsers}
              woodSpecies={woodSpecies}
              isOnline={isOnline}
              isSyncing={isSyncing}
              hasGoogleAuth={Boolean(firebaseUser)}
              onUpdateGeneralSettings={handleUpdateGeneralSettings}
              onAddAccreditedUser={handleAddAccreditedUser}
              onUpdateAccreditedUser={handleUpdateAccreditedUser}
              onDeleteAccreditedUser={handleDeleteAccreditedUser}
              onAddWoodSpecies={handleAddWoodSpecies}
              onDeleteWoodSpecies={handleDeleteWoodSpecies}
              onTriggerSync={() => runCloudSync()}
              onLogout={handleLogout}
            />
          )}
        </main>
      </div>

      {/* Offline Connectivity Banner */}
      {!isOnline && (
        <div className="fixed bottom-4 left-4 z-50 flex items-center gap-2 rounded-lg bg-warning px-3.5 py-2 text-xs font-bold text-on-warning shadow-lg">
          <CloudOff className="w-4 h-4" aria-hidden="true" />
          <span>Modo Offline — Registos guardados localmente em IndexedDB.</span>
        </div>
      )}

      {/* Action Toast */}
      {toastMessage && (
        <div
          role="status"
          className="fixed bottom-4 right-4 z-50 max-w-sm rounded-lg bg-light-primary text-light-on-primary px-4 py-2.5 text-xs font-bold shadow-xl border border-light-primary-container"
        >
          {toastMessage}
        </div>
      )}

      {/* Modals */}
      <ImportExportModal
        isOpen={ioModalOpen}
        initialTab={ioModalTab}
        onClose={() => setIoModalOpen(false)}
        sawmillName={sawmillName}
        exchangeRate={exchangeRate}
        logIntakes={logIntakes}
        productions={productions}
        stockItems={stockItems}
        sales={sales}
        clients={clients}
        woodSpecies={woodSpecies}
        onConfirmImport={handleConfirmImport}
      />

      <NewSaleModal
        isOpen={newSaleModalOpen}
        onClose={() => setNewSaleModalOpen(false)}
        stockItems={stockItems}
        clients={clients}
        preselectedStockId={preselectedStockId}
        exchangeRate={exchangeRate}
        nextInvoiceCode={nextInvoiceCode}
        onCreateSale={handleCreateSale}
      />

      <NewSpeciesModal
        isOpen={newSpeciesModalOpen}
        onClose={() => setNewSpeciesModalOpen(false)}
        existingSpecies={woodSpecies}
        onAddWoodSpecies={handleAddWoodSpecies}
      />
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <SawmillAppShell />
    </ErrorBoundary>
  );
}
