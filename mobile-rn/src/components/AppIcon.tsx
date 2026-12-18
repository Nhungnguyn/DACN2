import { StyleSheet, View, type ColorValue } from "react-native";
import { colors } from "../theme";

export type IconName = "home" | "book" | "file" | "chat" | "cards" | "plus" | "clock" | "profile" | "route" | "calendar" | "stats" | "target" | "cap" | "sparkles" | "upload" | "check" | "play";

// Small native shapes: no icon font, network font or native dependency required.
export function AppIcon({ name, color = colors.primary, size = 24 }: { name: IconName; color?: ColorValue; size?: number }) {
  const line = { borderColor: color, borderWidth: 1.7 };
  return <View accessible={false} style={{ width: size, height: size, alignItems: "center", justifyContent: "center" }}>
    {name === "home" ? <><View style={[styles.roof, line]} /><View style={[styles.house, line]} /><View style={[styles.door, line]} /></> : null}
    {name === "book" ? <><View style={[styles.page, line, { left: 2 }]} /><View style={[styles.page, line, { right: 2 }]} /><View style={{ width: 1.5, height: 17, backgroundColor: color }} /></> : null}
    {name === "file" ? <><View style={[styles.file, line]} /><View style={[styles.fileLine, { backgroundColor: color, top: 10 }]} /><View style={[styles.fileLine, { backgroundColor: color, top: 15 }]} /></> : null}
    {name === "chat" ? <><View style={[styles.bubble, line]} /><View style={[styles.tail, { borderColor: color }]} /><View style={{ width: 9, height: 1.5, backgroundColor: color }} /></> : null}
    {name === "cards" ? <><View style={[styles.card, line, { transform: [{ rotate: "-12deg" }], left: 1, top: 2 }]} /><View style={[styles.card, line, { backgroundColor: colors.surface, right: 1, bottom: 2 }]} /></> : null}
    {name === "plus" ? <><View style={{ position: "absolute", width: 16, height: 2, backgroundColor: color }} /><View style={{ width: 2, height: 16, backgroundColor: color }} /></> : null}
    {name === "clock" ? <View style={[styles.clock, line]}><View style={{ width: 1.5, height: 6, backgroundColor: color, position: "absolute", top: 3, left: 8 }} /><View style={{ width: 5, height: 1.5, backgroundColor: color, position: "absolute", top: 9, left: 8 }} /></View> : null}
    {name === "profile" ? <><View style={[styles.head, line]} /><View style={[styles.shoulders, line]} /></> : null}
    {name === "route" ? <><View style={[styles.path, line]} /><View style={[styles.stop, { backgroundColor: color, left: 1, bottom: 3 }]} /><View style={[styles.stop, { backgroundColor: color, right: 1, top: 3 }]} /></> : null}
    {name === "calendar" ? <View style={[styles.calendar, line]}>
      <View style={{ height: 4, backgroundColor: color }} />
      <View style={{ flexDirection: "row", gap: 3, justifyContent: "center", marginTop: 4 }}>
        {[0, 1, 2].map(dot => <View key={dot} style={{ width: 3, height: 3, borderRadius: 1, backgroundColor: color }} />)}
      </View>
    </View> : null}
    {name === "stats" ? <View style={styles.bars}>
      {[8, 13, 19].map(height => <View key={height} style={{ width: 4, height, borderRadius: 2, backgroundColor: color }} />)}
    </View> : null}
    {name === "target" ? <><View style={[styles.clock, line, { alignItems: "center", justifyContent: "center" }]}><View style={[styles.targetCenter, line]} /></View>
      <View style={{ width: 11, height: 2, backgroundColor: color, position: "absolute", top: 6, right: 1, transform: [{ rotate: "-45deg" }] }} /></> : null}
    {name === "sparkles" ? <>
      <View style={{ width: 13, height: 13, borderRadius: 3, backgroundColor: color, transform: [{ rotate: "45deg" }] }} />
      <View style={{ position: "absolute", width: 5, height: 5, top: 1, right: 1, borderRadius: 1, backgroundColor: color, transform: [{ rotate: "45deg" }] }} />
      <View style={{ position: "absolute", width: 4, height: 4, bottom: 1, left: 1, borderRadius: 1, backgroundColor: color, transform: [{ rotate: "45deg" }] }} />
    </> : null}
    {name === "check" ? <View style={{ width: 12, height: 7, borderLeftWidth: 2, borderBottomWidth: 2, borderColor: color, transform: [{ rotate: "-45deg" }] }} /> : null}
    {name === "play" ? <View style={{ width: 0, height: 0, marginLeft: 2, borderTopWidth: 5, borderBottomWidth: 5, borderLeftWidth: 8, borderTopColor: "transparent", borderBottomColor: "transparent", borderLeftColor: color }} /> : null}
    {name === "upload" ? <>
      <View style={{ width: 9, height: 9, borderTopWidth: 2, borderLeftWidth: 2, borderColor: color, transform: [{ rotate: "45deg" }], position: "absolute", top: 4 }} />
      <View style={{ width: 2, height: 12, backgroundColor: color, position: "absolute", top: 6 }} />
      <View style={{ width: 21, height: 6, borderWidth: 2, borderTopWidth: 0, borderColor: color, borderBottomLeftRadius: 3, borderBottomRightRadius: 3, position: "absolute", bottom: 1 }} />
    </> : null}
    {name === "cap" ? <><View style={[styles.capBase, { backgroundColor: color }]} /><View style={[styles.capTop, { backgroundColor: color }]} /><View style={styles.tassel} /></> : null}
  </View>;
}

