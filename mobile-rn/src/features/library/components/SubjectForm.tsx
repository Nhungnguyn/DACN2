import { useState } from "react";
import { Modal, ScrollView, Text, View } from "react-native";
import { AppTextField } from "../../../components/AppTextField";
import { PrimaryButton } from "../../../components/PrimaryButton";
import type { Subject, SubjectInput } from "../../../services/library";
import { ui } from "./LibraryUI";

export function SubjectForm({ initial, onClose, onSave }: { initial?: Subject; onClose: () => void; onSave: (input: SubjectInput) => Promise<void> }) {
  const [name, setName] = useState(initial?.name ?? "");
  const [description, setDescription] = useState(initial?.description ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  async function save() {
    if (busy) return;
    if (!name.trim()) { setError("Vui lòng nhập tên môn học."); return; }
    setBusy(true); setError(null);
    try { await onSave({ name: name.trim(), description: description.trim(), color: initial?.color ?? "#256B59" }); onClose(); }
    catch (e) { setError(e instanceof Error ? e.message : "Không thể lưu môn học."); }
    finally { setBusy(false); }
  }
  return <Modal transparent animationType="fade" onRequestClose={() => { if (!busy) onClose(); }}><View style={ui.overlay}><View style={ui.dialog}><ScrollView keyboardShouldPersistTaps="handled">
    <Text style={[ui.cardTitle, { marginBottom: 20 }]}>{initial ? "Sửa môn học" : "Thêm môn học"}</Text>
    <AppTextField label="Tên môn học" value={name} onChangeText={setName} maxLength={120} editable={!busy} />
    <AppTextField label="Mô tả" value={description} onChangeText={setDescription} maxLength={4000} multiline editable={!busy} />
    {error ? <Text accessibilityRole="alert" style={[ui.error, { marginBottom: 12 }]}>{error}</Text> : null}
    <PrimaryButton label="Lưu môn học" onPress={() => void save()} loading={busy} />
    <View style={{ height: 12 }} /><PrimaryButton label="Hủy" onPress={onClose} disabled={busy} secondary />
  </ScrollView></View></View></Modal>;
}
