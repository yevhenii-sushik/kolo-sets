// POST /api/push-unsubscribe — забыть подписку этого устройства: напоминание выключили или выходят из аккаунта.
// Тело: { endpoint }. Удаляет только запись своего аккаунта
import { handler } from "../../server/http";
import { deletePushDevice } from "../../server/push";

export default handler(async (uid, body) => {
  const endpoint = (body as { endpoint?: unknown } | null)?.endpoint;
  if (typeof endpoint !== "string" || !endpoint || endpoint.length > 1024) return { status: 400, body: { error: "invalid" } };
  await deletePushDevice(uid, endpoint);
  return { status: 200, body: { ok: true } };
});
