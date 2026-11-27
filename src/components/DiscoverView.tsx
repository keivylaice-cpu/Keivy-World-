import React, { useEffect, useMemo, useState } from 'react';
import { doc, onSnapshot } from 'firebase/firestore';
import {
  Award,
  BadgeCheck,
  Flame,
  Globe,
  Plus,
  Search,
  Send,
  Trophy,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { db } from '../lib/firebase';
import {
  createCommunity,
  toggleCommunityMembership,
  toggleFollowCreator,
} from '../lib/keivyService';
import {
  BLUEPRINT_LIMITS,
  type Community,
  type Post,
  type PublicProfile,
} from '../types/keivy';
import { VideoCatalogBrowser } from './VideoCatalogBrowser';

interface DiscoverViewProps {
  profile: PublicProfile;
  profiles: PublicProfile[];
  posts: Post[];
  communities: Community[];
  followingIds: Set<string>;
  onOpenChatWithUser: (target: PublicProfile) => void;
}

export const DiscoverView: React.FC<DiscoverViewProps> = ({
  profile,
  profiles,
  posts,
  communities,
  followingIds,
  onOpenChatWithUser,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCountry, setSelectedCountry] = useState('Todos');
  const [memberCommunityIds, setMemberCommunityIds] = useState<Set<string>>(new Set());
  const [commModalOpen, setCommModalOpen] = useState(false);

  const [commName, setCommName] = useState('');
  const [commDesc, setCommDesc] = useState('');
  const [commCategory, setCommCategory] = useState('Tecnologia');
  const [commCountry, setCommCountry] = useState('Internacional');
  const [isChallenge, setIsChallenge] = useState(false);
  const [challengePrompt, setChallengePrompt] = useState('');
  const [creatingComm, setCreatingComm] = useState(false);

  useEffect(() => {
    const unsubs: Array<() => void> = [];
    const current = new Set<string>();
    communities.forEach((comm) => {
      const ref = doc(db, 'communities', comm.id, 'members', profile.uid);
      const unsub = onSnapshot(
        ref,
        (snap) => {
          if (snap.exists()) current.add(comm.id);
          else current.delete(comm.id);
          setMemberCommunityIds(new Set(current));
        },
        () => {}
      );
      unsubs.push(unsub);
    });
    return () => unsubs.forEach((u) => u());
  }, [communities, profile.uid]);

  const countries = useMemo(() => {
    const set = new Set<string>(['Todos']);
    posts.forEach((p) => set.add(p.country));
    profiles.forEach((pr) => set.add(pr.country));
    return Array.from(set);
  }, [posts, profiles]);

  const filteredProfiles = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return profiles
      .filter((p) => {
        if (selectedCountry !== 'Todos' && p.country !== selectedCountry) return false;
        if (!q) return true;
        return (
          p.displayName.toLowerCase().includes(q) ||
          p.handle.toLowerCase().includes(q) ||
          p.bio.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => b.followersCount + b.totalViews - (a.followersCount + a.totalViews));
  }, [profiles, searchQuery, selectedCountry]);

  const filteredPosts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return posts
      .filter((p) => {
        if (p.moderationStatus !== 'approved') return false;
        if (selectedCountry !== 'Todos' && p.country !== selectedCountry) return false;
        if (!q) return true;
        return (
          p.caption.toLowerCase().includes(q) ||
          p.authorName.toLowerCase().includes(q) ||
          p.hashtags.some((h) => h.toLowerCase().includes(q))
        );
      })
      .sort((a, b) => b.likesCount * 2 + b.viewsCount - (a.likesCount * 2 + a.viewsCount));
  }, [posts, searchQuery, selectedCountry]);

  const trendingHashtags = useMemo(() => {
    const counts: Record<string, number> = {};
    posts.forEach((p) => {
      if (selectedCountry !== 'Todos' && p.country !== selectedCountry) return;
      p.hashtags.forEach((tag) => {
        counts[tag] = (counts[tag] ?? 0) + 1;
      });
    });
    return Object.entries(counts)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 8);
  }, [posts, selectedCountry]);

  const handleCreateCommunity = async (e: React.FormEvent) => {
    e.preventDefault();
    if (commName.trim().length < 2 || commDesc.trim().length < 5) return;
    setCreatingComm(true);
    try {
      await createCommunity({
        name: commName,
        description: commDesc,
        category: commCategory,
        countryScope: commCountry,
        creatorId: profile.uid,
        isChallenge,
        challengePrompt,
      });
      setCommName('');
      setCommDesc('');
      setChallengePrompt('');
      setIsChallenge(false);
      setCommModalOpen(false);
    } finally {
      setCreatingComm(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Search & Country Filter */}
      <div className="rounded-2xl bg-[#0F131F] border border-white/10 p-4 sm:p-5 space-y-4">
        <div className="flex flex-col sm:flex-row gap-3">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Pesquisar pessoas, vídeos, publicações ou #hashtags..."
              className="w-full min-h-[44px] rounded-xl bg-[#05060A] border border-white/10 pl-10 pr-4 text-sm text-white focus:outline-none focus:border-blue-500"
            />
          </div>

          <select
            value={selectedCountry}
            onChange={(e) => setSelectedCountry(e.target.value)}
            className="min-h-[44px] rounded-xl bg-[#05060A] border border-white/10 px-3.5 text-sm text-white focus:outline-none focus:border-blue-500"
          >
            {countries.map((c) => (
              <option key={c} value={c}>
                País: {c}
              </option>
            ))}
          </select>
        </div>

        {/* International Hashtags */}
        {trendingHashtags.length > 0 && (
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className="text-slate-400 flex items-center gap-1.5 mr-1">
              <Flame className="w-3.5 h-3.5 text-blue-400" />
              Tendências:
            </span>
            {trendingHashtags.map(([tag, count]) => (
              <button
                key={tag}
                type="button"
                onClick={() => setSearchQuery(tag)}
                className="px-2.5 py-1 rounded-lg bg-white/5 hover:bg-blue-600/20 text-blue-300 transition-colors font-mono tabular-nums"
              >
                #{tag} ({count})
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Ranking & Featured Creators */}
      <section className="rounded-2xl bg-[#0F131F] border border-white/10 p-5 space-y-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Trophy className="w-5 h-5 text-blue-400" />
            <h2 className="text-base font-semibold text-white">Ranking e Criadores em Destaque</h2>
          </div>
          <span className="text-xs text-slate-400 font-mono tabular-nums">
            {filteredProfiles.length} perfis
          </span>
        </div>

        {filteredProfiles.length === 0 ? (
          <p className="text-sm text-slate-400 py-4">Nenhum criador encontrado para esta pesquisa.</p>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {filteredProfiles.slice(0, 8).map((creator, idx) => {
              const isSelf = creator.uid === profile.uid;
              const isFollowing = followingIds.has(creator.uid);
              return (
                <div
                  key={creator.uid}
                  className="rounded-xl bg-[#05060A] border border-white/10 p-3.5 flex items-center justify-between gap-3"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <span className="text-xs font-mono tabular-nums text-slate-500 w-5 text-center shrink-0">
                      #{idx + 1}
                    </span>
                    <img
                      src={creator.avatarUrl || '/src/assets/images/keivy_brand_emblem_1795685428879.jpg'}
                      alt={creator.displayName}
                      referrerPolicy="no-referrer"
                      className="w-10 h-10 rounded-full object-cover shrink-0"
                    />
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <span className="text-sm font-semibold text-white truncate">
                          {creator.displayName}
                        </span>
                        {creator.isVerified && <BadgeCheck className="w-4 h-4 text-blue-400 shrink-0" />}
                      </div>
                      <div className="text-xs text-slate-400 truncate">
                        @{creator.handle} · {creator.country} ·{' '}
                        <span className="font-mono tabular-nums">{creator.followersCount}</span> seguidores
                      </div>
                    </div>
                  </div>

                  {!isSelf && (
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() =>
                          toggleFollowCreator({
                            followerId: profile.uid,
                            followerName: profile.displayName,
                            targetId: creator.uid,
                            currentlyFollowing: isFollowing,
                          })
                        }
                        className={`min-h-[36px] px-3 rounded-lg text-xs font-medium flex items-center gap-1 ${
                          isFollowing
                            ? 'bg-white/10 text-slate-200'
                            : 'bg-blue-600 text-white hover:bg-blue-500'
                        }`}
                      >
                        <UserPlus className="w-3.5 h-3.5" />
                        <span>{isFollowing ? 'A Seguir' : 'Seguir'}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => onOpenChatWithUser(creator)}
                        aria-label="Mensagem privada"
                        className="p-2 rounded-lg text-slate-400 hover:text-white hover:bg-white/5"
                      >
                        <Send className="w-4 h-4" />
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Communities & Creative Challenges */}
      <section className="rounded-2xl bg-[#0F131F] border border-white/10 p-5 space-y-4">
        <div className="flex items-center justify-between gap-4">
          <div className="flex items-center gap-2">
            <Users className="w-5 h-5 text-purple-400" />
            <h2 className="text-base font-semibold text-white">Comunidades & Desafios Criativos</h2>
          </div>
          <button
            type="button"
            onClick={() => setCommModalOpen(true)}
            className="min-h-[40px] px-3.5 py-1.5 rounded-xl bg-purple-600 hover:bg-purple-500 text-white text-xs font-medium flex items-center gap-1.5 whitespace-nowrap shrink-0"
          >
            <Plus className="w-4 h-4" />
            <span>Criar Comunidade</span>
          </button>
        </div>

        {communities.length === 0 ? (
          <div className="rounded-xl bg-[#05060A] border border-white/10 p-6 text-center space-y-2">
            <p className="text-sm text-slate-300">Ainda não existem comunidades criadas.</p>
            <p className="text-xs text-slate-500">
              Inicia a primeira comunidade temática ou desafio criativo seguro do KEIVY WORLD.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {communities.map((comm) => {
              const isMember = memberCommunityIds.has(comm.id);
              return (
                <div
                  key={comm.id}
                  className="rounded-xl bg-[#05060A] border border-white/10 p-4 flex flex-col justify-between gap-3"
                >
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <h3 className="text-sm font-semibold text-white">{comm.name}</h3>
                      {comm.isChallenge && (
                        <span className="text-xs text-purple-400 flex items-center gap-1 shrink-0">
                          <Award className="w-3.5 h-3.5" />
                          Desafio
                        </span>
                      )}
                    </div>
                    <div className="text-xs text-slate-400">
                      {comm.category} · {comm.countryScope} ·{' '}
                      <span className="font-mono tabular-nums">{comm.membersCount}</span> membros
                    </div>
                    <p className="text-xs text-slate-300 leading-relaxed">{comm.description}</p>
                    {comm.isChallenge && comm.challengePrompt && (
                      <p className="text-xs text-blue-300 pt-1">
                        Missão: {comm.challengePrompt}
                      </p>
                    )}
                  </div>

                  <button
                    type="button"
                    onClick={() =>
                      toggleCommunityMembership({
                        communityId: comm.id,
                        userId: profile.uid,
                        isMember,
                      })
                    }
                    className={`w-full min-h-[40px] rounded-xl text-xs font-medium transition-colors ${
                      isMember
                        ? 'bg-white/10 text-slate-200 hover:bg-white/15'
                        : 'bg-blue-600/20 border border-blue-500/30 text-blue-300 hover:bg-blue-600/30'
                    }`}
                  >
                    {isMember ? 'Sair da Comunidade' : 'Participar'}
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Popular Content */}
      <section className="rounded-2xl bg-[#0F131F] border border-white/10 p-5 space-y-4">
        <div className="flex items-center gap-2">
          <Globe className="w-5 h-5 text-blue-400" />
          <h2 className="text-base font-semibold text-white">Conteúdos Populares</h2>
        </div>

        {filteredPosts.length === 0 ? (
          <p className="text-sm text-slate-400">Nenhuma publicação corresponde à pesquisa atual.</p>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {filteredPosts.slice(0, 6).map((p) => (
              <div key={p.id} className="rounded-xl bg-[#05060A] border border-white/10 p-4 space-y-2">
                <div className="flex items-center justify-between text-xs text-slate-400">
                  <span className="font-medium text-white">{p.authorName}</span>
                  <span className="font-mono tabular-nums">
                    {p.likesCount} gostos · {p.viewsCount} vistas
                  </span>
                </div>
                <p className="text-sm text-slate-300 line-clamp-3">{p.caption}</p>
                <div className="text-xs text-blue-400">
                  {p.country} · {p.category}
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* KEIVY WORLD 233-Video Catalog */}
      <VideoCatalogBrowser
        externalSearch={searchQuery}
        externalCountry={selectedCountry}
      />

      {/* Create Community Modal */}
      {commModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-4">
          <div className="w-full max-w-md rounded-2xl bg-[#0F131F] border border-white/10 p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-semibold text-white">Nova Comunidade / Desafio</h3>
              <button
                type="button"
                onClick={() => setCommModalOpen(false)}
                className="p-2 rounded-lg text-slate-400 hover:text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleCreateCommunity} className="space-y-3">
              <input
                type="text"
                required
                minLength={2}
                maxLength={BLUEPRINT_LIMITS.COMMUNITY_NAME_MAX}
                value={commName}
                onChange={(e) => setCommName(e.target.value)}
                placeholder="Nome da comunidade"
                className="w-full min-h-[44px] rounded-xl bg-[#05060A] border border-white/10 px-3.5 text-sm text-white focus:outline-none focus:border-blue-500"
              />
              <textarea
                rows={3}
                required
                minLength={5}
                maxLength={BLUEPRINT_LIMITS.COMMUNITY_DESC_MAX}
                value={commDesc}
                onChange={(e) => setCommDesc(e.target.value)}
                placeholder="Propósito e regras de convivência segura..."
                className="w-full rounded-xl bg-[#05060A] border border-white/10 p-3 text-sm text-white focus:outline-none focus:border-blue-500"
              />
              <div className="grid grid-cols-2 gap-3">
                <input
                  type="text"
                  required
                  value={commCategory}
                  onChange={(e) => setCommCategory(e.target.value)}
                  placeholder="Categoria"
                  className="w-full min-h-[44px] rounded-xl bg-[#05060A] border border-white/10 px-3 text-sm text-white"
                />
                <input
                  type="text"
                  required
                  value={commCountry}
                  onChange={(e) => setCommCountry(e.target.value)}
                  placeholder="País / Global"
                  className="w-full min-h-[44px] rounded-xl bg-[#05060A] border border-white/10 px-3 text-sm text-white"
                />
              </div>
              <label className="flex items-center gap-2 text-xs text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={isChallenge}
                  onChange={(e) => setIsChallenge(e.target.checked)}
                />
                <span>Incluir desafio criativo seguro</span>
              </label>
              {isChallenge && (
                <input
                  type="text"
                  maxLength={300}
                  value={challengePrompt}
                  onChange={(e) => setChallengePrompt(e.target.value)}
                  placeholder="Descrição do desafio (ex: Vídeo de 60s sobre inovação local)"
                  className="w-full min-h-[44px] rounded-xl bg-[#05060A] border border-white/10 px-3 text-sm text-white"
                />
              )}
              <button
                type="submit"
                disabled={creatingComm}
                className="w-full min-h-[44px] rounded-xl bg-purple-600 hover:bg-purple-500 text-white text-sm font-semibold disabled:opacity-50"
              >
                {creatingComm ? 'A criar...' : 'Criar Comunidade'}
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
