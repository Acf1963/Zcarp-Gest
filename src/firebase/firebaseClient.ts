import { initializeApp, type FirebaseApp } from 'firebase/app';
import {
  GoogleAuthProvider,
  getAuth,
  signInWithPopup,
  signOut,
  type Auth,
  type User,
} from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocFromServer,
  getDocs,
  getFirestore,
  initializeFirestore,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  type Firestore,
} from 'firebase/firestore';
import { db as dexieDb, getAppSettings, updateAppSettings } from '../db/dexieDb';
import type {
  AccreditedUser,
  ClientRecord,
  LogIntake,
  ProductionBatch,
  SaleOrder,
  StockItem,
  WoodSpeciesRecord,
} from '../types/sawmill';

interface FirebaseAppletConfig {
  apiKey?: string;
  authDomain?: string;
  projectId?: string;
  storageBucket?: string;
  messagingSenderId?: string;
  appId?: string;
  firestoreDatabaseId?: string;
}

const localConfigModules = import.meta.glob('../../firebase-applet-config.json', {
  eager: true,
}) as Record<string, { default?: FirebaseAppletConfig }>;
const localFileConfig: FirebaseAppletConfig = Object.values(localConfigModules)[0]?.default ?? {};

const firebaseConfig: FirebaseAppletConfig = {
  apiKey: localFileConfig.apiKey || import.meta.env.VITE_FIREBASE_API_KEY || '',
  authDomain: localFileConfig.authDomain || import.meta.env.VITE_FIREBASE_AUTH_DOMAIN || '',
  projectId: localFileConfig.projectId || import.meta.env.VITE_FIREBASE_PROJECT_ID || '',
  storageBucket: localFileConfig.storageBucket || import.meta.env.VITE_FIREBASE_STORAGE_BUCKET || '',
  messagingSenderId:
    localFileConfig.messagingSenderId || import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID || '',
  appId: localFileConfig.appId || import.meta.env.VITE_FIREBASE_APP_ID || '',
  firestoreDatabaseId:
    localFileConfig.firestoreDatabaseId || import.meta.env.VITE_FIREBASE_DATABASE_ID || '',
};

export const isFirebaseConfigured = Boolean(
  firebaseConfig.apiKey && firebaseConfig.projectId && firebaseConfig.appId
);

const app: FirebaseApp | null = isFirebaseConfigured ? initializeApp(firebaseConfig) : null;

function createFirestoreInstance(firebaseApp: FirebaseApp | null): Firestore | null {
  if (!firebaseApp) return null;
  const dbId = firebaseConfig.firestoreDatabaseId || undefined;
  try {
    return initializeFirestore(
      firebaseApp,
      { experimentalForceLongPolling: true },
      dbId
    );
  } catch {
    return dbId ? getFirestore(firebaseApp, dbId) : getFirestore(firebaseApp);
  }
}

export const firestoreDb: Firestore | null = createFirestoreInstance(app);
export const auth: Auth | null = app ? getAuth(app) : null;
const googleProvider = new GoogleAuthProvider();

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth?.currentUser?.uid,
      email: auth?.currentUser?.email,
      emailVerified: auth?.currentUser?.emailVerified,
      isAnonymous: auth?.currentUser?.isAnonymous,
      tenantId: auth?.currentUser?.tenantId,
      providerInfo:
        auth?.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

export function isFirestoreOfflineError(error: unknown): boolean {
  if (!error || typeof error !== 'object') {
    const text = String(error || '').toLowerCase();
    return text.includes('client is offline') || text.includes('could not reach cloud firestore');
  }
  const code = (error as { code?: string }).code;
  const msg = error instanceof Error ? error.message.toLowerCase() : String(error).toLowerCase();
  return (
    code === 'unavailable' ||
    msg.includes('client is offline') ||
    msg.includes('could not reach cloud firestore') ||
    msg.includes('failed to get document because the client is offline')
  );
}

export async function testConnection(): Promise<boolean> {
  if (!firestoreDb) return false;
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return false;
  }
  try {
    await getDocFromServer(doc(firestoreDb, 'test', 'connection'));
    return true;
  } catch (error) {
    if (isFirestoreOfflineError(error)) {
      console.warn('Firestore client is offline; operating from local IndexedDB cache.');
      return false;
    }
    // Permission denied means server responded and network is reachable
    return true;
  }
}

