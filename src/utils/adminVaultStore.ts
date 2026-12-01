import { signInWithPopup, signOut, type User } from 'firebase/auth';
import { doc, getDoc, serverTimestamp, setDoc } from 'firebase/firestore';
import {
  auth,
  db,
  googleProvider,
  handleFirestoreError,
  OperationType,
  OWNER_ADMIN_EMAIL,
} from '../lib/firebase';

export interface AdminVaultRecord {
  salt: string;
  passwordHash: string;
  sessionVersion: number;
  updatedAt: number;
}

const ADMIN_VAULT_PATH = 'admin_vault/primary';
const ADMIN_GOVERNANCE_PATH = 'admin_governance/primary';

export function isVerifiedOwnerUser(user: User | null): boolean {
  if (!user || !user.email || !user.emailVerified) return false;
  return user.email.trim().toLowerCase() === OWNER_ADMIN_EMAIL.toLowerCase();
}

export async function signInAdminWithGoogle(): Promise<{ user: User; idToken: string }> {
  const result = await signInWithPopup(auth, googleProvider);
  const user = result.user;
  const idToken = await user.getIdToken(true);
  return { user, idToken };
}

export async function signOutFirebaseAdmin(): Promise<void> {
  try {
    await signOut(auth);
  } catch {
    // ignore sign-out errors
  }
}

export async function readAdminVaultFromFirestore(): Promise<AdminVaultRecord | null> {
  if (!auth.currentUser) return null;
  try {
    const snap = await getDoc(doc(db, 'admin_vault', 'primary'));
    if (!snap.exists()) return null;
    const data = snap.data();
    if (
      !data ||
      typeof data.salt !== 'string' ||
      typeof data.passwordHash !== 'string' ||
      typeof data.sessionVersion !== 'number'
    ) {
      return null;
    }
    const updatedAtMs =
      data.updatedAt && typeof data.updatedAt.toMillis === 'function'
        ? data.updatedAt.toMillis()
        : Date.now();
    return {
      salt: data.salt,
      passwordHash: data.passwordHash,
      sessionVersion: data.sessionVersion,
      updatedAt: updatedAtMs,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, ADMIN_VAULT_PATH);
  }
}

export async function saveAdminVaultToFirestore(vault: AdminVaultRecord): Promise<boolean> {
  const user = auth.currentUser;
  if (!user || !user.email) return false;
  try {
    await setDoc(doc(db, 'admin_vault', 'primary'), {
      salt: vault.salt,
      passwordHash: vault.passwordHash,
      sessionVersion: Math.max(1, Math.floor(vault.sessionVersion)),
      updatedAt: serverTimestamp(),
      updatedByUid: user.uid,
      updatedByEmail: user.email,
    });
    return true;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, ADMIN_VAULT_PATH);
  }
}

export async function readAdminGovernanceBackup(): Promise<Record<string, unknown> | null> {
  if (!auth.currentUser) return null;
  try {
    const snap = await getDoc(doc(db, 'admin_governance', 'primary'));
    if (!snap.exists()) return null;
    const data = snap.data();
    if (!data || typeof data.siteControlsJson !== 'string') return null;
    const parsed = JSON.parse(data.siteControlsJson);
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : null;
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, ADMIN_GOVERNANCE_PATH);
  }
}

export async function saveAdminGovernanceBackup(
  siteControls: Record<string, unknown>
): Promise<boolean> {
  const user = auth.currentUser;
  if (!user) return false;
  const serialized = JSON.stringify(siteControls);
  if (serialized.length > 32000) return false;
  try {
    await setDoc(doc(db, 'admin_governance', 'primary'), {
      siteControlsJson: serialized,
      updatedAt: serverTimestamp(),
      updatedByUid: user.uid,
    });
    return true;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, ADMIN_GOVERNANCE_PATH);
  }
}
