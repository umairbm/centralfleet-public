import { Stack, useLocalSearchParams } from 'expo-router';
import Inspection from '../../../../features/loads/inspection';
import { t } from '../../../../i18n';
export default function InspectionScreen() {
  const { id, phase } = useLocalSearchParams<{ id: string; phase: string }>();
  const stop = phase === 'delivery' ? 'delivery' : 'pickup';
  return <><Stack.Screen options={{ title: stop === 'delivery' ? t('Delivery report') : t('Pickup report') }} />
    <Inspection key={id + ':' + stop} id={typeof id === 'string' ? id : ''} phase={stop} /></>;
}
