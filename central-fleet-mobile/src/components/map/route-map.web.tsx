import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import Svg, { Circle, Line, Polyline, Rect } from 'react-native-svg';
import { AppText } from '../ui';
import { colors, radius, themed } from '../../design/theme';
import { pinColors, pinLabels, projector, type RouteMapProps } from './model';
import { MapEmpty } from './map-empty';

import { t } from '../../i18n';
/**
 * Browser preview: a schematic map drawn locally with no tile server, so previews and the demo
 * make no third-party requests. Phones use the native map (route-map.tsx).
 */
export function RouteMap({ pins, links = [], trail = [], height = 280, onPinPress, accessibilityLabel, testID, labels = true }: RouteMapProps) {
  const [width, setWidth] = useState(0);
  const points = [...pins, ...trail, ...links.flatMap(link => [link.from, link.to])];
  const project = projector(points, width, height, 44);
  if (!points.length) return <MapEmpty height={height} />;
  const grid = (count: number, vertical: boolean) => Array.from({ length: count }, (_, index) => {
    const at = ((vertical ? width : height) / count) * index;
    return <Line key={(vertical ? 'v' : 'h') + index} x1={vertical ? at : 0} y1={vertical ? 0 : at} x2={vertical ? at : width} y2={vertical ? height : at} stroke={colors.border} strokeWidth={1} />;
  });
  return <View testID={testID} accessibilityLabel={accessibilityLabel} onLayout={event => setWidth(event.nativeEvent.layout.width)} style={[styles.frame, { height }]}>
    {project && <Svg width={width} height={height}>
      <Rect x={0} y={0} width={width} height={height} fill={colors.neutralPale} />
      {grid(6, true)}{grid(5, false)}
      {links.map(link => { const a = project(link.from), b = project(link.to); return <Line key={link.id} x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke={colors.subtle} strokeWidth={2} strokeDasharray="6 6" />; })}
      {trail.length > 1 && <Polyline points={trail.map(point => { const p = project(point); return `${p.x},${p.y}`; }).join(' ')} fill="none" stroke={colors.brand} strokeWidth={4} strokeLinejoin="round" strokeLinecap="round" />}
      {pins.map(pin => { const p = project(pin); return <Circle key={pin.id} cx={p.x} cy={p.y} r={pin.kind === 'vehicle' ? 9 : 7} fill={pinColors[pin.kind]} stroke="#fff" strokeWidth={3} />; })}
    </Svg>}
    {/* Every pin gets an accessible tap target; text labels unless the screen turns them off (the fleet map lists every load below). */}
    {project && pins.map(pin => {
      const p = project(pin);
      return <Pressable key={pin.id} accessibilityRole={onPinPress ? 'button' : undefined} accessibilityLabel={`${pinLabels[pin.kind]}: ${pin.title}`}
        disabled={!onPinPress} onPress={() => onPinPress?.(pin)} style={[styles.target, { left: p.x - 16, top: p.y - 16 }]} />;
    })}
    {project && labels && pins.map(pin => {
      const p = project(pin);
      // Beside the pin, on whichever side has room, so a label never covers its own pin.
      return <View key={pin.id + '-label'} pointerEvents="none" style={[styles.label, p.x > width / 2 ? { right: Math.max(4, width - p.x + 14) } : { left: p.x + 14 }, { top: Math.max(4, p.y - 12) }]}>
        <AppText tone="caption" numberOfLines={1} style={{ color: colors.ink, fontWeight: '600' }}>{pin.title}</AppText>
      </View>;
    })}
    <View style={styles.badge}><AppText tone="caption">{t('Schematic preview · map tiles load on phones')}</AppText></View>
  </View>;
}
const makeStyles = () => StyleSheet.create({
  target: { position: 'absolute', width: 32, height: 32, borderRadius: 16 },
  frame: { borderRadius: radius.lg, overflow: 'hidden', backgroundColor: colors.neutralPale, borderWidth: 1, borderColor: colors.border },
  label: { position: 'absolute', maxWidth: 146, paddingHorizontal: 6, paddingVertical: 2, borderRadius: radius.sm, backgroundColor: 'rgba(255,255,255,0.92)' },
  badge: { position: 'absolute', left: 8, bottom: 8, paddingHorizontal: 8, paddingVertical: 3, borderRadius: radius.pill, backgroundColor: 'rgba(255,255,255,0.9)' },
});
const styles = makeStyles();
themed(() => { Object.assign(styles, makeStyles()); });
