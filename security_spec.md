# Security Specification & Threat Model

This specification defines the data invariants, threat vectors, and test assertions designed to enforce a zero-trust model for the **Cricket Scorer Live** Firestore database.

---

## 1. Data Invariants & Access Control Policy

*   **Users Profile (`/users/{userId}`)**:
    *   **Invariant**: A user profile document ID must match the creator's Firebase Auth `uid`.
    *   **Rule**: Read/Write is strictly restricted to `request.auth.uid == userId`. No public directory listing is allowed.
*   **Matches Collection (`/matches/{matchId}`)**:
    *   **Invariant**: Every match must belong to a specific owner, identified by `userId`.
    *   **Rule**: Creating, reading, updating, and deleting a match is allowed only if the authenticated user's `uid` matches the document's `userId`.
*   **System Configurations (`/system_config/{docId}`)**:
    *   **Invariant**: This stores global system configurations like the master password.
    *   **Rule**: It must be writeable only by authorized system roles (or default false on the client side), and readable to enable system-level auth or restricted to authenticated sessions.
*   **Verification Codes (`/verification_codes/{codeId}`)**:
    *   **Invariant**: Temporary 4-digit OTP codes used for resetting system credentials.
    *   **Rule**: Cannot be listed. Document creation requires basic verification and must contain standard-sized email strings and 4-character codes.

---

## 2. The "Dirty Dozen" Attack Payloads

The following 12 malicious payloads attempt to violate Identity, Integrity, and State rules:

1.  **User Profile Spoofing**: Signed-in user `user_A` attempts to write a user profile at `/users/user_B`.
    *   *Payload*: `{ "userId": "user_B", "fullName": "Attacker", "email": "attacker@gmail.com", "createdAt": "2026-07-04T10:36:24Z" }`
    *   *Target Path*: `/users/user_B`
    *   *Result*: `PERMISSION_DENIED`
2.  **User Profile PII Leak**: Authenticated user `user_A` attempts to get the profile of `user_B` at `/users/user_B`.
    *   *Result*: `PERMISSION_DENIED`
3.  **Match Identity Spoofing**: Authenticated user `user_A` attempts to create a match under their own name but sets `userId` field to `user_B` to bypass billing or ownership.
    *   *Payload*: `{ "id": "match_123", "userId": "user_B", "status": "setup", "currentInningsIndex": 1, "settings": {}, "innings1": {}, "updatedAt": "2026-07-04T10:36:24Z" }`
    *   *Target Path*: `/matches/match_123`
    *   *Result*: `PERMISSION_DENIED`
4.  **Match Hijacking**: Authenticated user `user_A` attempts to edit or overwrite a match document owned by `user_B`.
    *   *Payload*: `{ "id": "match_owned_by_B", "userId": "user_B", "status": "completed", ... }`
    *   *Target Path*: `/matches/match_owned_by_B`
    *   *Result*: `PERMISSION_DENIED`
5.  **Match Deletion Tampering**: Authenticated user `user_A` attempts to delete a match document owned by `user_B`.
    *   *Target Path*: `/matches/match_owned_by_B`
    *   *Result*: `PERMISSION_DENIED`
6.  **Match Status Poisoning**: Match owner attempts to set status to an unrecognized state (e.g., `"abandoned"` or `"cancelled"` instead of `setup`, `live`, or `completed`).
    *   *Payload*: `{ "id": "match_123", "userId": "user_A", "status": "invalid_status", ... }`
    *   *Target Path*: `/matches/match_123`
    *   *Result*: `PERMISSION_DENIED`
7.  **Terminal State Shortcutting / Reversal**: A user attempts to change the status of a `completed` match back to `live`.
    *   *Existing state*: `{ "id": "match_123", "userId": "user_A", "status": "completed", ... }`
    *   *Update Payload*: `{ "id": "match_123", "userId": "user_A", "status": "live", ... }`
    *   *Target Path*: `/matches/match_123`
    *   *Result*: `PERMISSION_DENIED`
8.  **Match ID Poisoning (DOS Attack)**: A user attempts to create a match with a massive string as the Document ID (exceeding 128 characters) or containing illegal characters.
    *   *Target Path*: `/matches/match_VERY_LONG_STRING_AND_ILLEGAL_CHARACTERS_$$$`
    *   *Result*: `PERMISSION_DENIED`
