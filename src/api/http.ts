// Запрос к серверным функциям /api/*: POST с токеном Firebase, ответ — JSON
import { auth } from "../firebase/config";

export class ApiError extends Error {
  // body — тело отказа, если сервер его прислал: экзамены объясняют отказ кодом и сроком ({ error, retryAt })
  constructor(
    public status: number,
    public body?: Record<string, unknown>,
  ) {
    super(`api ${status}`);
  }
}

export async function post<T>(path: string, body: unknown): Promise<T> {
  const token = await auth.currentUser?.getIdToken();
  if (!token) throw new ApiError(401);
  const res = await fetch(path, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
    body: JSON.stringify(body),
  });
  if (!res.ok) {
    const reply = await res.json().catch(() => undefined);
    throw new ApiError(res.status, reply && typeof reply === "object" && !Array.isArray(reply) ? reply : undefined);
  }
  return res.json() as Promise<T>;
}