export async function signInWithGoogle(): Promise<User> {
  if (!auth) {
    throw new Error(
      'Configuração Firebase/Cloud em falta. Configure as variáveis VITE_FIREBASE_* ou entre abaixo como Administrador (Acesso Local).'
    );
  }
  try {
    const cred = await signInWithPopup(auth, googleProvider);
    return cred.user;
  } catch (error) {
    const code = (error as { code?: string })?.code || '';
    const host = typeof window !== 'undefined' ? window.location.hostname : '';
    if (code === 'auth/unauthorized-domain') {
      throw new Error(
        `Domínio "${host}" não autorizado no Firebase (Authentication → Settings → Authorized domains). Pode entrar já abaixo como Administrador (Acesso Local).`
      );
    }
    if (code === 'auth/popup-blocked') {
      throw new Error(
        'O navegador bloqueou a janela de login Google. Permita pop-ups ou entre abaixo como Administrador (Acesso Local).'
      );
    }
    if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
      throw new Error(
        'Janela de autenticação Google fechada antes de concluir. Tente novamente ou use o Acesso Local abaixo.'
      );
    }
    if (code === 'auth/operation-not-allowed') {
      throw new Error(
        'Login Google desativado no Firebase Console (Authentication → Sign-in method). Use o Acesso Local abaixo.'
      );
    }
    throw error;
  }
}

export async function signOutFirebase(): Promise<void> {
  if (!auth) return;
  await signOut(auth);
}

