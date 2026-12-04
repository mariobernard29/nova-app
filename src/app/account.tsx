import { router } from 'expo-router';
import { useState } from 'react';
import { Alert, Linking, Platform, StyleSheet, TextInput, View } from 'react-native';

import { ago } from '@/features/device/status';
import { PRIVACY_URL } from '@/lib/links';
import { useAuth } from '@/stores/authStore';
import { color, radius, space, themed } from '@/theme/tokens';
import { Disclaimer, ScreenHeader, SegmentedTabs } from '@/ui/blocks';
import { glass } from '@/ui/glass';
import { Button, Card, haptic, Row, Screen, Text } from '@/ui/primitives';

function confirm(title: string, message: string, action: string, onYes: () => void) {
  if (Platform.OS === 'web') {
    if (window.confirm(`${title}\n\n${message}`)) onYes();
    return;
  }
  Alert.alert(title, message, [
    { text: 'Cancelar', style: 'cancel' },
    { text: action, style: 'destructive', onPress: onYes },
  ]);
}

function Field(props: { label: string; value: string; onChange: (v: string) => void; secure?: boolean; email?: boolean }) {
  return (
    <View style={{ gap: space[1] }}>
      <Text variant="label" tone="secondary">
        {props.label}
      </Text>
      <TextInput
        value={props.value}
        onChangeText={props.onChange}
        secureTextEntry={props.secure}
        autoCapitalize="none"
        autoCorrect={false}
        keyboardType={props.email ? 'email-address' : 'default'}
        textContentType={props.email ? 'emailAddress' : props.secure ? 'password' : 'none'}
        autoComplete={props.email ? 'email' : props.secure ? 'password' : 'off'}
        accessibilityLabel={props.label}
        style={s.input}
        placeholderTextColor={color.text.tertiary}
      />
    </View>
  );
}

/** Ajustes → Cuenta, nube y privacidad (M6). */
export default function AccountScreen() {
  const a = useAuth();
  const [mode, setMode] = useState<'signin' | 'signup'>('signin');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [info, setInfo] = useState<string | null>(null);

  const submit = async () => {
    setBusy(true);
    setInfo(null);
    if (mode === 'signup') {
      const r = await a.signUp(email, password);
      if (r === 'confirm_email') setInfo('Te enviamos un correo para confirmar tu cuenta. Confírmalo y luego entra aquí.');
      if (r === 'signed_in') haptic.success();
    } else if (await a.signIn(email, password)) haptic.success();
    setBusy(false);
  };

  return (
    <Screen tone="calm">
      <ScreenHeader title="Cuenta y privacidad" />

      {!a.configured ? (
        <Card>
          <Text variant="label" tone="secondary">
            Esta versión se compiló sin la nube. Todo se guarda solo en este teléfono.
          </Text>
        </Card>
      ) : a.userId ? (
        <Card>
          <Text variant="overline" tone="secondary">
            Tu cuenta
          </Text>
          <Text variant="title">{a.email}</Text>
          <Row
            label="Copia en la nube"
            value={a.cloud === 'syncing' ? 'Sincronizando…' : a.lastCloudSync ? ago(a.lastCloudSync) : 'Pendiente'}
            tone="secondary"
          />
          <Text variant="caption" tone="tertiary">
            Solo subimos tus resúmenes diarios (scores, sueño por noche), tu diario y tu perfil, cifrados en tránsito y protegidos
            para que solo tú puedas leerlos. Las lecturas crudas de la pulsera nunca salen del teléfono.
          </Text>
          <Button
            title="Sincronizar con la nube"
            kind="secondary"
            loading={a.cloud === 'syncing'}
            onPress={() => void a.syncCloud()}
          />
          <Button title="Cerrar sesión" kind="ghost" onPress={() => void a.signOut()} />
        </Card>
      ) : (
        <Card>
          <Text variant="title">Respalda tus datos (opcional)</Text>
          <Text variant="label" tone="secondary">
            Con una cuenta, tu historial y tu diario se recuperan si cambias de teléfono. Sin cuenta, NŌVA funciona igual y todo
            queda en este teléfono.
          </Text>
          <SegmentedTabs
            options={[
              { key: 'signin', label: 'Entrar' },
              { key: 'signup', label: 'Crear cuenta' },
            ]}
            value={mode}
            onChange={setMode}
          />
          <Field label="Correo" value={email} onChange={setEmail} email />
          <Field label="Contraseña" value={password} onChange={setPassword} secure />
          {mode === 'signup' && (
            <Text variant="caption" tone="tertiary">
              Al crear tu cuenta aceptas que NŌVA guarde en la nube tus resúmenes de salud para respaldarlos. Puedes borrarlos
              cuando quieras.{' '}
              <Text
                variant="caption"
                accessibilityRole="link"
                onPress={() => void Linking.openURL(PRIVACY_URL)}
                style={{ color: color.text.primary, textDecorationLine: 'underline' }}>
                Política de privacidad
              </Text>
            </Text>
          )}
          <Button
            title={mode === 'signup' ? 'Crear cuenta' : 'Entrar'}
            loading={busy}
            disabled={!/^\S+@\S+\.\S+$/.test(email) || password.length < 8}
            onPress={() => void submit()}
          />
          {info && (
            <Text variant="label" tone="success">
              {info}
            </Text>
          )}
        </Card>
      )}

      {a.error && (
        <Text variant="label" tone="warning">
          {a.error}
        </Text>
      )}

      <Card>
        <Text variant="overline" tone="secondary">
          Tus datos
        </Text>
        <Button title="Exportar mis datos (JSON)" kind="secondary" onPress={() => void a.exportData()} />
        <Button
          title="Borrar los datos de este teléfono"
          kind="danger"
          onPress={() =>
            confirm(
              '¿Borrar los datos de este teléfono?',
              'Se eliminan tu historial, tus scores, tu diario y tu perfil guardados aquí. No se puede deshacer' +
                (a.userId ? '; tu copia en la nube se conserva.' : '. Como no tienes cuenta, no hay copia en la nube.'),
              'Borrar',
              () =>
                void a.wipeLocal().then(() => {
                  router.replace('/onboarding');
                }),
            )
          }
        />
        {a.userId && (
          <Button
            title="Borrar mi cuenta y mi nube"
            kind="danger"
            onPress={() =>
              confirm(
                '¿Borrar tu cuenta?',
                'Se elimina tu cuenta y todo lo que guardamos en la nube. No se puede deshacer. Los datos de este teléfono se conservan.',
                'Borrar cuenta',
                () => void a.deleteAccount().then((ok) => ok && haptic.success()),
              )
            }
          />
        )}
      </Card>
      <Disclaimer />
    </Screen>
  );
}

const s = themed(() =>
  StyleSheet.create({
    input: {
      minHeight: 52,
      paddingHorizontal: space[4],
      borderRadius: radius.row,
      backgroundColor: glass.fill,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: glass.rim,
      color: color.text.primary,
      fontSize: 16,
    },
  }),
);
