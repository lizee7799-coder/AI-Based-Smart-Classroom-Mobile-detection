// Same order as converted_tflite/labels.txt
export const PHONE = 0;
export const CALCULATOR = 1;
export const CLEAR = 2;

// Tuning: raise to get fewer false alerts, lower to react faster.
export const MIN_CONFIDENCE = 0.75;
export const SAMPLES_TO_CONFIRM = 3; // one sample is ~300ms, so ~1 second

export type Detection = { shown: number | null; candidate: number; count: number };

export const INITIAL: Detection = { shown: null, candidate: CLEAR, count: 0 };

/** Changes the shown label only after several matching samples, so one bad frame can't raise or clear an alert. */
export function nextDetection(prev: Detection, index: number, score: number): Detection {
  const label = score >= MIN_CONFIDENCE ? index : CLEAR;
  const count = label === prev.candidate ? prev.count + 1 : 1;
  return { shown: count >= SAMPLES_TO_CONFIRM ? label : prev.shown, candidate: label, count };
}
