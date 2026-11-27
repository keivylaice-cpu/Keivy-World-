import React, { useEffect, useMemo, useState } from 'react';
import { doc, serverTimestamp, setDoc } from 'firebase/firestore';
import {
  AlertCircle,
  CheckCircle2,
  Coins,
  Copy,
  CreditCard,
  FileText,
  Lock,
  ShieldCheck,
  Sparkles,
  Wallet,
} from 'lucide-react';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import {
  apiFetchJson,
  getAuthHeader,
  makeSafeId,
  submitMonthlyPackagePurchase,
  updatePayoutPreference,
} from '../lib/keivyService';
import type {
  PayoutProvider,
  PlatformSetting,
  Post,
  PrivateAccount,
  PublicProfile,
  SubscriptionTier,
  WalletTransaction,
} from '../types/keivy';

interface KeivyMoneyViewProps {
  profile: PublicProfile;
  privateAccount: PrivateAccount;
  posts: Post[];
  transactions: WalletTransaction[];
  platformSettings: PlatformSetting | null;
}

const MONETIZATION_STREAMS = [
  {
    key: 'creator_reward',
    title: 'Programa de Recompensas para Criadores',
    desc: 'Receitas atribuídas a criadores elegíveis por desempenho orgânico verificado.',
  },
  {
    key: 'ad_share',
    title: 'Publicidade com Partilha de Receitas',
    desc: 'Percentagem transparente sobre anúncios exibidos junto a conteúdos elegíveis.',
  },
  {
    key: 'sponsorship',
    title: 'Conteúdos Patrocinados',
    desc: 'Campanhas comerciais diretas declaradas entre criadores e empresas.',
  },
  {
    key: 'fan_subscription',
    title: 'Assinaturas de Fãs',
    desc: 'Apoio mensal voluntário da comunidade mediante ativação do gateway autorizado.',
  },
  {
    key: 'virtual_gift',
    title: 'Presentes Virtuais Voluntários',
    desc: 'Contribuições voluntárias em conteúdos aprovados com liquidação auditada.',
  },
  {
    key: 'digital_product',
    title: 'Venda de Serviços e Produtos Digitais',
    desc: 'Comercialização legítima de cursos, consultoria ou ativos digitais.',
  },
  {
    key: 'partnership',
    title: 'Parcerias com Empresas',
    desc: 'Acordos B2B verificados através da área empresarial da Keivy DC Tech.',
  },
];

