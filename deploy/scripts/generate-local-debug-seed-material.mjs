#!/usr/bin/env node

import { createCipheriv, createHmac, randomBytes as secureRandomBytes } from 'node:crypto'
import { pathToFileURL } from 'node:url'

const CONTACT_FIXTURES = Object.freeze({
  WECHAT: 'debug_wechat_2026',
  QQ: 'debug_qq_20260729',
  PHONE: 'debug-phone-0001',
  EMAIL: 'contact.debug@example.test',
  WEIBO: 'debug_weibo_2026',
  XIAOHONGSHU: 'debug_xhs_2026',
  DOUYIN: 'debug_douyin_2026',
  OTHER: '@debug:example.test',
})

const VARIABLE_NAMES = Object.freeze({
  WECHAT: 'seed_contact_wechat',
  QQ: 'seed_contact_qq',
  PHONE: 'seed_contact_phone',
  EMAIL: 'seed_contact_email',
  WEIBO: 'seed_contact_weibo',
  XIAOHONGSHU: 'seed_contact_xiaohongshu',
  DOUYIN: 'seed_contact_douyin',
  OTHER: 'seed_contact_other',
})

function decodeAes256Key(encodedKey) {
  if (typeof encodedKey !== 'string' || encodedKey.trim() === '') {
    throw new Error('Contact encryption key is missing')
  }
  const key = Buffer.from(encodedKey.trim(), 'base64')
  if (key.length !== 32) {
    throw new Error('Contact encryption key must decode to 32 bytes')
  }
  return key
}

function validateKeyId(keyId) {
  if (typeof keyId !== 'string' || !/^[A-Za-z0-9_-]{1,64}$/u.test(keyId)) {
    throw new Error('Contact encryption key id is invalid')
  }
  return keyId
}

function encryptContact(plaintext, keyId, key, randomBytes) {
  const nonce = randomBytes(12)
  if (!Buffer.isBuffer(nonce) || nonce.length !== 12) {
    throw new Error('Random source returned an invalid AES-GCM nonce')
  }
  const cipher = createCipheriv('aes-256-gcm', key, nonce)
  cipher.setAAD(Buffer.from(keyId, 'utf8'))
  const encrypted = Buffer.concat([
    cipher.update(plaintext, 'utf8'),
    cipher.final(),
  ])
  return Buffer.concat([nonce, encrypted, cipher.getAuthTag()]).toString('base64')
}

/**
 * 生成只含摘要和密文的本地种子素材，不返回原始 Key、Pepper 或邀请码。
 */
export function generateSeedMaterial({
  keyId,
  encodedKey,
  inviteCodePepper,
  inviteCode,
  randomBytes = secureRandomBytes,
}) {
  const normalizedKeyId = validateKeyId(keyId)
  const key = decodeAes256Key(encodedKey)
  if (typeof inviteCodePepper !== 'string' || inviteCodePepper.trim() === '') {
    throw new Error('Invite-code pepper is missing')
  }
  if (typeof inviteCode !== 'string' || inviteCode.trim() === '') {
    throw new Error('Local debug invite code is missing')
  }

  const inviteCodeHash = createHmac('sha256', inviteCodePepper)
    .update(inviteCode.trim().toLowerCase(), 'utf8')
    .digest('hex')
  const contactCiphertexts = Object.fromEntries(
    Object.entries(CONTACT_FIXTURES).map(([type, plaintext]) => [
      type,
      encryptContact(plaintext, normalizedKeyId, key, randomBytes),
    ]),
  )
  return {
    encryptionKeyId: normalizedKeyId,
    inviteCodeHash,
    contactCiphertexts,
  }
}

function quotePsqlValue(value) {
  if (!/^[A-Za-z0-9_+/=-]+$/u.test(value)) {
    throw new Error('Generated seed material contains an unsafe psql value')
  }
  return `'${value}'`
}

/** 将非明文种子素材渲染为 psql 变量。 */
export function renderPsqlVariables(material) {
  const lines = [
    `\\set seed_encryption_key_id ${quotePsqlValue(material.encryptionKeyId)}`,
    `\\set seed_invite_code_hash ${quotePsqlValue(material.inviteCodeHash)}`,
  ]
  for (const [type, variableName] of Object.entries(VARIABLE_NAMES)) {
    lines.push(`\\set ${variableName} ${quotePsqlValue(material.contactCiphertexts[type])}`)
  }
  return `${lines.join('\n')}\n`
}

async function main() {
  const material = generateSeedMaterial({
    keyId: process.env.CONTACT_ENCRYPTION_CURRENT_KEY_ID,
    encodedKey: process.env.CONTACT_ENCRYPTION_KEY_CURRENT
      ?? process.env.CONTACT_ENCRYPTION_KEYS_V1,
    inviteCodePepper: process.env.INVITE_CODE_PEPPER,
    inviteCode: process.env.LOCAL_DEBUG_INVITE_CODE,
  })
  process.stdout.write(renderPsqlVariables(material))
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  await main()
}
