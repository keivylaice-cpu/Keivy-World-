import React, { useEffect, useMemo, useState } from 'react';
import {
  collection,
  doc,
  increment,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  updateDoc,
  where,
} from 'firebase/firestore';
import {
  BadgeCheck,
  Eye,
  Film,
  Flag,
  Heart,
  Image as ImageIcon,
  MessageCircle,
  Plus,
  Radio,
  Send,
  Share2,
  ShieldAlert,
  Sparkles,
  Trash2,
  Upload,
  UserPlus,
  X,
  Zap,
} from 'lucide-react';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import {
  addCommentToPost,
  createPublication,
  submitReport,
  toggleFollowCreator,
  toggleLikePost,
  uploadMediaFile,
} from '../lib/keivyService';
import {
  BLUEPRINT_LIMITS,
  type MediaType,
  type PlatformSetting,
  type Post,
  type PostComment,
  type PrivateAccount,
  type PublicProfile,
} from '../types/keivy';
import { KEIVY_VIDEO_CATALOG, type CatalogVideo } from '../data/keivyVideoCatalog';
import { VideoCatalogBrowser } from './VideoCatalogBrowser';

interface FeedViewProps {
  profile: PublicProfile;
  privateAccount: PrivateAccount;
  posts: Post[];
  profilesMap: Record<string, PublicProfile>;
  followingIds: Set<string>;
  platformSettings: PlatformSetting | null;
  draftFromAI: string;
  onClearDraftFromAI: () => void;
  onOpenAI: () => void;
  onOpenChatWithUser: (target: PublicProfile) => void;
}

type FeedFilter = 'for_you' | 'following' | 'shorts' | 'videos' | 'stories';

