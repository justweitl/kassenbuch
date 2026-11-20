import { createHash, randomBytes, scrypt, timingSafeEqual } from 'node:crypto'
import { promisify } from 'node:util'

const scryptAsync = promisify(scrypt) as (pw: string, salt: Buffer, len: number, opt: object) => Promise<Buffer>
const PARAMETER = { N: 2 ** 15, r: 8, p: 1, maxmem: 64 * 1024 * 1024 }

/** Format: scrypt$N$r$p$salt$hash (Base64) */
export async function hashePasswort(passwort: string): Promise<string> {
  const salt = randomBytes(16)
  const hash = await scryptAsync(passwort, salt, 32, PARAMETER)
  return ['scrypt', PARAMETER.N, PARAMETER.r, PARAMETER.p, salt.toString('base64'), hash.toString('base64')].join('$')
}

export async function pruefePasswort(passwort: string, gespeichert: string): Promise<boolean> {
  const [verfahren, n, r, p, salt, hash] = gespeichert.split('$')
  if (verfahren !== 'scrypt') return false
  const erwartet = Buffer.from(hash, 'base64')
  const ist = await scryptAsync(passwort, Buffer.from(salt, 'base64'), erwartet.length, {
    N: Number(n), r: Number(r), p: Number(p), maxmem: PARAMETER.maxmem,
  })
  return timingSafeEqual(ist, erwartet)
}

export const neuesToken = () => randomBytes(32).toString('base64url')
export const hasheToken = (token: string) => createHash('sha256').update(token).digest('hex')

export const MIN_PASSWORTLAENGE = 10
