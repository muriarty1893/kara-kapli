import { Platform } from 'react-native';
import { requireOptionalNativeModule } from 'expo';

/** One field to read: strokes as flat [x0, y0, x1, y1, …] lists in any unit, and the field's size in that unit. */
export interface InkPiece {
  strokes: number[][];
  width: number;
  height: number;
  /** Up to 20 characters written just before this field, which helps the recogniser. */
  preContext: string;
}

interface InkReaderNative {
  isModelReady(): Promise<boolean>;
  downloadModel(): Promise<void>;
  recognize(pieces: InkPiece[]): Promise<string[][]>;
}

const native = Platform.OS === 'android' ? requireOptionalNativeModule<InkReaderNative>('InkReader') : null;

/** False in builds without the native module (Expo Go, iOS, web): reading is simply not offered there. */
export const inkReaderAvailable = native !== null;

export function isModelReady(): Promise<boolean> {
  return native ? native.isModelReady() : Promise.resolve(false);
}

/** Downloads the Turkish handwriting model once (about 20 MB). */
export function downloadModel(): Promise<void> {
  if (!native) return Promise.reject(new Error('Handwriting reading is not available on this device'));
  return native.downloadModel();
}

/** Candidates for each piece, best first; an empty list where nothing could be read. */
export function recognize(pieces: InkPiece[]): Promise<string[][]> {
  if (!native) return Promise.reject(new Error('Handwriting reading is not available on this device'));
  return native.recognize(pieces);
}
