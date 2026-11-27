import {
  collection,
  doc,
  getDoc,
  serverTimestamp,
  setDoc,
  writeBatch,
  increment,
} from 'firebase/firestore';
import { auth, db, handleFirestoreError, OperationType } from './firebase';
import {
  BLUEPRINT_LIMITS,
  type AccountType,
  type MediaType,
  type ModerationStatus,
  type PayoutProvider,
  type SafetyMode,
  type SubscriptionTier,
  type WalletTxType,
} from '../types/keivy';

export function makeSafeId(prefix = 'id'): string {
  const rand = crypto.randomUUID().replace(/-/g, '').slice(0, 16);
  return `${prefix}_${rand}`;
}

export function sanitizeHandle(raw: string): string {
  const cleaned = raw
    .toLowerCase()
    .replace(/[^a-z0-9_]/g, '_')
    .replace(/_+/g, '_')
    .replace(/^_|_$/g, '')
    .slice(0, BLUEPRINT_LIMITS.HANDLE_MAX);
  return cleaned.length >= BLUEPRINT_LIMITS.HANDLE_MIN ? cleaned : `creator_${cleaned || 'kw'}`;
}

export async function getAuthHeader(): Promise<Record<string, string>> {
  const user = auth.currentUser;
  if (!user) throw new Error('Inicia sessão para continuar.');
  const token = await user.getIdToken();
  return { Authorization: `Bearer ${token}` };
}

export function friendlyFetchError(err: unknown, fallback = 'Erro de comunicação com o servidor.'): string {
  const raw = err instanceof Error ? err.message : String(err);
  const lower = raw.toLowerCase();
  if (
    lower.includes('failed to fetch') ||
    lower.includes('networkerror') ||
    lower.includes('network request failed') ||
    lower.includes('load failed')
  ) {
    return 'Não foi possível ligar ao servidor do KEIVY WORLD. Verifica a tua ligação à Internet e tenta novamente.';
  }
  if (lower.includes('aborted') || lower.includes('timeout')) {
    return 'O servidor demorou demasiado a responder. Tenta novamente.';
  }
  return raw || fallback;
}

export async function apiFetchJson<T>(
  url: string,
  init: RequestInit = {},
  timeoutMs = 25000
): Promise<{ ok: boolean; status: number; data: T & { error?: string } }> {
  const attempt = async (): Promise<Response> => {
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), timeoutMs);
    try {
      return await fetch(url, {
        ...init,
        credentials: 'same-origin',
        cache: 'no-store',
        signal: controller.signal,
      });
    } finally {
      window.clearTimeout(timer);
    }
  };

  let res: Response;
  try {
    res = await attempt();
  } catch (firstErr) {
    // Retry once after brief delay for transient mobile/proxy network blips
    if (firstErr instanceof TypeError) {
      await new Promise((r) => setTimeout(r, 600));
      try {
        res = await attempt();
      } catch (retryErr) {
        throw new Error(friendlyFetchError(retryErr));
      }
    } else {
      throw new Error(friendlyFetchError(firstErr));
    }
  }

  const contentType = (res.headers.get('content-type') ?? '').toLowerCase();
  if (contentType.includes('application/json')) {
    const data = (await res.json()) as T & { error?: string };
    return { ok: res.ok, status: res.status, data };
  }

  // Handle unexpected HTML (e.g., proxy cookie check or gateway page) cleanly without JSON parse crash
  return {
    ok: false,
    status: res.status,
    data: {
      error:
        res.status === 401 || res.status === 403
          ? 'Sessão expirada. Atualiza a página ou inicia sessão novamente.'
          : 'O servidor devolveu uma resposta inesperada. Recarrega a página e tenta novamente.',
    } as T & { error?: string },
  };
}

