// Physical sizes of electrical accessories (pure data, shared by 3D, plan and rule checks).
import type { ElectricalKind } from './types';

/** Plate size in mm (width x height). Standard UK/SG plates: 86 x 86 single, 146 x 86 double. */
export const PLATE_SIZE: Record<ElectricalKind, [number, number]> = {
  'socket-13a': [86, 86],
  'socket-13a-twin': [146, 86],
  'socket-usb': [146, 86],
  'socket-15a': [86, 86],
  'switch-1g': [86, 86],
  'switch-2g': [86, 86],
  'switch-3g': [86, 86],
  'isolator-20a': [86, 86],
  'water-heater': [86, 86],
  cooker: [146, 86],
  aircon: [86, 86],
  data: [86, 86],
  tv: [86, 86],
  doorbell: [60, 60],
  smoke: [110, 110],
  thermostat: [86, 86],
};
