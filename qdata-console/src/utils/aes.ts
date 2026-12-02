import CryptoJS from 'crypto-js'

/**
 * 与后端约定一致的 AES 工具。
 *
 * 后端 `DaDatasourceServiceImpl.decryptSqlText` 用的是 AES/CBC + ZeroPadding，
 * key 与 iv 都是同一个 16 位字符串（与旧壳 `utils/aesEncrypt.js` 保持一致）。
 * 数据查询接口要求 sqlText 必须密文，明文会直接报"执行语句解密异常"。
 */
const AES_KEY = 'AD42F6697B035B75'

function keyBytes() {
  return CryptoJS.enc.Utf8.parse(AES_KEY)
}

/** 加密（输出 base64 的 ciphertext，不含 salt/iv） */
export function aesEncrypt(plain: string): string {
  const encrypted = CryptoJS.AES.encrypt(plain, keyBytes(), {
    iv: keyBytes(),
    mode: CryptoJS.mode.CBC,
    padding: CryptoJS.pad.ZeroPadding,
  })
  return encrypted.ciphertext.toString(CryptoJS.enc.Base64)
}

/** 解密（后端返回的密文可用它还原，便于排查） */
export function aesDecrypt(cipher: string): string {
  const params = CryptoJS.lib.CipherParams.create({
    ciphertext: CryptoJS.enc.Base64.parse(cipher),
  })
  const decrypted = CryptoJS.AES.decrypt(params, keyBytes(), {
    iv: keyBytes(),
    mode: CryptoJS.mode.CBC,
    padding: CryptoJS.pad.ZeroPadding,
  })
  return decrypted.toString(CryptoJS.enc.Utf8)
}
