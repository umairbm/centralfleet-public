import { useLocalSearchParams } from 'expo-router';
import Inspection from '../../../../features/loads/inspection';
export default function InspectionScreen() {
  const { id, phase } = useLocalSearchParams<{ id: string; phase: string }>();
  return <Inspection key={id + ':' + phase} id={typeof id === 'string' ? id : ''} phase={phase === 'delivery' ? 'delivery' : 'pickup'} />;
}
