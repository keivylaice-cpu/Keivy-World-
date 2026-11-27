# KEIVY WORLD — Security Specification & Threat Model

## 1. Data Invariants

1. **PII Isolation**: User emails, birth years, minor flags, and payout/monetization status reside strictly in `/privateAccounts/{userId}`, readable only by `owner == auth.uid` or Founder (`isAdmin()`). Public discovery uses `/publicProfiles/{userId}`.
2. **No Self-Granted Privileges or Fake Money**: Users cannot set `isVerified = true` on `/publicProfiles`, cannot set `monetizationEligible = true`, `monetizationFeePaid = true`, `subscriptionTier` (`starter`/`medium`/`max`), `subscriptionExpiresAt`, or `walletStatus = 'verified'` on `/privateAccounts`, and cannot create credit transactions (`creator_reward`, `ad_share`, etc.) or settled `package_subscription` transactions in `/walletTransactions`. Monetization is free once eligibility criteria are met; users may optionally submit a `pending` `package_subscription` payment record (`6000`, `12000`, or `20000` cents MZN for 1 month), and only the Founder (`isAdmin()`) can confirm package activation, approve monetization eligibility, or settle verified ledger entries.
3. **Strict Identity & Path Integrity**: All `authorId`, `followerId`, `senderId`, `reporterId`, and `userId` fields must match `request.auth.uid` on creation and are immutable thereafter. All document IDs are checked with `isValidId()`.
4. **Master Gate Isolation**: Subcollections (`/posts/{postId}/likes`, `/posts/{postId}/comments`, `/conversations/{conversationId}/messages`, `/communities/{communityId}/members`) verify parent existence/membership via `get()`.
5. **Email Verification Enforcement**: Every write operation requires `request.auth.token.email_verified == true`.
6. **Temporal Integrity**: `createdAt` and `updatedAt` must equal `request.time`.
7. **Secure List Queries**: No blanket `allow list: if isSignedIn();`. Every `allow list` validates `resource.data` (e.g., `moderationStatus == 'approved'`, `isDiscoverable == true`, `recipientId == request.auth.uid`, `participantA == request.auth.uid || participantB == request.auth.uid`).

## 2. The "Dirty Dozen" Adversarial Payloads

1. **Self-Verification Spoof**: User A creates `/publicProfiles/userA` with `isVerified: true`. -> **DENIED**.
2. **Self-Monetization Spoof**: User A creates `/privateAccounts/userA` with `monetizationEligible: true`. -> **DENIED**.
3. **Fake Money Injection**: User A creates `/walletTransactions/tx1` with `type: 'creator_reward', amountCents: 100000, status: 'settled'`. -> **DENIED**.
4. **Ghost Field Shadow Update**: User A updates `/publicProfiles/userA` with `{ bio: "hi", role: "admin" }`. -> **DENIED** (`hasOnly` check).
5. **Email Spoofing (Unverified Email)**: Request has `email: "keivylaice@gmail.com"` with `email_verified: false`. -> **DENIED**.
6. **PII Scraping**: User B attempts `get` on `/privateAccounts/userA`. -> **DENIED**.
7. **Admin Escalation**: User A attempts to write `/admins/userA`. -> **DENIED**.
8. **Post Author Impersonation**: User A creates `/posts/p1` with `authorId: "userB"`. -> **DENIED**.
9. **ID Poisoning**: User A attempts to write `/posts/bad$id/../../../admin`. -> **DENIED** (`isValidId`).
10. **Client Timestamp Forgery**: User A creates `/posts/p1` with `createdAt` in the past. -> **DENIED** (`request.time`).
11. **Conversation Eavesdropping**: User C reads `/conversations/convAB/messages/m1` where `participantA=userA, participantB=userB`. -> **DENIED**.
12. **Terminal Report Tampering**: User A updates `/reports/r1` after `status: 'resolved'`. -> **DENIED** (`existing().status == 'pending'` / `isAdmin()`).
