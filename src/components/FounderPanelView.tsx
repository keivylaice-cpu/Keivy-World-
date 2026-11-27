import React, { useEffect, useState } from 'react';
import {
  Timestamp,
  collection,
  doc,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  updateDoc,
  writeBatch,
} from 'firebase/firestore';
import {
  Activity,
  BadgeCheck,
  Coins,
  Eye,
  EyeOff,
  FileWarning,
  KeyRound,
  Lock,
  Settings,
  Shield,
  Unlock,
  Users,
} from 'lucide-react';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import {
  apiFetchJson,
  createFounderWalletTransaction,
  ensurePlatformSettings,
  friendlyFetchError,
  getAuthHeader,
  logAdminAction,
} from '../lib/keivyService';
import type {
  AdminLog,
  ModerationReport,
  ModerationStatus,
  PlatformSetting,
  Post,
  PrivateAccount,
  PublicProfile,
  SubscriptionTier,
  WalletTransaction,
  WalletTxType,
} from '../types/keivy';

interface FounderPanelViewProps {
  founderUid: string;
  founderEmail: string;
  profiles: PublicProfile[];
  posts: Post[];
  platformSettings: PlatformSetting | null;
}

type FounderTab = 'overview' | 'users' | 'moderation' | 'monetization' | 'finance' | 'logs';

