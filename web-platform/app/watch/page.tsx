import { Container, Stack, Text, Title } from "@mantine/core";
import { StartStreamForm } from "@/components/live/StartStreamForm";
import { StreamList } from "@/components/live/StreamList";
import { WatchList } from "@/components/watch/WatchList";

export default function WatchPage() {
  return (
    <Container size="sm" py={40}>
      <Stack gap="xl">
        <Stack gap="lg">
          <Stack gap={4}>
            <Title order={1}>Xem trực tiếp</Title>
            <Text c="dimmed" size="sm">
              Hình ảnh trễ vài giây so với người chơi để không ai nhờ khán giả
              mách nước.
            </Text>
          </Stack>
          <Title order={3}>Phòng livestream</Title>
          <StartStreamForm />
          <StreamList />
        </Stack>

        <Stack gap="lg">
          <Title order={3}>Ván đang diễn ra</Title>
          <Text c="dimmed" size="sm">
            Các ván công khai, xếp theo Elo trung bình.
          </Text>
          <WatchList />
        </Stack>
      </Stack>
    </Container>
  );
}
