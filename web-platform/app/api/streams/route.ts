import { readJson, requireUser, respond } from "@/lib/game/http";
import { parseStreamInput } from "@/lib/game/streamInput";
import { createStream, listLiveStreams } from "@/lib/game/streams";

export const dynamic = "force-dynamic";

/** Các phòng livestream đang phát (công khai, không cần đăng nhập). */
export async function GET() {
  return respond(async () => ({ streams: await listLiveStreams() }));
}

/** Tạo phòng. Trả về { id }. */
export async function POST(request: Request) {
  return respond(async () => {
    const sessionUser = await requireUser(request);
    const input = parseStreamInput(await readJson(request));
    return { id: await createStream(sessionUser.id, input) };
  });
}