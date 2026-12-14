"use client";

import { useEffect, useState } from "react";
import { Paper, SimpleGrid, Stack, Text } from "@mantine/core";
import { gameApi, type SiteStats as Stats } from "@/lib/client/api";

function Stat({ value, label }: { value: number; label: string }) {
  return (
    <Stack gap={0} align="center">
      <Text fw={800} fz={26} lh={1.2}>
        {value}
      </Text>
      <Text size="xs" c="dimmed" ta="center">
        {label}
      </Text>
    </Stack>
  );
}

export function SiteStats() {
  const [stats, setStats] = useState<Stats | null>(null);

  useEffect(() => {
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    async function load() {
      try {
        const data = await gameApi.stats();
        if (!cancelled) setStats(data);
      } catch {
        // lần sau thử lại
      }
      if (!cancelled) timer = setTimeout(() => void load(), 10_000);
    }
    void load();
    return () => {
      cancelled = true;
      if (timer) clearTimeout(timer);
    };
  }, []);

  return (
    <Paper withBorder p="md" radius="md" bg="dark.6">
      <SimpleGrid cols={3}>
        <Stat value={stats?.playing ?? 0} label="playing now" />
        <Stat value={stats?.games ?? 0} label="games in progress" />
        <Stat value={stats?.streams ?? 0} label="livestream rooms" />
      </SimpleGrid>
    </Paper>
  );
}