function inferMediaMimeType(file: File): string {
  const rawType = (file.type ?? '').split(';')[0].trim().toLowerCase();
  if (rawType && rawType !== 'application/octet-stream') {
    return rawType === 'image/jpg' ? 'image/jpeg' : rawType;
  }
  const name = file.name.toLowerCase();
  if (name.endsWith('.mp4') || name.endsWith('.m4v') || name.endsWith('.mov')) return 'video/mp4';
  if (name.endsWith('.webm')) return 'video/webm';
  if (name.endsWith('.png')) return 'image/png';
  if (name.endsWith('.webp')) return 'image/webp';
  if (name.endsWith('.gif')) return 'image/gif';
  if (name.endsWith('.jpg') || name.endsWith('.jpeg')) return 'image/jpeg';
  return 'application/octet-stream';
}

export async function uploadMediaFile(file: File): Promise<{ url: string; mediaType: 'photo' | 'video' }> {
  const headers = await getAuthHeader();
  const contentType = inferMediaMimeType(file);
  const { ok, data } = await apiFetchJson<{ url?: string; mediaType?: 'photo' | 'video' }>(
    '/api/media/upload',
    {
      method: 'POST',
      headers: {
        ...headers,
        'Content-Type': contentType,
      },
      body: file,
    },
    60000
  );
  if (!ok || !data.url || !data.mediaType) {
    throw new Error(data.error ?? 'Falha ao carregar ficheiro multimédia.');
  }
  return { url: data.url, mediaType: data.mediaType };
}

export async function completeOnboarding(params: {
  uid: string;
  email: string;
  displayName: string;
  handle: string;
  bio: string;
  country: string;
  accountType: AccountType;
  birthYear: number;
  avatarUrl: string;
}) {
  const now = serverTimestamp();
  const safeHandle = sanitizeHandle(params.handle);
  const currentYear = new Date().getFullYear();
  const isMinor = currentYear - params.birthYear < 18;
  const safetyMode: SafetyMode = isMinor ? 'strict' : 'standard';

  const batch = writeBatch(db);
  const pubRef = doc(db, 'publicProfiles', params.uid);
  const privRef = doc(db, 'privateAccounts', params.uid);

  batch.set(pubRef, {
    uid: params.uid,
    handle: safeHandle,
    displayName: params.displayName.trim().slice(0, BLUEPRINT_LIMITS.DISPLAY_NAME_MAX) || 'Criador Keivy',
    bio: params.bio.trim().slice(0, BLUEPRINT_LIMITS.BIO_MAX),
    country: params.country.trim().slice(0, BLUEPRINT_LIMITS.COUNTRY_MAX) || 'Internacional',
    accountType: params.accountType,
    avatarUrl: params.avatarUrl.slice(0, 500),
    coverUrl: '/src/assets/images/keivy_creator_cover_1795685429013.jpg',
    followersCount: 0,
    followingCount: 0,
    totalViews: 0,
    postsCount: 0,
    isVerified: false,
    isDiscoverable: true,
    safetyMode,
    createdAt: now,
    updatedAt: now,
  });

  batch.set(privRef, {
    uid: params.uid,
    email: params.email.slice(0, 200),
    birthYear: Math.max(1920, Math.min(currentYear, params.birthYear)),
    isMinor,
    monetizationEligible: false,
    walletStatus: 'not_configured',
    payoutProvider: 'none',
    twoFactorEnabled: false,
    monetizationFeePaid: false,
    subscriptionTier: 'free',
    createdAt: now,
    updatedAt: now,
  });

  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `publicProfiles/${params.uid}`);
  }
}

