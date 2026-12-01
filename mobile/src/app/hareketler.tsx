import { Redirect } from 'expo-router';

/** Old address of the history; it now lives inside Raporlar. */
export default function Records() {
  return <Redirect href="/raporlar?gorunum=islemler" />;
}
