import type { User } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../firebase';
import type { PassportDetails, PassportRecord } from '../types/passport';
import { formatProcessedDateTime } from '../utils/passport';

const COLLECTION_NAME = 'passport_records';

export function buildFirestoreRecordId(uid: string, passportNumber: string): string {
  const cleanUid = uid.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 64);
  const cleanPassport = passportNumber
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9_-]/g, '')
    .slice(0, 32);

  if (cleanPassport.length >= 1) {
    return `${cleanUid}_${cleanPassport}`.slice(0, 128);
  }
  return `${cleanUid}_${Date.now()}`.slice(0, 128);
}

function sanitizeFields(details: PassportDetails) {
  return {
    passportNumber: details.passportNumber.trim().toUpperCase().slice(0, 32),
    givenName: details.givenName.trim().toUpperCase().slice(0, 120),
    surname: details.surname.trim().toUpperCase().slice(0, 120),
    dateOfBirth: details.dateOfBirth.trim().slice(0, 32),
    expiryDate: details.expiryDate.trim().slice(0, 32),
    personalNumber: details.personalNumber.trim().slice(0, 64),
    phoneNumber: details.phoneNumber.trim().slice(0, 32),
    yopmail: details.yopmail.trim().slice(0, 160),
    mailAndPassword: details.mailAndPassword.trim().slice(0, 200),
  };
}

function toIsoString(val: unknown, fallback: string): string {
  if (val instanceof Timestamp) {
    return val.toDate().toISOString();
  }
  if (typeof val === 'string' && val.trim()) {
    return val;
  }
  return fallback;
}

export async function savePassportToFirestore(
  user: User,
  record: PassportRecord,
): Promise<string | null> {
  if (!user.emailVerified) return null;
  const fields = sanitizeFields(record);
  if (!fields.passportNumber) {
    // Firestore rule requires passportNumber length >= 1
    return null;
  }

  const docId = buildFirestoreRecordId(user.uid, fields.passportNumber);
  const path = `${COLLECTION_NAME}/${docId}`;
  const docRef = doc(db, COLLECTION_NAME, docId);

  try {
    const existingSnap = await getDoc(docRef);
    const ownerEmail = (user.email || '').slice(0, 160);

    if (existingSnap.exists()) {
      await updateDoc(docRef, {
        ownerEmail,
        ...fields,
        updatedAt: serverTimestamp(),
      });
    } else {
      const processedAtText = (
        record.processedAtText || formatProcessedDateTime(record.processedAt)
      ).slice(0, 32);

      await setDoc(docRef, {
        ownerId: user.uid,
        ownerEmail,
        ...fields,
        processedAtText: processedAtText || formatProcessedDateTime(new Date()),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    return docId;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function deletePassportFromFirestore(docId: string): Promise<void> {
  const cleanId = docId.replace(/[^a-zA-Z0-9_-]/g, '');
  if (!cleanId) return;
  const path = `${COLLECTION_NAME}/${cleanId}`;
  try {
    await deleteDoc(doc(db, COLLECTION_NAME, cleanId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function clearUserPassportsFromFirestore(docIds: string[]): Promise<void> {
  const validIds = docIds.filter((id) => /^[a-zA-Z0-9_-]{1,128}$/.test(id));
  if (validIds.length === 0) return;

  try {
    const chunkSize = 400;
    for (let i = 0; i < validIds.length; i += chunkSize) {
      const batch = writeBatch(db);
      const chunk = validIds.slice(i, i + chunkSize);
      for (const id of chunk) {
        batch.delete(doc(db, COLLECTION_NAME, id));
      }
      await batch.commit();
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, COLLECTION_NAME);
  }
}

export function subscribeUserPassports(
  uid: string,
  onRecords: (records: PassportRecord[]) => void,
  onError: (err: Error) => void,
): () => void {
  const q = query(
    collection(db, COLLECTION_NAME),
    where('ownerId', '==', uid),
    limit(100),
  );

  return onSnapshot(
    q,
    (snapshot) => {
      const nowIso = new Date().toISOString();
      const items: PassportRecord[] = snapshot.docs.map((docSnap) => {
        const data = docSnap.data();
        const createdAt = toIsoString(data.createdAt, nowIso);
        const updatedAt = toIsoString(data.updatedAt, createdAt);
        const processedAtText =
          typeof data.processedAtText === 'string' && data.processedAtText.trim()
            ? data.processedAtText
            : formatProcessedDateTime(createdAt);

        return {
          id: docSnap.id,
          ownerId: typeof data.ownerId === 'string' ? data.ownerId : uid,
          ownerEmail: typeof data.ownerEmail === 'string' ? data.ownerEmail : '',
          passportNumber: typeof data.passportNumber === 'string' ? data.passportNumber : '',
          givenName: typeof data.givenName === 'string' ? data.givenName : '',
          surname: typeof data.surname === 'string' ? data.surname : '',
          dateOfBirth: typeof data.dateOfBirth === 'string' ? data.dateOfBirth : '',
          expiryDate: typeof data.expiryDate === 'string' ? data.expiryDate : '',
          personalNumber: typeof data.personalNumber === 'string' ? data.personalNumber : '',
          phoneNumber: typeof data.phoneNumber === 'string' ? data.phoneNumber : '',
          yopmail: typeof data.yopmail === 'string' ? data.yopmail : '',
          mailAndPassword: typeof data.mailAndPassword === 'string' ? data.mailAndPassword : '',
          processedAt: createdAt,
          processedAtText,
          createdAt,
          updatedAt,
          lastUpdatedAt: updatedAt,
          syncedToCloud: true,
        };
      });

      items.sort(
        (a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime(),
      );
      onRecords(items);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, COLLECTION_NAME);
      } catch (err) {
        onError(err instanceof Error ? err : new Error(String(err)));
      }
    },
  );
}
