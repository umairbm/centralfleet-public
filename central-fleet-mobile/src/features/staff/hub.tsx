import type { ReactNode } from 'react';
import { Linking } from 'react-native';
import { router } from 'expo-router';
import { AppText, Button, Card, ListRow, Pill, SectionHeader } from '../../components/ui';
import { webBaseUrl } from '../auth/provider';
import { staffModuleGroups, webAdminUrl } from './modules';

import { t } from '../../i18n';
/** Public website, used when the app has no server address (demo without a test server). */
const FALLBACK_WEB = 'https://centralfleet.ca';

/** Opens a web admin page in the browser; reports a failure through onError. */
export function openWebAdmin(path: string, onError: (message: string) => void) {
  const url = webAdminUrl(webBaseUrl ?? FALLBACK_WEB, path);
  if (!url) { onError(t('This page cannot be opened from the app.')); return; }
  void Linking.openURL(url).catch(() => onError(t('Could not open the browser on this phone.')));
}

/** "Open on the web" for things that stay on the web admin for now (detail screens use it as a fallback). */
export function OpenOnWeb({ path, label, onError }: { path: string; label?: string; onError: (message: string) => void }) {
  return <Button title={label ?? t('Open on the web admin')} secondary compact icon="open-outline" onPress={() => openWebAdmin(path, onError)} />;
}

/**
 * The staff hub under More: the web admin modules this person may open, grouped. Built ones open
 * in the app; the others open the web admin in the browser (marked "Web").
 */
export function StaffHub({ permissions, onError }: { permissions: readonly string[]; onError: (message: string) => void }) {
  const groups = staffModuleGroups(permissions);
  if (!groups.length) return null;
  return <>
    {groups.map(entry => <StaffHubGroup key={entry.group} title={entry.title}>
      {entry.modules.map(module => <ListRow key={module.key} icon={module.icon} title={module.title} subtitle={module.subtitle}
        right={module.app ? undefined : <Pill label={t('Web')} tone="neutral" icon="open-outline" />}
        onPress={() => module.app ? router.push(module.app) : openWebAdmin(module.web, onError)} />)}
    </StaffHubGroup>)}
    <AppText tone="caption">{t('Items marked Web open the web admin in your browser. They move into the app step by step.')}</AppText>
  </>;
}

function StaffHubGroup({ title, children }: { title: string; children: ReactNode }) {
  return <><SectionHeader title={title} /><Card style={{ gap: 0, paddingVertical: 6 }}>{children}</Card></>;
}
