import { CryptoDigestAlgorithm, digestStringAsync, getRandomBytes } from 'expo-crypto';

export async function hashPin(pin: string, salt: string): Promise<string> {
  return digestStringAsync(CryptoDigestAlgorithm.SHA256, `${salt}:${pin}`);
}

export function newSalt(): string {
  return [...getRandomBytes(12)].map((x) => x.toString(16).padStart(2, '0')).join('');
}