9.  **Match Query Scraping**: A client attempts to perform a blanket query listing all matches without filtering by `userId == request.auth.uid`.
    *   *Query*: `db.collection('matches').get()`
    *   *Result*: `PERMISSION_DENIED`
10. **System Config Overwrite**: An unauthenticated user attempts to overwrite the master system configuration at `/system_config/credentials`.
    *   *Payload*: `{ "masterPassword": "hacked_password", "updatedAt": "2026-07-04T10:36:24Z" }`
    *   *Target Path*: `/system_config/credentials`
    *   *Result*: `PERMISSION_DENIED`
11. **Verification Code Flooding**: An unauthenticated user attempts to create verification codes with non-numeric or arbitrarily long OTPs.
    *   *Payload*: `{ "email": "attacker@gmail.com", "code": "99999999", "expiresAt": "2026-07-04T11:00:00Z", "isUsed": false, "createdAt": "2026-07-04T10:36:24Z" }`
    *   *Target Path*: `/verification_codes/code_123`
    *   *Result*: `PERMISSION_DENIED`
12. **Verification Code Hijacking**: Signed-in `user_A` attempts to read a reset code created for `user_B`'s email address.
    *   *Target Path*: `/verification_codes/code_for_user_B`
    *   *Result*: `PERMISSION_DENIED`

---

## 3. Test Runner Specification (`firestore.rules.test.ts`)

```typescript
import {
  assertFails,
  assertSucceeds,
  initializeTestEnvironment,
  RulesTestEnvironment,
} from "@firebase/rules-unit-testing";
import * as fs from "fs";

let testEnv: RulesTestEnvironment;

describe("Cricket Scorer Security Rules Tests", () => {
  before(async () => {
    testEnv = await initializeTestEnvironment({
      projectId: "groovy-notch-ncf5x",
      firestore: {
        rules: fs.readFileSync("firestore.rules", "utf8"),
        host: "localhost",
        port: 8080,
      },
    });
  });

  after(async () => {
    await testEnv.cleanup();
  });

  beforeEach(async () => {
    await testEnv.clearFirestore();
  });

  it("blocks user profile spoofing (Dirty Dozen #1)", async () => {
    const context = testEnv.authenticatedContext("user_A");
    const db = context.firestore();
    await assertFails(
      db.doc("users/user_B").set({
        userId: "user_B",
        fullName: "Attacker",
        email: "attacker@gmail.com",
        createdAt: new Date().toISOString(),
      })
    );
  });

  it("blocks reading another user profile (Dirty Dozen #2)", async () => {
    const context = testEnv.authenticatedContext("user_A");
    const db = context.firestore();
    await assertFails(db.doc("users/user_B").get());
  });

  it("blocks match identity spoofing (Dirty Dozen #3)", async () => {
    const context = testEnv.authenticatedContext("user_A");
    const db = context.firestore();
    await assertFails(
      db.doc("matches/match_123").set({
        id: "match_123",
        userId: "user_B",
        status: "setup",
        currentInningsIndex: 1,
        settings: {},
        innings1: {},
        updatedAt: new Date().toISOString(),
      })
    );
  });

  it("blocks match hijacking by non-owner (Dirty Dozen #4)", async () => {
    // Setup existing match owned by B
    await testEnv.withSecurityRulesDisabled(async (context) => {
      const db = context.firestore();
      await db.doc("matches/match_B").set({
        id: "match_B",
        userId: "user_B",
        status: "setup",
        currentInningsIndex: 1,
        settings: {},
        innings1: {},
        updatedAt: new Date().toISOString(),
      });
    });

    const context = testEnv.authenticatedContext("user_A");
    const db = context.firestore();
    await assertFails(
      db.doc("matches/match_B").update({
        status: "live",
      })
    );
  });

  it("blocks match status poisoning (Dirty Dozen #6)", async () => {
    const context = testEnv.authenticatedContext("user_A");
    const db = context.firestore();
    await assertFails(
      db.doc("matches/match_123").set({
        id: "match_123",
        userId: "user_A",
        status: "invalid_status",
        currentInningsIndex: 1,
        settings: {},
        innings1: {},
        updatedAt: new Date().toISOString(),
      })
    );
  });
});
```
