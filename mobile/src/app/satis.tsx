import { useLocalSearchParams } from 'expo-router';
import { SaleForm } from '../ui/SaleForm';

export default function NewSale() {
  const { kisi } = useLocalSearchParams<{ kisi?: string }>();
  return <SaleForm partyId={kisi ?? null} />;
}
