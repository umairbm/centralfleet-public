import { useRef, useState, type ComponentRef } from 'react';
import { Redirect } from 'expo-router';
import { ActivityIndicator, KeyboardAvoidingView, Platform, ScrollView, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Ionicons from '@expo/vector-icons/Ionicons';
import { AppText, Button, Card, Field, IconButton, Notice, Segmented, TextField, styles } from '../components/ui';
import { LanguagePicker } from '../components/language-picker';
import type { AccountType } from '../api/contracts';
import { colors, radius } from '../design/theme';
import { errorMessage, useAuth } from '../features/auth/provider';

import { t } from '../i18n';
export default function Login() {
  const auth = useAuth();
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
  if (!auth.ready) return <SafeAreaView style={{ flex: 1, justifyContent: 'center', alignItems: 'center', gap: 12, backgroundColor: colors.background }}>
    <ActivityIndicator color={colors.brand} size="large" accessibilityLabel={t('Restoring your session')} /><AppText tone="muted">{t('Signing you in…')}</AppText></SafeAreaView>;
  if (auth.session) return <Redirect href="/(workspace)/(tabs)/overview" />;
  return <SafeAreaView style={{ flex: 1, backgroundColor: colors.background }}><KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
    <ScrollView contentContainerStyle={[styles.page, { justifyContent: 'center', maxWidth: 520 }]} keyboardShouldPersistTaps="handled">
      <View style={[styles.row, { marginBottom: 8 }]}>
        <View style={{ backgroundColor: colors.deep, padding: 12, borderRadius: radius.lg }}><Ionicons name="navigate" size={26} color="white" accessible={false} /></View>
        <View><AppText style={{ fontWeight: '800', letterSpacing: 1 }}>{t('CENTRAL FLEET')}</AppText><AppText tone="label">{t('On the road. In control.')}</AppText></View>
      </View>
      <View style={{ gap: 6 }}>
        <AppText tone="title" accessibilityRole="header">{t('Every journey.{0}One place.', ['\n'])}</AppText>
        <AppText tone="muted">{t('Your loads, stops and pickup and delivery reports — built for the road.')}</AppText>
      </View>
      {auth.configError && <Notice tone="info" message={auth.configError} />}
      {(error || auth.error) && <Notice error message={error || auth.error!} />}
      <Card style={{ gap: 14 }}>
        <AppText tone="subheading">{t('Sign in')}</AppText>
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
      </Card>
      <View style={[styles.row, { gap: 10 }]}><View style={{ flex: 1, height: 1, backgroundColor: colors.border }} /><AppText tone="caption">{t('or')}</AppText><View style={{ flex: 1, height: 1, backgroundColor: colors.border }} /></View>
      <Segmented<AccountType> label={t('Demo as')} value={demoAs} onChange={setDemoAs} disabled={busy}
        options={[{ value: 'carrier', label: t('Carrier') }, { value: 'customer', label: t('Customer') }, { value: 'admin', label: t('Admin') }]} />
      <Button title={t('Explore the demo')} variant="ghost" icon="play-circle-outline" onPress={() => auth.demo(demoAs)} disabled={busy} />
      {auth.error && <Button title={auth.cleanupPending ? t('Retry sign-out cleanup') : t('Retry saved session')} secondary icon="refresh" onPress={() => void (auth.cleanupPending ? auth.logout() : auth.retryRestore())} disabled={busy} />}
      <AppText tone="caption" style={{ textAlign: 'center' }}>{t('The demo uses sample data and sends nothing. Choose carrier, customer or admin to see the screens of that account. Sign in with your existing Central Fleet account.')}</AppText>
      <LanguagePicker disabled={busy} />
    </ScrollView></KeyboardAvoidingView></SafeAreaView>;
}
