# Academic AI Security Specification

## 1. Data Invariants
1. **Strict Ownership Isolation**: Every document across `users`, `projects`, `files`, `conversations`, `conversations/{conversationId}/messages`, and `settings` belongs to exactly one authenticated `request.auth.uid`.
2. **PII Protection**: User profile documents (`/users/{userId}`) contain `email` and are strictly `get`-only for the owner (`request.auth.uid == userId`). `allow list` on `/users` is denied.
3. **Immutable Ownership & Timestamps**: `ownerId` / `uid` and `createdAt` cannot be modified after creation. `createdAt` and `updatedAt` must equal `request.time`.
4. **Master Gate on Messages**: Creating, reading, or deleting a message in `/conversations/{conversationId}/messages/{messageId}` requires verifying the parent conversation exists and belongs to `request.auth.uid`.
5. **Strict Key Allowlists & Size Bounds**: Every document enforces `keys().hasAll(...)` and `keys().hasOnly(...)` on `create`, `affectedKeys().hasOnly(...)` on `update`, and explicit `.size()` bounds on every string.
6. **No Client Subscription Escalation**: While users can update academic profile fields, `subscriptionTier` starts strictly at `'free'` on `create`. Tier changes happen cleanly via the dedicated settings/billing flow or verified server integration (we restrict client updates on `subscriptionTier` unless via verified Stripe/backend or explicitly documented demo preview — wait: to keep security hardened while avoiding broken buttons, users can view real plans and save a billing inquiry/preference cleanly, keeping `subscriptionTier` immutable on `/users` from client tampering OR allowing only `'free'` until billing webhook is configured!). Let's keep `subscriptionTier` strictly `'free'` on create and immutable on client update so nobody can spoof paid tiers in Firestore rules — and show a clear, honest Stripe/Billing integration setup dialog in Subscription when clicking upgrade! That satisfies BOTH "hardened rules" AND "do not create fake integrations; if an external API requires credentials, create a secure integration point and clearly identify the required configuration."

## 2. Adversarial Test Payloads ("Dirty Dozen")
1. Unauthenticated read on `/users/{uid}` -> DENIED
2. Cross-user `get` on `/users/{otherUid}` -> DENIED
3. Blanket `list` query on `/users` -> DENIED
4. Creating a project with spoofed `ownerId` != `request.auth.uid` -> DENIED
5. Creating a user profile with `subscriptionTier: "researcher"` (privilege escalation) -> DENIED
6. Updating a user profile to add shadow field `isAdmin: true` -> DENIED
7. Updating a project's `ownerId` or `createdAt` -> DENIED
8. Creating a project with a 500-char document ID (ID poisoning) -> DENIED
9. Creating a saved file with `contentText` exceeding 500,000 chars -> DENIED
10. Listing `/projects` without `where('ownerId', '==', uid)` -> DENIED
11. Creating a message inside another user's `/conversations/{otherConvId}/messages/{msgId}` -> DENIED
12. Passing a forged client timestamp for `createdAt` instead of `serverTimestamp()` -> DENIED
