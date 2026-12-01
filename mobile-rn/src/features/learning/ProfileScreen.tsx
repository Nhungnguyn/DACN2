import { useState } from "react";
import { Text } from "react-native";
import { useAuth } from "../../auth/AuthContext";
import { AppTextField } from "../../components/AppTextField";
import { PrimaryButton } from "../../components/PrimaryButton";
import { BackLink } from "../flashcards/components";
import { Heading,StudyScreen,ui } from "../library/components/LibraryUI";

export default function ProfileScreen(){
  const {user,updateProfile}=useAuth();
  const [name,setName]=useState(user?.display_name??"");
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState<string|null>(null);
  const [saved,setSaved]=useState(false);
  async function save(){
    if(busy)return;
    if(!name.trim()){setError("Nhập tên hiển thị.");return;}
    setBusy(true);setError(null);setSaved(false);
    try{await updateProfile(name.trim());setSaved(true);}
    catch(reason){setError(reason instanceof Error?reason.message:"Chưa lưu được hồ sơ.");}
    finally{setBusy(false);}
  }
  return <StudyScreen><BackLink/><Heading title="Tài khoản của bạn" subtitle={user?.email}/><AppTextField label="Tên hiển thị" value={name} onChangeText={value=>{setName(value);setSaved(false);}} editable={!busy} maxLength={100}/><Text style={ui.muted}>Bạn có thể cập nhật tên hiển thị. Email và quyền tài khoản được giữ nguyên.</Text>{error?<Text accessibilityRole="alert" style={ui.error}>{error}</Text>:null}{saved?<Text accessibilityLiveRegion="polite" style={ui.eyebrow}>Đã lưu hồ sơ.</Text>:null}<PrimaryButton label="Lưu hồ sơ" loading={busy} onPress={()=>void save()}/></StudyScreen>;
}
