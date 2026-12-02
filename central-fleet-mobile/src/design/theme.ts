export const colors = {
  brand: '#0b8446', deep: '#065c33', ink: '#0d1211', muted: '#57625d', subtle: '#7d8782',
  background: '#f3f5f3', surface: '#ffffff', border: '#e1e5e3', divider: '#eef1ef', pale: '#e8f3ec',
  amber: '#8a4b05', amberPale: '#fff3dd', danger: '#b42318', dangerPale: '#fdecea',
  info: '#1f4fb8', infoPale: '#e9effc', neutral: '#3f4a45', neutralPale: '#eceeed', onDeep: '#c9e8d6',
};

export const radius = { sm: 8, md: 12, lg: 16, xl: 20, pill: 999 };

export type Tone = 'success' | 'info' | 'warning' | 'danger' | 'neutral';
export const tones: Record<Tone, { fg: string; bg: string }> = {
  success: { fg: colors.deep, bg: colors.pale },
  info: { fg: colors.info, bg: colors.infoPale },
  warning: { fg: colors.amber, bg: colors.amberPale },
  danger: { fg: colors.danger, bg: colors.dangerPale },
  neutral: { fg: colors.neutral, bg: colors.neutralPale },
};
