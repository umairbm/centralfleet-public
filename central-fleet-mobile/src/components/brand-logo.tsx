import { Image, View, type StyleProp, type ImageStyle } from 'react-native';
import { Pill } from './ui';
import { t } from '../i18n';

// Official Central Fleet logos (350 x 132, transparent, no padding).
// "dark" on light backgrounds; "white" only on the deep green brand colour (login header, start-up screen).
const sources = {
  dark: require('../../assets/brand/central-fleet-logo-dark.png'),
  white: require('../../assets/brand/central-fleet-logo-white.png'),
};
const RATIO = 350 / 132;

export function BrandLogo({ variant = 'dark', width = 180, style }: { variant?: keyof typeof sources; width?: number; style?: StyleProp<ImageStyle> }) {
  return <Image source={sources[variant]} resizeMode="contain" accessibilityRole="image" accessibilityLabel={t('Central Fleet')}
    style={[{ width, height: Math.round(width / RATIO) }, style]} />;
}

/** App bar for the home tab only: the logo once, with the account type beside it. Other screens keep plain titles. */
export function BrandBar({ account }: { account: string }) {
  return <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
    <BrandLogo width={112} />
    <Pill label={account} tone="success" />
  </View>;
}
