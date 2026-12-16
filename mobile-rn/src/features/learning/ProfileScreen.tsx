import { useState } from "react";
import { Text, View } from "react-native";
import { router } from "expo-router";
import { useAuth } from "../../auth/AuthContext";
import { AppTextField } from "../../components/AppTextField";
import { PrimaryButton } from "../../components/PrimaryButton";
import { AppIcon } from "../../components/AppIcon";
import { BackLink } from "../flashcards/components";
import { Heading,StudyScreen,ui } from "../library/components/LibraryUI";

export default function ProfileScreen({ inTab = false }: { inTab?: boolean }){
  const {user,updateProfile,signOut}=useAuth();
  const [name,setName]=useState(user?.display_name??"");
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState<string|null>(null);
  const [saved,setSaved]=useState(false);
  const [leaving,setLeaving]=useState(false);
  const [logoutError,setLogoutError]=useState<string|null>(null);
  async function save(){
    if(busy)return;
    if(!name.trim()){setError("Nhập tên hiển thị.");return;}
    setBusy(true);setError(null);setSaved(false);
    try{await updateProfile(name.trim());setSaved(true);}
    catch(reason){setError(reason instanceof Error?reason.message:"Chưa lưu được hồ sơ.");}
    finally{setBusy(false);}
  }
  async function logout(){
    setLeaving(true);
    setLogoutError(null);
    try { await signOut(); }
    catch (reason) { setLogoutError(reason instanceof Error ? reason.message : "Chưa thể đăng xuất."); }
    finally { setLeaving(false); }
  }
  return <StudyScreen reading>
    {!inTab ? <BackLink/> : null}
    <Heading title="Cá nhân" />
    <View style={ui.card}>
      <View style={ui.row}><View style={ui.iconTile}><AppIcon name="profile" /></View><View style={{ flex: 1 }}>
        <Text style={ui.sectionTitle}>{user?.display_name}</Text><Text style={ui.muted}>{user?.email}</Text>
      </View></View>
      <AppTextField label="Tên hiển thị" value={name} onChangeText={value=>{setName(value);setSaved(false);}} editable={!busy&&!leaving} maxLength={100}/>
      {error?<Text accessibilityRole="alert" style={ui.error}>{error}</Text>:null}
      {saved?<Text accessibilityLiveRegion="polite" style={ui.eyebrow}>Đã lưu hồ sơ.</Text>:null}
      <PrimaryButton label="Lưu hồ sơ" loading={busy} disabled={leaving} onPress={()=>void save()}/>
    </View>
    <View style={ui.card}>
      <Text style={ui.sectionTitle}>Tiến độ và kết quả</Text>
      <PrimaryButton label="Tiến độ học tập" secondary onPress={()=>router.push("/learning/statistics")}/>
    </View>
    {logoutError?<Text accessibilityRole="alert" style={ui.error}>{logoutError}</Text>:null}
    <PrimaryButton label="Đăng xuất" secondary loading={leaving} disabled={busy} onPress={()=>void logout()}/>
  </StudyScreen>;
}
