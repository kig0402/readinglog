import { initializeApp, getApps, getApp, FirebaseApp } from 'firebase/app';
import {
  Auth,
  User,
  createUserWithEmailAndPassword,
  getAuth,
  onAuthStateChanged,
  signInWithEmailAndPassword,
  signOut,
  Unsubscribe as AuthUnsubscribe,
} from 'firebase/auth';
import {
  Firestore,
  Unsubscribe,
  collection,
  deleteDoc,
  doc,
  getFirestore,
  initializeFirestore,
  onSnapshot,
  persistentLocalCache,
  persistentMultipleTabManager,
  setDoc,
  writeBatch,
} from 'firebase/firestore';
import { ReadingAiLog, ReadingBook, ReadingSettings } from '../types/reading';
import { normalizeBook } from '../utils/readingUtils';

// 기존 하루todo와 동일한 Firebase 프로젝트 연동 (haru_users/{uid}/reading_* 완전 분리)
const FIREBASE_CONFIG = {
  apiKey: 'AIzaSyC2NldXqWXiAXWoekIJBFnNuxy6LJVm_xo',
  authDomain: 'harutodo-bf5c7.firebaseapp.com',
  projectId: 'harutodo-bf5c7',
  storageBucket: 'harutodo-bf5c7.firebasestorage.app',
  messagingSenderId: '638228683055',
  appId: '1:638228683055:web:67a7b6f007a54d86d7e9da',
};

let fbApp: FirebaseApp | null = null;
let fbAuth: Auth | null = null;
let fbDb: Firestore | null = null;

export function getFirebaseProjectId(): string {
  return FIREBASE_CONFIG.projectId;
}

export function initFirebaseServices(): { app: FirebaseApp; auth: Auth; db: Firestore } {
  if (!fbApp) {
    const isFresh = getApps().length === 0;
    fbApp = isFresh ? initializeApp(FIREBASE_CONFIG) : getApp();
    fbAuth = getAuth(fbApp);
    if (isFresh) {
      try {
        fbDb = initializeFirestore(fbApp, {
          localCache: persistentLocalCache({
            tabManager: persistentMultipleTabManager(),
          }),
        });
      } catch {
        fbDb = getFirestore(fbApp);
      }
    } else {
      fbDb = getFirestore(fbApp);
    }
  }
  return { app: fbApp!, auth: fbAuth!, db: fbDb! };
}

export function subscribeAuth(callback: (user: User | null) => void): AuthUnsubscribe {
  const { auth } = initFirebaseServices();
  return onAuthStateChanged(auth, callback);
}

export async function loginWithEmail(email: string, password: string): Promise<User> {
  const { auth } = initFirebaseServices();
  const cred = await signInWithEmailAndPassword(auth, email.trim(), password);
  return cred.user;
}

export async function registerWithEmail(email: string, password: string): Promise<User> {
  const { auth } = initFirebaseServices();
  const cred = await createUserWithEmailAndPassword(auth, email.trim(), password);
  return cred.user;
}

export async function logoutFirebase(): Promise<void> {
  const { auth } = initFirebaseServices();
  await signOut(auth);
}

function stripUndefined<T>(obj: T): T {
  return JSON.parse(JSON.stringify(obj));
}

// --- Books collection: haru_users/{uid}/reading_books ---
export function subscribeReadingBooks(
  uid: string,
  onData: (books: ReadingBook[], hasPendingWrites: boolean) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const { db } = initFirebaseServices();
  const booksCol = collection(db, 'haru_users', uid, 'reading_books');
  return onSnapshot(
    booksCol,
    (snapshot) => {
      const list: ReadingBook[] = [];
      snapshot.forEach((docSnap) => {
        const data = docSnap.data() as ReadingBook | undefined;
        if (data && data.id) {
          // 새 필드(isShortStoryCollection·shortStories)가 없는 기존 문서도 안전하게 정규화
          list.push(normalizeBook(data));
        }
      });
      onData(list, snapshot.metadata.hasPendingWrites);
    },
    (err) => {
      if (onError) onError(err);
    }
  );
}

export async function upsertBookCloud(uid: string, book: ReadingBook): Promise<void> {
  if (!uid || !book?.id) return;
  const { db } = initFirebaseServices();
  const ref = doc(db, 'haru_users', uid, 'reading_books', book.id);
  await setDoc(ref, stripUndefined({ ...book, updatedAt: book.updatedAt || Date.now() }), {
    merge: true,
  });
}

// 여러 도서를 Firestore 쓰기 배치(최대 400개씩)로 한 번에 저장한다. (CSV 가져오기·표지 일괄 채우기용)
export async function upsertBooksCloud(uid: string, books: ReadingBook[]): Promise<void> {
  if (!uid) return;
  const { db } = initFirebaseServices();
  const now = Date.now();
  const list = books.filter((b) => b && b.id);
  for (let i = 0; i < list.length; i += 400) {
    const batch = writeBatch(db);
    for (const book of list.slice(i, i + 400)) {
      const ref = doc(db, 'haru_users', uid, 'reading_books', book.id);
      batch.set(
        ref,
        stripUndefined({ ...book, updatedAt: book.updatedAt || now }) as Record<string, unknown>,
        { merge: true }
      );
    }
    await batch.commit();
  }
}

