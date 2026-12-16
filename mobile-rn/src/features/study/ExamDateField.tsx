import { useState } from "react";
import { Modal, Pressable, Text, View } from "react-native";
import { PrimaryButton } from "../../components/PrimaryButton";
import { colors } from "../../theme";
import { Field } from "../flashcards/components";
import { Heading, ui } from "../library/components/LibraryUI";
import { addDays, calendarRange, formatStudyDate, moveMonth } from "./dateMath";

const weekdays = ["T2", "T3", "T4", "T5", "T6", "T7", "CN"];

export function ExamDateField({
  value, onChange, disabled, label = "Ngày thi (YYYY-MM-DD)", buttonLabel = "Chọn ngày thi", firstDay, lastDay,
}: {
  value: string; onChange: (day: string) => void; disabled: boolean;
  label?: string; buttonLabel?: string; firstDay?: string; lastDay?: string;
}) {
  const [month, setMonth] = useState<string | null>(null);
  const first = month && calendarRange(month, "month").start;
  const last = month && calendarRange(month, "month").end;
  const blanks = first ? (new Date(first + "T00:00:00Z").getUTCDay() + 6) % 7 : 0;
  const days = last && first ? Array.from({ length: Number(last.slice(-2)) }, (_, index) => addDays(first, index)) : [];
  function open() {
    const now = new Date();
    const valid = /^\d{4}-(?:0[1-9]|1[0-2])-\d{2}$/.test(value) && Number(value.slice(0, 4)) > 1900;
    const currentMonth = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-01`;
    setMonth(valid ? value.slice(0, 7) + "-01" : firstDay ? firstDay.slice(0, 7) + "-01" : currentMonth);
  }
  return <View style={{ gap: 8 }}>
    <Field label={label} value={value} onChange={onChange} maxLength={10} editable={!disabled} />
    <PrimaryButton label={buttonLabel} secondary disabled={disabled} onPress={open} />
    {month ? <Modal visible transparent animationType="fade" onRequestClose={() => setMonth(null)}>
      <View style={[ui.overlay, { padding: 12 }]}><View style={[ui.dialog, { padding: 16 }]}>
        <Heading title={`Tháng ${Number(month.slice(5, 7))}/${month.slice(0, 4)}`} />
        <View style={ui.sectionRow}>
          <PrimaryButton label="← Tháng trước" secondary onPress={() => setMonth(moveMonth(month, -1))} />
          <PrimaryButton label="Tháng sau →" secondary onPress={() => setMonth(moveMonth(month, 1))} />
        </View>
        <View style={{ flexDirection: "row", flexWrap: "wrap" }}>
          {weekdays.map(day => <Text key={day} style={[ui.caption, { width: "14.285%", textAlign: "center" }]}>{day}</Text>)}
          {Array.from({ length: blanks }, (_, index) => <View key={index} style={{ width: "14.285%" }} />)}
          {days.map(day => {
            const unavailable = !!((firstDay && day < firstDay) || (lastDay && day > lastDay));
            return <Pressable key={day} accessibilityRole="button" accessibilityLabel={formatStudyDate(day)}
              disabled={unavailable} accessibilityState={{ selected: day === value, disabled: unavailable }}
              onPress={() => { onChange(day); setMonth(null); }}
              style={{ width: "14.285%", minHeight: 44, alignItems: "center", justifyContent: "center", borderRadius: 10,
                opacity: unavailable ? 0.4 : 1, backgroundColor: day === value ? colors.primarySoft : colors.surface }}>
              <Text style={day === value ? ui.eyebrow : ui.muted}>{Number(day.slice(-2))}</Text>
            </Pressable>;
          })}
        </View>
        <PrimaryButton label="Đóng lịch" secondary onPress={() => setMonth(null)} />
      </View></View>
    </Modal> : null}
  </View>;
}
