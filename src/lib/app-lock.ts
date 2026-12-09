/**
 * App lock: Face ID, Touch ID, fingerprint or the device passcode before Monelle opens.
 *
 * Uses the device's own screen lock through WebAuthn (a "platform authenticator"
 * with user verification). Nothing biometric ever reaches Monelle: the device only
 * confirms it was her. The lock is per device and is cleared on sign-out.
 *
 * This is a privacy screen against someone picking up an unlocked phone. Her data is
 * protected on the server by her sign-in and Row-Level Security, as always.
 */
export const LOCK_KEY = 'mona_lock'
/** Lock again after Monelle has been in the background this long. */
export const RELOCK_AFTER_MS = 60_000

interface LockRecord {
  credentialId: string
  createdAt: string
}

const b64url = (bytes: ArrayBuffer | Uint8Array) => {
  const u8 = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes)
  let s = ''
  for (const b of u8) s += String.fromCharCode(b)
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}
const fromB64url = (s: string) => {
  const bin = atob(s.replace(/-/g, '+').replace(/_/g, '/'))
  const out = new Uint8Array(bin.length)
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i)
  return out
}
const random = (n: number) => crypto.getRandomValues(new Uint8Array(n))

export function lockRecord(): LockRecord | null {
  try {
    const v: unknown = JSON.parse(localStorage.getItem(LOCK_KEY) ?? 'null')
    return v && typeof v === 'object' && typeof (v as LockRecord).credentialId === 'string' ? (v as LockRecord) : null
  } catch {
    return null
  }
}

export const lockEnabled = () => lockRecord() !== null

/** True when this device can confirm it's her with Face ID, a fingerprint or its passcode. */
export async function lockSupported(): Promise<boolean> {
  try {
    return typeof PublicKeyCredential !== 'undefined' && (await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable())
  } catch {
    return false
  }
}

/** Sets up the lock on this device. Asks for Face ID or the passcode once. */
export async function enableLock(label: string): Promise<boolean> {
  try {
    const cred = (await navigator.credentials.create({
      publicKey: {
        rp: { name: label, id: location.hostname },
        // A random handle: the lock isn't linked to her account or email.
        user: { id: random(16), name: label, displayName: label },
        challenge: random(32),
        pubKeyCredParams: [
          { type: 'public-key', alg: -7 },
          { type: 'public-key', alg: -257 },
        ],
        authenticatorSelection: { authenticatorAttachment: 'platform', userVerification: 'required', residentKey: 'discouraged' },
        timeout: 60_000,
        attestation: 'none',
      },
    })) as PublicKeyCredential | null
    if (!cred) return false
    localStorage.setItem(LOCK_KEY, JSON.stringify({ credentialId: b64url(cred.rawId), createdAt: new Date().toISOString() } satisfies LockRecord))
    return true
  } catch {
    return false
  }
}

export function disableLock(): void {
  try {
    localStorage.removeItem(LOCK_KEY)
  } catch {
    /* storage blocked */
  }
}

/** Asks the device to confirm it's her. True only if it verified her (not just that the phone was present). */
export async function unlock(): Promise<boolean> {
  const rec = lockRecord()
  if (!rec) return true
  try {
    const cred = (await navigator.credentials.get({
      publicKey: {
        challenge: random(32),
        allowCredentials: [{ type: 'public-key', id: fromB64url(rec.credentialId) }],
        userVerification: 'required',
        timeout: 60_000,
        rpId: location.hostname,
      },
    })) as PublicKeyCredential | null
    if (!cred || b64url(cred.rawId) !== rec.credentialId) return false
    const flags = new Uint8Array((cred.response as AuthenticatorAssertionResponse).authenticatorData)[32] ?? 0
    // Bit 0: user present. Bit 2: user verified (Face ID, fingerprint or passcode).
    return (flags & 0x05) === 0x05
  } catch {
    return false
  }
}

/** Plain script, inlined in <head>: hides the page before it paints if the lock is on. */
export const lockScript = `(function(){try{if(localStorage.getItem(${JSON.stringify(LOCK_KEY)}))document.documentElement.setAttribute('data-locked','')}catch(e){}})();`
