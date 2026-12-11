import { Container, Stack, Text, Title } from "@mantine/core";
import { HistoryList } from "@/components/history/HistoryList";

export default function HistoryPage() {
  return (
    <Container size="sm" py={40}>
      <Stack gap="lg">
        <Stack gap={4}>
          <Title order={1}>Game history</Title>
          <Text c="dimmed" size="sm">
            Every game you have played, against AI or other players. Click a game to replay
            each move.
          </Text>
        </Stack>
        <HistoryList />
      </Stack>
    </Container>
  );
}
