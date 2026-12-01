import { useLocalSearchParams } from 'expo-router';
import { EntryForm } from '../../ui/EntryForm';

export default function NewEntry() {
  const { type, kisi } = useLocalSearchParams<{ type: string; kisi?: string }>();
  return <EntryForm key={type} type={type} partyId={kisi ?? null} />;
}
