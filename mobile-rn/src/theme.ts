export const colors = {
  primary: "#087C6B",
  primaryDark: "#104D43",
  primarySoft: "#E3F6F0",
  accent: "#C3EDDF",
  background: "#F4F8F7",
  surface: "#FFFFFF",
  text: "#172E2A",
  muted: "#4D665F",
  border: "#D6E7E1",
  danger: "#B42318",
  warning: "#885412",
  warningSoft: "#FFF4DF",
  dangerSoft: "#FFF0ED",
};

export const spacing = {
  xs: 6,
  sm: 10,
  md: 16,
  lg: 24,
  xl: 32,
};

export const layout = { maxWidth: 1160, readingWidth: 820, radius: 20, touchSize: 48, desktopBreakpoint: 1024 };

export const typography = {
  title: { fontSize: 28, lineHeight: 35, fontWeight: "700", letterSpacing: -0.7 },
  section: { fontSize: 20, lineHeight: 27, fontWeight: "700" },
  body: { fontSize: 15, lineHeight: 24 },
} as const;
