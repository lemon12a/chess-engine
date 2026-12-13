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
            <Title order={1}>Watch live</Title>
            <Text c="dimmed" size="sm">
              The board is delayed by a few seconds so viewers cannot coach the
              players.
            </Text>
          </Stack>
          <Title order={3}>Livestream rooms</Title>
          <StartStreamForm />
          <StreamList />
        </Stack>

        <Stack gap="lg">
          <Title order={3}>Games in progress</Title>
          <Text c="dimmed" size="sm">
            Public games, sorted by average Elo.
          </Text>
          <WatchList />
        </Stack>
      </Stack>
    </Container>
  );
}
