import { getSessionUser, respond } from "@/lib/game/http";
import { getStreamView } from "@/lib/game/streams";

export const dynamic = "force-dynamic";

/** Thông tin một phòng. Không cần đăng nhập để xem. */
export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  return respond(async () => {
    const sessionUser = await getSessionUser(request);
    const { id } = await params;
    return { stream: await getStreamView(id, sessionUser?.id ?? null) };
  });
}