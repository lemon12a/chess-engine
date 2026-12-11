import { GameError } from "@/lib/server/errors";
import { readJson, requireUser, respond, str } from "@/lib/server/http";
import { answerPlayRequest } from "@/lib/server/streams/streamPlay";

export const dynamic = "force-dynamic";

/** Host mời hoặc từ chối một yêu cầu. Body: { action: "accept" | "decline", timeControlId? }. */
export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string; requestId: string }> },
) {
  return respond(async () => {
    const sessionUser = await requireUser(request);
    const { id, requestId } = await params;
    const body = await readJson(request);
    const action = str(body.action);
    if (action !== "accept" && action !== "decline") {
      throw new GameError("bad_request", "Hành động không hợp lệ.");
    }
    return answerPlayRequest(sessionUser.id, id, requestId, {
      action,
      timeControlId: str(body.timeControlId),
    });
  });
}