export async function deleteBookCloud(uid: string, bookId: string): Promise<void> {
  if (!uid || !bookId) return;
  const { db } = initFirebaseServices();
  const ref = doc(db, 'haru_users', uid, 'reading_books', bookId);
  await deleteDoc(ref);
}

// --- AI Logs collection: haru_users/{uid}/reading_ai_logs ---
export function subscribeReadingAiLogs(
  uid: string,
  onData: (logs: ReadingAiLog[], hasPendingWrites: boolean) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const { db } = initFirebaseServices();
  const logsCol = collection(db, 'haru_users', uid, 'reading_ai_logs');
  return onSnapshot(
    logsCol,
    (snapshot) => {
      const list: ReadingAiLog[] = [];
      snapshot.forEach((docSnap) => {
        const data = docSnap.data() as ReadingAiLog | undefined;
        if (data && data.id) {
          list.push(data);
        }
      });
      onData(list, snapshot.metadata.hasPendingWrites);
    },
    (err) => {
      if (onError) onError(err);
    }
  );
}

export async function upsertAiLogCloud(uid: string, log: ReadingAiLog): Promise<void> {
  if (!uid || !log?.id) return;
  const { db } = initFirebaseServices();
  const ref = doc(db, 'haru_users', uid, 'reading_ai_logs', log.id);
  await setDoc(ref, stripUndefined({ ...log, updatedAt: log.updatedAt || Date.now() }), {
    merge: true,
  });
}

export async function deleteAiLogCloud(uid: string, logId: string): Promise<void> {
  if (!uid || !logId) return;
  const { db } = initFirebaseServices();
  const ref = doc(db, 'haru_users', uid, 'reading_ai_logs', logId);
  await deleteDoc(ref);
}

// --- Settings / Meta doc: haru_users/{uid}/reading_meta/state ---
export function subscribeReadingSettings(
  uid: string,
  onSettings: (settings: Partial<ReadingSettings>) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const { db } = initFirebaseServices();
  const metaRef = doc(db, 'haru_users', uid, 'reading_meta', 'state');
  return onSnapshot(
    metaRef,
    (snap) => {
      if (snap.exists()) {
        onSettings(snap.data() as Partial<ReadingSettings>);
      }
    },
    (err) => {
      if (onError) onError(err);
    }
  );
}

export async function saveReadingSettingsCloud(
  uid: string,
  settings: Partial<ReadingSettings>
): Promise<void> {
  if (!uid) return;
  const { db } = initFirebaseServices();
  const metaRef = doc(db, 'haru_users', uid, 'reading_meta', 'state');
  await setDoc(
    metaRef,
    stripUndefined({ ...settings, updatedAt: Date.now() }),
    { merge: true }
  );
}

// --- Batch upload (used for initial sync or JSON restore) ---
export async function syncAllReadingDataCloud(
  uid: string,
  books: ReadingBook[],
  aiLogs: ReadingAiLog[],
  settings?: Partial<ReadingSettings>
): Promise<void> {
  if (!uid) return;
  const { db } = initFirebaseServices();
  const now = Date.now();

  type Op = { ref: ReturnType<typeof doc>; data: Record<string, unknown> };
  const ops: Op[] = [];

  for (const book of books) {
    if (!book?.id) continue;
    ops.push({
      ref: doc(db, 'haru_users', uid, 'reading_books', book.id),
      data: stripUndefined({ ...book, updatedAt: book.updatedAt || now }) as Record<string, unknown>,
    });
  }

  for (const log of aiLogs) {
    if (!log?.id) continue;
    ops.push({
      ref: doc(db, 'haru_users', uid, 'reading_ai_logs', log.id),
      data: stripUndefined({ ...log, updatedAt: log.updatedAt || now }) as Record<string, unknown>,
    });
  }

  if (settings) {
    ops.push({
      ref: doc(db, 'haru_users', uid, 'reading_meta', 'state'),
      data: stripUndefined({ ...settings, updatedAt: now }) as Record<string, unknown>,
    });
  }

  // Firestore batch limit is 500; chunk by 400 for safety
  for (let i = 0; i < ops.length; i += 400) {
    const batch = writeBatch(db);
    for (const op of ops.slice(i, i + 400)) {
      batch.set(op.ref, op.data, { merge: true });
    }
    await batch.commit();
  }
}

export function friendlyFirebaseError(err: unknown): string {
  const code = String((err as { code?: string })?.code || '');
  if (
    code.includes('invalid-credential') ||
    code.includes('wrong-password') ||
    code.includes('user-not-found')
  ) {
    return '이메일 또는 비밀번호가 올바르지 않아요.';
  }
  if (code.includes('email-already-in-use')) {
    return '이미 가입된 이메일입니다. 로그인 버튼을 눌러 주세요.';
  }
  if (code.includes('weak-password')) {
    return '비밀번호는 6자 이상이어야 해요.';
  }
  if (code.includes('invalid-email')) {
    return '올바른 이메일 형식을 입력해 주세요.';
  }
  if (code.includes('network-request-failed')) {
    return '네트워크 연결을 확인해 주세요.';
  }
  if (code.includes('permission-denied')) {
    return 'Firebase 접근 권한이 없습니다. 다시 로그인해 주세요.';
  }
  return (err as Error)?.message || 'Firebase 연결 중 오류가 발생했어요.';
}
