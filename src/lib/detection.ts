// Same order as converted_tflite/labels.txt
export const PHONE = 0;
export const CALCULATOR = 1;
export const CLEAR = 2;

// Tuning: raise to get fewer false alerts, lower to react faster.
export const MIN_CONFIDENCE = 0.75;
export const SAMPLES_TO_CONFIRM = 3; // one sample is ~300ms, so ~1 second
// Once an alert is on it is harder to lose than to raise, so it doesn't flicker off.
export const MIN_CONFIDENCE_TO_KEEP = 0.5;
export const SAMPLES_TO_END_ALERT = 10; // ~3 seconds without a phone

export type Detection = { shown: number | null; candidate: number; count: number };

export const INITIAL: Detection = { shown: null, candidate: CLEAR, count: 0 };

/** Changes the shown label only after several matching samples, so one bad frame can't raise or clear an alert. */
export function nextDetection(prev: Detection, index: number, score: number): Detection {
  const alerting = prev.shown === PHONE;
  const minScore = alerting && index === PHONE ? MIN_CONFIDENCE_TO_KEEP : MIN_CONFIDENCE;
  const label = score >= minScore ? index : CLEAR;
  const count = label === prev.candidate ? prev.count + 1 : 1;
  const needed = alerting ? SAMPLES_TO_END_ALERT : SAMPLES_TO_CONFIRM;
  return { shown: count >= needed ? label : prev.shown, candidate: label, count };
}
