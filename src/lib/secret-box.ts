import "server-only"
import crypto from "crypto"

/**
 * AES-256-GCM for secrets kept in the database (third-party API keys).
 * The key is derived from AUTH_SECRET, so a dump of the settings collection
 * alone does not expose a usable credential.
 */

const PREFIX = "v1"

function key() {
  const secret = process.env.AUTH_SECRET
  if (!secret) {
    throw new Error("AUTH_SECRET is required to store encrypted integration secrets.")
  }
  return crypto.createHash("sha256").update(secret).digest()
}

export function seal(plain: string): string {
  if (!plain) return ""
  const iv = crypto.randomBytes(12)
  const cipher = crypto.createCipheriv("aes-256-gcm", key(), iv)
  const encrypted = Buffer.concat([cipher.update(plain, "utf8"), cipher.final()])
  const tag = cipher.getAuthTag()
  return `${PREFIX}:${iv.toString("base64")}:${tag.toString("base64")}:${encrypted.toString("base64")}`
}

export function open(value: string): string {
  if (!value) return ""
  const [version, ivB64, tagB64, dataB64] = value.split(":")
  if (version !== PREFIX || !ivB64 || !tagB64 || !dataB64) {
    // A value written before encryption existed is returned as-is.
    return value
  }
  try {
    const decipher = crypto.createDecipheriv("aes-256-gcm", key(), Buffer.from(ivB64, "base64"))
    decipher.setAuthTag(Buffer.from(tagB64, "base64"))
    return Buffer.concat([decipher.update(Buffer.from(dataB64, "base64")), decipher.final()]).toString("utf8")
  } catch {
    return ""
  }
}
