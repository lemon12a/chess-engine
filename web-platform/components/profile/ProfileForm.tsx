"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import {
  Alert,
  Anchor,
  Badge,
  Button,
  Group,
  Loader,
  Paper,
  SimpleGrid,
  Stack,
  Text,
  TextInput,
  Title,
  UnstyledButton,
} from "@mantine/core";
import { UserAvatar } from "@/components/UserAvatar";
import { authClient } from "@/lib/auth-client";
import {
  AVATAR_COLORS,
  AVATAR_PIECES,
  defaultAvatar,
  encodePreset,
  parseAvatar,
  type AvatarPiece,
  type PresetAvatar,
} from "@/lib/avatar";
import { gameApi, profileApi } from "@/lib/client/api";
import type { MeInfo } from "@/lib/types/types";
import { DISPLAY_NAME_MAX, validateDisplayName } from "@/lib/profile";

type SessionUser = {
  id: string;
  name: string;
  image?: string | null;
  isAnonymous?: boolean | null;
};

const PIECE_NAMES: Record<string, string> = {
  K: "king",
  Q: "queen",
  R: "rook",
  B: "bishop",
  N: "knight",
  P: "pawn",
};
const pieceLabel = (piece: AvatarPiece) =>
  `${piece[0] === "w" ? "White" : "Black"} ${PIECE_NAMES[piece[1]]}`;

export function ProfileForm() {
  const { data: session, isPending, refetch } = authClient.useSession();

  if (isPending) {
    return (
      <Group justify="center" py={80}>
        <Loader size="sm" />
      </Group>
    );
  }
  if (!session) {
    return (
      <Alert color="gray" variant="light" title="You're not signed in">
        <Text size="sm" mb="xs">
          Sign in to edit your profile. If you just want to play, start a game
          and a guest profile is created automatically.
        </Text>
        <Group gap="xs">
          <Button component={Link} href="/sign-in" size="xs">
            Sign in
          </Button>
          <Button component={Link} href="/sign-up" size="xs" variant="default">
            Sign up
          </Button>
        </Group>
      </Alert>
    );
  }
  return (
    <ProfileEditor
      key={session.user.id}
      user={session.user}
      onSaved={async () => {
        await refetch();
      }}
    />
  );
}