export async function ensurePlatformSettings(uid: string) {
  const ref = doc(db, 'platformSettings', 'global');
  try {
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      await setDoc(ref, {
        id: 'global',
        isPublicConfig: true,
        liveStreamingEnabled: false,
        paymentGatewayConfigured: false,
        paymentGatewayName: 'Fornecedor de Pagamentos (Aguardar Configuração)',
        creatorRewardMinFollowers: 1000,
        creatorRewardMinViews: 10000,
        monetizationActivationFeeCents: 12000,
        monetizationCurrency: 'MZN',
        monetizationRecipientNumber: '851005546',
        appLocked: false,
        appLockMessage: 'O KEIVY WORLD está temporariamente trancado pelo Fundador (Keivy DC). Volta em breve.',
        adRevenueSharePercent: 55,
        adCampaignNotice: 'Programa de publicidade gerido pela Keivy DC Tech com partilha transparente de receitas.',
        updatedBy: uid,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, 'platformSettings/global');
  }
}

export async function createPublication(params: {
  authorId: string;
  authorHandle: string;
  authorName: string;
  authorAvatar: string;
  authorCountry: string;
  mediaType: MediaType;
  mediaUrl: string;
  caption: string;
  hashtags: string[];
  category: string;
  country: string;
  isAgeRestricted: boolean;
}) {
  const postId = makeSafeId('post');
  const cleanTags = params.hashtags
    .map((t) => t.replace(/^#/, '').trim().toLowerCase().slice(0, BLUEPRINT_LIMITS.HASHTAG_LEN_MAX))
    .filter(Boolean)
    .slice(0, BLUEPRINT_LIMITS.HASHTAGS_MAX);

  const batch = writeBatch(db);
  const postRef = doc(db, 'posts', postId);
  const profileRef = doc(db, 'publicProfiles', params.authorId);
  const now = serverTimestamp();

  batch.set(postRef, {
    id: postId,
    authorId: params.authorId,
    authorHandle: params.authorHandle.slice(0, BLUEPRINT_LIMITS.HANDLE_MAX),
    authorName: params.authorName.slice(0, BLUEPRINT_LIMITS.DISPLAY_NAME_MAX),
    authorAvatar: params.authorAvatar.slice(0, 500),
    authorCountry: params.authorCountry.slice(0, BLUEPRINT_LIMITS.COUNTRY_MAX),
    mediaType: params.mediaType,
    mediaUrl: params.mediaUrl.slice(0, 1000),
    caption: params.caption.trim().slice(0, BLUEPRINT_LIMITS.CAPTION_MAX),
    hashtags: cleanTags,
    category: params.category.trim().slice(0, 40) || 'Geral',
    country: params.country.trim().slice(0, BLUEPRINT_LIMITS.COUNTRY_MAX) || params.authorCountry,
    isAgeRestricted: params.isAgeRestricted,
    likesCount: 0,
    commentsCount: 0,
    sharesCount: 0,
    viewsCount: 0,
    moderationStatus: 'approved' as ModerationStatus,
    createdAt: now,
    updatedAt: now,
  });

  batch.update(profileRef, {
    postsCount: increment(1),
    updatedAt: now,
  });

  try {
    await batch.commit();
    return postId;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `posts/${postId}`);
  }
}

export async function toggleLikePost(params: {
  postId: string;
  userId: string;
  actorName: string;
  authorId: string;
  currentlyLiked: boolean;
}) {
  const likeRef = doc(db, 'posts', params.postId, 'likes', params.userId);
  const postRef = doc(db, 'posts', params.postId);
  const now = serverTimestamp();
  const batch = writeBatch(db);

  if (params.currentlyLiked) {
    batch.delete(likeRef);
    batch.update(postRef, {
      likesCount: increment(-1),
      updatedAt: now,
    });
  } else {
    batch.set(likeRef, {
      userId: params.userId,
      createdAt: now,
    });
    batch.update(postRef, {
      likesCount: increment(1),
      updatedAt: now,
    });

    if (params.authorId !== params.userId) {
      const notifId = makeSafeId('notif');
      batch.set(doc(db, 'notifications', notifId), {
        id: notifId,
        recipientId: params.authorId,
        actorId: params.userId,
        actorName: params.actorName.slice(0, BLUEPRINT_LIMITS.DISPLAY_NAME_MAX),
        type: 'like',
        title: 'Novo gosto na tua publicação',
        body: `${params.actorName} gostou da tua publicação no KEIVY WORLD.`,
        read: false,
        createdAt: now,
      });
    }
  }

  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `posts/${params.postId}/likes/${params.userId}`);
  }
}

