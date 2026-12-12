"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  Box,
  Burger,
  Button,
  Container,
  Divider,
  Drawer,
  Group,
  Menu,
  Stack,
  Text,
  Tooltip,
  UnstyledButton,
} from "@mantine/core";
import { useDisclosure } from "@mantine/hooks";
import { authClient } from "@/lib/auth-client";
import { UserAvatar } from "@/components/UserAvatar";

type NavItem = { label: string; href: string; soon?: boolean };

// Mục có `soon: true` chưa có trang thật. Làm xong trang nào thì xoá `soon` ở mục đó.
const NAV_ITEMS: NavItem[] = [
  { label: "Play", href: "/" },
  { label: "Watch live", href: "/watch" },
  { label: "History", href: "/history" },
  { label: "Profile", href: "/profile" },
  { label: "AI model", href: "/model", soon: true },
];

function renderNavItems(
  pathname: string,
  options: { onNavigate?: () => void; fullWidth?: boolean } = {},
) {
  const { onNavigate, fullWidth } = options;
  const justify = fullWidth ? "flex-start" : "center";

  return NAV_ITEMS.map((item) => {
    if (item.soon) {
      return (
        <Tooltip key={item.href} label="Coming soon" position="bottom">
          <Button
            component="span"
            size="sm"
            variant="subtle"
            color="gray"
            fullWidth={fullWidth}
            justify={justify}
            aria-disabled="true"
            style={{ opacity: 0.45, cursor: "not-allowed" }}
          >
            {item.label}
          </Button>
        </Tooltip>
      );
    }

    const active =
      item.href === "/" ? pathname === "/" : pathname.startsWith(item.href);

    return (
      <Button
        key={item.href}
        component={Link}
        href={item.href}
        onClick={onNavigate}
        size="sm"
        variant={active ? "light" : "subtle"}
        color={active ? "brand" : "gray"}
        fullWidth={fullWidth}
        justify={justify}
      >
        {item.label}
      </Button>
    );
  });
}

function Brand() {
  return (
    <UnstyledButton component={Link} href="/" aria-label="Home">
      <Group gap={8} wrap="nowrap">
        {/* Logo dùng quân Mã bộ cburnett. Đổi đường dẫn nếu bạn dùng bộ quân khác */}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/pieces/cburnett/wN.svg" alt="" width={32} height={32} />
        <Text fw={800} fz={20} lh={1}>
          Online Chess
        </Text>
      </Group>
    </UnstyledButton>
  );
}

function UserMenu({
  id,
  name,
  image,
  onSignOut,
}: {
  id: string;
  name: string;
  image?: string | null;
  onSignOut: () => void;
}) {
  return (
    <Menu position="bottom-end" width={200} shadow="md">
      <Menu.Target>
        <UnstyledButton aria-label="Account menu">
          <Group gap="xs" wrap="nowrap">
            <UserAvatar userId={id} image={image} size={34} />
            <Text size="sm" fw={500}>
              {name}
            </Text>
          </Group>
        </UnstyledButton>
      </Menu.Target>
      <Menu.Dropdown>
        <Menu.Label>Account</Menu.Label>
        <Menu.Item component={Link} href="/profile">
          Profile
        </Menu.Item>
        <Menu.Divider />
        <Menu.Item color="red" onClick={onSignOut}>
          Sign out
        </Menu.Item>
      </Menu.Dropdown>
    </Menu>
  );
}

export function Header() {
  const router = useRouter();
  const pathname = usePathname();
  const { data: session, isPending } = authClient.useSession();
  const [drawerOpened, { toggle, close }] = useDisclosure(false);
  // Khách (tài khoản ẩn danh) có phiên nhưng chưa phải thành viên.
  const member = session && !session.user.isAnonymous ? session.user : null;

  async function handleSignOut() {
    await authClient.signOut();
    close();
    router.refresh();
  }

  return (
    <>
      <Box
        component="header"
        bg="dark.8"
        style={{
          position: "sticky",
          top: 0,
          zIndex: 100,
          borderBottom: "1px solid var(--mantine-color-dark-4)",
        }}
      >
        <Container size="lg" h={60}>
          <Group h="100%" justify="space-between" wrap="nowrap">
            <Group gap="md" wrap="nowrap">
              <Burger
                opened={drawerOpened}
                onClick={toggle}
                hiddenFrom="sm"
                size="sm"
                aria-label="Open menu"
              />
              <Brand />
              <Group gap={4} wrap="nowrap" visibleFrom="sm" ml="md">
                {renderNavItems(pathname)}
              </Group>
            </Group>

            <Group gap="xs" wrap="nowrap" visibleFrom="sm">
              {isPending ? null : member ? (
                <UserMenu
                  id={member.id}
                  name={member.name}
                  image={member.image}
                  onSignOut={handleSignOut}
                />
              ) : (
                <>
                  {session ? (
                    <Text size="sm" c="dimmed">
                      {session.user.name}
                    </Text>
                  ) : null}
                  <Button
                    component={Link}
                    href="/sign-in"
                    size="sm"
                    variant="default"
                  >
                    Sign in
                  </Button>
                  <Button component={Link} href="/sign-up" size="sm">
                    Sign up
                  </Button>
                </>
              )}
            </Group>
          </Group>
        </Container>
      </Box>

      {/* Menu cho màn hình nhỏ */}
      <Drawer
        opened={drawerOpened}
        onClose={close}
        size="xs"
        padding="md"
        title="Menu"
      >
        <Stack gap={4}>
          {renderNavItems(pathname, { onNavigate: close, fullWidth: true })}
          <Divider my="sm" />
          {isPending ? null : member ? (
            <>
              <Text size="sm" c="dimmed">
                Signed in as: {member.name}
              </Text>
              <Button variant="default" onClick={handleSignOut} fullWidth>
                Sign out
              </Button>
            </>
          ) : (
            <>
              {session ? (
                <Text size="sm" c="dimmed">
                  Playing as {session.user.name}
                </Text>
              ) : null}
              <Button
                component={Link}
                href="/sign-in"
                variant="default"
                onClick={close}
                fullWidth
              >
                Sign in
              </Button>
              <Button
                component={Link}
                href="/sign-up"
                onClick={close}
                fullWidth
              >
                Sign up
              </Button>
            </>
          )}
        </Stack>
      </Drawer>
    </>
  );
}
