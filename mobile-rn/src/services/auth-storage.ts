import { Platform } from "react-native";
import * as SecureStore from "expo-secure-store";

const refreshTokenKey = "studyai.refresh-token";

export async function readRefreshToken(): Promise<string | null> {
  if (Platform.OS === "web") {
    return null;
  }
  return SecureStore.getItemAsync(refreshTokenKey);
}

export async function writeRefreshToken(token: string): Promise<void> {
  if (Platform.OS === "web") {
    return;
  }
  await SecureStore.setItemAsync(refreshTokenKey, token);
}

export async function clearRefreshToken(): Promise<void> {
  if (Platform.OS === "web") {
    return;
  }
  await SecureStore.deleteItemAsync(refreshTokenKey);
}