export async function addCommentToPost(params: {
  postId: string;
  authorId: string;
  authorHandle: string;
  authorName: string;
  authorAvatar: string;
  postAuthorId: string;
  text: string;
}) {
  const commentId = makeSafeId('cmt');
  const now = serverTimestamp();
  const batch = writeBatch(db);

  batch.set(doc(db, 'posts', params.postId, 'comments', commentId), {
    id: commentId,
    postId: params.postId,
    authorId: params.authorId,
    authorHandle: params.authorHandle.slice(0, BLUEPRINT_LIMITS.HANDLE_MAX),
    authorName: params.authorName.slice(0, BLUEPRINT_LIMITS.DISPLAY_NAME_MAX),
    authorAvatar: params.authorAvatar.slice(0, 500),
    text: params.text.trim().slice(0, BLUEPRINT_LIMITS.COMMENT_MAX),
    createdAt: now,
  });

  batch.update(doc(db, 'posts', params.postId), {
    commentsCount: increment(1),
    updatedAt: now,
  });

  if (params.postAuthorId !== params.authorId) {
    const notifId = makeSafeId('notif');
    batch.set(doc(db, 'notifications', notifId), {
      id: notifId,
      recipientId: params.postAuthorId,
      actorId: params.authorId,
      actorName: params.authorName.slice(0, BLUEPRINT_LIMITS.DISPLAY_NAME_MAX),
      type: 'comment',
      title: 'Novo comentário',
      body: `${params.authorName} comentou: "${params.text.trim().slice(0, 80)}"`,
      read: false,
      createdAt: now,
    });
  }

  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `posts/${params.postId}/comments/${commentId}`);
  }
}

export async function toggleFollowCreator(params: {
  followerId: string;
  followerName: string;
  targetId: string;
  currentlyFollowing: boolean;
}) {
  const followId = `${params.followerId}_${params.targetId}`;
  const followRef = doc(db, 'follows', followId);
  const targetRef = doc(db, 'publicProfiles', params.targetId);
  const selfRef = doc(db, 'publicProfiles', params.followerId);
  const now = serverTimestamp();
  const batch = writeBatch(db);

  if (params.currentlyFollowing) {
    batch.delete(followRef);
    batch.update(targetRef, { followersCount: increment(-1), updatedAt: now });
    batch.update(selfRef, { followingCount: increment(-1), updatedAt: now });
  } else {
    batch.set(followRef, {
      followerId: params.followerId,
      targetId: params.targetId,
      createdAt: now,
    });
    batch.update(targetRef, { followersCount: increment(1), updatedAt: now });
    batch.update(selfRef, { followingCount: increment(1), updatedAt: now });

    const notifId = makeSafeId('notif');
    batch.set(doc(db, 'notifications', notifId), {
      id: notifId,
      recipientId: params.targetId,
      actorId: params.followerId,
      actorName: params.followerName.slice(0, BLUEPRINT_LIMITS.DISPLAY_NAME_MAX),
      type: 'follow',
      title: 'Novo seguidor',
      body: `${params.followerName} começou a seguir-te no KEIVY WORLD.`,
      read: false,
      createdAt: now,
    });
  }

  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `follows/${followId}`);
  }
}