export function Brand() {
  return <View style={styles.brand}><View style={styles.mark}><AppIcon name="cap" color="white" /></View></View>;
}

const styles = StyleSheet.create({
  roof: { position: "absolute", width: 14, height: 14, top: 2, transform: [{ rotate: "45deg" }], borderRightWidth: 0, borderBottomWidth: 0, borderRadius: 2 },
  house: { position: "absolute", width: 16, height: 12, bottom: 2, borderTopWidth: 0, borderRadius: 2 },
  door: { position: "absolute", width: 5, height: 7, bottom: 2, borderBottomWidth: 0, borderRadius: 1 },
  page: { position: "absolute", width: 10, height: 17, top: 3, borderRadius: 2 },
  file: { width: 16, height: 21, borderRadius: 3 },
  fileLine: { position: "absolute", width: 8, height: 1.5, left: 8 },
  bubble: { width: 21, height: 17, borderRadius: 5 },
  tail: { position: "absolute", width: 5, height: 5, bottom: 1, left: 5, borderLeftWidth: 1.7, transform: [{ rotate: "30deg" }] },
  card: { position: "absolute", width: 17, height: 18, borderRadius: 3 },
  clock: { width: 21, height: 21, borderRadius: 12 },
  head: { width: 9, height: 9, borderRadius: 6, marginBottom: 2 },
  shoulders: { width: 18, height: 9, borderTopLeftRadius: 7, borderTopRightRadius: 7, borderBottomLeftRadius: 3, borderBottomRightRadius: 3 },
  path: { width: 15, height: 13, borderRadius: 5, borderLeftWidth: 0, borderTopLeftRadius: 0, borderBottomLeftRadius: 0 },
  stop: { width: 6, height: 6, borderRadius: 3, position: "absolute" },
  brand: { flexDirection: "row", alignItems: "center" },
  mark: { width: 36, height: 36, borderRadius: 11, backgroundColor: colors.primary, alignItems: "center", justifyContent: "center" },
  calendar: { width: 21, height: 20, borderRadius: 5, overflow: "hidden" },
  bars: { flexDirection: "row", alignItems: "flex-end", gap: 3 },
  targetCenter: { width: 10, height: 10, borderRadius: 5 },
  capBase: { width: 13, height: 7, top: 12, position: "absolute", borderBottomLeftRadius: 5, borderBottomRightRadius: 5 },
  capTop: { width: 16, height: 16, borderRadius: 2, transform: [{ scaleY: 0.63 }, { rotate: "45deg" }], position: "absolute", top: 3 },
  tassel: { width: 3, height: 7, borderRadius: 2, position: "absolute", right: 2, top: 11, backgroundColor: "#FFCD71" },
});