export const FeedView: React.FC<FeedViewProps> = ({
  profile,
  privateAccount,
  posts,
  profilesMap,
  followingIds,
  platformSettings,
  draftFromAI,
  onClearDraftFromAI,
  onOpenAI,
  onOpenChatWithUser,
}) => {
  const [filter, setFilter] = useState<FeedFilter>('for_you');
  const [composerOpen, setComposerOpen] = useState(false);
  const [mediaType, setMediaType] = useState<MediaType>('text');
  const [caption, setCaption] = useState('');
  const [hashtagsText, setHashtagsText] = useState('');
  const [category, setCategory] = useState('Criatividade');
  const [country, setCountry] = useState(profile.country || 'Internacional');
  const [mediaUrl, setMediaUrl] = useState('');
  const [uploadingMedia, setUploadingMedia] = useState(false);
  const [publishing, setPublishing] = useState(false);
  const [isAgeRestricted, setIsAgeRestricted] = useState(false);
  const [composerError, setComposerError] = useState<string | null>(null);

  const [likedPostIds, setLikedPostIds] = useState<Set<string>>(new Set());
  const [activeCommentPost, setActiveCommentPost] = useState<Post | null>(null);
  const [comments, setComments] = useState<PostComment[]>([]);
  const [commentText, setCommentText] = useState('');
  const [sendingComment, setSendingComment] = useState(false);

  const [reportTarget, setReportTarget] = useState<Post | null>(null);
  const [reportReason, setReportReason] = useState('');
  const [reportSuccess, setReportSuccess] = useState<string | null>(null);
  const [shareToast, setShareToast] = useState<string | null>(null);
  const [liveNoticeOpen, setLiveNoticeOpen] = useState(false);
  const [shortsCategory, setShortsCategory] = useState<string>('Todos');
  const [shortsVisibleCount, setShortsVisibleCount] = useState<number>(9);

  // If draft arrives from Keivy AI, open composer pre-filled
  useEffect(() => {
    if (draftFromAI.trim()) {
      setCaption(draftFromAI);
      setComposerOpen(true);
      onClearDraftFromAI();
    }
  }, [draftFromAI, onClearDraftFromAI]);

  // Listen to likes of current user per visible post
  useEffect(() => {
    const unsubs: Array<() => void> = [];
    const currentLiked = new Set<string>();
    const visibleSlice = posts.slice(0, 30);

    visibleSlice.forEach((post) => {
      const likeDocRef = doc(db, 'posts', post.id, 'likes', profile.uid);
      const unsub = onSnapshot(
        likeDocRef,
        (snap) => {
          if (snap.exists()) {
            currentLiked.add(post.id);
          } else {
            currentLiked.delete(post.id);
          }
          setLikedPostIds(new Set(currentLiked));
        },
        () => {
          // Ignore single-doc listener permission edge on removed post
        }
      );
      unsubs.push(unsub);
    });

    return () => unsubs.forEach((u) => u());
  }, [posts, profile.uid]);

  // Listen to comments of open comment modal
  useEffect(() => {
    if (!activeCommentPost) {
      setComments([]);
      return;
    }
    const q = query(
      collection(db, 'posts', activeCommentPost.id, 'comments'),
      orderBy('createdAt', 'asc')
    );
    const unsub = onSnapshot(
      q,
      (snap) => {
        setComments(snap.docs.map((d) => d.data() as PostComment));
      },
      (err) => {
        console.warn('Erro ao carregar comentários:', err);
      }
    );
    return () => unsub();
  }, [activeCommentPost]);

  const safePosts = useMemo(() => {
    const minorFiltered = posts.filter((p) => {
      if (p.moderationStatus !== 'approved') return false;
      if ((privateAccount.isMinor || profile.safetyMode === 'strict') && p.isAgeRestricted) {
        return false;
      }
      return true;
    });

    if (filter === 'following') {
      return minorFiltered.filter(
        (p) => followingIds.has(p.authorId) || p.authorId === profile.uid
      );
    }
    if (filter === 'shorts') {
      return minorFiltered.filter((p) => p.mediaType === 'short');
    }
    if (filter === 'videos') {
      return minorFiltered.filter((p) => p.mediaType === 'video');
    }
    if (filter === 'stories') {
      return minorFiltered.filter((p) => p.mediaType === 'story');
    }
    // Personalized ranking: follows + country match + engagement + recency
    return [...minorFiltered].sort((a, b) => {
      const score = (post: Post) => {
        const followBoost = followingIds.has(post.authorId) ? 25 : 0;
        const countryBoost = post.country === profile.country ? 10 : 0;
        const engage = post.likesCount * 2 + post.commentsCount * 3 + post.viewsCount * 0.2;
        const ts = post.createdAt?.toMillis?.() ?? Date.now();
        return ts / 1_000_000 + followBoost + countryBoost + engage;
      };
      return score(b) - score(a);
    });
  }, [posts, filter, followingIds, profile.uid, profile.country, profile.safetyMode, privateAccount.isMinor]);

  const catalogShorts = useMemo(() => {
    const base =
      shortsCategory === 'Todos'
        ? KEIVY_VIDEO_CATALOG
        : KEIVY_VIDEO_CATALOG.filter((v) => v.category === shortsCategory);
    return base.slice(0, shortsVisibleCount);
  }, [shortsCategory, shortsVisibleCount]);

  const stories = useMemo(
    () =>
      posts.filter(
        (p) =>
          p.mediaType === 'story' &&
          p.moderationStatus === 'approved' &&
          !((privateAccount.isMinor || profile.safetyMode === 'strict') && p.isAgeRestricted)
      ),
    [posts, privateAccount.isMinor, profile.safetyMode]
  );

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setComposerError(null);
    setUploadingMedia(true);
    try {
      const result = await uploadMediaFile(file);
      setMediaUrl(result.url);
      if (mediaType !== 'story' && !(mediaType === 'short' && result.mediaType === 'video')) {
        setMediaType(result.mediaType);
      }
    } catch (err) {
      setComposerError(err instanceof Error ? err.message : 'Erro ao carregar ficheiro.');
    } finally {
      setUploadingMedia(false);
    }
  };

  const handlePublish = async (e: React.FormEvent) => {
    e.preventDefault();
    setComposerError(null);

    if (caption.trim().length < 2) {
      setComposerError('Escreve uma legenda ou mensagem para publicar.');
      return;
    }
    if ((mediaType === 'photo' || mediaType === 'video' || mediaType === 'short') && !mediaUrl.trim()) {
      setComposerError('Carrega uma fotografia, vídeo ou Short do teu dispositivo.');
      return;
    }

    setPublishing(true);
    try {
      const tags = hashtagsText
        .split(/[\s,]+/)
        .map((t) => t.trim())
        .filter(Boolean);

      await createPublication({
        authorId: profile.uid,
        authorHandle: profile.handle,
        authorName: profile.displayName,
        authorAvatar: profile.avatarUrl,
        authorCountry: profile.country,
        mediaType,
        mediaUrl: mediaUrl.trim(),
        caption: caption.trim(),
        hashtags: tags,
        category,
        country,
        isAgeRestricted,
      });

      setCaption('');
      setHashtagsText('');
      setMediaUrl('');
      setMediaType('text');
      setIsAgeRestricted(false);
      setComposerOpen(false);
    } catch (err) {
      setComposerError(err instanceof Error ? err.message : 'Erro ao publicar.');
    } finally {
      setPublishing(false);
    }
  };

  const handleToggleLike = async (post: Post) => {
    const liked = likedPostIds.has(post.id);
    await toggleLikePost({
      postId: post.id,
      userId: profile.uid,
      actorName: profile.displayName,
      authorId: post.authorId,
      currentlyLiked: liked,
    });
  };

  const handleSendComment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeCommentPost || !commentText.trim()) return;
    setSendingComment(true);
    try {
      await addCommentToPost({
        postId: activeCommentPost.id,
        authorId: profile.uid,
        authorHandle: profile.handle,
        authorName: profile.displayName,
        authorAvatar: profile.avatarUrl,
        postAuthorId: activeCommentPost.authorId,
        text: commentText.trim(),
      });
      setCommentText('');
    } finally {
      setSendingComment(false);
    }
  };

  const handleSharePost = async (post: Post) => {
    try {
      await updateDoc(doc(db, 'posts', post.id), {
        sharesCount: increment(1),
        updatedAt: serverTimestamp(),
      });
      const shareUrl = `${window.location.origin}/?post=${post.id}`;
      if (navigator.clipboard) {
        await navigator.clipboard.writeText(shareUrl);
      }
      setShareToast('Ligação copiada e partilha registada.');
      setTimeout(() => setShareToast(null), 2500);
    } catch {
      setShareToast('Não foi possível partilhar agora.');
      setTimeout(() => setShareToast(null), 2500);
    }
  };

  const handleRegisterView = async (post: Post) => {
    try {
      await updateDoc(doc(db, 'posts', post.id), {
        viewsCount: increment(1),
        updatedAt: serverTimestamp(),
      });
    } catch {
      // Non-blocking view increment
    }
  };

  const handleDeleteOwnPost = async (postId: string) => {
    try {
      await updateDoc(doc(db, 'posts', postId), {
        moderationStatus: 'removed',
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `posts/${postId}`);
    }
  };

  const handleSubmitReport = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reportTarget || reportReason.trim().length < 5) return;
    await submitReport({
      reporterId: profile.uid,
      targetType: 'post',
      targetId: reportTarget.id,
      reason: reportReason,
    });
    setReportTarget(null);
    setReportReason('');
    setReportSuccess('Denúncia enviada para moderação do Fundador.');
    setTimeout(() => setReportSuccess(null), 3000);
  };

  const handleUseCatalogVideo = (video: CatalogVideo, asShort = false) => {
    setMediaType(asShort ? 'short' : 'video');
    setMediaUrl(video.videoUrl);
    setCaption(video.title);
    setCategory(video.category);
    setHashtagsText(video.hashtags.join(' '));
    setComposerOpen(true);
  };

  return (
    <div className="space-y-6">
      {/* Top Action & Filter Strip */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-1 p-1 rounded-xl bg-[#0F131F] border border-white/10 overflow-x-auto">
          {(
            [
              { id: 'for_you', label: 'Para Ti' },
              { id: 'following', label: 'A Seguir' },
              { id: 'shorts', label: 'Shorts' },
              { id: 'videos', label: `Vídeos (${KEIVY_VIDEO_CATALOG.length})` },
              { id: 'stories', label: 'Histórias' },
            ] as Array<{ id: FeedFilter; label: string }>
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setFilter(tab.id)}
              className={`min-h-[40px] px-3.5 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
                filter === tab.id
                  ? 'bg-blue-600 text-white'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => {
              setMediaType('short');
              setComposerOpen(true);
            }}
            className="min-h-[44px] px-3.5 py-2 rounded-xl border border-purple-500/40 bg-purple-600/15 hover:bg-purple-600/25 text-purple-200 text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors"
          >
            <Zap className="w-4 h-4 text-purple-400" />
            <span>Publicar Short</span>
          </button>

          <button
            type="button"
            onClick={() => setLiveNoticeOpen(true)}
            className="min-h-[44px] px-3.5 py-2 rounded-xl border border-white/10 bg-[#0F131F] hover:bg-white/5 text-slate-300 text-xs font-medium flex items-center gap-2 whitespace-nowrap shrink-0 transition-colors"
          >
            <Radio className="w-4 h-4 text-purple-400" />
            <span>Em Direto</span>
          </button>

          <button
            type="button"
            onClick={() => setComposerOpen(true)}
            className="min-h-[44px] px-4 py-2 rounded-xl bg-gradient-to-r from-blue-600 to-purple-600 hover:from-blue-500 hover:to-purple-500 text-white text-xs sm:text-sm font-semibold flex items-center gap-2 whitespace-nowrap shrink-0 transition-all"
          >
            <Plus className="w-4 h-4" />
            <span>Nova Publicação</span>
          </button>
        </div>
      </div>

      {/* Stories Strip (Real Firestore Stories) */}
      {stories.length > 0 && (
        <section className="rounded-2xl bg-[#0F131F] border border-white/10 p-4 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-white">Histórias Recentes</h2>
            <span className="text-xs text-slate-400 font-mono tabular-nums">{stories.length} ativas</span>
          </div>
          <div className="flex items-stretch gap-3 overflow-x-auto pb-1">
            {stories.slice(0, 10).map((story) => (
              <div
                key={story.id}
                className="w-40 shrink-0 rounded-xl bg-[#05060A] border border-white/10 overflow-hidden flex flex-col"
              >
                {story.mediaUrl ? (
                  <img
                    src={story.mediaUrl}
                    alt={story.authorName}
                    referrerPolicy="no-referrer"
                    className="w-full h-28 object-cover"
                  />
                ) : (
                  <div className="w-full h-28 bg-gradient-to-br from-blue-900/50 to-purple-900/50 p-3 flex items-center justify-center text-center">
                    <p className="text-xs text-slate-100 line-clamp-3">{story.caption}</p>
                  </div>
                )}
                <div className="p-2.5 flex items-center gap-2">
                  <img
                    src={story.authorAvatar || '/src/assets/images/keivy_brand_emblem_1795685428879.jpg'}
                    alt={story.authorName}
                    referrerPolicy="no-referrer"
                    className="w-6 h-6 rounded-full object-cover shrink-0"
                  />
                  <span className="text-xs text-slate-200 truncate">{story.authorName}</span>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {shareToast && (
        <div className="rounded-xl bg-blue-950/70 border border-blue-500/40 px-4 py-2.5 text-xs text-blue-200">
          {shareToast}
        </div>
      )}

      {reportSuccess && (
        <div className="rounded-xl bg-purple-950/70 border border-purple-500/40 px-4 py-2.5 text-xs text-purple-200">
          {reportSuccess}
        </div>
      )}

      {/* Shorts Tab Header Banner */}
      {filter === 'shorts' && (
        <section className="rounded-2xl bg-gradient-to-r from-purple-950/60 via-[#0F131F] to-blue-950/60 border border-purple-500/30 p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2 text-purple-300 text-xs font-semibold uppercase tracking-wider">
              <Zap className="w-4 h-4" />
              <span>KEIVY SHORTS</span>
            </div>
            <h2 className="text-lg font-bold text-white">Vídeos Curtos Verticais da Comunidade</h2>
            <p className="text-xs text-slate-300">
              Todas as contas podem publicar os seus próprios vídeos em Shorts e descobrir clips rápidos de Comédia, Drama e Música.
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              setMediaType('short');
              setComposerOpen(true);
            }}
            className="min-h-[44px] px-4 py-2.5 rounded-xl bg-gradient-to-r from-purple-600 to-blue-600 hover:from-purple-500 hover:to-blue-500 text-white text-xs font-semibold flex items-center gap-2 whitespace-nowrap shrink-0"
          >
            <Plus className="w-4 h-4" />
            <span>Postar Meu Short</span>
          </button>
        </section>
      )}

      {/* Feed List */}
      {safePosts.length === 0 && filter !== 'videos' && filter !== 'shorts' && filter !== 'for_you' ? (
        <div className="rounded-2xl bg-[#0F131F] border border-white/10 p-10 text-center space-y-4">
          <div className="w-12 h-12 rounded-2xl bg-blue-600/15 border border-blue-500/30 flex items-center justify-center text-blue-400 mx-auto">
            <Film className="w-6 h-6" />
          </div>
          <div className="space-y-1.5 max-w-md mx-auto">
            <h3 className="text-lg font-semibold text-white">Ainda não existem publicações neste filtro</h3>
            <p className="text-sm text-slate-400">
              Cria a primeira publicação com vídeo, fotografia, história ou texto, ou pede ideias à Keivy AI.
            </p>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-3">
            <button
              type="button"
              onClick={() => setComposerOpen(true)}
              className="min-h-[44px] px-5 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-sm font-medium transition-colors"
            >
              Publicar Agora
            </button>
            <button
              type="button"
              onClick={onOpenAI}
              className="min-h-[44px] px-5 py-2.5 rounded-xl border border-white/15 bg-white/5 hover:bg-white/10 text-slate-200 text-sm font-medium transition-colors"
            >
              Criar Ideia com Keivy AI
            </button>
          </div>
        </div>
      ) : (
        <div className="space-y-5">
          {safePosts.map((post) => {
            const authorProfile = profilesMap[post.authorId];
            const isLiked = likedPostIds.has(post.id);
            const isFollowing = followingIds.has(post.authorId);
            const isSelf = post.authorId === profile.uid;
            const createdStr = post.createdAt?.toDate
              ? post.createdAt.toDate().toLocaleDateString('pt-PT', {
                  day: '2-digit',
                  month: 'short',
                })
              : 'Agora';

            return (
              <article
                key={post.id}
                className="rounded-2xl bg-[#0F131F] border border-white/10 overflow-hidden"
              >
                {/* Card Header */}
                <div className="p-4 sm:p-5 flex items-start justify-between gap-4">
                  <div className="flex items-center gap-3 min-w-0">
                    <img
                      src={post.authorAvatar || '/src/assets/images/keivy_brand_emblem_1795685428879.jpg'}
                      alt={post.authorName}
                      referrerPolicy="no-referrer"
                      className="w-10 h-10 rounded-full object-cover border border-white/10 shrink-0"
                    />
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <span className="text-sm font-semibold text-white truncate">
                          {post.authorName}
                        </span>
                        {authorProfile?.isVerified && (
                          <BadgeCheck className="w-4 h-4 text-blue-400 shrink-0" />
                        )}
                      </div>
                      <div className="flex items-center gap-1.5 text-xs text-slate-400 truncate">
                        <span>@{post.authorHandle}</span>
                        <span aria-hidden="true">·</span>
                        <span>{post.country}</span>
                        <span aria-hidden="true">·</span>
                        <span>{createdStr}</span>
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    {!isSelf && (
                      <>
                        <button
                          type="button"
                          onClick={() =>
                            toggleFollowCreator({
                              followerId: profile.uid,
                              followerName: profile.displayName,
                              targetId: post.authorId,
                              currentlyFollowing: isFollowing,
                            })
                          }
                          className={`min-h-[36px] px-3 py-1.5 rounded-lg text-xs font-medium flex items-center gap-1.5 transition-colors ${
                            isFollowing
                              ? 'bg-white/10 text-slate-200 hover:bg-white/15'
                              : 'bg-blue-600/20 text-blue-300 border border-blue-500/30 hover:bg-blue-600/30'
                          }`}
                        >
                          <UserPlus className="w-3.5 h-3.5" />
                          <span>{isFollowing ? 'A Seguir' : 'Seguir'}</span>
                        </button>
                        {authorProfile && (
                          <button
                            type="button"
                            onClick={() => onOpenChatWithUser(authorProfile)}
                            aria-label="Enviar mensagem"
                            className="p-2 rounded-lg text-slate-400 hover:text-white hover:bg-white/5 transition-colors"
                          >
                            <Send className="w-4 h-4" />
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => setReportTarget(post)}
                          aria-label="Denunciar publicação"
                          className="p-2 rounded-lg text-slate-400 hover:text-amber-400 hover:bg-white/5 transition-colors"
                        >
                          <Flag className="w-4 h-4" />
                        </button>
                      </>
                    )}
                    {isSelf && (
                      <button
                        type="button"
                        onClick={() => handleDeleteOwnPost(post.id)}
                        aria-label="Remover publicação"
                        className="p-2 rounded-lg text-slate-400 hover:text-red-400 hover:bg-white/5 transition-colors"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                </div>

                {/* Caption & Clean Unboxed Hashtags */}
                <div className="px-4 sm:px-5 pb-4 space-y-2.5">
                  <p className="text-sm sm:text-[15px] text-slate-200 leading-relaxed whitespace-pre-wrap">
                    {post.caption}
                  </p>
                  <div className="flex flex-wrap items-center gap-2 text-xs text-blue-400">
                    <span className="text-slate-400">{post.category}</span>
                    {post.hashtags.map((tag) => (
                      <React.Fragment key={tag}>
                        <span className="text-slate-600" aria-hidden="true">·</span>
                        <span>#{tag}</span>
                      </React.Fragment>
                    ))}
                  </div>
                </div>

                {/* Media Frame */}
                {post.mediaUrl && (post.mediaType === 'photo' || post.mediaType === 'story') && (
                  <div
                    onClick={() => handleRegisterView(post)}
                    className="bg-[#05060A] border-y border-white/10 max-h-[520px] overflow-hidden cursor-pointer"
                  >
                    <img
                      src={post.mediaUrl}
                      alt={post.caption.slice(0, 80)}
                      referrerPolicy="no-referrer"
                      className="w-full max-h-[520px] object-cover"
                    />
                  </div>
                )}

                {post.mediaUrl && post.mediaType === 'video' && (
                  <div className="bg-[#05060A] border-y border-white/10">
                    <video
                      src={post.mediaUrl}
                      controls
                      playsInline
                      onPlay={() => handleRegisterView(post)}
                      className="w-full max-h-[520px]"
                    />
                  </div>
                )}

                {post.mediaUrl && post.mediaType === 'short' && (
                  <div className="bg-[#05060A] border-y border-white/10 py-4 flex justify-center">
                    <div className="relative w-full max-w-[320px] aspect-[9/16] rounded-2xl overflow-hidden bg-black border border-white/10">
                      <video
                        src={post.mediaUrl}
                        controls
                        playsInline
                        loop
                        onPlay={() => handleRegisterView(post)}
                        className="w-full h-full object-cover"
                      />
                      <span className="absolute top-3 left-3 px-2 py-0.5 rounded-md bg-purple-600/90 text-[10px] font-bold uppercase tracking-wider text-white">
                        Short
                      </span>
                    </div>
                  </div>
                )}

                {/* Action Bar */}
                <div className="px-4 sm:px-5 py-3 flex items-center justify-between gap-2 text-xs text-slate-400">
                  <div className="flex items-center gap-1 sm:gap-3">
                    <button
                      type="button"
                      onClick={() => handleToggleLike(post)}
                      className={`min-h-[40px] px-2.5 rounded-lg flex items-center gap-1.5 font-mono tabular-nums transition-colors ${
                        isLiked
                          ? 'text-purple-400 bg-purple-600/15'
                          : 'text-slate-400 hover:text-white hover:bg-white/5'
                      }`}
                    >
                      <Heart className={`w-4 h-4 ${isLiked ? 'fill-current' : ''}`} />
                      <span>{post.likesCount}</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => setActiveCommentPost(post)}
                      className="min-h-[40px] px-2.5 rounded-lg flex items-center gap-1.5 font-mono tabular-nums text-slate-400 hover:text-white hover:bg-white/5 transition-colors"
                    >
                      <MessageCircle className="w-4 h-4" />
                      <span>{post.commentsCount}</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => handleSharePost(post)}
                      className="min-h-[40px] px-2.5 rounded-lg flex items-center gap-1.5 font-mono tabular-nums text-slate-400 hover:text-white hover:bg-white/5 transition-colors"
                    >
                      <Share2 className="w-4 h-4" />
                      <span>{post.sharesCount}</span>
                    </button>
                  </div>

                  <div className="flex items-center gap-1.5 font-mono tabular-nums text-slate-500">
                    <Eye className="w-4 h-4" />
                    <span>{post.viewsCount}</span>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {filter === 'shorts' && (
        <section className="rounded-2xl bg-[#0F131F] border border-white/10 p-5 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h3 className="text-base font-semibold text-white">Shorts Rápidos em Destaque</h3>
              <p className="text-xs text-slate-400">
                Reproduz em formato vertical 9:16 ou publica o teu próprio Short com um toque.
              </p>
            </div>
            <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
              {['Todos', 'Comédia', 'Drama', 'Música', 'Cultura & África', 'Entretenimento'].map(
                (cat) => (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => {
                      setShortsCategory(cat);
                      setShortsVisibleCount(9);
                    }}
                    className={`px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
                      shortsCategory === cat
                        ? 'bg-purple-600 text-white'
                        : 'bg-[#05060A] text-slate-400 hover:text-white border border-white/10'
                    }`}
                  >
                    {cat}
                  </button>
                )
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {catalogShorts.map((video) => (
              <div
                key={video.id}
                className="rounded-2xl bg-[#05060A] border border-white/10 overflow-hidden flex flex-col"
              >
                <div className="relative aspect-[9/16] max-h-[420px] bg-black">
                  <video
                    src={video.videoUrl}
                    poster={video.thumbUrl}
                    controls
                    playsInline
                    loop
                    preload="none"
                    className="w-full h-full object-cover"
                  />
                  <span className="absolute top-3 left-3 px-2 py-0.5 rounded-md bg-purple-600/90 text-[10px] font-bold uppercase tracking-wider text-white">
                    Short · {video.category}
                  </span>
                </div>
                <div className="p-3.5 space-y-2 flex-1 flex flex-col justify-between">
                  <div>
                    <h4 className="text-sm font-semibold text-white line-clamp-2">{video.title}</h4>
                    <p className="text-xs text-slate-400 mt-0.5">{video.authorName}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleUseCatalogVideo(video, true)}
                    className="w-full min-h-[38px] rounded-xl bg-purple-600/20 border border-purple-500/30 hover:bg-purple-600/30 text-purple-200 text-xs font-semibold transition-colors"
                  >
                    Usar como Short
                  </button>
                </div>
              </div>
            ))}
          </div>

          <div className="text-center pt-2">
            <button
              type="button"
              onClick={() => setShortsVisibleCount((n) => n + 9)}
              className="min-h-[40px] px-5 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-xs font-medium text-slate-200"
            >
              Carregar Mais Shorts
            </button>
          </div>
        </section>
      )}

      {(filter === 'videos' || filter === 'for_you') && (
        <VideoCatalogBrowser onCreatePostFromVideo={handleUseCatalogVideo} />
      )}

      {/* Composer Modal / Bottom Sheet */}
      {composerOpen && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/75 backdrop-blur-sm sm:p-4">
          <div className="w-full sm:max-w-xl rounded-t-3xl sm:rounded-2xl bg-[#0F131F] border border-white/10 p-6 space-y-5 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-semibold text-white">Nova Publicação</h3>
              <button
                type="button"
                onClick={() => setComposerOpen(false)}
                aria-label="Fechar"
                className="p-2 rounded-lg text-slate-400 hover:text-white hover:bg-white/5"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handlePublish} className="space-y-4">
              <div className="grid grid-cols-3 sm:grid-cols-5 gap-2">
                {(
                  [
                    { id: 'text', label: 'Texto' },
                    { id: 'photo', label: 'Foto' },
                    { id: 'video', label: 'Vídeo' },
                    { id: 'short', label: 'Short' },
                    { id: 'story', label: 'História' },
                  ] as Array<{ id: MediaType; label: string }>
                ).map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setMediaType(item.id)}
                    className={`min-h-[44px] rounded-xl text-xs font-medium border transition-colors ${
                      mediaType === item.id
                        ? 'bg-blue-600/20 border-blue-500 text-blue-300'
                        : 'bg-[#05060A] border-white/10 text-slate-400 hover:text-white'
                    }`}
                  >
                    {item.label}
                  </button>
                ))}
              </div>

              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="text-xs font-medium text-slate-300">Texto / Legenda</label>
                  <button
                    type="button"
                    onClick={() => {
                      setComposerOpen(false);
                      onOpenAI();
                    }}
                    className="text-xs text-purple-400 hover:text-purple-300 flex items-center gap-1"
                  >
                    <Sparkles className="w-3.5 h-3.5" />
                    <span>Escrever com Keivy AI</span>
                  </button>
                </div>
                <textarea
                  rows={4}
                  required
                  maxLength={BLUEPRINT_LIMITS.CAPTION_MAX}
                  value={caption}
                  onChange={(e) => setCaption(e.target.value)}
                  placeholder="Partilha uma ideia, vídeo, Short, conquista ou oportunidade..."
                  className="w-full rounded-xl bg-[#05060A] border border-white/10 p-3.5 text-sm text-white focus:outline-none focus:border-blue-500"
                />
              </div>

              {(mediaType === 'photo' || mediaType === 'video' || mediaType === 'short' || mediaType === 'story') && (
                <div className="space-y-2.5">
                  <label className="block text-xs font-medium text-slate-300">
                    Carregar Ficheiro Real (
                    {mediaType === 'short'
                      ? 'Short MP4 / WEBM até 45MB'
                      : mediaType === 'video'
                      ? 'MP4 / WEBM até 45MB'
                      : 'JPG / PNG / WEBP até 10MB'}
                    )
                  </label>
                  <label className="flex items-center justify-center gap-2 rounded-xl border border-dashed border-white/20 bg-[#05060A] hover:border-blue-500 p-4 cursor-pointer text-xs text-slate-300 transition-colors">
                    <Upload className="w-4 h-4 text-blue-400" />
                    <span>{uploadingMedia ? 'A carregar para o servidor...' : 'Escolher ficheiro do dispositivo'}</span>
                    <input
                      type="file"
                      accept={
                        mediaType === 'video' || mediaType === 'short'
                          ? 'video/mp4,video/webm,video/quicktime'
                          : 'image/jpeg,image/png,image/webp,image/gif'
                      }
                      onChange={handleFileUpload}
                      className="hidden"
                    />
                  </label>
                  {mediaUrl && (
                    <div className="text-xs text-blue-300 flex items-center gap-2 truncate">
                      <ImageIcon className="w-4 h-4 shrink-0" />
                      <span className="truncate">Ficheiro pronto para publicar</span>
                    </div>
                  )}
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1.5">
                    Categoria
                  </label>
                  <select
                    value={category}
                    onChange={(e) => setCategory(e.target.value)}
                    className="w-full rounded-xl bg-[#05060A] border border-white/10 px-3 py-2.5 text-sm text-white focus:outline-none focus:border-blue-500"
                  >
                    <option value="Comédia">Comédia</option>
                    <option value="Drama">Drama</option>
                    <option value="Entretenimento">Entretenimento</option>
                    <option value="Música">Música</option>
                    <option value="Cultura & África">Cultura & África</option>
                    <option value="Criatividade">Criatividade</option>
                    <option value="Empreendedorismo">Empreendedorismo</option>
                    <option value="Educação">Educação</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1.5">
                    País de Destaque
                  </label>
                  <input
                    type="text"
                    maxLength={BLUEPRINT_LIMITS.COUNTRY_MAX}
                    value={country}
                    onChange={(e) => setCountry(e.target.value)}
                    className="w-full rounded-xl bg-[#05060A] border border-white/10 px-3 py-2.5 text-sm text-white focus:outline-none focus:border-blue-500"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5">
                  Hashtags (separadas por espaço)
                </label>
                <input
                  type="text"
                  value={hashtagsText}
                  onChange={(e) => setHashtagsText(e.target.value)}
                  placeholder="keivyworld tecnologia criadores"
                  className="w-full rounded-xl bg-[#05060A] border border-white/10 px-3 py-2.5 text-sm text-white focus:outline-none focus:border-blue-500"
                />
              </div>

              <label className="flex items-center gap-2.5 text-xs text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={isAgeRestricted}
                  onChange={(e) => setIsAgeRestricted(e.target.checked)}
                  className="rounded border-white/20 bg-[#05060A]"
                />
                <span>Conteúdo apenas para maiores de 18 anos (proteção de menores)</span>
              </label>

              {composerError && (
                <div className="rounded-xl bg-red-950/40 border border-red-500/30 p-3 text-xs text-red-300">
                  {composerError}
                </div>
              )}

              <button
                type="submit"
                disabled={publishing || uploadingMedia}
                className="w-full min-h-[48px] rounded-xl bg-gradient-to-r from-blue-600 to-purple-600 hover:from-blue-500 hover:to-purple-500 text-white font-semibold text-sm transition-all disabled:opacity-50"
              >
                {publishing ? 'A publicar...' : 'Publicar no KEIVY WORLD'}
              </button>
            </form>
          </div>
        </div>
      )}

      {/* Comments Modal */}
      {activeCommentPost && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/75 backdrop-blur-sm sm:p-4">
          <div className="w-full sm:max-w-lg rounded-t-3xl sm:rounded-2xl bg-[#0F131F] border border-white/10 p-5 space-y-4 max-h-[85vh] flex flex-col">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-semibold text-white">Comentários</h3>
              <button
                type="button"
                onClick={() => setActiveCommentPost(null)}
                aria-label="Fechar"
                className="p-2 rounded-lg text-slate-400 hover:text-white hover:bg-white/5"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto space-y-3 pr-1">
              {comments.length === 0 ? (
                <p className="text-sm text-slate-400 text-center py-6">
                  Sê o primeiro a comentar esta publicação.
                </p>
              ) : (
                comments.map((c) => (
                  <div key={c.id} className="rounded-xl bg-[#05060A] border border-white/10 p-3 space-y-1">
                    <div className="flex items-center gap-2 text-xs">
                      <span className="font-semibold text-white">{c.authorName}</span>
                      <span className="text-slate-500">@{c.authorHandle}</span>
                    </div>
                    <p className="text-sm text-slate-300">{c.text}</p>
                  </div>
                ))
              )}
            </div>

            <form onSubmit={handleSendComment} className="flex items-center gap-2 pt-2 border-t border-white/10">
              <input
                type="text"
                maxLength={BLUEPRINT_LIMITS.COMMENT_MAX}
                value={commentText}
                onChange={(e) => setCommentText(e.target.value)}
                placeholder="Escreve um comentário..."
                className="flex-1 min-h-[44px] rounded-xl bg-[#05060A] border border-white/10 px-3.5 text-sm text-white focus:outline-none focus:border-blue-500"
              />
              <button
                type="submit"
                disabled={sendingComment || !commentText.trim()}
                className="min-h-[44px] px-4 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-sm font-medium disabled:opacity-50"
              >
                Enviar
              </button>
            </form>
          </div>
        </div>
      )}

      {/* Report Modal */}
      {reportTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-4">
          <div className="w-full max-w-md rounded-2xl bg-[#0F131F] border border-white/10 p-6 space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-amber-400">
                <ShieldAlert className="w-5 h-5" />
                <h3 className="text-base font-semibold text-white">Denunciar Conteúdo</h3>
              </div>
              <button
                type="button"
                onClick={() => setReportTarget(null)}
                className="p-2 rounded-lg text-slate-400 hover:text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleSubmitReport} className="space-y-4">
              <textarea
                rows={3}
                required
                minLength={5}
                maxLength={BLUEPRINT_LIMITS.REPORT_REASON_MAX}
                value={reportReason}
                onChange={(e) => setReportReason(e.target.value)}
                placeholder="Descreve o motivo da denúncia (spam, conteúdo impróprio, segurança de menores)..."
                className="w-full rounded-xl bg-[#05060A] border border-white/10 p-3 text-sm text-white focus:outline-none focus:border-blue-500"
              />
              <button
                type="submit"
                className="w-full min-h-[44px] rounded-xl bg-amber-600 hover:bg-amber-500 text-white text-sm font-semibold"
              >
                Submeter Denúncia
              </button>
            </form>
          </div>
        </div>
      )}

      {/* Honest Live Streaming Availability Notice */}
      {liveNoticeOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-4">
          <div className="w-full max-w-md rounded-2xl bg-[#0F131F] border border-white/10 p-6 space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Radio className="w-5 h-5 text-purple-400" />
                <h3 className="text-base font-semibold text-white">Transmissões em Direto</h3>
              </div>
              <button
                type="button"
                onClick={() => setLiveNoticeOpen(false)}
                className="p-2 rounded-lg text-slate-400 hover:text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <p className="text-sm text-slate-300 leading-relaxed">
              {platformSettings?.liveStreamingEnabled
                ? 'As transmissões em direto estão ativadas pela administração. Prepara a tua câmara e microfone.'
                : 'As transmissões em direto em tempo real encontram-se atualmente desativadas até à ligação de um servidor de streaming WebRTC dedicado (gerido no Painel do Fundador). Publica vídeos gravados normalmente no feed.'}
            </p>
            <button
              type="button"
              onClick={() => setLiveNoticeOpen(false)}
              className="w-full min-h-[44px] rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-sm font-medium"
            >
              Fechar
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
