/**
 * Persist KYC draft files + identity fields across camera handoffs.
 * On many Android/iOS devices the OS kills the WebView while the camera is open,
 * wiping React state — IndexedDB survives that remount.
 */

const DB_NAME = 'growzy_kyc_draft_v1'
const STORE = 'drafts'
const KEY = 'active'

export type KycDraftIdentity = {
  country: string
  dateOfBirth: string
  address: string
  city: string
  state: string
  postalCode: string
  occupation: string
  idType: 'PASSPORT' | 'DRIVING_LICENSE' | 'NATIONAL_ID'
}

export type KycDraftRecord = {
  step: number
  identity: KycDraftIdentity
  front?: Blob
  frontName?: string
  frontType?: string
  back?: Blob
  backName?: string
  backType?: string
  selfie?: Blob
  selfieName?: string
  selfieType?: string
  updatedAt: number
}

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1)
    req.onupgradeneeded = () => {
      const db = req.result
      if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE)
    }
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error ?? new Error('IndexedDB open failed'))
  })
}

export async function saveKycDraft(draft: KycDraftRecord): Promise<void> {
  try {
    const db = await openDb()
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE, 'readwrite')
      tx.objectStore(STORE).put(draft, KEY)
      tx.oncomplete = () => resolve()
      tx.onerror = () => reject(tx.error ?? new Error('IndexedDB write failed'))
    })
    db.close()
  } catch {
    /* private mode / quota — non-fatal */
  }
}

export async function loadKycDraft(): Promise<KycDraftRecord | null> {
  try {
    const db = await openDb()
    const record = await new Promise<KycDraftRecord | null>((resolve, reject) => {
      const tx = db.transaction(STORE, 'readonly')
      const req = tx.objectStore(STORE).get(KEY)
      req.onsuccess = () => resolve((req.result as KycDraftRecord | undefined) ?? null)
      req.onerror = () => reject(req.error ?? new Error('IndexedDB read failed'))
    })
    db.close()
    return record
  } catch {
    return null
  }
}

export async function clearKycDraft(): Promise<void> {
  try {
    const db = await openDb()
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE, 'readwrite')
      tx.objectStore(STORE).delete(KEY)
      tx.oncomplete = () => resolve()
      tx.onerror = () => reject(tx.error ?? new Error('IndexedDB delete failed'))
    })
    db.close()
  } catch {
    /* ignore */
  }
}

export function blobToFile(blob: Blob, name: string, type?: string): File {
  return new File([blob], name, { type: type || blob.type || 'application/octet-stream' })
}
