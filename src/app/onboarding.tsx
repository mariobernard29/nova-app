import { router } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';

import { ProfileForm } from '@/features/profile/ProfileForm';
import { useProfile } from '@/stores/profileStore';
import { space } from '@/theme/tokens';
import { Disclaimer } from '@/ui/blocks';
import { Button, Card, Screen, Text } from '@/ui/primitives';
import { Wordmark } from '@/ui/Wordmark';

/** First run: welcome + consent → profile → (pairing from Today). */
export default function Onboarding() {
  const save = useProfile((s) => s.save);
  const [step, setStep] = useState<'welcome' | 'profile'>('welcome');

  return (
    <Screen>
      <View style={{ alignItems: 'center', paddingVertical: space[6] }}>
        <Wordmark variant="lockup" height={26} />
      </View>
      {step === 'welcome' ? (
        <>
          <Text variant="h1">Conoce a tu cuerpo, todos los días.</Text>
          <Text variant="body" tone="secondary">
            NŌVA lee tu pulsera y convierte tu sueño, tu frecuencia cardiaca y tu actividad en tres señales: Readiness, Recovery y
            Strain.
          </Text>
          <Card>
            <Text variant="title">Tus datos son tuyos</Text>
            <Text variant="label" tone="secondary">
              Todo se guarda cifrado en este teléfono. No hay cuenta obligatoria ni publicidad. Podrás exportar o borrar tus datos
              cuando quieras.
            </Text>
          </Card>
          <Card>
            <Text variant="title">Estimaciones de bienestar</Text>
            <Text variant="label" tone="secondary">
              NŌVA no es un dispositivo médico. Sus scores son estimaciones propias y no sustituyen el consejo de un profesional
              de la salud.
            </Text>
          </Card>
          <Button title="Acepto y continúo" onPress={() => setStep('profile')} />
        </>
      ) : (
        <>
          <Text variant="h2">Sobre ti</Text>
          <Text variant="label" tone="secondary">
            Con esto calculamos tus zonas de frecuencia cardiaca y cuánto sueño necesitas. Puedes cambiarlo después en Ajustes.
          </Text>
          <ProfileForm
            submitLabel="Empezar"
            onSubmit={async (p) => {
              await save(p);
              router.replace('/');
            }}
          />
        </>
      )}
      <Disclaimer />
    </Screen>
  );
}
