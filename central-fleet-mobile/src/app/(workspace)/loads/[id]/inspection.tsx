import { Stack, useLocalSearchParams } from 'expo-router';
import Inspection from '../../../../features/loads/inspection';
export default function InspectionScreen() {
  const { id, phase } = useLocalSearchParams<{ id: string; phase: string }>();
  const stop = phase === 'delivery' ? 'delivery' : 'pickup';
  return <><Stack.Screen options={{ title: stop === 'delivery' ? 'Delivery report' : 'Pickup report' }} />
    <Inspection key={id + ':' + stop} id={typeof id === 'string' ? id : ''} phase={stop} /></>;
}
