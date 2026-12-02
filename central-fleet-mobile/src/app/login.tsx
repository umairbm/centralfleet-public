import { useState } from 'react';
import { Redirect } from 'expo-router';
import { ActivityIndicator, KeyboardAvoidingView, Platform, ScrollView, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Ionicons from '@expo/vector-icons/Ionicons';
import { AppText, Button, Card, Notice, styles } from '../components/ui';
import { colors } from '../design/theme';
import { errorMessage, useAuth } from '../features/auth/provider';

export default function Login() {
  const auth = useAuth();
  const [email, setEmail] = useState(''); const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false); const [error, setError] = useState<string | null>(null);
  async function submit() {
    if (!email.trim() || !password) { setError('Enter your email address and password.'); return; }
    setBusy(true); setError(null);
    try { await auth.login(email, password); setPassword(''); }
    catch (error) { setError(errorMessage(error)); } finally { setBusy(false); }
  }
  if (!auth.ready) return <SafeAreaView style={{ flex: 1, justifyContent: 'center' }}><ActivityIndicator color={colors.brand} accessibilityLabel="Restoring your session" /></SafeAreaView>;
  if (auth.session) return <Redirect href="/(workspace)/(tabs)/overview" />;
  return <SafeAreaView style={{ flex: 1, backgroundColor: colors.background }}><KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
    <ScrollView contentContainerStyle={[styles.page, { justifyContent: 'center', maxWidth: 540 }]} keyboardShouldPersistTaps="handled">
      <View style={[styles.row, { marginBottom: 20 }]}><View style={{ backgroundColor: colors.deep, padding: 13, borderRadius: 14 }}><Ionicons name="navigate" size={26} color="white" /></View>
        <View><AppText tone="heading">CENTRAL FLEET</AppText><AppText tone="label">ON THE ROAD. IN CONTROL.</AppText></View></View>
      <AppText tone="label">YOUR FLEET, CONNECTED</AppText>
      <AppText tone="title">Every journey.{ '\n' }One place.</AppText>
      <AppText tone="muted">Your loads, stops and transport details. Built for the way you work.</AppText>
      {auth.configError && <Notice message={auth.configError} />}
      {(error || auth.error) && <Notice error message={error || auth.error!} />}
      <Card><AppText tone="heading">Welcome back</AppText>
        <AppText nativeID="email-label" tone="muted">Email address</AppText>
        <TextInput accessibilityLabel="Email address" style={styles.input} value={email} onChangeText={setEmail} keyboardType="email-address" autoCapitalize="none" autoCorrect={false} autoComplete="email" placeholder="you@company.com" placeholderTextColor={colors.muted} />
        <AppText tone="muted">Password</AppText>
        <TextInput accessibilityLabel="Password" style={styles.input} value={password} onChangeText={setPassword} secureTextEntry autoCapitalize="none" autoComplete="current-password" placeholder="Your password" placeholderTextColor={colors.muted} returnKeyType="go" onSubmitEditing={() => { if (!busy && auth.api) void submit(); }} />
        <Button title="Sign in" onPress={() => void submit()} busy={busy} disabled={!auth.api} />
      </Card>
      <Button title="Explore the demo" secondary onPress={auth.demo} disabled={busy} />
      {auth.error && <Button title={auth.cleanupPending ? 'Retry sign-out cleanup' : 'Retry saved session'} secondary onPress={() => void (auth.cleanupPending ? auth.logout() : auth.retryRestore())} disabled={busy} />}
      <AppText tone="muted" style={{ textAlign: 'center', fontSize: 13 }}>Demo uses sample loads. Sign in with your existing Central Fleet account when your API is configured.</AppText>
    </ScrollView></KeyboardAvoidingView></SafeAreaView>;
}
