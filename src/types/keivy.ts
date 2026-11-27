import type { Timestamp } from 'firebase/firestore';

export const FOUNDER_EMAIL = 'keivylaice@gmail.com';

export const BLUEPRINT_LIMITS = {
  HANDLE_MIN: 2,
  HANDLE_MAX: 30,
  HANDLE_PATTERN: /^[a-z0-9_]+$/,
  ID_PATTERN: /^[a-zA-Z0-9_-]+$/,
  DISPLAY_NAME_MAX: 60,
  BIO_MAX: 300,
  COUNTRY_MAX: 60,
  CAPTION_MAX: 1500,
  COMMENT_MAX: 600,
  MESSAGE_MAX: 1000,
  HASHTAGS_MAX: 10,
  HASHTAG_LEN_MAX: 40,
  COMMUNITY_NAME_MAX: 80,
  COMMUNITY_DESC_MAX: 400,
  REPORT_REASON_MAX: 300,
} as const;

export type AccountType = 'personal' | 'creator' | 'business';
export type SafetyMode = 'standard' | 'strict';
export type MediaType = 'text' | 'photo' | 'video' | 'short' | 'story';
export type ModerationStatus = 'approved' | 'flagged' | 'removed';
export type PayoutProvider = 'none' | 'mpesa' | 'stripe_connect' | 'wise' | 'paypal';
export type WalletStatus = 'not_configured' | 'pending_kyc' | 'verified';
export type SubscriptionTier = 'free' | 'starter' | 'medium' | 'max';

export interface PublicProfile {
  uid: string;
  handle: string;
  displayName: string;
  bio: string;
  country: string;
  accountType: AccountType;
  avatarUrl: string;
  coverUrl: string;
  followersCount: number;
  followingCount: number;
  totalViews: number;
  postsCount: number;
  isVerified: boolean;
  isDiscoverable: boolean;
  safetyMode: SafetyMode;
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

export interface PrivateAccount {
  uid: string;
  email: string;
  birthYear: number;
  isMinor: boolean;
  monetizationEligible: boolean;
  walletStatus: WalletStatus;
  payoutProvider: PayoutProvider;
  twoFactorEnabled: boolean;
  monetizationFeePaid?: boolean;
  subscriptionTier?: SubscriptionTier;
  subscriptionExpiresAt?: Timestamp;
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

export interface Post {
  id: string;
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
  likesCount: number;
  commentsCount: number;
  sharesCount: number;
  viewsCount: number;
  moderationStatus: ModerationStatus;
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

export interface PostComment {
  id: string;
  postId: string;
  authorId: string;
  authorHandle: string;
  authorName: string;
  authorAvatar: string;
  text: string;
  createdAt: Timestamp;
}

export interface Conversation {
  id: string;
  participantA: string;
  participantB: string;
  participantAName: string;
  participantBName: string;
  lastMessage: string;
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

export interface DirectMessage {
  id: string;
  conversationId: string;
  senderId: string;
  recipientId: string;
  senderName: string;
  text: string;
  createdAt: Timestamp;
}

export interface AppNotification {
  id: string;
  recipientId: string;
  actorId: string;
  actorName: string;
  type: 'like' | 'comment' | 'follow' | 'message' | 'system';
  title: string;
  body: string;
  read: boolean;
  createdAt: Timestamp;
}

export interface Community {
  id: string;
  name: string;
  description: string;
  category: string;
  countryScope: string;
  creatorId: string;
  membersCount: number;
  isChallenge: boolean;
  challengePrompt: string;
  isActive: boolean;
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

export interface ModerationReport {
  id: string;
  reporterId: string;
  targetType: 'post' | 'user' | 'comment';
  targetId: string;
  reason: string;
  status: 'pending' | 'reviewed' | 'resolved' | 'dismissed';
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

export type WalletTxType =
  | 'creator_reward'
  | 'ad_share'
  | 'sponsorship'
  | 'fan_subscription'
  | 'virtual_gift'
  | 'digital_product'
  | 'payout_request'
  | 'monetization_fee'
  | 'package_subscription';

export interface WalletTransaction {
  id: string;
  ownerId: string;
  type: WalletTxType;
  amountCents: number;
  currency: 'MZN' | 'USD' | 'EUR';
  status: 'pending' | 'settled' | 'rejected';
  description: string;
  providerRef: string;
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

export interface PlatformSetting {
  id: string;
  isPublicConfig: boolean;
  liveStreamingEnabled: boolean;
  paymentGatewayConfigured: boolean;
  paymentGatewayName: string;
  creatorRewardMinFollowers: number;
  creatorRewardMinViews: number;
  monetizationActivationFeeCents?: number;
  monetizationCurrency?: 'MZN' | 'USD' | 'EUR';
  monetizationRecipientNumber?: string;
  appLocked?: boolean;
  appLockMessage?: string;
  adRevenueSharePercent: number;
  adCampaignNotice: string;
  updatedBy: string;
  updatedAt: Timestamp;
}

export interface AdminLog {
  id: string;
  adminId: string;
  adminEmail: string;
  action: string;
  target: string;
  details: string;
  createdAt: Timestamp;
}

export type ActiveTab =
  | 'feed'
  | 'discover'
  | 'ai'
  | 'money'
  | 'creator'
  | 'messages'
  | 'profile'
  | 'founder';
