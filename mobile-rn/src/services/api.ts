import { Platform } from "react-native";

export type UserProfile = {
  id: string;
  email: string;
  display_name: string;
  role: string;
  is_active: boolean;
};

export type AuthSession = {
  access_token: string;
  token_type: "bearer";
  expires_in: number;
  refresh_token: string | null;
  user: UserProfile;
};

export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

const apiBaseUrl = (Platform.OS === "web"
  ? process.env.EXPO_PUBLIC_WEB_API_URL ?? process.env.EXPO_PUBLIC_API_URL
  : process.env.EXPO_PUBLIC_API_URL)?.replace(/\/+$/, "");

export async function request<T>(
  path: string,
  options: {
    method: "GET" | "POST" | "PATCH" | "DELETE";
    body?: unknown;
    form?: FormData;
    timeoutMs?: number;
    accessToken?: string;
    responseType?: "json" | "arrayBuffer";
  },
): Promise<T> {
  if (!apiBaseUrl) {
    throw new Error(
      "Chưa cấu hình EXPO_PUBLIC_API_URL trong mobile-rn/.env.",
    );
  }

  let response: Response;
  let payload: unknown;
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), options.timeoutMs ?? 15000);
  try {
    const fetcher = options.responseType === "arrayBuffer" && Platform.OS !== "web"
      ? (await import("expo/fetch")).fetch : fetch;
    response = await fetcher(`${apiBaseUrl}${path}`, {
      method: options.method,
      signal: controller.signal,
      headers: {
        Accept: "application/json",
        ...(options.body === undefined || options.form
          ? {}
          : { "Content-Type": "application/json" }),
        ...(options.accessToken
          ? { Authorization: `Bearer ${options.accessToken}` }
          : {}),
      },
      ...(options.form ? { body: options.form } : options.body === undefined
        ? {}
        : { body: JSON.stringify(options.body) }),
      ...(Platform.OS === "web" ? { credentials: "include" as const } : {}),
    });
    if (response.ok && options.responseType === "arrayBuffer") {
      if (!response.headers.get("content-type")?.includes("application/pdf")) {
        throw new ApiError("Phản hồi không phải file PDF.", 502);
      }
      payload = await response.arrayBuffer();
    } else {
      payload = response.status === 204 ? null : await response.json().catch(error => {
        if (controller.signal.aborted) throw error;
        return null;
      });
    }
  } catch (error) {
    if (error instanceof ApiError) throw error;
    throw new Error(
      controller.signal.aborted ? "Yêu cầu quá thời gian chờ. Vui lòng kiểm tra mạng và thử lại."
        : "Không thể kết nối FastAPI. Hãy kiểm tra backend và EXPO_PUBLIC_API_URL.",
    );
  } finally {
    clearTimeout(timeout);
  }

  if (!response.ok) {
    const detail =
      typeof payload === "object" &&
      payload !== null &&
      "detail" in payload &&
      typeof payload.detail === "string"
        ? payload.detail
        : response.status === 422 ? "Dữ liệu không hợp lệ. Vui lòng kiểm tra các trường đã nhập." : "Yêu cầu không thành công. Vui lòng thử lại.";
    throw new ApiError(detail, response.status);
  }

  return payload as T;
}

export async function uploadLocalFile<T>(
  path: string,
  options: {
    uri: string;
    name: string;
    mimeType: string;
    accessToken: string;
    timeoutMs?: number;
  },
): Promise<T> {
  if (!apiBaseUrl) {
    throw new Error(
      "Chưa cấu hình EXPO_PUBLIC_API_URL trong mobile-rn/.env.",
    );
  }

  const { Directory, File, Paths, UploadType } = await import("expo-file-system");
  const safeName =
    options.name
      .replace(/[\u0000-\u001f\\/:*?"<>|]/g, "_")
      .slice(0, 255) || "document.pdf";
  const uploadDirectory = new Directory(
    Paths.cache,
    `studyai-upload-${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`,
  );
  uploadDirectory.create({ intermediates: true });
  const uploadFile = new File(uploadDirectory, safeName);

  try {
    await new File(options.uri).copy(uploadFile);

    const controller = new AbortController();
    const timeout = setTimeout(
      () => controller.abort(),
      options.timeoutMs ?? 90000,
    );
    let response: Awaited<ReturnType<typeof uploadFile.upload>>;
    try {
      response = await uploadFile.upload(`${apiBaseUrl}${path}`, {
        httpMethod: "POST",
        uploadType: UploadType.MULTIPART,
        fieldName: "file",
        mimeType: options.mimeType,
        headers: {
          Accept: "application/json",
          Authorization: `Bearer ${options.accessToken}`,
        },
        signal: controller.signal,
      });
    } catch {
      throw new Error(
        controller.signal.aborted
          ? "Yêu cầu quá thời gian chờ. Vui lòng kiểm tra mạng và thử lại."
          : "Không thể kết nối FastAPI. Hãy kiểm tra backend và EXPO_PUBLIC_API_URL.",
      );
    } finally {
      clearTimeout(timeout);
    }

    let payload: unknown = null;
    try {
      payload = JSON.parse(response.body);
    } catch {
      payload = null;
    }

    if (response.status < 200 || response.status >= 300) {
      const detail =
        typeof payload === "object" &&
        payload !== null &&
        "detail" in payload &&
        typeof payload.detail === "string"
          ? payload.detail
          : "Yêu cầu không thành công. Vui lòng thử lại.";
      throw new ApiError(detail, response.status);
    }
    if (payload === null) {
      throw new Error("FastAPI trả dữ liệu không hợp lệ khi tải PDF.");
    }
    return payload as T;
  } finally {
    if (uploadFile.exists) uploadFile.delete();
    if (uploadDirectory.exists) uploadDirectory.delete();
  }
}

export const authApi = {
  register(input: {
    display_name: string;
    email: string;
    password: string;
  }) {
    return request<AuthSession>("/auth/register", {
      method: "POST",
      body: input,
    });
  },
  login(input: { email: string; password: string }) {
    return request<AuthSession>("/auth/login", {
      method: "POST",
      body: input,
    });
  },
  refresh(refreshToken?: string) {
    return request<AuthSession>("/auth/refresh", {
      method: "POST",
      body: refreshToken ? { refresh_token: refreshToken } : {},
    });
  },
  logout(refreshToken?: string) {
    return request<void>("/auth/logout", {
      method: "POST",
      body: refreshToken ? { refresh_token: refreshToken } : {},
    });
  },
  profile(accessToken: string) {
    return request<UserProfile>("/auth/me", {
      method: "GET",
      accessToken,
    });
  },
  updateProfile(accessToken:string,display_name:string){
    return request<UserProfile>("/auth/me",{method:"PATCH",accessToken,body:{display_name}});
  },
};

