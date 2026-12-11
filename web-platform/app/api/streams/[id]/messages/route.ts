import { readJson, requireUser, respond } from "@/lib/server/http";
import { listMessages, sendMessage } from "@/lib/server/streams/streamChat";
import { parseChatBody } from "@/lib/server/streams/streamInput";

export const dynamic = "force-dynamic";

/** Tin nhắn mới hơn ?after=<id>. Công khai. */
export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  return respond(async () => {
    const { id } = await params;
    const after = Number(new URL(request.url).searchParams.get("after") ?? 0);
    const afterId = Number.isFinite(after) && after > 0 ? Math.floor(after) : 0;
    return { messages: await listMessages(id, afterId) };
  });
}

/** Gửi tin. Trả về { message }. */
export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  return respond(async () => {
    const sessionUser = await requireUser(request);
    const { id } = await params;
    const body = parseChatBody(await readJson(request));
    return { message: await sendMessage(sessionUser.id, id, body) };
  });
}
