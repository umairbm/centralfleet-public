import { useEffect, useRef } from 'react';
import { Platform, StyleSheet, View } from 'react-native';
import Constants from 'expo-constants';
import MapView, { Marker, Polyline } from 'react-native-maps';
import { colors, radius, themed } from '../../design/theme';
import { pinColors, pinLabels, regionFor, type RouteMapProps } from './model';
import { MapEmpty } from './map-empty';
import { t } from '../../i18n';

// Google Maps on Android aborts the whole app when no API key was built in, so never mount it then.
const mapsAvailable = Platform.OS !== 'android' || Constants.expoConfig?.extra?.androidMapsKey === true;

const padding = { top: 56, right: 48, bottom: 56, left: 48 };
/**
 * Native map: Apple Maps on iOS, Google Maps on Android (key supplied at build time).
 * Mounted only on map screens, so map tiles load on demand.
 */
export function RouteMap({ pins, links = [], trail = [], height = 280, onPinPress, accessibilityLabel, testID }: RouteMapProps) {
  const map = useRef<MapView>(null);
  const points = [...pins, ...trail, ...links.flatMap(link => [link.from, link.to])];
  const initial = regionFor(points);
  const signature = points.map(point => `${point.latitude.toFixed(4)},${point.longitude.toFixed(4)}`).join('|');
  // Refit only when the set of points changes (a new position), not on every render.
  useEffect(() => {
    const coordinates = signature.split('|').filter(Boolean).map(pair => { const [latitude, longitude] = pair.split(',').map(Number); return { latitude, longitude }; });
    if (coordinates.length > 1) map.current?.fitToCoordinates(coordinates, { edgePadding: padding, animated: false });
  }, [signature]);
  if (!mapsAvailable) return <MapEmpty height={height} message={t('The map is not available in this test build.')} />;
  if (!initial) return <MapEmpty height={height} />;
  return <View testID={testID} accessible accessibilityLabel={accessibilityLabel} style={[styles.frame, { height }]}>
    <MapView ref={map} style={StyleSheet.absoluteFill} initialRegion={initial} toolbarEnabled={false}
      onMapReady={() => { if (points.length > 1) map.current?.fitToCoordinates(points, { edgePadding: padding, animated: false }); }}
      rotateEnabled={false} pitchEnabled={false} loadingEnabled loadingIndicatorColor={colors.brand}>
      {links.map(link => <Polyline key={link.id} coordinates={[link.from, link.to]} strokeColor={colors.subtle} strokeWidth={2} lineDashPattern={[6, 6]} />)}
      {trail.length > 1 && <Polyline coordinates={trail} strokeColor={colors.brand} strokeWidth={4} />}
      {pins.map(pin => <Marker key={pin.id} identifier={pin.id} coordinate={{ latitude: pin.latitude, longitude: pin.longitude }} title={pin.title}
        description={pin.subtitle ?? pinLabels[pin.kind]} pinColor={pinColors[pin.kind]} tracksViewChanges={false}
        onCalloutPress={onPinPress ? () => onPinPress(pin) : undefined} />)}
    </MapView>
  </View>;
}
const makeStyles = () => StyleSheet.create({ frame: { borderRadius: radius.lg, overflow: 'hidden', backgroundColor: colors.divider, borderWidth: 1, borderColor: colors.border } });
const styles = makeStyles();
themed(() => { Object.assign(styles, makeStyles()); });
