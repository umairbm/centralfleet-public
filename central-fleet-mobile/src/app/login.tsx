import { useRef, useState, type ComponentRef } from 'react';
import { Redirect } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { ActivityIndicator, KeyboardAvoidingView, Platform, ScrollView, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AppText, Button, Card, Field, IconButton, Notice, Segmented, TextField, styles } from '../components/ui';
import { BrandLogo } from '../components/brand-logo';
import { LanguagePicker } from '../components/language-picker';
import type { AccountType } from '../api/contracts';
import { colors, shadow, useTheme } from '../design/theme';
import { ThemePicker } from '../components/theme-picker';
import { errorMessage, useAuth } from '../features/auth/provider';

import { t } from '../i18n';
export default function Login() {
  const auth = useAuth(); const insets = useSafeAreaInsets();
  useTheme(); // redraw this screen when a colour theme is picked below
  const [email, setEmail] = useState(''); const [password, setPassword] = useState(''); const [reveal, setReveal] = useState(false);
  const [busy, setBusy] = useState(false); const [error, setError] = useState<string | null>(null);
  const [demoAs, setDemoAs] = useState<AccountType>('carrier');
  const passwordInput = useRef<ComponentRef<typeof TextInput>>(null);
  async function submit() {
    if (!email.trim() || !password) { setError(t('Enter your email address and password.')); return; }
    setBusy(true); setError(null);
    try { await auth.login(email, password); setPassword(''); }
    catch (error) { setError(errorMessage(error)); } finally { setBusy(false); }
  }
  // Restoring a saved session: the same navy brand screen as the login header, so start-up reads as one splash.
  if (!auth.ready) return <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center', gap: 28, padding: 24, backgroundColor: colors.deep }}>
    <StatusBar style="light" />
    <BrandLogo variant="white" width={220} />
    <View style={{ alignItems: 'center', gap: 10 }}>
      <ActivityIndicator color="#fff" accessibilityLabel={t('Restoring your session')} />
      <AppText style={{ color: colors.onDeep }}>{t('Signing you in…')}</AppText>
    </View>
  </View>;
  if (auth.session) return <Redirect href="/(workspace)/(tabs)/overview" />;
  return <View style={{ flex: 1, backgroundColor: colors.background }}>
    <StatusBar style="light" />
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView contentContainerStyle={{ flexGrow: 1, paddingBottom: insets.bottom + 24 }} keyboardShouldPersistTaps="handled">
        {/* Brand header: the only place on this screen with the logo and the tagline. */}
        <View style={{ backgroundColor: colors.deep, paddingTop: insets.top + 44, paddingBottom: 84, paddingHorizontal: 24, alignItems: 'center', gap: 14,
          borderBottomLeftRadius: 28, borderBottomRightRadius: 28, overflow: 'hidden' }}>
          <View pointerEvents="none" accessible={false} importantForAccessibility="no-hide-descendants" style={{ position: 'absolute', width: 320, height: 320, borderRadius: 160, right: -140, top: -170, backgroundColor: colors.glow, opacity: 0.35 }} />
          <View pointerEvents="none" accessible={false} importantForAccessibility="no-hide-descendants" style={{ position: 'absolute', width: 180, height: 180, borderRadius: 90, left: -80, bottom: -110, backgroundColor: colors.glowAlt, opacity: 0.16 }} />
          <BrandLogo variant="white" width={224} />
          <AppText tone="label" style={{ color: colors.onDeep, textAlign: 'center' }}>{t('On the road. In control.')}</AppText>
        </View>

        <View style={[styles.page, { flexGrow: 0, maxWidth: 480, marginTop: -56 }]}>
          <Card style={{ gap: 14, borderColor: 'transparent', boxShadow: shadow.raised }}>
            <View style={{ gap: 4 }}>
              <AppText tone="subheading" accessibilityRole="header">{t('Sign in')}</AppText>
              <AppText tone="muted">{t('Use your Central Fleet carrier, customer or staff account.')}</AppText>
            </View>
            {auth.configError && <Notice tone="info" message={auth.configError} />}
            {(error || auth.error) && <Notice error message={error || auth.error!} />}
            <TextField label={t('Email address')} value={email} onChangeText={setEmail} keyboardType="email-address" autoCapitalize="none" autoCorrect={false}
              autoComplete="email" textContentType="username" placeholder="you@company.com" returnKeyType="next" onSubmitEditing={() => passwordInput.current?.focus()} editable={!busy} />
            <Field label={t('Password')}>
              <View style={[styles.input, { flexDirection: 'row', alignItems: 'center', paddingVertical: 0, paddingRight: 4 }]}>
                <TextInput ref={passwordInput} accessibilityLabel={t('Password')} style={{ flex: 1, minHeight: 50, fontSize: 16, color: colors.ink }} value={password} onChangeText={setPassword}
                  secureTextEntry={!reveal} autoCapitalize="none" autoCorrect={false} autoComplete="current-password" textContentType="password" placeholder={t('Your password')} placeholderTextColor={colors.subtle}
                  returnKeyType="go" editable={!busy} onSubmitEditing={() => { if (!busy && auth.api) void submit(); }} />
                <IconButton icon={reveal ? 'eye-off-outline' : 'eye-outline'} label={reveal ? t('Hide password') : t('Show password')} onPress={() => setReveal(!reveal)} />
              </View>
            </Field>
            <Button title={t('Sign in')} onPress={() => void submit()} busy={busy} disabled={!auth.api} />
            {auth.error && <Button title={auth.cleanupPending ? t('Retry sign-out cleanup') : t('Retry saved session')} secondary icon="refresh" onPress={() => void (auth.cleanupPending ? auth.logout() : auth.retryRestore())} disabled={busy} />}
          </Card>

          {/* Secondary path: the demo, visually quieter than signing in. */}
          <View style={[styles.row, { gap: 10 }]}><View style={{ flex: 1, height: 1, backgroundColor: colors.border }} /><AppText tone="caption">{t('or')}</AppText><View style={{ flex: 1, height: 1, backgroundColor: colors.border }} /></View>
          <View style={{ gap: 12 }}>
            <Segmented<AccountType> label={t('Demo as')} value={demoAs} onChange={setDemoAs} disabled={busy}
              options={[{ value: 'carrier', label: t('Carrier') }, { value: 'customer', label: t('Customer') }, { value: 'admin', label: t('Admin') }]} />
            <Button title={t('Explore the demo')} variant="ghost" icon="play-circle-outline" onPress={() => auth.demo(demoAs)} disabled={busy} />
            <AppText tone="caption" style={{ textAlign: 'center' }}>{t('The demo uses sample data and sends nothing. Choose carrier, customer or admin to see the screens of that account. Sign in with your existing Central Fleet account.')}</AppText>
          </View>
          <View style={{ gap: 8 }}>
            <AppText tone="label">{t('App colours')}</AppText>
            <ThemePicker disabled={busy} />
          </View>
          <LanguagePicker disabled={busy} />
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  </View>;
}