export const FounderPanelView: React.FC<FounderPanelViewProps> = ({
  founderUid,
  founderEmail,
  profiles,
  posts,
  platformSettings,
}) => {
  const [tab, setTab] = useState<FounderTab>('overview');
  const [gateMode, setGateMode] = useState<'loading' | 'unclaimed' | 'claimed' | 'env'>('loading');
  const [founderToken, setFounderToken] = useState<string | null>(null);
  const [unlocked, setUnlocked] = useState(false);
  const [codeInput, setCodeInput] = useState('');
  const [codeConfirm, setCodeConfirm] = useState('');
  const [showCode, setShowCode] = useState(false);
  const [gateError, setGateError] = useState<string | null>(null);
  const [gateSubmitting, setGateSubmitting] = useState(false);

  const [privateAccounts, setPrivateAccounts] = useState<Record<string, PrivateAccount>>({});
  const [reports, setReports] = useState<ModerationReport[]>([]);
  const [allTxs, setAllTxs] = useState<WalletTransaction[]>([]);
  const [logs, setLogs] = useState<AdminLog[]>([]);

  // Settings form state
  const [liveEnabled, setLiveEnabled] = useState(platformSettings?.liveStreamingEnabled ?? false);
  const [gatewayConfigured, setGatewayConfigured] = useState(
    platformSettings?.paymentGatewayConfigured ?? false
  );
  const [gatewayName, setGatewayName] = useState(platformSettings?.paymentGatewayName ?? 'Stripe Connect');
  const [minFollowers, setMinFollowers] = useState(platformSettings?.creatorRewardMinFollowers ?? 1000);
  const [minViews, setMinViews] = useState(platformSettings?.creatorRewardMinViews ?? 10000);
  const [activationFeeDollars, setActivationFeeDollars] = useState(
    ((platformSettings?.monetizationActivationFeeCents ?? 12000) / 100).toFixed(0)
  );
  const [feeCurrency, setFeeCurrency] = useState<'MZN' | 'USD' | 'EUR'>(
    platformSettings?.monetizationCurrency ?? 'MZN'
  );
  const [recipientNumber, setRecipientNumber] = useState(
    platformSettings?.monetizationRecipientNumber ?? '851005546'
  );
  const [appLocked, setAppLocked] = useState(platformSettings?.appLocked ?? false);
  const [appLockMessage, setAppLockMessage] = useState(
    platformSettings?.appLockMessage ??
      'O KEIVY WORLD está temporariamente trancado pelo Fundador (Keivy DC). Volta em breve.'
  );
  const [togglingAppLock, setTogglingAppLock] = useState(false);
  const [adShare, setAdShare] = useState(platformSettings?.adRevenueSharePercent ?? 55);
  const [adNotice, setAdNotice] = useState(platformSettings?.adCampaignNotice ?? '');
  const [savingSettings, setSavingSettings] = useState(false);

  // Finance settlement form
  const [txTargetUid, setTxTargetUid] = useState('');
  const [txType, setTxType] = useState<WalletTxType>('creator_reward');
  const [txAmountDollars, setTxAmountDollars] = useState('120.00');
  const [txCurrency, setTxCurrency] = useState<'MZN' | 'USD' | 'EUR'>('MZN');
  const [txDesc, setTxDesc] = useState('');
  const [txRef, setTxRef] = useState('');
  const [txSubmitting, setTxSubmitting] = useState(false);

  useEffect(() => {
    let active = true;
    getAuthHeader()
      .then((headers) =>
        apiFetchJson<{
          mode?: 'unclaimed' | 'claimed' | 'env';
          unlocked?: boolean;
        }>('/api/founder/gate-status', {
          headers: founderToken ? { ...headers, 'x-founder-token': founderToken } : headers,
        })
      )
      .then(({ ok, data }) => {
        if (!active) return;
        if (!ok) {
          setGateError(data.error ?? 'Acesso restrito.');
          setGateMode('claimed');
          setUnlocked(false);
          return;
        }
        setGateMode(data.mode ?? 'claimed');
        setUnlocked(Boolean(data.unlocked));
      })
      .catch((err) => {
        if (active) {
          setGateError(friendlyFetchError(err, 'Erro ao verificar acesso do Fundador.'));
          setGateMode('claimed');
          setUnlocked(false);
        }
      });
    return () => {
      active = false;
    };
  }, [founderToken]);

  useEffect(() => {
    if (!unlocked) return;
    void ensurePlatformSettings(founderUid);
  }, [founderUid, unlocked]);

  useEffect(() => {
    if (platformSettings) {
      setLiveEnabled(platformSettings.liveStreamingEnabled);
      setGatewayConfigured(platformSettings.paymentGatewayConfigured);
      setGatewayName(platformSettings.paymentGatewayName);
      setMinFollowers(platformSettings.creatorRewardMinFollowers);
      setMinViews(platformSettings.creatorRewardMinViews);
      setActivationFeeDollars(
        ((platformSettings.monetizationActivationFeeCents ?? 12000) / 100).toFixed(0)
      );
      setFeeCurrency(platformSettings.monetizationCurrency ?? 'MZN');
      setRecipientNumber(platformSettings.monetizationRecipientNumber ?? '851005546');
      setAppLocked(platformSettings.appLocked ?? false);
      setAppLockMessage(
        platformSettings.appLockMessage ??
          'O KEIVY WORLD está temporariamente trancado pelo Fundador (Keivy DC). Volta em breve.'
      );
      setAdShare(platformSettings.adRevenueSharePercent);
      setAdNotice(platformSettings.adCampaignNotice);
    }
  }, [platformSettings]);

  useEffect(() => {
    if (!unlocked) return;

    const unsubPriv = onSnapshot(
      collection(db, 'privateAccounts'),
      (snap) => {
        const map: Record<string, PrivateAccount> = {};
        snap.docs.forEach((d) => {
          map[d.id] = d.data() as PrivateAccount;
        });
        setPrivateAccounts(map);
      },
      (err) => console.warn('Erro ao ouvir privateAccounts:', err)
    );

    const unsubRep = onSnapshot(
      query(collection(db, 'reports'), orderBy('createdAt', 'desc')),
      (snap) => setReports(snap.docs.map((d) => d.data() as ModerationReport)),
      (err) => console.warn('Erro ao ouvir reports:', err)
    );

    const unsubTx = onSnapshot(
      query(collection(db, 'walletTransactions'), orderBy('createdAt', 'desc')),
      (snap) => setAllTxs(snap.docs.map((d) => d.data() as WalletTransaction)),
      (err) => console.warn('Erro ao ouvir walletTransactions:', err)
    );

    const unsubLogs = onSnapshot(
      query(collection(db, 'adminLogs'), orderBy('createdAt', 'desc')),
      (snap) => setLogs(snap.docs.map((d) => d.data() as AdminLog)),
      (err) => console.warn('Erro ao ouvir adminLogs:', err)
    );

    return () => {
      unsubPriv();
      unsubRep();
      unsubTx();
      unsubLogs();
    };
  }, [unlocked]);

  const handleGateSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setGateError(null);

    if (gateMode === 'unclaimed' && codeInput.trim() !== codeConfirm.trim()) {
      setGateError('Os códigos introduzidos não coincidem.');
      return;
    }

    setGateSubmitting(true);
    try {
      const headers = await getAuthHeader();
      const endpoint =
        gateMode === 'unclaimed' ? '/api/founder/claim-code' : '/api/founder/verify-code';
      const { ok, data } = await apiFetchJson<{
        unlocked?: boolean;
        founderToken?: string;
      }>(endpoint, {
        method: 'POST',
        headers: { ...headers, 'Content-Type': 'application/json' },
        body: JSON.stringify({ code: codeInput }),
      });
      if (!ok || !data.unlocked || !data.founderToken) {
        setGateError(data.error ?? 'Código inválido.');
        return;
      }
      setFounderToken(data.founderToken);
      setUnlocked(true);
      setCodeInput('');
      setCodeConfirm('');
    } catch (err) {
      setGateError(friendlyFetchError(err, 'Erro ao validar o código do Fundador.'));
    } finally {
      setGateSubmitting(false);
    }
  };

  const toggleVerifyUser = async (target: PublicProfile) => {
    const next = !target.isVerified;
    try {
      await updateDoc(doc(db, 'publicProfiles', target.uid), {
        isVerified: next,
        updatedAt: serverTimestamp(),
      });
      await logAdminAction({
        adminId: founderUid,
        adminEmail: founderEmail,
        action: next ? 'VERIFICAR_CRIADOR' : 'REMOVER_VERIFICACAO',
        target: target.uid,
        details: `${target.displayName} (@${target.handle})`,
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `publicProfiles/${target.uid}`);
    }
  };

  const toggleMonetizationUser = async (uid: string, current: boolean) => {
    const next = !current;
    try {
      await updateDoc(doc(db, 'privateAccounts', uid), {
        monetizationEligible: next,
        walletStatus: next ? 'verified' : 'not_configured',
        updatedAt: serverTimestamp(),
      });
      await logAdminAction({
        adminId: founderUid,
        adminEmail: founderEmail,
        action: next ? 'APROVAR_MONETIZACAO' : 'SUSPENDER_MONETIZACAO',
        target: uid,
        details: `monetizationEligible=${next}`,
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `privateAccounts/${uid}`);
    }
  };

  const moderatePost = async (postId: string, status: ModerationStatus) => {
    try {
      await updateDoc(doc(db, 'posts', postId), {
        moderationStatus: status,
        updatedAt: serverTimestamp(),
      });
      await logAdminAction({
        adminId: founderUid,
        adminEmail: founderEmail,
        action: 'MODERAR_PUBLICACAO',
        target: postId,
        details: `Estado alterado para ${status}`,
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `posts/${postId}`);
    }
  };

  const resolveReport = async (reportId: string, status: 'resolved' | 'dismissed') => {
    try {
      await updateDoc(doc(db, 'reports', reportId), {
        status,
        updatedAt: serverTimestamp(),
      });
      await logAdminAction({
        adminId: founderUid,
        adminEmail: founderEmail,
        action: 'TRATAR_DENUNCIA',
        target: reportId,
        details: `Denúncia marcada como ${status}`,
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `reports/${reportId}`);
    }
  };

  const updateTxStatus = async (tx: WalletTransaction, status: 'settled' | 'rejected') => {
    const batch = writeBatch(db);
    batch.update(doc(db, 'walletTransactions', tx.id), {
      status,
      updatedAt: serverTimestamp(),
    });
    if (tx.type === 'monetization_fee' && status === 'settled') {
      batch.update(doc(db, 'privateAccounts', tx.ownerId), {
        monetizationFeePaid: true,
        monetizationEligible: true,
        walletStatus: 'verified',
        updatedAt: serverTimestamp(),
      });
    }
    if (tx.type === 'package_subscription' && status === 'settled') {
      const nextTier: SubscriptionTier =
        tx.amountCents >= 20000 ? 'max' : tx.amountCents >= 12000 ? 'medium' : 'starter';
      const expiresAt = Timestamp.fromMillis(Date.now() + 30 * 24 * 60 * 60 * 1000);
      batch.update(doc(db, 'privateAccounts', tx.ownerId), {
        subscriptionTier: nextTier,
        subscriptionExpiresAt: expiresAt,
        updatedAt: serverTimestamp(),
      });
    }
    try {
      await batch.commit();
      await logAdminAction({
        adminId: founderUid,
        adminEmail: founderEmail,
        action:
          tx.type === 'package_subscription' && status === 'settled'
            ? 'ATIVAR_PACOTE_MENSAL'
            : tx.type === 'monetization_fee' && status === 'settled'
            ? 'ATIVAR_MONETIZACAO'
            : 'LIQUIDAR_TRANSACAO',
        target: tx.id,
        details: `Tipo=${tx.type}, Estado=${status}, Utilizador=${tx.ownerId}`,
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `walletTransactions/${tx.id}`);
    }
  };

  const toggleAppLock = async () => {
    if (!unlocked) return;
    const nextLocked = !appLocked;
    setTogglingAppLock(true);
    try {
      await ensurePlatformSettings(founderUid);
      const cleanMessage =
        appLockMessage.trim().slice(0, 300) ||
        'O KEIVY WORLD está temporariamente trancado pelo Fundador (Keivy DC). Volta em breve.';
      await updateDoc(doc(db, 'platformSettings', 'global'), {
        appLocked: nextLocked,
        appLockMessage: cleanMessage,
        updatedBy: founderUid,
        updatedAt: serverTimestamp(),
      });
      setAppLocked(nextLocked);
      await logAdminAction({
        adminId: founderUid,
        adminEmail: founderEmail,
        action: nextLocked ? 'TRANCAR_APP' : 'DESTRANCAR_APP',
        target: 'platformSettings/global',
        details: nextLocked
          ? `Plataforma trancada para todos os utilizadores: "${cleanMessage}"`
          : 'Plataforma destrancada e reaberta ao público.',
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, 'platformSettings/global');
    } finally {
      setTogglingAppLock(false);
    }
  };

  const saveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingSettings(true);
    try {
      await ensurePlatformSettings(founderUid);
      const feeCents = Math.max(0, Math.round(Number(activationFeeDollars) * 100));
      const cleanRecipient = recipientNumber.trim().slice(0, 40) || '851005546';
      const cleanLockMsg =
        appLockMessage.trim().slice(0, 300) ||
        'O KEIVY WORLD está temporariamente trancado pelo Fundador (Keivy DC). Volta em breve.';
      await updateDoc(doc(db, 'platformSettings', 'global'), {
        liveStreamingEnabled: liveEnabled,
        paymentGatewayConfigured: gatewayConfigured,
        paymentGatewayName: gatewayName.slice(0, 80),
        creatorRewardMinFollowers: Math.max(0, Number(minFollowers)),
        creatorRewardMinViews: Math.max(0, Number(minViews)),
        monetizationActivationFeeCents: Number.isFinite(feeCents) ? feeCents : 12000,
        monetizationCurrency: feeCurrency,
        monetizationRecipientNumber: cleanRecipient,
        appLocked,
        appLockMessage: cleanLockMsg,
        adRevenueSharePercent: Math.max(0, Math.min(100, Number(adShare))),
        adCampaignNotice: adNotice.slice(0, 300),
        updatedBy: founderUid,
        updatedAt: serverTimestamp(),
      });
      await logAdminAction({
        adminId: founderUid,
        adminEmail: founderEmail,
        action: 'ATUALIZAR_CONFIGURACOES',
        target: 'platformSettings/global',
        details: `AppLocked=${appLocked}, Taxa=${activationFeeDollars} ${feeCurrency} -> ${cleanRecipient}, Partilha=${adShare}%`,
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, 'platformSettings/global');
    } finally {
      setSavingSettings(false);
    }
  };

  const submitLedgerEntry = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!txTargetUid || !txDesc.trim()) return;
    const cents = Math.round(Number(txAmountDollars) * 100);
    if (!Number.isFinite(cents) || cents <= 0) return;
    setTxSubmitting(true);
    try {
      await createFounderWalletTransaction({
        adminId: founderUid,
        adminEmail: founderEmail,
        ownerId: txTargetUid,
        type: txType,
        amountCents: cents,
        currency: txCurrency,
        status: 'settled',
        description: txDesc.trim(),
        providerRef: txRef.trim() || 'founder_ledger',
      });
      setTxDesc('');
      setTxRef('');
    } finally {
      setTxSubmitting(false);
    }
  };

  if (gateMode === 'loading') {
    return (
      <div className="max-w-lg mx-auto py-12">
        <div className="rounded-2xl bg-[#0F131F] border border-purple-500/30 p-8 text-center space-y-3">
          <div className="w-12 h-12 rounded-xl bg-purple-600/20 border border-purple-500/40 flex items-center justify-center text-purple-300 mx-auto">
            <Shield className="w-6 h-6 animate-pulse" />
          </div>
          <h2 className="text-base font-semibold text-white">
            A verificar segurança do Painel Privado do Fundador...
          </h2>
          <p className="text-xs text-slate-400">KEIVY WORLD · Keivy DC Tech</p>
        </div>
      </div>
    );
  }

  if (!unlocked) {
    const isClaim = gateMode === 'unclaimed';
    return (
      <div className="max-w-lg mx-auto py-8 sm:py-12">
        <div className="rounded-2xl bg-[#0F131F] border border-purple-500/30 p-6 sm:p-8 space-y-6">
          <div className="flex items-start gap-3.5">
            <div className="w-11 h-11 rounded-xl bg-purple-600/20 border border-purple-500/40 flex items-center justify-center text-purple-300 shrink-0">
              {isClaim ? <KeyRound className="w-5 h-5" /> : <Lock className="w-5 h-5" />}
            </div>
            <div className="space-y-1">
              <h2 className="text-lg font-bold text-white">
                {isClaim
                  ? 'Configurar Código Secreto do Fundador'
                  : 'Painel Privado do Fundador — Verificação Necessária'}
              </h2>
              <p className="text-xs text-slate-400 leading-relaxed">
                {isClaim
                  ? 'Define agora o código secreto exclusivo do Fundador (Keivy DC). Depois de registado (ou configurado via FOUNDER_ACCESS_CODE nos Secrets), apenas este código permitirá desbloquear o painel.'
                  : 'Introduz o código secreto exclusivo do Fundador para aceder à gestão administrativa e financeira do KEIVY WORLD.'}
              </p>
            </div>
          </div>

          <div className="rounded-xl bg-[#05060A] border border-white/10 px-3.5 py-2.5 text-xs text-slate-300 flex items-center justify-between gap-2">
            <span className="text-slate-400">Conta autenticada:</span>
            <span className="font-mono text-purple-300 truncate">{founderEmail}</span>
          </div>

          <form onSubmit={handleGateSubmit} className="space-y-4">
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1.5">
                {isClaim ? 'Novo Código Secreto do Fundador' : 'Código Secreto do Fundador'}
              </label>
              <div className="relative">
                <input
                  type={showCode ? 'text' : 'password'}
                  required
                  minLength={4}
                  maxLength={64}
                  autoComplete="off"
                  value={codeInput}
                  onChange={(e) => setCodeInput(e.target.value)}
                  placeholder="Introduz o código secreto..."
                  className="w-full min-h-[44px] rounded-xl bg-[#05060A] border border-white/10 pl-3.5 pr-11 text-sm text-white focus:outline-none focus:border-purple-500"
                />
                <button
                  type="button"
                  onClick={() => setShowCode((v) => !v)}
                  aria-label={showCode ? 'Ocultar código' : 'Mostrar código'}
                  className="absolute right-2 top-1/2 -translate-y-1/2 p-2 text-slate-400 hover:text-white transition-colors"
                >
                  {showCode ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            {isClaim && (
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5">
                  Confirmar Código Secreto
                </label>
                <input
                  type={showCode ? 'text' : 'password'}
                  required
                  minLength={4}
                  maxLength={64}
                  autoComplete="off"
                  value={codeConfirm}
                  onChange={(e) => setCodeConfirm(e.target.value)}
                  placeholder="Repete o código secreto..."
                  className="w-full min-h-[44px] rounded-xl bg-[#05060A] border border-white/10 px-3.5 text-sm text-white focus:outline-none focus:border-purple-500"
                />
              </div>
            )}

            {gateError && (
              <div className="rounded-xl bg-red-950/40 border border-red-500/30 p-3 text-xs text-red-300">
                {gateError}
              </div>
            )}

            <button
              type="submit"
              disabled={gateSubmitting}
              className="w-full min-h-[46px] rounded-xl bg-gradient-to-r from-purple-600 to-blue-600 hover:from-purple-500 hover:to-blue-500 text-white text-sm font-semibold flex items-center justify-center gap-2 transition-all disabled:opacity-50"
            >
              <Lock className="w-4 h-4" />
              <span>
                {gateSubmitting
                  ? 'A validar...'
                  : isClaim
                  ? 'Guardar Código e Entrar no Painel'
                  : 'Desbloquear Painel do Fundador'}
              </span>
            </button>
          </form>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="rounded-2xl bg-[#0F131F] border border-purple-500/30 p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-purple-600/20 border border-purple-500/40 flex items-center justify-center text-purple-300">
            <Shield className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-lg font-bold text-white">Painel Privado do Fundador — Keivy DC</h2>
            <p className="text-xs text-slate-400">
              Acesso exclusivo verificado: {founderEmail} · Keivy DC Tech
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            disabled={togglingAppLock}
            onClick={toggleAppLock}
            className={`min-h-[36px] px-3.5 py-1.5 rounded-xl border text-xs font-semibold flex items-center gap-1.5 transition-colors disabled:opacity-50 ${
              appLocked
                ? 'bg-emerald-600/20 border-emerald-500/40 hover:bg-emerald-600/30 text-emerald-200'
                : 'bg-red-600/20 border-red-500/40 hover:bg-red-600/30 text-red-200'
            }`}
          >
            {appLocked ? <Unlock className="w-3.5 h-3.5" /> : <Lock className="w-3.5 h-3.5" />}
            <span>
              {togglingAppLock
                ? 'A atualizar...'
                : appLocked
                ? 'Destrancar App'
                : 'Trancar App'}
            </span>
          </button>
          <button
            type="button"
            onClick={() => {
              setFounderToken(null);
              setUnlocked(false);
              setGateError(null);
            }}
            className="min-h-[36px] px-3 py-1.5 rounded-xl bg-[#05060A] border border-purple-500/30 hover:bg-purple-600/20 text-xs font-medium text-purple-200 flex items-center gap-1.5 transition-colors"
          >
            <Lock className="w-3.5 h-3.5" />
            <span>Bloquear Painel</span>
          </button>
        </div>
      </div>

      {/* Navigation Tabs */}
      <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
        {(
          [
            { id: 'overview', label: 'Estatísticas', icon: Activity },
            { id: 'users', label: 'Utilizadores', icon: Users },
            { id: 'moderation', label: 'Publicações & Denúncias', icon: FileWarning },
            { id: 'monetization', label: 'Publicidade & Regras', icon: Settings },
            { id: 'finance', label: 'Relatórios Financeiros', icon: Coins },
            { id: 'logs', label: 'Registo Admin', icon: Shield },
          ] as Array<{ id: FounderTab; label: string; icon: React.ComponentType<{ className?: string }> }>
        ).map((item) => {
          const Icon = item.icon;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id)}
              className={`min-h-[40px] px-3.5 py-2 rounded-xl text-xs font-medium flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors ${
                tab === item.id
                  ? 'bg-purple-600 text-white'
                  : 'bg-[#0F131F] text-slate-400 hover:text-white border border-white/10'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              <span>{item.label}</span>
            </button>
          );
        })}
      </div>

      {/* Overview */}
      {tab === 'overview' && (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="rounded-2xl bg-[#0F131F] border border-white/10 p-5">
            <div className="text-xs text-slate-400">Utilizadores Registados</div>
            <div className="text-3xl font-bold text-white font-mono tabular-nums mt-2">
              {profiles.length}
            </div>
          </div>
          <div className="rounded-2xl bg-[#0F131F] border border-white/10 p-5">
            <div className="text-xs text-slate-400">Publicações Totais</div>
            <div className="text-3xl font-bold text-white font-mono tabular-nums mt-2">
              {posts.length}
            </div>
          </div>
          <div className="rounded-2xl bg-[#0F131F] border border-white/10 p-5">
            <div className="text-xs text-slate-400">Denúncias Pendentes</div>
            <div className="text-3xl font-bold text-amber-400 font-mono tabular-nums mt-2">
              {reports.filter((r) => r.status === 'pending').length}
            </div>
          </div>
          <div className="rounded-2xl bg-[#0F131F] border border-white/10 p-5">
            <div className="text-xs text-slate-400">Operações Financeiras</div>
            <div className="text-3xl font-bold text-blue-400 font-mono tabular-nums mt-2">
              {allTxs.length}
            </div>
          </div>
        </div>
      )}

      {/* User Management */}
      {tab === 'users' && (
        <div className="rounded-2xl bg-[#0F131F] border border-white/10 p-5 overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-white/10 text-xs text-slate-400">
                <th className="py-2 pr-4 font-medium">Utilizador</th>
                <th className="py-2 px-3 font-medium">País / Tipo</th>
                <th className="py-2 px-3 font-medium">Proteção</th>
                <th className="py-2 px-3 font-medium">Verificado</th>
                <th className="py-2 pl-3 font-medium">Monetização</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/5 text-sm">
              {profiles.map((u) => {
                const priv = privateAccounts[u.uid];
                return (
                  <tr key={u.uid}>
                    <td className="py-3 pr-4">
                      <div className="font-medium text-white flex items-center gap-1.5">
                        <span>{u.displayName}</span>
                        {u.isVerified && <BadgeCheck className="w-4 h-4 text-blue-400" />}
                      </div>
                      <div className="text-xs text-slate-400">
                        @{u.handle} · {priv?.email ?? ''}
                      </div>
                    </td>
                    <td className="py-3 px-3 text-xs text-slate-300">
                      {u.country} · {u.accountType}
                    </td>
                    <td className="py-3 px-3 text-xs text-slate-300">
                      {priv?.isMinor ? 'Menor (Restrito)' : 'Adulto'}
                    </td>
                    <td className="py-3 px-3">
                      <button
                        type="button"
                        onClick={() => toggleVerifyUser(u)}
                        className={`px-3 py-1.5 rounded-lg text-xs font-medium ${
                          u.isVerified
                            ? 'bg-blue-600/20 text-blue-300'
                            : 'bg-white/5 text-slate-300 hover:bg-white/10'
                        }`}
                      >
                        {u.isVerified ? 'Remover Selo' : 'Verificar'}
                      </button>
                    </td>
                    <td className="py-3 pl-3">
                      <div className="flex flex-col items-start gap-1">
                        <button
                          type="button"
                          onClick={() =>
                            toggleMonetizationUser(u.uid, Boolean(priv?.monetizationEligible))
                          }
                          className={`px-3 py-1.5 rounded-lg text-xs font-medium ${
                            priv?.monetizationEligible
                              ? 'bg-emerald-600/20 text-emerald-300'
                              : 'bg-white/5 text-slate-300 hover:bg-white/10'
                          }`}
                        >
                          {priv?.monetizationEligible ? 'Ativa' : 'Aprovar'}
                        </button>
                        <span className="text-[11px] text-slate-400">
                          Pacote:{' '}
                          {priv?.subscriptionTier === 'max'
                            ? 'Máximo (200 MZN)'
                            : priv?.subscriptionTier === 'medium'
                            ? 'Médio (120 MZN)'
                            : priv?.subscriptionTier === 'starter'
                            ? 'Iniciante (60 MZN)'
                            : 'Free (Grátis)'}
                        </span>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {/* Moderation & Reports */}
      {tab === 'moderation' && (
        <div className="space-y-6">
          <div className="rounded-2xl bg-[#0F131F] border border-white/10 p-5 space-y-4">
            <h3 className="text-base font-semibold text-white">Fila de Denúncias</h3>
            {reports.length === 0 ? (
              <p className="text-sm text-slate-400">Sem denúncias registadas.</p>
            ) : (
              <div className="space-y-3">
                {reports.map((r) => (
                  <div
                    key={r.id}
                    className="rounded-xl bg-[#05060A] border border-white/10 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                  >
                    <div className="space-y-1">
                      <div className="text-xs text-slate-400 font-mono">
                        {r.targetType} · {r.targetId} · Estado: {r.status}
                      </div>
                      <p className="text-sm text-white">{r.reason}</p>
                    </div>
                    {r.status === 'pending' && (
                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() => resolveReport(r.id, 'resolved')}
                          className="px-3 py-1.5 rounded-lg bg-blue-600 text-white text-xs font-medium"
                        >
                          Resolver
                        </button>
                        <button
                          type="button"
                          onClick={() => resolveReport(r.id, 'dismissed')}
                          className="px-3 py-1.5 rounded-lg bg-white/10 text-slate-300 text-xs font-medium"
                        >
                          Arquivar
                        </button>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="rounded-2xl bg-[#0F131F] border border-white/10 p-5 space-y-4">
            <h3 className="text-base font-semibold text-white">Gestão de Publicações</h3>
            <div className="space-y-2.5">
              {posts.map((p) => (
                <div
                  key={p.id}
                  className="rounded-xl bg-[#05060A] border border-white/10 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div className="min-w-0 space-y-1">
                    <div className="text-xs text-slate-400">
                      {p.authorName} (@{p.authorHandle}) · Estado: {p.moderationStatus}
                    </div>
                    <p className="text-sm text-slate-200 truncate">{p.caption}</p>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => moderatePost(p.id, 'approved')}
                      className="px-2.5 py-1.5 rounded-lg bg-white/5 hover:bg-white/10 text-xs text-emerald-300"
                    >
                      Aprovar
                    </button>
                    <button
                      type="button"
                      onClick={() => moderatePost(p.id, 'flagged')}
                      className="px-2.5 py-1.5 rounded-lg bg-white/5 hover:bg-white/10 text-xs text-amber-300"
                    >
                      Sinalizar
                    </button>
                    <button
                      type="button"
                      onClick={() => moderatePost(p.id, 'removed')}
                      className="px-2.5 py-1.5 rounded-lg bg-white/5 hover:bg-white/10 text-xs text-red-300"
                    >
                      Remover
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Monetization & Feature Controls */}
      {tab === 'monetization' && (
        <form
          onSubmit={saveSettings}
          className="rounded-2xl bg-[#0F131F] border border-white/10 p-5 space-y-4 max-w-2xl"
        >
          <h3 className="text-base font-semibold text-white">
            Configuração Global de Funcionalidades, Publicidade e Monetização
          </h3>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <div>
              <label className="block text-xs text-slate-400 mb-1">Mín. Seguidores</label>
              <input
                type="number"
                min={0}
                value={minFollowers}
                onChange={(e) => setMinFollowers(Number(e.target.value))}
                className="w-full min-h-[42px] rounded-xl bg-[#05060A] border border-white/10 px-3 text-sm text-white font-mono"
              />
            </div>
            <div>
              <label className="block text-xs text-slate-400 mb-1">Mín. Visualizações</label>
              <input
                type="number"
                min={0}
                value={minViews}
                onChange={(e) => setMinViews(Number(e.target.value))}
                className="w-full min-h-[42px] rounded-xl bg-[#05060A] border border-white/10 px-3 text-sm text-white font-mono"
              />
            </div>
            <div>
              <label className="block text-xs text-slate-400 mb-1">Taxa Monetização</label>
              <div className="flex gap-1.5">
                <input
                  type="number"
                  min={0}
                  step="1"
                  value={activationFeeDollars}
                  onChange={(e) => setActivationFeeDollars(e.target.value)}
                  className="flex-1 min-w-0 min-h-[42px] rounded-xl bg-[#05060A] border border-white/10 px-3 text-sm text-white font-mono"
                />
                <select
                  value={feeCurrency}
                  onChange={(e) => setFeeCurrency(e.target.value as 'MZN' | 'USD' | 'EUR')}
                  className="min-h-[42px] rounded-xl bg-[#05060A] border border-white/10 px-2 text-xs text-white"
                >
                  <option value="MZN">MZN</option>
                  <option value="USD">USD</option>
                  <option value="EUR">EUR</option>
                </select>
              </div>
            </div>
            <div>
              <label className="block text-xs text-slate-400 mb-1">Partilha Ads (%)</label>
              <input
                type="number"
                min={0}
                max={100}
                value={adShare}
                onChange={(e) => setAdShare(Number(e.target.value))}
                className="w-full min-h-[42px] rounded-xl bg-[#05060A] border border-white/10 px-3 text-sm text-white font-mono"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs text-slate-400 mb-1">
                Número Recebedor (M-Pesa / Móvel)
              </label>
              <input
                type="text"
                maxLength={40}
                value={recipientNumber}
                onChange={(e) => setRecipientNumber(e.target.value)}
                placeholder="851005546"
                className="w-full min-h-[42px] rounded-xl bg-[#05060A] border border-white/10 px-3 text-sm text-white font-mono"
              />
            </div>
            <div>
              <label className="block text-xs text-slate-400 mb-1">Fornecedor de Pagamentos</label>
              <input
                type="text"
                maxLength={80}
                value={gatewayName}
                onChange={(e) => setGatewayName(e.target.value)}
                className="w-full min-h-[42px] rounded-xl bg-[#05060A] border border-white/10 px-3 text-sm text-white"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs text-slate-400 mb-1">Comunicado de Publicidade</label>
            <textarea
              rows={2}
              maxLength={300}
              value={adNotice}
              onChange={(e) => setAdNotice(e.target.value)}
              className="w-full rounded-xl bg-[#05060A] border border-white/10 p-3 text-sm text-white"
            />
          </div>

          <div className="rounded-xl bg-[#05060A] border border-red-500/20 p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="text-xs font-semibold text-white flex items-center gap-1.5">
                <Lock className="w-3.5 h-3.5 text-red-400" />
                <span>Controlo de Bloqueio Global do App</span>
              </div>
              <span
                className={`text-[11px] font-medium ${
                  appLocked ? 'text-red-300' : 'text-emerald-300'
                }`}
              >
                {appLocked ? 'App Trancado' : 'App Aberto'}
              </span>
            </div>
            <label className="flex items-center gap-2.5 cursor-pointer text-xs text-slate-300">
              <input
                type="checkbox"
                checked={appLocked}
                onChange={(e) => setAppLocked(e.target.checked)}
              />
              <span>Trancar KEIVY WORLD para todos os utilizadores (exceto Fundador)</span>
            </label>
            <div>
              <label className="block text-xs text-slate-400 mb-1">
                Mensagem exibida quando o app estiver trancado
              </label>
              <textarea
                rows={2}
                maxLength={300}
                value={appLockMessage}
                onChange={(e) => setAppLockMessage(e.target.value)}
                className="w-full rounded-xl bg-[#0F131F] border border-white/10 p-2.5 text-xs text-white"
              />
            </div>
          </div>

          <div className="space-y-2 text-xs text-slate-300">
            <label className="flex items-center gap-2.5 cursor-pointer">
              <input
                type="checkbox"
                checked={liveEnabled}
                onChange={(e) => setLiveEnabled(e.target.checked)}
              />
              <span>Ativar Transmissões em Direto (apenas quando infraestrutura WebRTC estiver pronta)</span>
            </label>
            <label className="flex items-center gap-2.5 cursor-pointer">
              <input
                type="checkbox"
                checked={gatewayConfigured}
                onChange={(e) => setGatewayConfigured(e.target.checked)}
              />
              <span>Marcar Gateway de Pagamentos como ativo e verificado</span>
            </label>
          </div>

          <button
            type="submit"
            disabled={savingSettings}
            className="min-h-[44px] px-5 rounded-xl bg-purple-600 hover:bg-purple-500 text-white text-sm font-semibold"
          >
            {savingSettings ? 'A guardar...' : 'Guardar Regras da Plataforma'}
          </button>
        </form>
      )}

      {/* Financial Ledger */}
      {tab === 'finance' && (
        <div className="space-y-6">
          <form
            onSubmit={submitLedgerEntry}
            className="rounded-2xl bg-[#0F131F] border border-white/10 p-5 space-y-4"
          >
            <h3 className="text-base font-semibold text-white">
              Registar Liquidação Real de Receita (Auditoria Keivy DC)
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <select
                required
                value={txTargetUid}
                onChange={(e) => setTxTargetUid(e.target.value)}
                className="min-h-[42px] rounded-xl bg-[#05060A] border border-white/10 px-3 text-sm text-white"
              >
                <option value="">Selecionar criador...</option>
                {profiles.map((p) => (
                  <option key={p.uid} value={p.uid}>
                    {p.displayName} (@{p.handle})
                  </option>
                ))}
              </select>

              <select
                value={txType}
                onChange={(e) => setTxType(e.target.value as WalletTxType)}
                className="min-h-[42px] rounded-xl bg-[#05060A] border border-white/10 px-3 text-sm text-white"
              >
                <option value="creator_reward">Programa de Recompensas</option>
                <option value="ad_share">Partilha de Publicidade</option>
                <option value="sponsorship">Conteúdo Patrocinado</option>
                <option value="fan_subscription">Assinatura de Fãs</option>
                <option value="virtual_gift">Presente Virtual</option>
                <option value="digital_product">Produto Digital</option>
              </select>

              <div className="flex gap-2">
                <input
                  type="number"
                  step="0.01"
                  min="0.01"
                  required
                  value={txAmountDollars}
                  onChange={(e) => setTxAmountDollars(e.target.value)}
                  className="flex-1 min-h-[42px] rounded-xl bg-[#05060A] border border-white/10 px-3 text-sm text-white font-mono"
                />
                <select
                  value={txCurrency}
                  onChange={(e) => setTxCurrency(e.target.value as 'MZN' | 'USD' | 'EUR')}
                  className="min-h-[42px] rounded-xl bg-[#05060A] border border-white/10 px-2.5 text-sm text-white"
                >
                  <option value="MZN">MZN</option>
                  <option value="USD">USD</option>
                  <option value="EUR">EUR</option>
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <input
                type="text"
                required
                minLength={3}
                maxLength={200}
                value={txDesc}
                onChange={(e) => setTxDesc(e.target.value)}
                placeholder="Descrição da operação real"
                className="min-h-[42px] rounded-xl bg-[#05060A] border border-white/10 px-3 text-sm text-white"
              />
              <input
                type="text"
                maxLength={100}
                value={txRef}
                onChange={(e) => setTxRef(e.target.value)}
                placeholder="Referência do fornecedor / fatura"
                className="min-h-[42px] rounded-xl bg-[#05060A] border border-white/10 px-3 text-sm text-white font-mono"
              />
            </div>

            <button
              type="submit"
              disabled={txSubmitting}
              className="min-h-[44px] px-5 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-sm font-semibold"
            >
              {txSubmitting ? 'A registar...' : 'Registar Operação Liquidada'}
            </button>
          </form>

          <div className="rounded-2xl bg-[#0F131F] border border-white/10 p-5 space-y-3">
            <h3 className="text-base font-semibold text-white">Transacções da Plataforma</h3>
            {allTxs.length === 0 ? (
              <p className="text-sm text-slate-400">Sem transações registadas.</p>
            ) : (
              <div className="space-y-2">
                {allTxs.map((tx) => (
                  <div
                    key={tx.id}
                    className="rounded-xl bg-[#05060A] border border-white/10 p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                  >
                    <div>
                      <div className="text-sm font-medium text-white">
                        {tx.description} ·{' '}
                        <span className="font-mono tabular-nums">
                          {tx.currency === 'MZN'
                            ? `${(tx.amountCents / 100).toFixed(2)} MZN`
                            : `$${(tx.amountCents / 100).toFixed(2)} ${tx.currency}`}
                        </span>
                      </div>
                      <div className="text-xs text-slate-400 font-mono">
                        {tx.type} · {tx.status} · Ref: {tx.providerRef || 'N/A'}
                      </div>
                    </div>

                    {tx.status === 'pending' && (
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => updateTxStatus(tx, 'settled')}
                          className="px-3 py-1.5 rounded-lg bg-emerald-600 text-white text-xs font-medium"
                        >
                          {tx.type === 'package_subscription'
                            ? 'Confirmar Pacote (1 Mês)'
                            : tx.type === 'monetization_fee'
                            ? 'Confirmar Taxa & Ativar'
                            : 'Liquidar'}
                        </button>
                        <button
                          type="button"
                          onClick={() => updateTxStatus(tx, 'rejected')}
                          className="px-3 py-1.5 rounded-lg bg-red-600/80 text-white text-xs font-medium"
                        >
                          Rejeitar
                        </button>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Audit Logs */}
      {tab === 'logs' && (
        <div className="rounded-2xl bg-[#0F131F] border border-white/10 p-5 space-y-3">
          <h3 className="text-base font-semibold text-white">Registo de Atividades Administrativas</h3>
          {logs.length === 0 ? (
            <p className="text-sm text-slate-400">Ainda não existem registos administrativos.</p>
          ) : (
            <div className="space-y-2">
              {logs.map((l) => (
                <div
                  key={l.id}
                  className="rounded-xl bg-[#05060A] border border-white/10 p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
                >
                  <div>
                    <span className="font-semibold text-purple-300">{l.action}</span>{' '}
                    <span className="text-slate-400">em {l.target}</span>
                    <p className="text-slate-300 mt-0.5">{l.details}</p>
                  </div>
                  <span className="text-slate-500 font-mono shrink-0">{l.adminEmail}</span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