export async function sendPrivateMessage(params: {
  senderId: string;
  senderName: string;
  recipientId: string;
  recipientName: string;
  text: string;
}) {
  const sorted = [params.senderId, params.recipientId].sort();
  const convId = `${sorted[0]}_${sorted[1]}`;
  const convRef = doc(db, 'conversations', convId);
  const msgId = makeSafeId('msg');
  const msgRef = doc(db, 'conversations', convId, 'messages', msgId);
  const now = serverTimestamp();
  const cleanText = params.text.trim().slice(0, BLUEPRINT_LIMITS.MESSAGE_MAX);

  try {
    const existingConv = await getDoc(convRef);
    const batch = writeBatch(db);

    if (!existingConv.exists()) {
      const pA = sorted[0];
      const pB = sorted[1];
      const pAName = pA === params.senderId ? params.senderName : params.recipientName;
      const pBName = pB === params.senderId ? params.senderName : params.recipientName;

      batch.set(convRef, {
        id: convId,
        participantA: pA,
        participantB: pB,
        participantAName: pAName.slice(0, BLUEPRINT_LIMITS.DISPLAY_NAME_MAX),
        participantBName: pBName.slice(0, BLUEPRINT_LIMITS.DISPLAY_NAME_MAX),
        lastMessage: cleanText.slice(0, 300),
        createdAt: now,
        updatedAt: now,
      });
    } else {
      batch.update(convRef, {
        lastMessage: cleanText.slice(0, 300),
        updatedAt: now,
      });
    }

    batch.set(msgRef, {
      id: msgId,
      conversationId: convId,
      senderId: params.senderId,
      recipientId: params.recipientId,
      senderName: params.senderName.slice(0, BLUEPRINT_LIMITS.DISPLAY_NAME_MAX),
      text: cleanText,
      createdAt: now,
    });

    const notifId = makeSafeId('notif');
    batch.set(doc(db, 'notifications', notifId), {
      id: notifId,
      recipientId: params.recipientId,
      actorId: params.senderId,
      actorName: params.senderName.slice(0, BLUEPRINT_LIMITS.DISPLAY_NAME_MAX),
      type: 'message',
      title: `Nova mensagem de ${params.senderName}`,
      body: cleanText.slice(0, 120),
      read: false,
      createdAt: now,
    });

    await batch.commit();
    return convId;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `conversations/${convId}`);
  }
}

export async function createCommunity(params: {
  name: string;
  description: string;
  category: string;
  countryScope: string;
  creatorId: string;
  isChallenge: boolean;
  challengePrompt: string;
}) {
  const communityId = makeSafeId('comm');
  const now = serverTimestamp();
  const batch = writeBatch(db);

  batch.set(doc(db, 'communities', communityId), {
    id: communityId,
    name: params.name.trim().slice(0, BLUEPRINT_LIMITS.COMMUNITY_NAME_MAX),
    description: params.description.trim().slice(0, BLUEPRINT_LIMITS.COMMUNITY_DESC_MAX),
    category: params.category.trim().slice(0, 40) || 'Criatividade',
    countryScope: params.countryScope.trim().slice(0, BLUEPRINT_LIMITS.COUNTRY_MAX) || 'Internacional',
    creatorId: params.creatorId,
    membersCount: 1,
    isChallenge: params.isChallenge,
    challengePrompt: params.challengePrompt.trim().slice(0, 300),
    isActive: true,
    createdAt: now,
    updatedAt: now,
  });

  batch.set(doc(db, 'communities', communityId, 'members', params.creatorId), {
    userId: params.creatorId,
    createdAt: now,
  });

  try {
    await batch.commit();
    return communityId;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `communities/${communityId}`);
  }
}

export async function toggleCommunityMembership(params: {
  communityId: string;
  userId: string;
  isMember: boolean;
}) {
  const memberRef = doc(db, 'communities', params.communityId, 'members', params.userId);
  const commRef = doc(db, 'communities', params.communityId);
  const now = serverTimestamp();
  const batch = writeBatch(db);

  if (params.isMember) {
    batch.delete(memberRef);
    batch.update(commRef, { membersCount: increment(-1), updatedAt: now });
  } else {
    batch.set(memberRef, { userId: params.userId, createdAt: now });
    batch.update(commRef, { membersCount: increment(1), updatedAt: now });
  }

  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `communities/${params.communityId}`);
  }
}

