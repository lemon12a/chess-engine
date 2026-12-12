import { Container } from "@mantine/core";
import { ProfileForm } from "@/components/profile/ProfileForm";

export default function ProfilePage() {
  return (
    <Container size="xs" py={40}>
      <ProfileForm />
    </Container>
  );
}
