import React, { useMemo } from 'react';
import { BarChart3, Eye, Film, Heart, Sparkles, TrendingUp, Users } from 'lucide-react';
import type {
  PlatformSetting,
  Post,
  PrivateAccount,
  PublicProfile,
  WalletTransaction,
} from '../types/keivy';

interface CreatorStudioViewProps {
  profile: PublicProfile;
  privateAccount: PrivateAccount;
  posts: Post[];
  transactions: WalletTransaction[];
  platformSettings: PlatformSetting | null;
  onOpenAI: () => void;
}

export const CreatorStudioView: React.FC<CreatorStudioViewProps> = ({
  profile,
  privateAccount,
  posts,
  transactions,
  platformSettings,
  onOpenAI,
}) => {
  const myPosts = useMemo(
    () => posts.filter((p) => p.authorId === profile.uid && p.moderationStatus !== 'removed'),
    [posts, profile.uid]
  );

  const myVideos = useMemo(
    () => myPosts.filter((p) => p.mediaType === 'video' || p.mediaType === 'short'),
    [myPosts]
  );
  const myShortsCount = useMemo(
    () => myPosts.filter((p) => p.mediaType === 'short').length,
    [myPosts]
  );

  const metrics = useMemo(() => {
    const totalViews = myPosts.reduce((sum, p) => sum + p.viewsCount, 0);
    const totalLikes = myPosts.reduce((sum, p) => sum + p.likesCount, 0);
    const totalComments = myPosts.reduce((sum, p) => sum + p.commentsCount, 0);
    const totalShares = myPosts.reduce((sum, p) => sum + p.sharesCount, 0);
    const interactions = totalLikes + totalComments + totalShares;
    const engagementRate = totalViews > 0 ? ((interactions / totalViews) * 100).toFixed(1) : '0.0';
    const eligibleSettledCents = transactions
      .filter(
        (t) =>
          t.status === 'settled' &&
          t.type !== 'payout_request' &&
          t.type !== 'monetization_fee' &&
          t.type !== 'package_subscription'
      )
      .reduce((sum, t) => sum + t.amountCents, 0);

    return {
      totalViews,
      totalLikes,
      totalComments,
      totalShares,
      interactions,
      engagementRate,
      eligibleSettledCents,
    };
  }, [myPosts, transactions]);

  const minFollowers = platformSettings?.creatorRewardMinFollowers ?? 1000;
  const minViews = platformSettings?.creatorRewardMinViews ?? 10000;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-white">Painel do Criador</h2>
          <p className="text-xs text-slate-400">
            Métricas reais calculadas diretamente das tuas publicações e interações no KEIVY WORLD.
          </p>
        </div>

        <button
          type="button"
          onClick={onOpenAI}
          className="min-h-[44px] px-4 py-2 rounded-xl bg-gradient-to-r from-blue-600 to-purple-600 hover:from-blue-500 hover:to-purple-500 text-white text-xs sm:text-sm font-semibold flex items-center gap-2 whitespace-nowrap shrink-0"
        >
          <Sparkles className="w-4 h-4" />
          <span>Otimizar Publicações com Keivy AI</span>
        </button>
      </div>

      {/* 4 Primary KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="rounded-2xl bg-[#0F131F] border border-white/10 p-4 space-y-2">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>Seguidores</span>
            <Users className="w-4 h-4 text-blue-400" />
          </div>
          <div className="text-2xl font-bold text-white font-mono tabular-nums">
            {profile.followersCount}
          </div>
          <p className="text-[11px] text-slate-500">
            Meta programa: <span className="font-mono tabular-nums">{minFollowers}</span>
          </p>
        </div>

        <div className="rounded-2xl bg-[#0F131F] border border-white/10 p-4 space-y-2">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>Visualizações</span>
            <Eye className="w-4 h-4 text-purple-400" />
          </div>
          <div className="text-2xl font-bold text-white font-mono tabular-nums">
            {metrics.totalViews}
          </div>
          <p className="text-[11px] text-slate-500">
            Meta programa: <span className="font-mono tabular-nums">{minViews}</span>
          </p>
        </div>

        <div className="rounded-2xl bg-[#0F131F] border border-white/10 p-4 space-y-2">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>Interações</span>
            <Heart className="w-4 h-4 text-blue-400" />
          </div>
          <div className="text-2xl font-bold text-white font-mono tabular-nums">
            {metrics.interactions}
          </div>
          <p className="text-[11px] text-slate-500">
            Taxa: <span className="font-mono tabular-nums">{metrics.engagementRate}%</span>
          </p>
        </div>

        <div className="rounded-2xl bg-[#0F131F] border border-white/10 p-4 space-y-2">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>Rendimentos Elegíveis</span>
            <TrendingUp className="w-4 h-4 text-purple-400" />
          </div>
          <div className="text-2xl font-bold text-white font-mono tabular-nums">
            ${(metrics.eligibleSettledCents / 100).toFixed(2)}
          </div>
          <p className="text-[11px] text-slate-500">
            {privateAccount.monetizationEligible
              ? 'Estado: Elegível (Monetização Gratuita)'
              : 'Monetização gratuita ao cumprir critérios'}
          </p>
        </div>
      </div>

      {/* Video Performance Table */}
      <section className="rounded-2xl bg-[#0F131F] border border-white/10 p-5 space-y-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Film className="w-5 h-5 text-blue-400" />
            <h3 className="text-base font-semibold text-white">Desempenho dos Vídeos, Shorts e Publicações</h3>
          </div>
          <span className="text-xs text-slate-400 font-mono tabular-nums">
            {myVideos.length} vídeos/shorts ({myShortsCount} shorts) · {myPosts.length} publicações
          </span>
        </div>

        {myPosts.length === 0 ? (
          <p className="text-sm text-slate-400 py-6 text-center">
            Publica o teu primeiro vídeo ou conteúdo para acompanhar visualizações, gostos, comentários e partilhas aqui.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-white/10 text-xs text-slate-400">
                  <th className="py-2.5 pr-4 font-medium">Publicação</th>
                  <th className="py-2.5 px-3 font-medium">Formato</th>
                  <th className="py-2.5 px-3 font-medium text-right">Vistas</th>
                  <th className="py-2.5 px-3 font-medium text-right">Gostos</th>
                  <th className="py-2.5 px-3 font-medium text-right">Comentários</th>
                  <th className="py-2.5 pl-3 font-medium text-right">Partilhas</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/5 text-sm">
                {myPosts.map((p) => (
                  <tr key={p.id} className="hover:bg-white/[0.02]">
                    <td className="py-3 pr-4 max-w-xs truncate text-slate-200">{p.caption}</td>
                    <td className="py-3 px-3 text-xs text-slate-400 capitalize">{p.mediaType}</td>
                    <td className="py-3 px-3 text-right font-mono tabular-nums text-white">
                      {p.viewsCount}
                    </td>
                    <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-300">
                      {p.likesCount}
                    </td>
                    <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-300">
                      {p.commentsCount}
                    </td>
                    <td className="py-3 pl-3 text-right font-mono tabular-nums text-slate-300">
                      {p.sharesCount}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Growth & Optimization Insights */}
      <section className="rounded-2xl bg-[#0F131F] border border-white/10 p-5 space-y-3">
        <div className="flex items-center gap-2">
          <BarChart3 className="w-5 h-5 text-purple-400" />
          <h3 className="text-base font-semibold text-white">Ferramentas de Crescimento</h3>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs text-slate-300">
          <div className="rounded-xl bg-[#05060A] border border-white/10 p-4 space-y-1.5">
            <p className="font-semibold text-white">Consistência e Retenção</p>
            <p className="text-slate-400 leading-relaxed">
              Publicações com hashtags regionais e gancho forte nos primeiros segundos geram maior descoberta no feed internacional.
            </p>
          </div>
          <div className="rounded-xl bg-[#05060A] border border-white/10 p-4 space-y-1.5">
            <p className="font-semibold text-white">Comunidades Temáticas</p>
            <p className="text-slate-400 leading-relaxed">
              Participa em desafios criativos na aba Descobrir para atrair seguidores alinhados com o teu nicho.
            </p>
          </div>
          <div className="rounded-xl bg-[#05060A] border border-white/10 p-4 space-y-1.5">
            <p className="font-semibold text-white">Assistência Keivy AI</p>
            <p className="text-slate-400 leading-relaxed">
              Usa os modos Ideias de Vídeo e Escrever Textos da Keivy AI para estruturar roteiros antes de gravar.
            </p>
          </div>
        </div>
      </section>
    </div>
  );
};
