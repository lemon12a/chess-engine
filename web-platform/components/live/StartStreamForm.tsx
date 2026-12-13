"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import {
  Alert,
  Button,
  Group,
  Paper,
  SegmentedControl,
  Stack,
  Switch,
  Text,
  TextInput,
} from "@mantine/core";
import { ApiError, gameApi, liveApi } from "@/lib/client/api";
import {
  DEFAULT_SPECTATOR_DELAY_MS,
  STREAM_DELAYS_MS,
  STREAM_TITLE_MAX,
} from "@/lib/chess/constants";

export function StartStreamForm() {
  const router = useRouter();
  // null = đang kiểm tra. Chỉ tài khoản đã đăng ký mới làm host.
  const [canHost, setCanHost] = useState<boolean | null>(null);
  const [title, setTitle] = useState("");
  const [delay, setDelay] = useState(String(DEFAULT_SPECTATOR_DELAY_MS));
  const [rated, setRated] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    gameApi
      .me()
      .then((me) => {
        if (!cancelled) setCanHost(Boolean(me.user && !me.user.isGuest));
      })
      .catch(() => {
        if (!cancelled) setCanHost(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  async function start() {
    setBusy(true);
    setError(null);
    try {
      const id = await liveApi.create({ title, delayMs: Number(delay), rated });
      router.push(`/live/${id}`);
    } catch (caught) {
      // Đã có phòng đang phát thì đưa người dùng về phòng đó.
      const existing =
        caught instanceof ApiError ? caught.data?.streamId : undefined;
      if (typeof existing === "string") {
        router.push(`/live/${existing}`);
        return;
      }
      setError(caught instanceof Error ? caught.message : "An error occurred.");
    } finally {
      setBusy(false);
    }
  }

  if (canHost === null) return null;

  if (!canHost) {
    return (
      <Paper withBorder p="md" radius="md" bg="dark.6">
        <Stack gap="xs">
          <Text size="sm">
            Only registered accounts can livestream. Guests can still watch and
            chat.
          </Text>
          <Group gap="xs">
            <Button component={Link} href="/sign-up" size="xs">
              Sign up
            </Button>
            <Button
              component={Link}
              href="/sign-in"
              size="xs"
              variant="default"
            >
              Sign in
            </Button>
          </Group>
        </Stack>
      </Paper>
    );
  }

  return (
    <Paper withBorder p="md" radius="md" bg="dark.6">
      <Stack gap="sm">
        <Text fw={600}>Start livestream</Text>
        <TextInput
          label="Room name"
          placeholder="Example: Practice match with viewers"
          value={title}
          maxLength={STREAM_TITLE_MAX}
          onChange={(event) => setTitle(event.currentTarget.value)}
        />
        <Stack gap={4}>
          <Text size="sm" fw={500}>
            Viewer delay
          </Text>
          <SegmentedControl
            value={delay}
            onChange={setDelay}
            data={STREAM_DELAYS_MS.map((ms) => ({
              value: String(ms),
              label: `${ms / 1000} seconds`,
            }))}
          />
        </Stack>
        <Switch
          checked={rated}
          onChange={(event) => setRated(event.currentTarget.checked)}
          label="Count toward Elo"
          description="Casual by default"
        />
        {error ? (
          <Alert color="red" variant="light">
            {error}
          </Alert>
        ) : null}
        <Button
          loading={busy}
          disabled={title.trim().length === 0}
          onClick={() => void start()}
        >
          Start livestream
        </Button>
      </Stack>
    </Paper>
  );
}
