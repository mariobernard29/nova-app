import { router } from 'expo-router';

import { ProfileForm } from '@/features/profile/ProfileForm';
import { useProfile } from '@/stores/profileStore';
import { useSync } from '@/stores/syncStore';
import { ScreenHeader } from '@/ui/blocks';
import { haptic, Screen, Text } from '@/ui/primitives';

export default function ProfileScreen() {
  const { profile, save } = useProfile();
  const syncNow = useSync((s) => s.syncNow);
  return (
    <Screen>
      <ScreenHeader title="Perfil" />
      <Text variant="label" tone="secondary">
        Al guardar recalculamos tus scores con tu edad y tu meta de sueño en la siguiente sincronización.
      </Text>
      <ProfileForm
        initial={profile}
        submitLabel="Guardar"
        onSubmit={async (p) => {
          await save(p);
          haptic.success();
          void syncNow('profile');
          router.back();
        }}
      />
    </Screen>
  );
}
