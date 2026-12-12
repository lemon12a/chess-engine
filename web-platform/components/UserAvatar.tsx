import { Box } from "@mantine/core";
import { resolveAvatar } from "@/lib/avatar";

interface UserAvatarProps {
  userId: string;
  image?: string | null;
  size?: number;
  /** Shows a small white/black dot so the player's color stays visible. */
  side?: "w" | "b";
}

export function UserAvatar({
  userId,
  image,
  size = 36,
  side,
}: UserAvatarProps) {
  const { src, background } = resolveAvatar({ id: userId, image });
  return (
    <Box
      style={{ position: "relative", width: size, height: size, flexShrink: 0 }}
    >
      <Box
        style={{
          width: size,
          height: size,
          background,
          borderRadius: 8,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
        }}
      >
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={src}
          alt=""
          width={Math.round(size * 0.78)}
          height={Math.round(size * 0.78)}
        />
      </Box>
      {side ? (
        <span
          title={side === "w" ? "White" : "Black"}
          style={{
            position: "absolute",
            right: -3,
            bottom: -3,
            width: 12,
            height: 12,
            borderRadius: "50%",
            background: side === "w" ? "#fff" : "#111",
            border: "2px solid var(--mantine-color-dark-6)",
          }}
        />
      ) : null}
    </Box>
  );
}
