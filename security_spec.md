# Security Specification — Gestão de Serração (Firestore Rules TDD)

## 1. Data Invariants
1. Every document under `/workspaces/{userId}` and its subcollections (`logIntakes`, `productions`, `stockItems`, `sales`) MUST belong to the authenticated, email-verified user (`request.auth.uid == userId` and `request.auth.token.email_verified == true`).
2. Every subcollection document MUST verify parent workspace existence via `exists(/databases/$(database)/documents/workspaces/$(userId))` and `ownerId == request.auth.uid` on `get`, `create`, `update`, and `delete`, and enforce `resource.data.ownerId == request.auth.uid` on `list` without `get()`/`exists()` inside `allow list`.
3. Every document ID path variable (`userId`, `recordId`) MUST pass `isValidId()` (`^[a-zA-Z0-9_\\-]+$`, length 1–128).
4. All numeric measurements (`comprimentoM`, `diametroCm`, `quantidade`, `volumeM3`, `custoUnitarioAoa`, `custoTotalAoa`, `exchangeRate`, `volumeTorosEntradaM3`, `volumeSerradoM3`, `rendimentoPct`, `pecas`, `totalAoa`) MUST be finite positive/non-negative numbers within realistic bounds.
5. All `create` writes MUST include exact required keys (`hasAll`) and no extra shadow keys (`hasOnly`), and MUST set `createdAt == request.time` and `updatedAt == request.time`.
6. All `update` writes MUST preserve immutable fields (`ownerId`, `createdAt`), enforce `updatedAt == request.time`, re-validate the complete entity (`isValid[Entity](incoming())`), and restrict mutated fields via `affectedKeys().hasOnly(...)`.
7. Terminal status locking: Once a `LogIntake` reaches `Processado`, a `ProductionBatch` reaches `Concluído`, or a `SaleOrder` reaches `Pago`, status/financial edits are locked from client tampering.

## 2. The "Dirty Dozen" Attack Payloads (All MUST fail with PERMISSION_DENIED)
1. **Unauthenticated Read**: `GET /workspaces/user1/logIntakes/rec1` with `auth == null`.
2. **Unverified Email Write**: `CREATE /workspaces/user1` with `auth.uid == 'user1'` and `email_verified: false`.
3. **Cross-Tenant Read**: `GET /workspaces/user2/sales/sale1` signed in as `user1`.
4. **Identity Spoofing on Create**: `CREATE /workspaces/user1/logIntakes/rec1` with `ownerId: 'user2'`.
5. **Path ID Poisoning**: `CREATE /workspaces/user1/logIntakes/bad$id..with.dots` or 200-char ID.
6. **Shadow Field Injection**: `CREATE /workspaces/user1/sales/sale1` including extra field `isAdminApproved: true`.
7. **Client Timestamp Forgery**: `CREATE /workspaces/user1` with `createdAt: "2020-01-01T00:00:00Z"` instead of `request.time`.
8. **Immutable Field Mutation**: `UPDATE /workspaces/user1/stockItems/stk1` attempting to change `ownerId` or `createdAt`.
9. **String Resource Exhaustion**: `CREATE /workspaces/user1/sales/sale1` with a 5000-char `clienteNome`.
10. **Invalid Enum Status**: `CREATE /workspaces/user1/sales/sale1` with `estado: "Gratis"`.
11. **Terminal State Bypass**: `UPDATE /workspaces/user1/sales/salePaid` when `existing().estado == "Pago"`.
12. **Blanket List Scraping**: `LIST /workspaces/user2/stockItems` signed in as `user1`.
