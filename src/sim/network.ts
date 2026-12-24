/**
 * A villager's neural network: one hidden layer of ReLU units, one output per
 * action, each output an estimate of the reward that action will bring from
 * what the villager senses now. Plain arrays, so it saves and clones with the
 * world. Only +, ×, ÷ and max: identical results in every JavaScript engine.
 *
 * Trained online, one example at a time: the output for the action taken is
 * moved toward the measured reward by gradient descent on the squared error.
 * The other outputs are not trained by that example. Output weights start at
 * zero, so every action starts valued at exactly 0 (as in the old table);
 * hidden weights start small and random, from the villager's own stream.
 */
import { nextRange, type RngState } from './rng';

export interface Network {
  inputs: number;
  hidden: number;
  outputs: number;
  /** Hidden weights, row-major: hidden × inputs. */
  w1: number[];
  b1: number[];
  /** Output weights, row-major: outputs × hidden. */
  w2: number[];
  b2: number[];
}

export interface Activations {
  hidden: number[];
  out: number[];
}

/** Hidden weights start uniform in ±INIT_RANGE / √inputs. */
const INIT_RANGE = 1;

export function createNetwork(inputs: number, hidden: number, outputs: number, rng: RngState): Network {
  const range = INIT_RANGE / Math.sqrt(inputs);
  const w1: number[] = [];
  for (let i = 0; i < hidden * inputs; i++) w1.push(nextRange(rng, -range, range));
  const b1: number[] = [];
  for (let i = 0; i < hidden; i++) b1.push(nextRange(rng, 0, range));
  return {
    inputs,
    hidden,
    outputs,
    w1,
    b1,
    w2: new Array<number>(outputs * hidden).fill(0),
    b2: new Array<number>(outputs).fill(0),
  };
}

export function forward(net: Network, x: readonly number[]): Activations {
  const hidden: number[] = [];
  for (let h = 0; h < net.hidden; h++) {
    let sum = net.b1[h] ?? 0;
    const row = h * net.inputs;
    for (let i = 0; i < net.inputs; i++) sum += (net.w1[row + i] ?? 0) * (x[i] ?? 0);
    hidden.push(sum > 0 ? sum : 0);
  }
  const out: number[] = [];
  for (let o = 0; o < net.outputs; o++) {
    let sum = net.b2[o] ?? 0;
    const row = o * net.hidden;
    for (let h = 0; h < net.hidden; h++) sum += (net.w2[row + h] ?? 0) * (hidden[h] ?? 0);
    out.push(sum);
  }
  return { hidden, out };
}

/**
 * One gradient step moving output `output` toward `target`:
 * error = output − target; each weight moves by −rate × error × ∂output/∂weight.
 * Returns the output's value before the step.
 */
export function train(net: Network, x: readonly number[], output: number, target: number, rate: number): number {
  const { hidden, out } = forward(net, x);
  const before = out[output] ?? 0;
  const step = rate * (before - target);
  const row = output * net.hidden;
  for (let h = 0; h < net.hidden; h++) {
    const a = hidden[h] ?? 0;
    if (a > 0) {
      // Backpropagate through the output weight as it was before this step.
      const g = step * (net.w2[row + h] ?? 0);
      net.b1[h] = (net.b1[h] ?? 0) - g;
      const hRow = h * net.inputs;
      for (let i = 0; i < net.inputs; i++) net.w1[hRow + i] = (net.w1[hRow + i] ?? 0) - g * (x[i] ?? 0);
    }
    net.w2[row + h] = (net.w2[row + h] ?? 0) - step * a;
  }
  net.b2[output] = (net.b2[output] ?? 0) - step;
  return before;
}

/**
 * Splits one output into a part per input plus a baseline, exactly: with the
 * hidden units that are active for `x`, the output is linear in `x`, so
 * output = baseline + Σ parts[i], where parts[i] = Σ over active units of
 * w2 × w1[i] × x[i]. Used to say what a value is made of.
 */
export function contributions(
  net: Network,
  x: readonly number[],
  output: number,
): { baseline: number; parts: number[] } {
  const { hidden } = forward(net, x);
  const parts = new Array<number>(net.inputs).fill(0);
  let baseline = net.b2[output] ?? 0;
  const row = output * net.hidden;
  for (let h = 0; h < net.hidden; h++) {
    if ((hidden[h] ?? 0) <= 0) continue;
    const w = net.w2[row + h] ?? 0;
    baseline += w * (net.b1[h] ?? 0);
    const hRow = h * net.inputs;
    for (let i = 0; i < net.inputs; i++) parts[i] = (parts[i] ?? 0) + w * (net.w1[hRow + i] ?? 0) * (x[i] ?? 0);
  }
  return { baseline, parts };
}
