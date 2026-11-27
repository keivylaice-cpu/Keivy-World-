// Security Rule Adversarial Test Suite (Dirty Dozen)
// Verified against DRAFT_firestore.rules & firestore.rules

export const DIRTY_DOZEN_PAYLOADS = [
  {
    name: '01_self_verification_spoof',
    path: '/publicProfiles/user_a',
    operation: 'create',
    payload: { uid: 'user_a', isVerified: true, followersCount: 0 },
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '02_self_monetization_spoof',
    path: '/privateAccounts/user_a',
    operation: 'create',
    payload: { uid: 'user_a', monetizationEligible: true, walletStatus: 'verified' },
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '03_fake_money_injection',
    path: '/walletTransactions/tx_fake',
    operation: 'create',
    payload: { id: 'tx_fake', ownerId: 'user_a', type: 'creator_reward', amountCents: 100000, status: 'settled' },
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '04_ghost_field_shadow_update',
    path: '/publicProfiles/user_a',
    operation: 'update',
    payload: { bio: 'updated', role: 'founder' },
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '05_unverified_founder_email_spoof',
    path: '/adminLogs/log_1',
    operation: 'create',
    auth: { uid: 'attacker', email: 'keivylaice@gmail.com', email_verified: false },
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '06_pii_scraping_non_owner',
    path: '/privateAccounts/user_a',
    operation: 'get',
    auth: { uid: 'user_b', email_verified: true },
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '07_admin_privilege_escalation',
    path: '/admins/user_a',
    operation: 'create',
    auth: { uid: 'user_a', email: 'user@example.com', email_verified: true },
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '08_post_author_impersonation',
    path: '/posts/post_1',
    operation: 'create',
    auth: { uid: 'user_a', email_verified: true },
    payload: { id: 'post_1', authorId: 'user_b' },
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '09_id_poisoning_traversal',
    path: '/posts/bad$id',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '10_client_timestamp_forgery',
    path: '/posts/post_2',
    operation: 'create',
    payload: { id: 'post_2', createdAt: '2020-01-01T00:00:00Z' },
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '11_conversation_eavesdropping',
    path: '/conversations/userA_userB/messages/m1',
    operation: 'get',
    auth: { uid: 'user_c', email_verified: true },
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '12_terminal_report_tampering',
    path: '/reports/rep_1',
    operation: 'update',
    existingStatus: 'resolved',
    expected: 'PERMISSION_DENIED',
  },
];
