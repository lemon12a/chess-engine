import Link from "next/link";
import { Badge, Button, Group, Paper, Stack, Text } from "@mantine/core";
import { LEVELS } from "@/lib/levels";

export function AiPromo() {
  return (
    <Paper withBorder p="md" radius="md" bg="dark.6">
      <Stack gap="xs">
        <Group justify="space-between" wrap="nowrap">
          <Text fw={700}>ChessNet AI</Text>
          <Badge variant="light">AlphaZero-style</Badge>
        </Group>
        <Text size="sm" c="dimmed">
          A neural network + Monte Carlo tree search engine trained with
          self-play. Pick a level and try to beat it.
        </Text>
        <Group gap={6}>
          {LEVELS.map((level) => (
            <Button
              key={level.id}
              component={Link}
              href={`/play?color=w&level=${level.id}`}
              size="compact-sm"
              variant="default"
            >
              {level.label}
            </Button>
          ))}
        </Group>
      </Stack>
    </Paper>
  );
}
