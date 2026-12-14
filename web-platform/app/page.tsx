"use client";

import { Container, Grid, Stack, Text, Title } from "@mantine/core";
import { Lobby } from "@/components/lobby/Lobby";
import { FeaturedBoard } from "@/components/home/FeaturedBoard";
import { SiteStats } from "@/components/home/SiteStats";
import { AiPromo } from "@/components/home/AiPromo";
import { WatchList } from "@/components/watch/WatchList";

export default function HomePage() {
  return (
    <Container size="xl" py={32}>
      <Stack gap="xl">
        <Stack gap={4} align="center">
          <Title order={1} ta="center">
            Play chess
          </Title>
          <Text c="dimmed" size="sm" ta="center">
            Play people from around the world or challenge a self-trained AI.
          </Text>
        </Stack>

        <Grid>
          {/* Giữa: chơi (hiện đầu tiên trên điện thoại) */}
          <Grid.Col
            span={{ base: 12, md: 6, lg: 4 }}
            order={{ base: 1, lg: 2 }}
          >
            <Lobby />
          </Grid.Col>

          {/* Trái: bàn cờ trực tiếp */}
          <Grid.Col
            span={{ base: 12, md: 6, lg: 4 }}
            order={{ base: 2, lg: 1 }}
          >
            <FeaturedBoard />
          </Grid.Col>

          {/* Phải: thống kê, AI, ván đang diễn ra */}
          <Grid.Col
            span={{ base: 12, md: 12, lg: 4 }}
            order={{ base: 3, lg: 3 }}
          >
            <Stack gap="md">
              <SiteStats />
              <AiPromo />
              <Title order={4}>Games in progress</Title>
              <WatchList />
            </Stack>
          </Grid.Col>
        </Grid>
      </Stack>
    </Container>
  );
}
