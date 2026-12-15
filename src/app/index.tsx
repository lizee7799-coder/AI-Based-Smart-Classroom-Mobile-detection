import { useKeepAwake } from 'expo-keep-awake';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Linking, Pressable, StyleSheet, Text, Vibration, View } from 'react-native';
import { useTensorflowModel } from 'react-native-fast-tflite';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  Camera,
  useCameraDevice,
  useCameraPermission,
  useFrameOutput,
} from 'react-native-vision-camera';
import { useResizer } from 'react-native-vision-camera-resizer';
import { scheduleOnRN } from 'react-native-worklets';

import { CALCULATOR, INITIAL, nextDetection, PHONE } from '@/lib/detection';

const C = {
  bg: '#0B0F14',
  panel: 'rgba(11,15,20,0.88)',
  text: '#FFFFFF',
  muted: '#A9B4C0',
  accent: '#208AEF',
  danger: '#D32F2F',
  safe: '#4ADE80',
  info: '#FBBF24',
};

function formatTime(total: number) {
  const pad = (n: number) => String(n).padStart(2, '0');
  const h = Math.floor(total / 3600);
  const rest = `${pad(Math.floor(total / 60) % 60)}:${pad(total % 60)}`;
  return h > 0 ? `${h}:${rest}` : rest;
}

// Keeps the screen on while mounted
function KeepAwake() {
  useKeepAwake();
  return null;
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.stat}>
      <Text style={styles.statValue}>{value}</Text>
      <Text style={styles.statLabel}>{label}</Text>
    </View>
  );
}

function Message({ title, body, action }: { title: string; body: string; action?: React.ReactNode }) {
  return (
    <View style={styles.message}>
      <Text style={styles.messageTitle}>{title}</Text>
      <Text style={styles.messageBody}>{body}</Text>
      {action}
    </View>
  );
}