export const KeivyMoneyView: React.FC<KeivyMoneyViewProps> = ({
  profile,
  privateAccount,
  posts,
  transactions,
  platformSettings,
}) => {
  const [gatewayStatus, setGatewayStatus] = useState<{
    stripeConfigured: boolean;
    paypalConfigured: boolean;
  } | null>(null);
  const [providerChoice, setProviderChoice] = useState<PayoutProvider>(
    privateAccount.payoutProvider
  );
  const [twoFactor, setTwoFactor] = useState(privateAccount.twoFactorEnabled);
  const [savingPrefs, setSavingPrefs] = useState(false);
  const [payoutAmount, setPayoutAmount] = useState('');
  const [payoutMsg, setPayoutMsg] = useState<string | null>(null);
  const [selectedPaidPkg, setSelectedPaidPkg] = useState<Exclude<SubscriptionTier, 'free'> | null>(
    null
  );
  const [pkgProvider, setPkgProvider] = useState<PayoutProvider>('mpesa');
  const [pkgRef, setPkgRef] = useState('');
  const [submittingPkg, setSubmittingPkg] = useState(false);
  const [pkgMsg, setPkgMsg] = useState<string | null>(null);
  const [copiedNum, setCopiedNum] = useState(false);

  useEffect(() => {
    let mounted = true;
    getAuthHeader()
      .then((headers) =>
        apiFetchJson<{ stripeConfigured?: boolean; paypalConfigured?: boolean }>(
          '/api/payments/status',
          { headers }
        )
      )
      .then(({ ok, data }) => {
        if (mounted && ok) {
          setGatewayStatus({
            stripeConfigured: Boolean(data.stripeConfigured),
            paypalConfigured: Boolean(data.paypalConfigured),
          });
        }
      })
      .catch(() => {});
    return () => {
      mounted = false;
    };
  }, []);

  const totalViews = useMemo(
    () => posts.filter((p) => p.authorId === profile.uid).reduce((s, p) => s + p.viewsCount, 0),
    [posts, profile.uid]
  );

  const balances = useMemo(() => {
    let settledCredits = 0;
    let settledPayouts = 0;
    let pendingCredits = 0;
    let pendingPayouts = 0;

    transactions.forEach((tx) => {
      if (tx.type === 'monetization_fee' || tx.type === 'package_subscription') return;
      if (tx.type === 'payout_request') {
        if (tx.status === 'settled') settledPayouts += tx.amountCents;
        if (tx.status === 'pending') pendingPayouts += tx.amountCents;
      } else {
        if (tx.status === 'settled') settledCredits += tx.amountCents;
        if (tx.status === 'pending') pendingCredits += tx.amountCents;
      }
    });

    const availableCents = Math.max(0, settledCredits - settledPayouts - pendingPayouts);
    return {
      availableCents,
      pendingCents: pendingCredits,
      totalReceivedCents: settledCredits,
    };
  }, [transactions]);

  const minFollowers = platformSettings?.creatorRewardMinFollowers ?? 1000;
  const minViews = platformSettings?.creatorRewardMinViews ?? 10000;
  const recipientNumber = platformSettings?.monetizationRecipientNumber ?? '851005546';
  const adShare = platformSettings?.adRevenueSharePercent ?? 55;
  const hasRealGateway =
    Boolean(platformSettings?.paymentGatewayConfigured) ||
    Boolean(gatewayStatus?.stripeConfigured) ||
    Boolean(gatewayStatus?.paypalConfigured);

  const currentTier: SubscriptionTier = privateAccount.subscriptionTier ?? 'free';
  const pendingPkgTx = useMemo(
    () =>
      transactions.find(
        (tx) => tx.type === 'package_subscription' && tx.status === 'pending'
      ),
    [transactions]
  );

  const PACKAGE_PLANS: Array<{
    tier: SubscriptionTier;
    name: string;
    priceLabel: string;
    amountCents: 0 | 6000 | 12000 | 20000;
    perks: string[];
  }> = [
    {
      tier: 'free',
      name: 'Pacote Free',
      priceLabel: 'Grátis (0 MZN / mês)',
      amountCents: 0,
      perks: [
        'Uso completo da rede social sem pagar nada',
        'Publicar vídeos, Shorts, fotos e histórias',
        'Monetização gratuita ao cumprir os critérios',
      ],
    },
    {
      tier: 'starter',
      name: 'Pacote Iniciante',
      priceLabel: '60 MZN / 1 mês',
      amountCents: 6000,
      perks: [
        'Impulso inicial de Shorts no feed',
        'Destaque no ranking semanal de novos criadores',
        'Suporte prioritário para dúvidas da conta',
      ],
    },
    {
      tier: 'medium',
      name: 'Pacote Médio',
      priceLabel: '120 MZN / 1 mês',
      amountCents: 12000,
      perks: [
        'Maior alcance para Shorts e vídeos de Drama/Comédia',
        'Ferramentas avançadas de roteiro na Keivy AI',
        'Prioridade na análise de elegibilidade',
      ],
    },
    {
      tier: 'max',
      name: 'Pacote Máximo',
      priceLabel: '200 MZN / 1 mês',
      amountCents: 20000,
      perks: [
        'Máxima exposição internacional no feed e Descobrir',
        'Verificação acelerada de perfil e carteira',
        'Acesso total às ferramentas de criador Keivy DC Tech',
      ],
    },
  ];

  const eligibilityChecks = [
    {
      label: 'Monetização gratuita por critérios (sem taxa de ativação)',
      ok: true,
    },
    {
      label: 'Maioridade legal confirmada (proteção de menores)',
      ok: !privateAccount.isMinor,
    },
    {
      label: `Mínimo de ${minFollowers} seguidores (atual: ${profile.followersCount})`,
      ok: profile.followersCount >= minFollowers,
    },
    {
      label: `Mínimo de ${minViews} visualizações reais (atual: ${totalViews})`,
      ok: totalViews >= minViews,
    },
    {
      label: 'Aprovação de elegibilidade pela administração',
      ok: privateAccount.monetizationEligible,
    },
    {
      label: 'Verificação KYC da carteira virtual',
      ok: privateAccount.walletStatus === 'verified',
    },
  ];

  const handleSavePrefs = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingPrefs(true);
    setPayoutMsg(null);
    try {
      await updatePayoutPreference({
        uid: profile.uid,
        payoutProvider: providerChoice,
        twoFactorEnabled: twoFactor,
      });
      setPayoutMsg('Preferências de segurança e método de pagamento guardadas.');
    } finally {
      setSavingPrefs(false);
    }
  };

  const handleRequestPayout = async (e: React.FormEvent) => {
    e.preventDefault();
    setPayoutMsg(null);
    const cents = Math.round(Number(payoutAmount) * 100);
    if (!Number.isFinite(cents) || cents <= 0) {
      setPayoutMsg('Indica um valor válido.');
      return;
    }
    if (cents > balances.availableCents) {
      setPayoutMsg('Saldo disponível insuficiente para este levantamento.');
      return;
    }
    if (!privateAccount.monetizationEligible || privateAccount.walletStatus !== 'verified') {
      setPayoutMsg('A tua carteira precisa estar elegível e verificada antes de solicitar levantamentos.');
      return;
    }

    const txId = makeSafeId('payout');
    try {
      await setDoc(doc(db, 'walletTransactions', txId), {
        id: txId,
        ownerId: profile.uid,
        type: 'payout_request',
        amountCents: cents,
        currency: 'USD',
        status: 'pending',
        description: `Pedido de levantamento via ${providerChoice}`,
        providerRef: hasRealGateway ? 'gateway_queued' : 'manual_review',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      setPayoutAmount('');
      setPayoutMsg('Pedido de levantamento registado para validação pelo fornecedor autorizado.');
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `walletTransactions/${txId}`);
    }
  };

  const handlePurchasePackage = async (e: React.FormEvent) => {
    e.preventDefault();
    setPkgMsg(null);
    if (!selectedPaidPkg) return;
    if (pkgProvider === 'none') {
      setPkgMsg('Seleciona um método de pagamento autorizado.');
      return;
    }
    const plan = PACKAGE_PLANS.find((p) => p.tier === selectedPaidPkg);
    if (!plan || plan.amountCents === 0) return;
    setSubmittingPkg(true);
    try {
      await submitMonthlyPackagePurchase({
        uid: profile.uid,
        tier: selectedPaidPkg,
        amountCents: plan.amountCents,
        provider: pkgProvider,
        recipientNumber,
        providerRef: pkgRef,
      });
      setPkgRef('');
      setSelectedPaidPkg(null);
      setPkgMsg(
        `Pedido do ${plan.name} (${plan.amountCents / 100} MZN · 1 mês) submetido para o n.º ${recipientNumber}. Após confirmação do Fundador ficará ativo por 30 dias.`
      );
    } finally {
      setSubmittingPkg(false);
    }
  };

  const handleCopyRecipient = async () => {
    try {
      await navigator.clipboard.writeText(recipientNumber);
      setCopiedNum(true);
      setTimeout(() => setCopiedNum(false), 2000);
    } catch {
      // Clipboard blocked in iframe fallback ignored cleanly
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold text-white">Keivy Money — Carteira e Rendimentos</h2>
          <p className="text-xs text-slate-400">
            Registo financeiro real baseado apenas em receitas operacionais legítimas e liquidações auditadas.
          </p>
        </div>
        <div className="text-xs text-slate-400">
          Partilha publicitária configurada:{' '}
          <span className="font-mono tabular-nums text-blue-400 font-semibold">{adShare}%</span>
        </div>
      </div>

      {/* Honest Gateway Notice */}
      {!hasRealGateway && (
        <div className="rounded-2xl bg-amber-950/30 border border-amber-500/30 p-4 flex items-start gap-3 text-xs text-amber-200 leading-relaxed">
          <AlertCircle className="w-5 h-5 text-amber-400 shrink-0 mt-0.5" />
          <div>
            <p className="font-semibold text-white">
              Fornecedor de Pagamentos Externo Aguardando Ligação
            </p>
            <p className="mt-1 text-amber-200/90">
              Para manter total integridade financeira e não gerar dinheiro fictício, os saldos iniciam em $0.00 e só refletem operações reais após ligação de credenciais de pagamento autorizadas (Stripe Connect / PayPal) ou liquidação validada no Painel do Fundador.
            </p>
          </div>
        </div>
      )}

      {/* Wallet KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="rounded-2xl bg-[#0F131F] border border-white/10 p-5 space-y-2">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>Saldo Disponível</span>
            <Wallet className="w-4 h-4 text-blue-400" />
          </div>
          <div className="text-3xl font-bold text-white font-mono tabular-nums">
            ${(balances.availableCents / 100).toFixed(2)}
          </div>
          <p className="text-[11px] text-slate-500">
            Estado da carteira: {privateAccount.walletStatus}
          </p>
        </div>

        <div className="rounded-2xl bg-[#0F131F] border border-white/10 p-5 space-y-2">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>Em Liquidação</span>
            <Coins className="w-4 h-4 text-purple-400" />
          </div>
          <div className="text-3xl font-bold text-white font-mono tabular-nums">
            ${(balances.pendingCents / 100).toFixed(2)}
          </div>
          <p className="text-[11px] text-slate-500">Operações pendentes de compensação</p>
        </div>

        <div className="rounded-2xl bg-[#0F131F] border border-white/10 p-5 space-y-2">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>Total Liquidado</span>
            <FileText className="w-4 h-4 text-blue-400" />
          </div>
          <div className="text-3xl font-bold text-white font-mono tabular-nums">
            ${(balances.totalReceivedCents / 100).toFixed(2)}
          </div>
          <p className="text-[11px] text-slate-500">Histórico acumulado verificado</p>
        </div>
      </div>

      {/* Transparent Eligibility Rules & Payout Configuration */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <section className="lg:col-span-6 rounded-2xl bg-[#0F131F] border border-white/10 p-5 space-y-4">
          <div className="flex items-center gap-2">
            <ShieldCheck className="w-5 h-5 text-blue-400" />
            <h3 className="text-base font-semibold text-white">Regras de Elegibilidade Transparentes</h3>
          </div>
          <div className="space-y-2.5">
            {eligibilityChecks.map((item) => (
              <div
                key={item.label}
                className="flex items-center justify-between gap-3 p-3 rounded-xl bg-[#05060A] border border-white/10 text-xs"
              >
                <span className="text-slate-300">{item.label}</span>
                {item.ok ? (
                  <span className="text-emerald-400 flex items-center gap-1 shrink-0">
                    <CheckCircle2 className="w-4 h-4" />
                    Cumprido
                  </span>
                ) : (
                  <span className="text-slate-500 flex items-center gap-1 shrink-0">
                    <Lock className="w-3.5 h-3.5" />
                    Pendente
                  </span>
                )}
              </div>
            ))}
          </div>

          <div className="pt-3 border-t border-white/10">
            <div className="rounded-xl bg-emerald-950/30 border border-emerald-500/30 p-3.5 text-xs text-emerald-200 leading-relaxed">
              <span className="font-semibold text-white">Monetização 100% gratuita por critérios:</span>{' '}
              não é necessário pagar nenhuma taxa para monetizar no KEIVY WORLD. Cumpre os critérios orgânicos acima (maioridade, seguidores, visualizações e verificação da conta) para ativar os teus rendimentos.
            </div>
          </div>
        </section>

        <section className="lg:col-span-6 rounded-2xl bg-[#0F131F] border border-white/10 p-5 space-y-4">
          <div className="flex items-center gap-2">
            <CreditCard className="w-5 h-5 text-purple-400" />
            <h3 className="text-base font-semibold text-white">Pagamentos e Levantamentos</h3>
          </div>

          <form onSubmit={handleSavePrefs} className="space-y-3">
            <div>
              <label className="block text-xs text-slate-300 mb-1.5">
                Fornecedor de Pagamentos Autorizado
              </label>
              <select
                value={providerChoice}
                onChange={(e) => setProviderChoice(e.target.value as PayoutProvider)}
                className="w-full min-h-[44px] rounded-xl bg-[#05060A] border border-white/10 px-3 text-sm text-white"
              >
                <option value="none">Não selecionado</option>
                <option value="mpesa">M-Pesa (Moçambique)</option>
                <option value="stripe_connect">Stripe Connect</option>
                <option value="wise">Wise Transfer</option>
                <option value="paypal">PayPal Business</option>
              </select>
            </div>

            <label className="flex items-center gap-2.5 text-xs text-slate-300 cursor-pointer">
              <input
                type="checkbox"
                checked={twoFactor}
                onChange={(e) => setTwoFactor(e.target.checked)}
              />
              <span>Exigir confirmação adicional de segurança em levantamentos</span>
            </label>

            <button
              type="submit"
              disabled={savingPrefs}
              className="min-h-[40px] px-4 rounded-xl bg-white/10 hover:bg-white/15 text-white text-xs font-medium transition-colors"
            >
              {savingPrefs ? 'A guardar...' : 'Guardar Preferências'}
            </button>
          </form>

          <form onSubmit={handleRequestPayout} className="pt-3 border-t border-white/10 space-y-3">
            <label className="block text-xs text-slate-300">
              Solicitar Levantamento (USD)
            </label>
            <div className="flex items-center gap-2">
              <input
                type="number"
                step="0.01"
                min="1"
                value={payoutAmount}
                onChange={(e) => setPayoutAmount(e.target.value)}
                placeholder="0.00"
                className="flex-1 min-h-[44px] rounded-xl bg-[#05060A] border border-white/10 px-3.5 text-sm text-white font-mono tabular-nums"
              />
              <button
                type="submit"
                disabled={balances.availableCents <= 0 || !privateAccount.monetizationEligible}
                className="min-h-[44px] px-4 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold disabled:opacity-40"
              >
                Levantar
              </button>
            </div>
          </form>

          {payoutMsg && (
            <div className="rounded-xl bg-blue-950/40 border border-blue-500/30 p-3 text-xs text-blue-200">
              {payoutMsg}
            </div>
          )}
        </section>
      </div>

      {/* Optional 1-Month Creator Packages */}
      <section className="rounded-2xl bg-[#0F131F] border border-white/10 p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <Sparkles className="w-5 h-5 text-purple-400" />
              <h3 className="text-base font-semibold text-white">
                Pacotes Mensais KEIVY WORLD (Opcional · 1 Mês)
              </h3>
            </div>
            <p className="text-xs text-slate-400">
              Podes continuar a usar a versão <span className="text-white font-medium">Free (Grátis)</span> para sempre, publicar Shorts e monetizar pelos critérios, ou escolher opcionalmente um pacote mensal de 30 dias.
            </p>
          </div>
          <button
            type="button"
            onClick={handleCopyRecipient}
            className="min-h-[34px] px-3 py-1 rounded-xl bg-[#05060A] border border-blue-500/30 hover:bg-blue-600/20 text-xs font-mono text-blue-300 flex items-center gap-1.5 self-start shrink-0"
          >
            <Copy className="w-3.5 h-3.5" />
            <span>{copiedNum ? 'Copiado!' : `M-Pesa: ${recipientNumber}`}</span>
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3">
          {PACKAGE_PLANS.map((plan) => {
            const isActive = currentTier === plan.tier;
            const isSelected = selectedPaidPkg === plan.tier;
            return (
              <div
                key={plan.tier}
                className={`rounded-xl bg-[#05060A] border p-4 flex flex-col justify-between gap-3 ${
                  isActive
                    ? 'border-emerald-500/50'
                    : isSelected
                    ? 'border-purple-500/60'
                    : 'border-white/10'
                }`}
              >
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-bold text-white">{plan.name}</span>
                    {isActive && (
                      <span className="px-2 py-0.5 rounded-md bg-emerald-600/20 text-emerald-300 text-[10px] font-semibold">
                        Ativo
                      </span>
                    )}
                  </div>
                  <div className="text-base font-bold text-blue-300 font-mono">{plan.priceLabel}</div>
                  <ul className="space-y-1.5 text-xs text-slate-400">
                    {plan.perks.map((perk) => (
                      <li key={perk} className="flex items-start gap-1.5">
                        <CheckCircle2 className="w-3.5 h-3.5 text-blue-400 shrink-0 mt-0.5" />
                        <span>{perk}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                {plan.tier === 'free' ? (
                  <div className="text-[11px] text-emerald-300 font-medium pt-2 border-t border-white/10">
                    Incluído gratuitamente em todas as contas
                  </div>
                ) : (
                  <button
                    type="button"
                    disabled={Boolean(pendingPkgTx)}
                    onClick={() =>
                      setSelectedPaidPkg((prev) =>
                        prev === plan.tier
                          ? null
                          : (plan.tier as Exclude<SubscriptionTier, 'free'>)
                      )
                    }
                    className={`w-full min-h-[38px] rounded-xl text-xs font-semibold transition-colors disabled:opacity-40 ${
                      isSelected
                        ? 'bg-purple-600 text-white'
                        : 'bg-white/10 hover:bg-white/15 text-white'
                    }`}
                  >
                    {isActive
                      ? 'Renovar por +1 Mês'
                      : isSelected
                      ? 'Cancelar Seleção'
                      : `Escolher (${plan.amountCents / 100} MZN)`}
                  </button>
                )}
              </div>
            );
          })}
        </div>

        {privateAccount.subscriptionExpiresAt?.toDate && currentTier !== 'free' && (
          <div className="rounded-xl bg-emerald-950/30 border border-emerald-500/30 p-3 text-xs text-emerald-300">
            Pacote atual válido até{' '}
            {privateAccount.subscriptionExpiresAt.toDate().toLocaleDateString('pt-PT')}.
          </div>
        )}

        {pendingPkgTx && (
          <div className="rounded-xl bg-blue-950/40 border border-blue-500/30 p-3 text-xs text-blue-200">
            Pedido de pacote pendente: {pendingPkgTx.description} (Ref: {pendingPkgTx.providerRef || 'N/A'}) — a aguardar validação do Fundador.
          </div>
        )}

        {selectedPaidPkg && !pendingPkgTx && (
          <form
            onSubmit={handlePurchasePackage}
            className="rounded-xl bg-[#05060A] border border-purple-500/30 p-4 space-y-3"
          >
            <div className="text-xs text-slate-300">
              Envia o valor do pacote escolhido para o n.º{' '}
              <span className="font-mono font-semibold text-blue-300">{recipientNumber}</span> e regista o comprovativo abaixo para ativação por 1 mês:
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <select
                value={pkgProvider}
                onChange={(e) => setPkgProvider(e.target.value as PayoutProvider)}
                className="min-h-[42px] rounded-xl bg-[#0F131F] border border-white/10 px-3 text-xs text-white"
              >
                <option value="mpesa">M-Pesa ({recipientNumber})</option>
                <option value="stripe_connect">Stripe Connect</option>
                <option value="paypal">PayPal Business</option>
                <option value="wise">Wise Transfer</option>
              </select>
              <input
                type="text"
                required
                minLength={3}
                maxLength={100}
                value={pkgRef}
                onChange={(e) => setPkgRef(e.target.value)}
                placeholder="ID da transação / comprovativo"
                className="min-h-[42px] rounded-xl bg-[#0F131F] border border-white/10 px-3 text-xs text-white font-mono"
              />
            </div>
            <button
              type="submit"
              disabled={submittingPkg}
              className="w-full min-h-[42px] px-4 rounded-xl bg-gradient-to-r from-blue-600 to-purple-600 hover:from-blue-500 hover:to-purple-500 text-white text-xs font-semibold disabled:opacity-40"
            >
              {submittingPkg ? 'A submeter pedido...' : 'Submeter Comprovativo do Pacote (1 Mês)'}
            </button>
          </form>
        )}

        {pkgMsg && (
          <div className="rounded-xl bg-blue-950/40 border border-blue-500/30 p-3 text-xs text-blue-200">
            {pkgMsg}
          </div>
        )}
      </section>

      {/* 7 Monetization Opportunities */}
      <section className="rounded-2xl bg-[#0F131F] border border-white/10 p-5 space-y-4">
        <h3 className="text-base font-semibold text-white">Programas de Monetização KEIVY WORLD</h3>
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
          {MONETIZATION_STREAMS.map((stream) => (
            <div
              key={stream.key}
              className="rounded-xl bg-[#05060A] border border-white/10 p-4 space-y-1.5"
            >
              <div className="text-sm font-semibold text-white">{stream.title}</div>
              <p className="text-xs text-slate-400 leading-relaxed">{stream.desc}</p>
              <div className="pt-1 text-[11px] font-medium text-blue-400">
                {privateAccount.monetizationEligible && hasRealGateway
                  ? 'Operacional para a tua conta'
                  : 'Requer elegibilidade e gateway ativo'}
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Real Transaction History */}
      <section className="rounded-2xl bg-[#0F131F] border border-white/10 p-5 space-y-4">
        <h3 className="text-base font-semibold text-white">Histórico de Transacções e Relatório</h3>
        {transactions.length === 0 ? (
          <p className="text-sm text-slate-400 py-4 text-center">
            Nenhuma transação financeira registada nesta conta.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-white/10 text-xs text-slate-400">
                  <th className="py-2 pr-3 font-medium">Descrição</th>
                  <th className="py-2 px-3 font-medium">Tipo</th>
                  <th className="py-2 px-3 font-medium">Estado</th>
                  <th className="py-2 pl-3 font-medium text-right">Valor</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/5 text-sm">
                {transactions.map((tx) => (
                  <tr key={tx.id}>
                    <td className="py-3 pr-3 text-slate-200">{tx.description}</td>
                    <td className="py-3 px-3 text-xs text-slate-400">{tx.type}</td>
                    <td className="py-3 px-3 text-xs text-slate-300">{tx.status}</td>
                    <td className="py-3 pl-3 text-right font-mono tabular-nums text-white">
                      {tx.type === 'payout_request' ||
                      tx.type === 'monetization_fee' ||
                      tx.type === 'package_subscription'
                        ? '-'
                        : '+'}
                      {tx.currency === 'MZN' ? '' : '$'}
                      {(tx.amountCents / 100).toFixed(2)} {tx.currency}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
};
