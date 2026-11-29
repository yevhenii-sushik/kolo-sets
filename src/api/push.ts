// Подписка устройства на push-напоминания — у сервера (server/push.ts): сам адрес push в базу клиент не пишет
import { post } from "./http";

export const savePushDevice = (subscription: PushSubscriptionJSON, timezone: string, lang: string) =>
  post<{ ok: true }>("/api/push-subscribe", { subscription, timezone, lang });

export const removePushDevice = (endpoint: string) => post<{ ok: true }>("/api/push-unsubscribe", { endpoint });
