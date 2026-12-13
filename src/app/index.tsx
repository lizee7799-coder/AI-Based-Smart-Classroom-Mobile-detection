import { useCallback, useRef, useState } from 'react';
import { Linking, Pressable, StyleSheet, Text, View } from 'react-native';
import { useTensorflowModel } from 'react-native-fast-tflite';
import {
  Camera,
  useCameraDevice,
  useCameraPermission,
  useFrameOutput,
} from 'react-native-vision-camera';
import { useResizer } from 'react-native-vision-camera-resizer';
import { scheduleOnRN } from 'react-native-worklets';

// Same order as converted_tflite/labels.txt
const LABELS = ['Phone Usage', 'Calculator Usage', 'No Active Phone Usage'];
const PHONE = 0;

export default function CameraScreen() {
  const { hasPermission, canRequestPermission, requestPermission } = useCameraPermission();
  const device = useCameraDevice('back');
  const [active, setActive] = useState(false);
  const [result, setResult] = useState<{ index: number; score: number } | null>(null);
  const lastUpdate = useRef(0);

  const tflite = useTensorflowModel(require('../../assets/model/model_unquant.tflite'), []);
  const model = tflite.state === 'loaded' ? tflite.model : undefined;

  // Teachable Machine model: 224x224 RGB, float32, NHWC
  const { resizer } = useResizer({
    width: 224,
    height: 224,
    channelOrder: 'rgb',
    dataType: 'float32',
    scaleMode: 'cover',
    pixelLayout: 'interleaved',
  });

  const onResult = useCallback((index: number, score: number) => {
    const now = Date.now();
    if (now - lastUpdate.current < 300) return; // UI ko 300ms mein ek dafa update karo
    lastUpdate.current = now;
    setResult({ index, score });
  }, []);

  const frameOutput = useFrameOutput({
    pixelFormat: 'yuv',
    dropFramesWhileBusy: true,
    onFrame(frame) {
      'worklet';
      if (model != null && resizer != null) {
        const resized = resizer.resize(frame);
        const pixels = new Float32Array(resized.getPixelBuffer());
        // Resizer 0..1 deta hai, Teachable Machine -1..1 maangta hai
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

  if (!hasPermission) {
    return (
      <View style={styles.center}>
        <Text style={styles.text}>Camera permission chahiye</Text>
        <Pressable
          style={styles.button}
          onPress={() => (canRequestPermission ? requestPermission() : Linking.openSettings())}>
          <Text style={styles.buttonText}>Allow Camera</Text>
        </Pressable>
      </View>
    );
  }

  if (device == null) {
    return (
      <View style={styles.center}>
        <Text style={styles.text}>Camera nahi mila</Text>
      </View>
    );
  }

  const alert = active && result?.index === PHONE;

  return (
    <View style={styles.container}>
      <Camera
        style={StyleSheet.absoluteFill}
        device={device}
        isActive={active}
        outputs={[frameOutput]}
      />

      {alert && <View style={styles.alertBorder} pointerEvents="none" />}

      <View style={[styles.banner, alert && styles.bannerAlert]}>
        <Text style={styles.bannerText}>
          {tflite.state === 'error'
            ? 'Model load nahi hua'
            : !active
              ? 'Start dabayein'
              : result == null
                ? 'Detecting...'
                : `${alert ? '📱 ' : ''}${LABELS[result.index]} (${Math.round(result.score * 100)}%)`}
        </Text>
      </View>

      <Pressable
        style={[styles.button, styles.bottom, active && styles.stop]}
        onPress={() => {
          setActive(!active);
          setResult(null);
        }}>
        <Text style={styles.buttonText}>{active ? 'Stop Detection' : 'Start Detection'}</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: 'black' },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 16 },
  text: { fontSize: 18 },
  button: { backgroundColor: '#208AEF', paddingVertical: 14, paddingHorizontal: 28, borderRadius: 12 },
  stop: { backgroundColor: '#E53935' },
  bottom: { position: 'absolute', bottom: 120, alignSelf: 'center' },
  buttonText: { color: 'white', fontSize: 16, fontWeight: '600' },
  banner: {
    position: 'absolute',
    top: 60,
    alignSelf: 'center',
    backgroundColor: 'rgba(0,0,0,0.6)',
    paddingVertical: 10,
    paddingHorizontal: 18,
    borderRadius: 10,
  },
  bannerAlert: { backgroundColor: '#E53935' },
  bannerText: { color: 'white', fontSize: 18, fontWeight: '700' },
  alertBorder: { position: "absolute", top: 0, left: 0, right: 0, bottom: 0, borderWidth: 8, borderColor: '#E53935' },
});
