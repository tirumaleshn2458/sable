export const colors = {
  ink: '#0E1216', warm: '#17140F', bone: '#E9E4DA', mute: '#8E97A1',
  faint: '#4A535D', line: '#1F262E', lineStrong: '#2C353F',
} as const;

export const spacing = { xs: 6, sm: 10, md: 16, lg: 20, xl: 36, xxl: 64 } as const;

export const type = {
  title: { fontSize: 28, lineHeight: 35, fontWeight: '300' as const },
  heading: { fontSize: 22, lineHeight: 31, fontWeight: '300' as const },
  body: { fontSize: 16, lineHeight: 24 },
  label: { fontSize: 11, lineHeight: 16, letterSpacing: 1.3, textTransform: 'uppercase' as const },
  header: {
    fontSize: 13,
    lineHeight: 18,
    letterSpacing: 1.6,
    fontWeight: '600' as const,
    textTransform: 'uppercase' as const,
  },
};
