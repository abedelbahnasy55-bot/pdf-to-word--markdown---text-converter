# Firestore Security Specification

## Collections & Access Control Matrix

| Collection | Document ID | Read (`get` / `list`) | Create | Update | Delete |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `/admin_vault/{vaultId}` | `'primary'` only | `get`: Verified Owner (`abedelbahnasy55@gmail.com`, `email_verified == true`) or registered `/admins/{uid}` (`role == 'admin'`). `list`: Denied. | Authorized admin only, strict schema + `request.time` timestamp + `updatedByUid == request.auth.uid`. | Authorized admin only, strict schema + `request.time` timestamp + `updatedByUid == request.auth.uid`. | Denied (`false`). |
| `/admin_governance/{docId}` | `'primary'` only | `get`: Authorized admin only. `list`: Denied. | Authorized admin only, strict schema + `request.time` timestamp + `updatedByUid == request.auth.uid`. | Authorized admin only, strict schema + `request.time` timestamp + `updatedByUid == request.auth.uid`. | Denied (`false`). |
| `/admins/{uid}` | Valid UID | `get`: Verified Owner or self (`request.auth.uid == uid`). `list`: Verified Owner only. | Verified Owner only, valid schema + `createdAt == request.time`. | Verified Owner only, valid schema + immutable `createdAt`. | Verified Owner only (cannot delete self). |
| `/{document=**}` | Any other | Denied (`false`). | Denied (`false`). | Denied (`false`). | Denied (`false`). |

## Critical Invariants & Dirty Dozen Adversarial Checks
1. **Unauthenticated Access**: Every read and write requires `request.auth != null`.
2. **Unverified Email Impersonation**: Owner check requires both `request.auth.token.email == "abedelbahnasy55@gmail.com"` AND `request.auth.token.email_verified == true`.
3. **Privilege Escalation**: Non-owner users cannot create or modify `/admins/{uid}` to grant themselves `role: 'admin'`.
4. **Collection Enumeration**: `list` is explicitly denied on `/admin_vault` and `/admin_governance`.
5. **Arbitrary Doc IDs**: Only document ID `'primary'` is allowed in `/admin_vault` and `/admin_governance`.
6. **Mass Assignment / Schema Pollution**: `hasAll` and `hasOnly` enforce exact field allowlists on every collection.
7. **Storage Exhaustion**: String lengths (`salt`, `passwordHash`, `siteControlsJson`, `email`) and integer bounds (`sessionVersion`) are strictly capped.
8. **Timestamp Forgery**: `updatedAt` and `createdAt` must equal `request.time` on write, and `createdAt` is immutable on update.
9. **Vault Erasure**: `delete` is unconditionally `false` on `/admin_vault` and `/admin_governance`.
