import { useLocalSearchParams } from 'expo-router';
import { EntryForm } from '../../ui/EntryForm';

export default function NewEntry() {
  const { type, kisi, tutar } = useLocalSearchParams<{ type: string; kisi?: string; tutar?: string }>();
  // tutar is in kuruş, from voice entry.
  const amount = tutar && /^\d+$/.test(tutar) ? Number(tutar) : null;
  return <EntryForm key={type} type={type} partyId={kisi ?? null} amount={amount} />;
}
