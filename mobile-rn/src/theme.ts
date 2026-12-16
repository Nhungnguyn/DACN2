export const colors = {
  primary: "#067660",
  primaryDark: "#066B59",
  brand: "#078C73",
  primarySoft: "#E0F8F0",
  accent: "#BCECDD",
  background: "#FFFFFF",
  mintTint: "#F3FBF8",
  surface: "#FFFFFF",
  text: "#173D37",
  muted: "#506F65",
  border: "#E2ECE7",
  blueSoft: "#E5F0FF",
  blue: "#265DA8",
  violetSoft: "#F0EDFC",
  violet: "#684CA9",
  roseSoft: "#FFF0F3",
  danger: "#B42318",
  success: "#16A085",
  warning: "#885412",
  warningAccent: "#E7A52C",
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

export const layout = { maxWidth: 1100, readingWidth: 740, radius: 18, touchSize: 48, desktopBreakpoint: 1024 };

export const typography = {
  title: { fontSize: 28, lineHeight: 35, fontWeight: "700", letterSpacing: -0.7 },
  section: { fontSize: 20, lineHeight: 27, fontWeight: "700" },
  body: { fontSize: 15, lineHeight: 24 },
} as const;
