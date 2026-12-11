import { useState } from 'react';
import { Stack, useLocalSearchParams } from 'expo-router';
import { ScreenHeader } from '../../../../components/ui';
import { BoardList } from '../../../../features/staff/board-list';
import type { BoardStage } from '../../../../api/staff';

import { t } from '../../../../i18n';
const stages: { value: BoardStage; label: string }[] = [
  { value: 'all', label: 'All' }, { value: 'dispatched', label: 'Dispatched' }, { value: 'awaiting_pickup', label: 'Awaiting pickup' },
  { value: 'in_transit', label: 'In transit' }, { value: 'late', label: 'Late' }, { value: 'delivered', label: 'Delivered' },
];

/** One carrier's orders on the board (the same board, filtered to this carrier). */
export default function CarrierOrders() {
  const { id = '', name } = useLocalSearchParams<{ id: string; name?: string }>();
  const [stage, setStage] = useState<BoardStage>('in_transit');
  return <>
    <Stack.Screen options={{ title: name ?? t('Carrier') }} />
    <BoardList testID="carrier-orders" carrierId={id} stage={stage} onStage={setStage} stages={stages}
      header={<ScreenHeader eyebrow={t('Carrier orders')} title={name ?? id} />} />
  </>;
}
