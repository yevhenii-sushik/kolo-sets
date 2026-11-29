// POST /api/account-cleanup — перед удалением аккаунта: удалить журнал тренировок (его пишет только сервер),
// ссылки на наборы (docs/specs/07-shared-sets.md), чтобы они перестали работать, счётчики лимитов и подписки
// устройств на push-напоминания (шаг 10 в docs/specs/06-audit-fixes.md) — их клиент удалить не может
import { handler } from "../../server/http";
import { deleteSessions } from "../../server/progress";
import { deletePushDevices } from "../../server/push";
import { deleteShareLinks } from "../../server/shareLinks";
import { rateLimitDoc } from "../../server/support";

export default handler(async (uid) => {
  await deleteShareLinks(uid);
  await rateLimitDoc(uid).delete();
  await deletePushDevices(uid);
  return deleteSessions(uid);
});
