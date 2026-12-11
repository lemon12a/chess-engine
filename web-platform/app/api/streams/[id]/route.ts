import { getSessionUser, respond } from "@/lib/server/http";
import { getStreamView } from "@/lib/server/streams/streams";

export const dynamic = "force-dynamic";

const VIEWER_KEY_RE = /^[A-Za-z0-9_-]{8,64}$/;

/** Thông tin một phòng. Không cần đăng nhập để xem. */
export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  return respond(async () => {
    const sessionUser = await getSessionUser(request);
    const { id } = await params;
    // Mã ngẫu nhiên mỗi tab để đếm người xem (người xem không cần đăng nhập).
    const key = new URL(request.url).searchParams.get("vk");
    const viewerKey = key && VIEWER_KEY_RE.test(key) ? key : null;
    return {
      stream: await getStreamView(id, sessionUser?.id ?? null, viewerKey),
    };
  });
}
