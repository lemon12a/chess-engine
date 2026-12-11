import { requireUser, respond } from "@/lib/server/http";
import {
  cancelPlayRequest,
  requestPlay,
} from "@/lib/server/streams/streamPlay";

export const dynamic = "force-dynamic";

/** Người xem xin chơi với host. */
export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  return respond(async () => {
    const sessionUser = await requireUser(request);
    const { id } = await params;
    await requestPlay(sessionUser.id, id);
    return { ok: true };
  });
}

/** Người xem hủy yêu cầu của mình. */
export async function DELETE(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  return respond(async () => {
    const sessionUser = await requireUser(request);
    const { id } = await params;
    await cancelPlayRequest(sessionUser.id, id);
    return { ok: true };
  });
}
