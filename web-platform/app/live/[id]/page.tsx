import { Container } from "@mantine/core";
import { StreamRoom } from "@/components/live/StreamRoom";

export default async function LiveRoomPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return (
    <Container size="xl" py="lg">
      {/* key: đổi phòng trên URL thì dựng lại toàn bộ trạng thái */}
      <StreamRoom key={id} streamId={id} />
    </Container>
  );
}