function ProfileEditor({
  user,
  onSaved,
}: {
  user: SessionUser;
  onSaved: () => Promise<void> | void;
}) {
  const savedAvatar = parseAvatar(user.image) ?? defaultAvatar(user.id);
  const [name, setName] = useState(user.name);
  const [avatar, setAvatar] = useState<PresetAvatar>(savedAvatar);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [me, setMe] = useState<MeInfo | null>(null);

  useEffect(() => {
    let cancelled = false;
    gameApi
      .me()
      .then((info) => {
        if (!cancelled) setMe(info);
      })
      .catch(() => {
        // stats are optional
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const check = validateDisplayName(name);
  const nameChanged = check.ok ? check.name !== user.name : name !== user.name;
  const nameError = nameChanged && !check.ok ? check.message : null;
  const avatarValue = encodePreset(avatar);
  const avatarChanged = avatarValue !== encodePreset(savedAvatar);
  const canSave = (nameChanged || avatarChanged) && !nameError && !saving;

  async function save(body: { name?: string; image?: string | null }) {
    setSaving(true);
    setSaved(false);
    setError(null);
    try {
      await profileApi.update(body);
      await onSaved();
      setSaved(true);
    } catch (caught) {
      setError(
        caught instanceof Error ? caught.message : "Something went wrong.",
      );
    } finally {
      setSaving(false);
    }
  }

  function handleSave() {
    const body: { name?: string; image?: string | null } = {};
    if (nameChanged && check.ok) body.name = check.name;
    if (avatarChanged) body.image = avatarValue;
    void save(body);
  }

  function handleReset() {
    setAvatar(defaultAvatar(user.id));
    void save({ image: null });
  }

  return (
    <Stack gap="lg">
      <Group gap="md" wrap="nowrap">
        <UserAvatar userId={user.id} image={avatarValue} size={72} />
        <Stack gap={4}>
          <Title order={2} lh={1.2}>
            {check.ok ? check.name : user.name}
          </Title>
          <Group gap={6}>
            <Badge
              variant="light"
              color={user.isAnonymous ? "yellow" : "brand"}
            >
              {user.isAnonymous ? "Guest" : "Member"}
            </Badge>
            {me?.rating != null ? (
              <Badge variant="light">{me.rating} Elo</Badge>
            ) : null}
            {me ? (
              <Text size="xs" c="dimmed">
                {me.gamesPlayed} rated games
              </Text>
            ) : null}
          </Group>
        </Stack>
      </Group>

      {user.isAnonymous ? (
        <Alert color="yellow" variant="light" title="You're playing as a guest">
          <Text size="sm">
            <Anchor component={Link} href="/sign-up" size="sm">
              Sign up
            </Anchor>{" "}
            to keep your rating, game history and avatar on any device.
          </Text>
        </Alert>
      ) : null}

      <Paper withBorder p="lg" radius="md" bg="dark.6">
        <TextInput
          label="Display name"
          description={`2–${DISPLAY_NAME_MAX} characters. Shown to opponents and spectators.`}
          value={name}
          error={nameError}
          maxLength={DISPLAY_NAME_MAX + 10}
          onChange={(event) => {
            setName(event.currentTarget.value);
            setSaved(false);
          }}
        />
      </Paper>

      <Paper withBorder p="lg" radius="md" bg="dark.6">
        <Stack gap="sm">
          <Text fw={600}>Avatar</Text>
          <Text size="sm" c="dimmed">
            Pick a piece and a background color.
          </Text>
          <SimpleGrid cols={{ base: 4, xs: 6 }} spacing="xs">
            {AVATAR_PIECES.map((piece) => {
              const selected = avatar.piece === piece;
              return (
                <UnstyledButton
                  key={piece}
                  aria-label={pieceLabel(piece)}
                  aria-pressed={selected}
                  onClick={() => {
                    setAvatar({ ...avatar, piece });
                    setSaved(false);
                  }}
                  style={{
                    lineHeight: 0,
                    padding: 3,
                    borderRadius: 10,
                    border: selected
                      ? "2px solid var(--mantine-color-brand-6)"
                      : "2px solid transparent",
                  }}
                >
                  <UserAvatar
                    userId={user.id}
                    image={encodePreset({ piece, color: avatar.color })}
                    size={48}
                  />
                </UnstyledButton>
              );
            })}
          </SimpleGrid>
          <Group gap="xs">
            {AVATAR_COLORS.map((hex, index) => (
              <UnstyledButton
                key={hex}
                aria-label={`Background color ${index + 1}`}
                aria-pressed={avatar.color === index}
                onClick={() => {
                  setAvatar({ ...avatar, color: index });
                  setSaved(false);
                }}
                style={{
                  width: 28,
                  height: 28,
                  borderRadius: "50%",
                  background: hex,
                  border:
                    avatar.color === index
                      ? "3px solid var(--mantine-color-brand-6)"
                      : "2px solid var(--mantine-color-dark-4)",
                }}
              />
            ))}
          </Group>
        </Stack>
      </Paper>

      {error ? (
        <Alert color="red" variant="light">
          {error}
        </Alert>
      ) : null}
      {saved ? (
        <Alert color="green" variant="light">
          Profile saved.
        </Alert>
      ) : null}

      <Group gap="xs">
        <Button loading={saving} disabled={!canSave} onClick={handleSave}>
          Save changes
        </Button>
        <Button
          variant="default"
          disabled={saving || !user.image}
          onClick={handleReset}
        >
          Reset avatar
        </Button>
      </Group>
    </Stack>
  );
}
