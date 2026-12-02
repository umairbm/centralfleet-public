import { useMemo, useRef, useState, type ComponentRef } from 'react';
import { PanResponder, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { captureRef } from 'react-native-view-shot';
import { AppText, Button, Notice } from '../../components/ui';

export type SignatureProps = { onChange(value: string | null): void; disabled?: boolean };
export default function SignaturePad({ onChange, disabled = false }: SignatureProps) {
  const view = useRef<ComponentRef<typeof View>>(null); const strokes = useRef<string[]>([]); const current = useRef(''); const points = useRef(0);
  const [paths, setPaths] = useState<string[]>([]); const [error, setError] = useState<string | null>(null); const [saving, setSaving] = useState(false);
  const responder = useMemo(() =>
    // eslint-disable-next-line react-hooks/refs -- PanResponder stores these callbacks; refs are accessed only when a gesture fires.
    PanResponder.create({
    onStartShouldSetPanResponder: () => !disabled,
    onMoveShouldSetPanResponder: () => !disabled,
    onPanResponderGrant: event => {
      onChange(null); const { locationX: x, locationY: y } = event.nativeEvent;
      current.current = `M${x.toFixed(1)},${y.toFixed(1)}`; points.current = 1;
    },
    onPanResponderMove: event => {
      if (++points.current > 3000) return;
      const { locationX: x, locationY: y } = event.nativeEvent;
      current.current += ` L${Math.max(0, x).toFixed(1)},${Math.max(0, y).toFixed(1)}`;
      setPaths([...strokes.current, current.current]);
    },
    onPanResponderRelease: () => { if (points.current > 2 && strokes.current.length < 50) strokes.current.push(current.current); setPaths([...strokes.current]); },
    onPanResponderTerminationRequest: () => false,
  }), [disabled, onChange]);
  return <View style={{ gap: 12 }}>
    <AppText tone="muted">Receiver signs below with a finger</AppText>
    <View accessibilityLabel="Receiver signature pad" ref={view} collapsable={false} {...responder.panHandlers} style={{ height: 180, backgroundColor: '#fff', borderWidth: 1, borderColor: '#57625d', borderRadius: 8, overflow: 'hidden' }}>
      <Svg width="100%" height="100%">{paths.map((d, index) => <Path key={index} d={d} fill="none" stroke="#111" strokeWidth={2.6} strokeLinecap="round" strokeLinejoin="round" />)}</Svg>
    </View>
    <Button title="Use signature" secondary busy={saving} disabled={disabled || !paths.length} onPress={() => {
      setSaving(true); setError(null);
      void captureRef(view, { format: 'png', result: 'data-uri', width: 600, height: 320 }).then(onChange).catch(() => setError('Signature capture failed. Clear and try again.')).finally(() => setSaving(false));
    }} />
    <Button title="Clear signature" secondary disabled={disabled || saving} onPress={() => { strokes.current = []; current.current = ''; setPaths([]); onChange(null); }} />
    {error && <Notice error message={error} />}
  </View>;
}
