"use client";
import Link from "next/link";
import { Anchor, Box, Container, Group, Text } from "@mantine/core";

export function Footer() {
  return (
    <Box
      component="footer"
      mt={48}
      py="lg"
      style={{ borderTop: "1px solid var(--mantine-color-dark-4)" }}
    >
      <Container size="xl">
        <Group justify="space-between" wrap="wrap" gap="sm">
          <Text size="xs" c="dimmed">
            Online Chess · a graduation project with a self-trained chess AI
          </Text>
          <Group gap="md">
            <Anchor component={Link} href="/watch" size="xs" c="dimmed">
              Watch live
            </Anchor>
            <Anchor component={Link} href="/history" size="xs" c="dimmed">
              History
            </Anchor>
            <Text size="xs" c="dimmed">
              Pieces: Colin M.L. Burnett (GPLv2+), via Lichess
            </Text>
          </Group>
        </Group>
      </Container>
    </Box>
  );
}
