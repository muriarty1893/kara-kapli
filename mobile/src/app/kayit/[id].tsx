import { useLocalSearchParams } from 'expo-router';
import { getState } from '../../lib/store';
import { EntryForm } from '../../ui/EntryForm';
import { SaleForm } from '../../ui/SaleForm';

export default function EditEntry() {
  const { id } = useLocalSearchParams<{ id: string }>();
  // A sale with product lines opens in the sale screen, so its lines can be seen and changed.
  const hasItems = !!getState().entries.find((e) => e.id === id)?.items?.length;
  return hasItems ? <SaleForm key={id} id={id} /> : <EntryForm key={id} id={id} />;
}
