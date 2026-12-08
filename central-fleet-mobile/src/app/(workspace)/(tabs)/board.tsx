import { useState } from 'react';
import { View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useLocalSearchParams } from 'expo-router';
import { Notice, ScreenHeader, styles } from '../../../components/ui';
import { colors } from '../../../design/theme';
import { useAuth } from '../../../features/auth/provider';
import { BoardList } from '../../../features/staff/board-list';
import { isBoardStage, type BoardStage } from '../../../api/staff';

import { t } from '../../../i18n';
/** Staff order board: the web admin's columns as chips, search, 25 orders per page. */
export default function Board() {
  const { session } = useAuth(); const params = useLocalSearchParams<{ stage?: string }>();
  const [stage, setStage] = useState<BoardStage>(isBoardStage(params.stage) ? params.stage : 'needs_carrier');
  // The Today tiles open this tab on a column; follow it when it changes.
  const requested = isBoardStage(params.stage) ? params.stage : null;
  const [lastRequested, setLastRequested] = useState(requested);
  if (requested !== lastRequested) { setLastRequested(requested); if (requested) setStage(requested); }
  if (session?.accountType !== 'admin') return <SafeAreaView edges={['top']} style={{ flex: 1 }}><View style={styles.page}><Notice tone="info" message={t('The order board is available to staff accounts.')} /></View></SafeAreaView>;
  return <SafeAreaView edges={['top']} style={{ flex: 1, backgroundColor: colors.background }}>
    <BoardList testID="board-list" stage={stage} onStage={setStage} header={<ScreenHeader eyebrow={t('Dispatch')} title={t('Orders')} />} />
  </SafeAreaView>;
}