export default function MonitorScreen() {
  const insets = useSafeAreaInsets();
  const { hasPermission, canRequestPermission, requestPermission } = useCameraPermission();
  const [position, setPosition] = useState<'back' | 'front'>('back');
  const device = useCameraDevice(position);

  const [active, setActive] = useState(false);
  const [shown, setShown] = useState<number | null>(null);
  const [confidence, setConfidence] = useState(0);
  const [seconds, setSeconds] = useState(0);
  const [alerts, setAlerts] = useState(0);
  const [lastAlert, setLastAlert] = useState('–');
  const detection = useRef(INITIAL);
  const lastUpdate = useRef(0);
  const running = useRef(false);

  const tflite = useTensorflowModel(require('../../assets/model/model_unquant.tflite'), []);
  const model = tflite.state === 'loaded' ? tflite.model : undefined;

  // Teachable Machine model: 224x224 RGB, float32, NHWC
  const { resizer, state: resizerState } = useResizer({
    width: 224,
    height: 224,
    channelOrder: 'rgb',
    dataType: 'float32',
    scaleMode: 'cover',
    pixelLayout: 'interleaved',
  });

  const failed = tflite.state === 'error' || resizerState === 'error';
  const ready = model != null && resizer != null;

  useEffect(() => {
    if (!active) return;
    const started = Date.now();
    const id = setInterval(() => setSeconds(Math.floor((Date.now() - started) / 1000)), 1000);
    return () => clearInterval(id);
  }, [active]);

  const onResult = useCallback((index: number, score: number) => {
    const now = Date.now();
    // A frame can still arrive just after Stop
    if (!running.current || now - lastUpdate.current < 300) return;
    lastUpdate.current = now;

    const before = detection.current.shown;
    const next = nextDetection(detection.current, index, score);
    detection.current = next;
    setShown(next.shown);
    if (index === PHONE) setConfidence(score);

    if (next.shown === PHONE && before !== PHONE) {
      Vibration.vibrate([0, 300, 150, 300]);
      setAlerts((n) => n + 1);
      setLastAlert(new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }));
    }
  }, []);

  const frameOutput = useFrameOutput({
    pixelFormat: 'yuv',
    dropFramesWhileBusy: true,
    onFrame(frame) {
      'worklet';
      if (model != null && resizer != null) {
        const resized = resizer.resize(frame);
        const pixels = new Float32Array(resized.getPixelBuffer());
        // Resizer gives 0..1, Teachable Machine expects -1..1
        const input = new Float32Array(pixels.length);
        for (let i = 0; i < pixels.length; i++) input[i] = pixels[i] * 2 - 1;
        resized.dispose();

        const scores = new Float32Array(model.runSync([input.buffer])[0]);
        let best = 0;
        for (let i = 1; i < scores.length; i++) if (scores[i] > scores[best]) best = i;
        scheduleOnRN(onResult, best, scores[best]);
      }
      frame.dispose();
    },
  });

  const resetDetection = () => {
    detection.current = INITIAL;
    setShown(null);
  };

  const toggle = () => {
    resetDetection();
    if (!active) {
      setSeconds(0);
      setAlerts(0);
      setLastAlert('–');
    }
    running.current = !active;
    setActive(!active);
  };

  const flip = () => {
    resetDetection();
    setPosition(position === 'back' ? 'front' : 'back');
  };

  if (!hasPermission) {
    return (
      <View style={styles.container}>
        <Message
          title="Camera access needed"
          body="PhoneAlert AI uses the camera to detect phone usage. Video is processed on this device and is never uploaded."
          action={
            <Pressable
              accessibilityRole="button"
              style={[styles.button, styles.messageButton]}
              onPress={() => (canRequestPermission ? requestPermission() : Linking.openSettings())}>
              <Text style={styles.buttonText}>
                {canRequestPermission ? 'Allow camera' : 'Open settings'}
              </Text>
            </Pressable>
          }
        />
      </View>
    );
  }

  const alert = active && shown === PHONE;
  const status = alert
    ? { title: 'Phone detected', detail: `${Math.round(confidence * 100)}% confidence`, color: C.text }
    : shown === null
      ? { title: 'Checking…', detail: 'Hold the camera steady', color: C.muted }
      : shown === CALCULATOR
        ? { title: 'Calculator in use', detail: 'No phone detected', color: C.info }
        : { title: 'All clear', detail: 'No phone in use', color: C.safe };

  return (
    <View style={styles.container}>
      {device != null && (
        <Camera
          style={[StyleSheet.absoluteFill, !active && styles.hidden]}
          device={device}
          isActive={active}
          outputs={[frameOutput]}
        />
      )}
      {active && <KeepAwake />}
      {alert && <View style={styles.alertBorder} pointerEvents="none" />}

      <View style={[styles.header, { paddingTop: insets.top + 12 }]}>
        <Text style={styles.brand}>PhoneAlert AI</Text>
        {active && (
          <View
            accessibilityLiveRegion="polite"
            style={[styles.status, alert && styles.statusAlert]}>
            <View style={[styles.dot, { backgroundColor: status.color }]} />
            <View style={styles.statusText}>
              <Text style={styles.statusTitle}>{status.title}</Text>
              <Text style={[styles.statusDetail, alert && styles.statusDetailAlert]}>
                {status.detail}
              </Text>
            </View>
          </View>
        )}
      </View>

      {!active &&
        (failed ? (
          <Message
            title="Detection unavailable"
            body="The detection model could not start on this device. Restart the app and try again."
          />
        ) : device == null ? (
          <Message title="No camera found" body="This device has no camera available." />
        ) : (
          <Message
            title="Ready to monitor"
            body="Point the camera at the area you want to watch. You get a vibration when someone uses a phone."
          />
        ))}

      <View style={[styles.panel, { paddingBottom: insets.bottom + 16 }]}>
        <View style={styles.stats}>
          <Stat label="Duration" value={formatTime(seconds)} />
          <Stat label="Alerts" value={String(alerts)} />
          <Stat label="Last alert" value={lastAlert} />
        </View>
        <View style={styles.actions}>
          <Pressable
            accessibilityRole="button"
            disabled={!active && (!ready || device == null)}
            style={({ pressed }) => [
              styles.button,
              styles.grow,
              active && styles.stop,
              !active && (!ready || device == null) && styles.disabled,
              pressed && styles.pressed,
            ]}
            onPress={toggle}>
            <Text style={styles.buttonText}>
              {active ? 'Stop monitoring' : ready || failed ? 'Start monitoring' : 'Loading model…'}
            </Text>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`Switch to ${position === 'back' ? 'front' : 'back'} camera`}
            style={({ pressed }) => [styles.button, styles.secondary, pressed && styles.pressed]}
            onPress={flip}>
            <Text style={styles.buttonText}>{position === 'back' ? 'Back cam' : 'Front cam'}</Text>
          </Pressable>
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: C.bg },
  hidden: { opacity: 0 },
  alertBorder: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    borderWidth: 6,
    borderColor: C.danger,
  },

  header: { paddingHorizontal: 20, gap: 12 },
  brand: {
    color: C.text,
    fontSize: 20,
    fontWeight: '700',
    textShadowColor: 'rgba(0,0,0,0.6)',
    textShadowRadius: 6,
  },
  status: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    padding: 16,
    borderRadius: 16,
    backgroundColor: C.panel,
  },
  statusAlert: { backgroundColor: C.danger },
  statusText: { flex: 1 },
  dot: { width: 12, height: 12, borderRadius: 6 },
  statusTitle: { color: C.text, fontSize: 20, fontWeight: '700' },
  statusDetail: { color: C.muted, fontSize: 14, marginTop: 2 },
  statusDetailAlert: { color: C.text },

  message: { flex: 1, justifyContent: 'center', paddingHorizontal: 32, gap: 10 },
  messageTitle: { color: C.text, fontSize: 26, fontWeight: '700' },
  messageBody: { color: C.muted, fontSize: 16, lineHeight: 24 },
  messageButton: { marginTop: 14 },

  panel: {
    marginTop: 'auto',
    paddingHorizontal: 20,
    paddingTop: 18,
    gap: 18,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    backgroundColor: C.panel,
  },
  stats: { flexDirection: 'row' },
  stat: { flex: 1 },
  statValue: { color: C.text, fontSize: 20, fontWeight: '700', fontVariant: ['tabular-nums'] },
  statLabel: { color: C.muted, fontSize: 13, marginTop: 2 },
  actions: { flexDirection: 'row', gap: 12 },
  grow: { flex: 1 },
  button: {
    minHeight: 54,
    paddingHorizontal: 18,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: C.accent,
  },
  secondary: { backgroundColor: '#26303B' },
  stop: { backgroundColor: C.danger },
  disabled: { opacity: 0.5 },
  pressed: { opacity: 0.75 },
  buttonText: { color: C.text, fontSize: 16, fontWeight: '600' },
});
