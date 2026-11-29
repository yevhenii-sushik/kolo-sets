// POST /api/push-subscribe — подписка этого устройства на push-напоминания (шаг 10 в docs/specs/06-audit-fixes.md).
// Тело: { subscription: PushSubscription.toJSON(), timezone, lang }. Устройство присылает её при каждом запуске, пока
// напоминание включено и уведомления разрешены: так сервер знает свежие пояс и язык устройства
import { handler } from "../../server/http";
import { parseDevice } from "../../server/core/push";
import { savePushDevice } from "../../server/push";

export default handler(async (uid, body) => {
  const device = parseDevice(body);
  if (!device) return { status: 400, body: { error: "invalid" } };
  await savePushDevice(uid, device);
  return { status: 200, body: { ok: true } };
});
