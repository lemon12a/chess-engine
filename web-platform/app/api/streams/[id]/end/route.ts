import { requireUser, respond } from "@/lib/server/http";
import { endStream } from "@/lib/server/streams/streams";

export const dynamic = "force-dynamic";

/** Host đóng phòng. */
export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  return respond(async () => {
    const sessionUser = await requireUser(request);
    const { id } = await params;
    await endStream(sessionUser.id, id);
    return { ok: true };
  });
}