export async function deleteAccreditedUserFromFirestore(user: User, recordId: string): Promise<void> {
  if (!firestoreDb || !user.emailVerified) return;
  const uid = sanitizeId(user.uid);
  const docId = sanitizeId(recordId);
  const path = `workspaces/${uid}/accreditedUsers/${docId}`;
  try {
    await deleteDoc(doc(firestoreDb, 'workspaces', uid, 'accreditedUsers', docId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function deleteClientFromFirestore(user: User, recordId: string): Promise<void> {
  if (!firestoreDb || !user.emailVerified) return;
  const uid = sanitizeId(user.uid);
  const docId = sanitizeId(recordId);
  const path = `workspaces/${uid}/clients/${docId}`;
  try {
    await deleteDoc(doc(firestoreDb, 'workspaces', uid, 'clients', docId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function deleteWoodSpeciesFromFirestore(user: User, recordId: string): Promise<void> {
  if (!firestoreDb || !user.emailVerified) return;
  const uid = sanitizeId(user.uid);
  const docId = sanitizeId(recordId);
  const path = `workspaces/${uid}/woodSpecies/${docId}`;
  try {
    await deleteDoc(doc(firestoreDb, 'workspaces', uid, 'woodSpecies', docId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

function sanitizeId(id: string): string {
  const clean = id.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 128);
  return clean || 'rec_default';
}

function clampStr(val: string, maxLen: number, fallback = '--', minLen = 2): string {
  const trimmed = (val || '').trim();
  if (trimmed.length < minLen) return fallback;
  return trimmed.slice(0, maxLen);
}

async function ensureWorkspaceDoc(db: Firestore, user: User): Promise<void> {
  const uid = sanitizeId(user.uid);
  const path = `workspaces/${uid}`;
  const ref = doc(db, 'workspaces', uid);
  const settings = await getAppSettings();
  try {
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      await setDoc(ref, {
        ownerId: uid,
        sawmillName: clampStr(settings.sawmillName, 120, 'Zcarp Gest'),
        exchangeRate: Math.max(1, Math.min(1000000, settings.exchangeRate || 925)),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(ref, {
        sawmillName: clampStr(settings.sawmillName, 120, 'Zcarp Gest'),
        exchangeRate: Math.max(1, Math.min(1000000, settings.exchangeRate || 925)),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    if (isFirestoreOfflineError(error)) {
      throw new Error('FIRESTORE_OFFLINE');
    }
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function syncWithFirestore(user: User): Promise<{ pushed: number; pulled: number }> {
  if (!firestoreDb) {
    return { pushed: 0, pulled: 0 };
  }
  if (!user.emailVerified) {
    throw new Error('A conta Google necessita de email verificado para sincronizar com a cloud.');
  }
  const reachable = await testConnection();
  if (!reachable) {
    return { pushed: 0, pulled: 0 };
  }
  const db = firestoreDb;
  const uid = sanitizeId(user.uid);
  await ensureWorkspaceDoc(db, user);

  let pushed = 0;
  let pulled = 0;

  // 1. Push pending LogIntakes
  const pendingLogs = await dexieDb.logIntakes.where('syncStatus').equals('pending').toArray();
  for (const item of pendingLogs) {
    const docId = sanitizeId(item.id);
    const path = `workspaces/${uid}/logIntakes/${docId}`;
    try {
      const ref = doc(db, 'workspaces', uid, 'logIntakes', docId);
      const existingSnap = await getDoc(ref);
      const payload = {
        ownerId: uid,
        loteCode: clampStr(item.loteCode, 64, '#TR-000'),
        dataEntrada: clampStr(item.dataEntrada, 32, '2026-11-27', 8),
        especie: clampStr(item.especie, 64, 'Mussivi'),
        fornecedor: clampStr(item.fornecedor, 120, 'Fornecedor Local'),
        comprimentoM: Math.max(0.1, Math.min(100, item.comprimentoM)),
        diametroCm: Math.max(1, Math.min(500, item.diametroCm)),
        quantidade: Math.max(1, Math.min(100000, item.quantidade)),
        volumeM3: Math.max(0, Math.min(1000000, item.volumeM3)),
        custoUnitarioAoa: Math.max(0, Math.min(1000000000, item.custoUnitarioAoa)),
        custoTotalAoa: Math.max(0, Math.min(1000000000000, item.custoTotalAoa)),
        estado: item.estado,
        updatedAt: serverTimestamp(),
      };
      if (!existingSnap.exists()) {
        await setDoc(ref, { ...payload, createdAt: serverTimestamp() });
      } else if (existingSnap.data()?.estado !== 'Processado') {
        await updateDoc(ref, payload);
      }
      await dexieDb.logIntakes.update(item.id, { syncStatus: 'synced' });
      pushed += 1;
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, path);
    }
  }

  // 2. Push pending Productions
  const pendingProds = await dexieDb.productions.where('syncStatus').equals('pending').toArray();
  for (const item of pendingProds) {
    const docId = sanitizeId(item.id);
    const path = `workspaces/${uid}/productions/${docId}`;
    try {
      const ref = doc(db, 'workspaces', uid, 'productions', docId);
      const existingSnap = await getDoc(ref);
      const payload = {
        ownerId: uid,
        loteCode: clampStr(item.loteCode, 64, '#PR-000'),
        sourceLogLoteCode: (item.sourceLogLoteCode || '').slice(0, 64),
        dataProducao: clampStr(item.dataProducao, 32, '2026-11-27', 8),
        especie: clampStr(item.especie, 64, 'Mussivi'),
        produto: clampStr(item.produto, 120, 'Madeira Serrada'),
        espessuraMm: Math.max(1, Math.min(2000, item.espessuraMm)),
        larguraMm: Math.max(1, Math.min(5000, item.larguraMm)),
        comprimentoMm: Math.max(1, Math.min(30000, item.comprimentoMm)),
        pecas: Math.max(1, Math.min(1000000, item.pecas)),
        volumeTorosEntradaM3: Math.max(0.01, Math.min(1000000, item.volumeTorosEntradaM3)),
        volumeSerradoM3: Math.max(0, Math.min(1000000, item.volumeSerradoM3)),
        desperdicioSerrimM3: Math.max(0, Math.min(1000000, item.desperdicioSerrimM3)),
        rendimentoPct: Math.max(0, Math.min(100, item.rendimentoPct)),
        serraLinha: clampStr(item.serraLinha, 80, 'Serra Principal'),
        valorEstimadoAoa: Math.max(0, Math.min(1000000000000, item.valorEstimadoAoa)),
        estado: item.estado,
        updatedAt: serverTimestamp(),
      };
      if (!existingSnap.exists()) {
        await setDoc(ref, { ...payload, createdAt: serverTimestamp() });
      } else if (existingSnap.data()?.estado !== 'Concluído') {
        await updateDoc(ref, payload);
      }
      await dexieDb.productions.update(item.id, { syncStatus: 'synced' });
      pushed += 1;
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, path);
    }
  }

  // 3. Push pending StockItems
  const pendingStock = await dexieDb.stockItems.where('syncStatus').equals('pending').toArray();
  for (const item of pendingStock) {
    const docId = sanitizeId(item.id);
    const path = `workspaces/${uid}/stockItems/${docId}`;
    try {
      const ref = doc(db, 'workspaces', uid, 'stockItems', docId);
      const existingSnap = await getDoc(ref);
      const payload = {
        ownerId: uid,
        sku: clampStr(item.sku, 64, 'STK-001'),
        especie: clampStr(item.especie, 64, 'Mussivi'),
        produto: clampStr(item.produto, 120, 'Tábuas'),
        espessuraMm: Math.max(1, Math.min(2000, item.espessuraMm)),
        larguraMm: Math.max(1, Math.min(5000, item.larguraMm)),
        comprimentoMm: Math.max(1, Math.min(30000, item.comprimentoMm)),
        bitolaLabel: clampStr(item.bitolaLabel, 64, '50 × 200 × 4000', 3),
        pecas: Math.max(0, Math.min(10000000, item.pecas)),
        volumeM3: Math.max(0, Math.min(1000000, item.volumeM3)),
        precoUnitarioAoa: Math.max(0, Math.min(1000000000, item.precoUnitarioAoa)),
        valorStockAoa: Math.max(0, Math.min(1000000000000, item.valorStockAoa)),
        localizacao: clampStr(item.localizacao, 80, 'Armazém A'),
        updatedAt: serverTimestamp(),
      };
      if (!existingSnap.exists()) {
        await setDoc(ref, { ...payload, createdAt: serverTimestamp() });
      } else {
        await updateDoc(ref, payload);
      }
      await dexieDb.stockItems.update(item.id, { syncStatus: 'synced' });
      pushed += 1;
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, path);
    }
  }

  // 4. Push pending Sales
  const pendingSales = await dexieDb.sales.where('syncStatus').equals('pending').toArray();
  for (const item of pendingSales) {
    const docId = sanitizeId(item.id);
    const path = `workspaces/${uid}/sales/${docId}`;
    try {
      const ref = doc(db, 'workspaces', uid, 'sales', docId);
      const existingSnap = await getDoc(ref);
      if (!existingSnap.exists()) {
        await setDoc(ref, {
          ownerId: uid,
          faturaCode: clampStr(item.faturaCode, 64, '#VD-000'),
          dataVenda: clampStr(item.dataVenda, 32, '2026-11-27', 8),
          clienteNome: clampStr(item.clienteNome, 120, 'Cliente'),
          clienteNif: clampStr(item.clienteNif, 32, '5000000000', 4),
          clienteCidade: clampStr(item.clienteCidade, 80, 'Luanda'),
          stockItemId: (item.stockItemId || '').slice(0, 128),
          especie: clampStr(item.especie, 64, 'Mussivi'),
          materialDesc: clampStr(item.materialDesc, 140, 'Madeira Serrada'),
          volumeM3: Math.max(0.01, Math.min(1000000, item.volumeM3)),
          pecas: Math.max(0, Math.min(10000000, item.pecas)),
          precoUnitarioAoa: Math.max(0, Math.min(1000000000, item.precoUnitarioAoa)),
          totalAoa: Math.max(0, Math.min(1000000000000, item.totalAoa)),
          estado: item.estado,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      } else if (existingSnap.data()?.estado !== 'Pago') {
        await updateDoc(ref, {
          estado: item.estado,
          clienteNome: clampStr(item.clienteNome, 120, 'Cliente'),
          clienteNif: clampStr(item.clienteNif, 32, '5000000000', 4),
          clienteCidade: clampStr(item.clienteCidade, 80, 'Luanda'),
          updatedAt: serverTimestamp(),
        });
      }
      await dexieDb.sales.update(item.id, { syncStatus: 'synced' });
      pushed += 1;
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, path);
    }
  }

  // 4b. Push pending AccreditedUsers (never persist raw localPin in cloud)
  const pendingUsers = await dexieDb.accreditedUsers.where('syncStatus').equals('pending').toArray();
  for (const item of pendingUsers) {
    const docId = sanitizeId(item.id);
    const path = `workspaces/${uid}/accreditedUsers/${docId}`;
    try {
      const ref = doc(db, 'workspaces', uid, 'accreditedUsers', docId);
      const existingSnap = await getDoc(ref);
      const payload = {
        ownerId: uid,
        nome: clampStr(item.nome, 120, 'Utilizador'),
        email: clampStr(item.email, 160, 'user@zcarpgest.ao', 5),
        role: item.role,
        estado: item.estado,
        pinEnabled: Boolean(item.pinEnabled),
        updatedAt: serverTimestamp(),
      };
      if (!existingSnap.exists()) {
        await setDoc(ref, { ...payload, createdAt: serverTimestamp() });
      } else {
        await updateDoc(ref, payload);
      }
      await dexieDb.accreditedUsers.update(item.id, { syncStatus: 'synced' });
      pushed += 1;
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, path);
    }
  }

  // 4c. Push pending Clients
  const pendingClients = await dexieDb.clients.where('syncStatus').equals('pending').toArray();
  for (const item of pendingClients) {
    const docId = sanitizeId(item.id);
    const path = `workspaces/${uid}/clients/${docId}`;
    try {
      const ref = doc(db, 'workspaces', uid, 'clients', docId);
      const existingSnap = await getDoc(ref);
      const payload = {
        ownerId: uid,
        nome: clampStr(item.nome, 120, 'Cliente'),
        nif: clampStr(item.nif, 32, '5000000000', 4),
        telefone: (item.telefone || '').trim().slice(0, 40),
        email: (item.email || '').trim().slice(0, 160),
        cidade: clampStr(item.cidade, 80, 'Luanda'),
        endereco: (item.endereco || '').trim().slice(0, 180),
        updatedAt: serverTimestamp(),
      };
      if (!existingSnap.exists()) {
        await setDoc(ref, { ...payload, createdAt: serverTimestamp() });
      } else {
        await updateDoc(ref, payload);
      }
      await dexieDb.clients.update(item.id, { syncStatus: 'synced' });
      pushed += 1;
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, path);
    }
  }

  // 4d. Push pending WoodSpecies
  const pendingSpecies = await dexieDb.woodSpecies.where('syncStatus').equals('pending').toArray();
  for (const item of pendingSpecies) {
    const docId = sanitizeId(item.id);
    const path = `workspaces/${uid}/woodSpecies/${docId}`;
    try {
      const ref = doc(db, 'workspaces', uid, 'woodSpecies', docId);
      const existingSnap = await getDoc(ref);
      const payload = {
        ownerId: uid,
        nome: clampStr(item.nome, 64, 'Espécie'),
        nomeCientifico: (item.nomeCientifico || '').trim().slice(0, 120),
        defaultLogCostAoaPerM3: Math.max(0, Math.min(1000000000, item.defaultLogCostAoaPerM3 || 0)),
        defaultSawnPriceAoaPerM3: Math.max(0, Math.min(1000000000, item.defaultSawnPriceAoaPerM3 || 0)),
        targetYieldPct: Math.max(0, Math.min(100, item.targetYieldPct || 60)),
        updatedAt: serverTimestamp(),
      };
      if (!existingSnap.exists()) {
        await setDoc(ref, { ...payload, createdAt: serverTimestamp() });
      } else {
        await updateDoc(ref, payload);
      }
      await dexieDb.woodSpecies.update(item.id, { syncStatus: 'synced' });
      pushed += 1;
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, path);
    }
  }

  // 5. Pull remote documents into Dexie without duplicating existing records
  const nowIso = new Date().toISOString();

  try {
    const remoteLogsSnap = await getDocs(
      query(
        collection(db, 'workspaces', uid, 'logIntakes'),
        where('ownerId', '==', uid)
      )
    );
    const localLogIds = new Set((await dexieDb.logIntakes.toArray()).map((l) => l.id));
    const localLogCodes = new Set(
      (await dexieDb.logIntakes.toArray()).map((l) => l.loteCode.trim().toLowerCase())
    );
    for (const d of remoteLogsSnap.docs) {
      const data = d.data();
      const codeKey = String(data.loteCode || '').trim().toLowerCase();
      if (!localLogIds.has(d.id) && !localLogCodes.has(codeKey)) {
        const record: LogIntake = {
          id: d.id,
          loteCode: data.loteCode,
          dataEntrada: data.dataEntrada,
          especie: data.especie,
          fornecedor: data.fornecedor,
          comprimentoM: data.comprimentoM,
          diametroCm: data.diametroCm,
          quantidade: data.quantidade,
          volumeM3: data.volumeM3,
          custoUnitarioAoa: data.custoUnitarioAoa,
          custoTotalAoa: data.custoTotalAoa,
          estado: data.estado,
          syncStatus: 'synced',
          createdAtIso: nowIso,
          updatedAtIso: nowIso,
        };
        await dexieDb.logIntakes.put(record);
        pulled += 1;
      }
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, `workspaces/${uid}/logIntakes`);
  }

  try {
    const remoteProdSnap = await getDocs(
      query(
        collection(db, 'workspaces', uid, 'productions'),
        where('ownerId', '==', uid)
      )
    );
    const localProdIds = new Set((await dexieDb.productions.toArray()).map((p) => p.id));
    const localProdCodes = new Set(
      (await dexieDb.productions.toArray()).map((p) => p.loteCode.trim().toLowerCase())
    );
    for (const d of remoteProdSnap.docs) {
      const data = d.data();
      const codeKey = String(data.loteCode || '').trim().toLowerCase();
      if (!localProdIds.has(d.id) && !localProdCodes.has(codeKey)) {
        const record: ProductionBatch = {
          id: d.id,
          loteCode: data.loteCode,
          sourceLogLoteCode: data.sourceLogLoteCode || '',
          dataProducao: data.dataProducao,
          especie: data.especie,
          produto: data.produto,
          espessuraMm: data.espessuraMm,
          larguraMm: data.larguraMm,
          comprimentoMm: data.comprimentoMm,
          pecas: data.pecas,
          volumeTorosEntradaM3: data.volumeTorosEntradaM3,
          volumeSerradoM3: data.volumeSerradoM3,
          desperdicioSerrimM3: data.desperdicioSerrimM3,
          rendimentoPct: data.rendimentoPct,
          serraLinha: data.serraLinha,
          valorEstimadoAoa: data.valorEstimadoAoa,
          estado: data.estado,
          syncStatus: 'synced',
          createdAtIso: nowIso,
          updatedAtIso: nowIso,
        };
        await dexieDb.productions.put(record);
        pulled += 1;
      }
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, `workspaces/${uid}/productions`);
  }

  try {
    const remoteStockSnap = await getDocs(
      query(
        collection(db, 'workspaces', uid, 'stockItems'),
        where('ownerId', '==', uid)
      )
    );
    const localStockIds = new Set((await dexieDb.stockItems.toArray()).map((s) => s.id));
    const localSkus = new Set(
      (await dexieDb.stockItems.toArray()).map((s) => s.sku.trim().toLowerCase())
    );
    for (const d of remoteStockSnap.docs) {
      const data = d.data();
      const skuKey = String(data.sku || '').trim().toLowerCase();
      if (!localStockIds.has(d.id) && !localSkus.has(skuKey)) {
        const record: StockItem = {
          id: d.id,
          sku: data.sku,
          especie: data.especie,
          produto: data.produto,
          espessuraMm: data.espessuraMm,
          larguraMm: data.larguraMm,
          comprimentoMm: data.comprimentoMm,
          bitolaLabel: data.bitolaLabel,
          pecas: data.pecas,
          volumeM3: data.volumeM3,
          precoUnitarioAoa: data.precoUnitarioAoa,
          valorStockAoa: data.valorStockAoa,
          localizacao: data.localizacao,
          syncStatus: 'synced',
          createdAtIso: nowIso,
          updatedAtIso: nowIso,
        };
        await dexieDb.stockItems.put(record);
        pulled += 1;
      }
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, `workspaces/${uid}/stockItems`);
  }

  try {
    const remoteSalesSnap = await getDocs(
      query(
        collection(db, 'workspaces', uid, 'sales'),
        where('ownerId', '==', uid)
      )
    );
    const localSaleIds = new Set((await dexieDb.sales.toArray()).map((s) => s.id));
    const localFaturas = new Set(
      (await dexieDb.sales.toArray()).map((s) => s.faturaCode.trim().toLowerCase())
    );
    for (const d of remoteSalesSnap.docs) {
      const data = d.data();
      const fatKey = String(data.faturaCode || '').trim().toLowerCase();
      if (!localSaleIds.has(d.id) && !localFaturas.has(fatKey)) {
        const record: SaleOrder = {
          id: d.id,
          faturaCode: data.faturaCode,
          dataVenda: data.dataVenda,
          clienteNome: data.clienteNome,
          clienteNif: data.clienteNif,
          clienteCidade: data.clienteCidade,
          stockItemId: data.stockItemId || '',
          especie: data.especie,
          materialDesc: data.materialDesc,
          volumeM3: data.volumeM3,
          pecas: data.pecas,
          precoUnitarioAoa: data.precoUnitarioAoa,
          totalAoa: data.totalAoa,
          estado: data.estado,
          syncStatus: 'synced',
          createdAtIso: nowIso,
          updatedAtIso: nowIso,
        };
        await dexieDb.sales.put(record);
        pulled += 1;
      }
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, `workspaces/${uid}/sales`);
  }

  try {
    const remoteUsersSnap = await getDocs(
      query(
        collection(db, 'workspaces', uid, 'accreditedUsers'),
        where('ownerId', '==', uid)
      )
    );
    const localUserIds = new Set((await dexieDb.accreditedUsers.toArray()).map((u) => u.id));
    const localEmails = new Set(
      (await dexieDb.accreditedUsers.toArray()).map((u) => u.email.trim().toLowerCase())
    );
    for (const d of remoteUsersSnap.docs) {
      const data = d.data();
      const emailKey = String(data.email || '').trim().toLowerCase();
      if (!localUserIds.has(d.id) && !localEmails.has(emailKey)) {
        const record: AccreditedUser = {
          id: d.id,
          nome: data.nome,
          email: data.email,
          role: data.role,
          estado: data.estado,
          pinEnabled: Boolean(data.pinEnabled),
          syncStatus: 'synced',
          createdAtIso: nowIso,
          updatedAtIso: nowIso,
        };
        await dexieDb.accreditedUsers.put(record);
        pulled += 1;
      }
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, `workspaces/${uid}/accreditedUsers`);
  }

  try {
    const remoteClientsSnap = await getDocs(
      query(
        collection(db, 'workspaces', uid, 'clients'),
        where('ownerId', '==', uid)
      )
    );
    const localClientIds = new Set((await dexieDb.clients.toArray()).map((c) => c.id));
    const localClientKeys = new Set(
      (await dexieDb.clients.toArray()).map((c) => `${c.nome.trim().toLowerCase()}|${c.nif.trim().toLowerCase()}`)
    );
    for (const d of remoteClientsSnap.docs) {
      const data = d.data();
      const key = `${String(data.nome || '').trim().toLowerCase()}|${String(data.nif || '').trim().toLowerCase()}`;
      if (!localClientIds.has(d.id) && !localClientKeys.has(key)) {
        const record: ClientRecord = {
          id: d.id,
          nome: data.nome,
          nif: data.nif,
          telefone: data.telefone || '',
          email: data.email || '',
          cidade: data.cidade,
          endereco: data.endereco || '',
          syncStatus: 'synced',
          createdAtIso: nowIso,
          updatedAtIso: nowIso,
        };
        await dexieDb.clients.put(record);
        pulled += 1;
      }
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, `workspaces/${uid}/clients`);
  }

  try {
    const remoteSpeciesSnap = await getDocs(
      query(
        collection(db, 'workspaces', uid, 'woodSpecies'),
        where('ownerId', '==', uid)
      )
    );
    const localSpeciesIds = new Set((await dexieDb.woodSpecies.toArray()).map((s) => s.id));
    const localSpeciesNames = new Set(
      (await dexieDb.woodSpecies.toArray()).map((s) => s.nome.trim().toLowerCase())
    );
    for (const d of remoteSpeciesSnap.docs) {
      const data = d.data();
      const nameKey = String(data.nome || '').trim().toLowerCase();
      if (!localSpeciesIds.has(d.id) && !localSpeciesNames.has(nameKey)) {
        const record: WoodSpeciesRecord = {
          id: d.id,
          nome: data.nome,
          nomeCientifico: data.nomeCientifico || '',
          defaultLogCostAoaPerM3: data.defaultLogCostAoaPerM3,
          defaultSawnPriceAoaPerM3: data.defaultSawnPriceAoaPerM3,
          targetYieldPct: data.targetYieldPct,
          syncStatus: 'synced',
          createdAtIso: nowIso,
          updatedAtIso: nowIso,
        };
        await dexieDb.woodSpecies.put(record);
        pulled += 1;
      }
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, `workspaces/${uid}/woodSpecies`);
  }

  await updateAppSettings({ lastSyncIso: nowIso });
  return { pushed, pulled };
}