export async function submitReport(params: {
  reporterId: string;
  targetType: 'post' | 'user' | 'comment';
  targetId: string;
  reason: string;
}) {
  const reportId = makeSafeId('rep');
  const now = serverTimestamp();
  try {
    await setDoc(doc(db, 'reports', reportId), {
      id: reportId,
      reporterId: params.reporterId,
      targetType: params.targetType,
      targetId: params.targetId,
      reason: params.reason.trim().slice(0, BLUEPRINT_LIMITS.REPORT_REASON_MAX),
      status: 'pending',
      createdAt: now,
      updatedAt: now,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `reports/${reportId}`);
  }
}

export async function logAdminAction(params: {
  adminId: string;
  adminEmail: string;
  action: string;
  target: string;
  details: string;
}) {
  const logId = makeSafeId('alog');
  try {
    await setDoc(doc(db, 'adminLogs', logId), {
      id: logId,
      adminId: params.adminId,
      adminEmail: params.adminEmail.slice(0, 200),
      action: params.action.slice(0, 120),
      target: params.target.slice(0, 128),
      details: params.details.slice(0, 400),
      createdAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `adminLogs/${logId}`);
  }
}

export async function createFounderWalletTransaction(params: {
  adminId: string;
  adminEmail: string;
  ownerId: string;
  type: WalletTxType;
  amountCents: number;
  currency: 'MZN' | 'USD' | 'EUR';
  status: 'pending' | 'settled' | 'rejected';
  description: string;
  providerRef: string;
}) {
  const txId = makeSafeId('tx');
  const now = serverTimestamp();
  try {
    await setDoc(doc(db, 'walletTransactions', txId), {
      id: txId,
      ownerId: params.ownerId,
      type: params.type,
      amountCents: Math.max(1, Math.round(params.amountCents)),
      currency: params.currency,
      status: params.status,
      description: params.description.trim().slice(0, 200),
      providerRef: params.providerRef.trim().slice(0, 100),
      createdAt: now,
      updatedAt: now,
    });
    await logAdminAction({
      adminId: params.adminId,
      adminEmail: params.adminEmail,
      action: 'REGISTO_FINANCEIRO',
      target: params.ownerId,
      details: `${params.type} ${params.amountCents / 100} ${params.currency} (${params.status})`,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `walletTransactions/${txId}`);
  }
}

export async function updatePayoutPreference(params: {
  uid: string;
  payoutProvider: PayoutProvider;
  twoFactorEnabled: boolean;
}) {
  const batch = writeBatch(db);
  batch.update(doc(db, 'privateAccounts', params.uid), {
    payoutProvider: params.payoutProvider,
    twoFactorEnabled: params.twoFactorEnabled,
    updatedAt: serverTimestamp(),
  });
  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `privateAccounts/${params.uid}`);
  }
}

export async function submitMonthlyPackagePurchase(params: {
  uid: string;
  tier: Exclude<SubscriptionTier, 'free'>;
  amountCents: 6000 | 12000 | 20000;
  provider: PayoutProvider;
  recipientNumber: string;
  providerRef: string;
}) {
  const txId = makeSafeId('pkg');
  const now = serverTimestamp();
  const targetNum = params.recipientNumber.trim().slice(0, 40) || '851005546';
  const tierLabels: Record<Exclude<SubscriptionTier, 'free'>, string> = {
    starter: 'Pacote Iniciante (1 Mês)',
    medium: 'Pacote Médio (1 Mês)',
    max: 'Pacote Máximo (1 Mês)',
  };
  try {
    await setDoc(doc(db, 'walletTransactions', txId), {
      id: txId,
      ownerId: params.uid,
      type: 'package_subscription',
      amountCents: params.amountCents,
      currency: 'MZN',
      status: 'pending',
      description: `${tierLabels[params.tier]} · ${(params.amountCents / 100).toFixed(0)} MZN para ${targetNum} (${params.provider})`,
      providerRef: params.providerRef.trim().slice(0, 100) || `mpesa_${targetNum}`,
      createdAt: now,
      updatedAt: now,
    });
    return txId;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `walletTransactions/${txId}`);
  }
}
