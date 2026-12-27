/**
 * Writes plain data down short, for what is kept for good and seldom read. The
 * names of an object's fields, and its words, are written once per world: `shapes`
 * holds each kind of object there has been, and the text only the number of its
 * kind and the values.
 */

/** An array starts with this; an object with the number of its shape. */
const LIST = -1;

/** The fields of an object in order: a name, and the word if that is what it holds. */
type Shape = [name: string, word?: string][];

/** Numbers keep two decimals: more than is ever shown. */
export function pack(value: unknown, shapes: string[]): string {
  const fold = (x: unknown): unknown => {
    if (typeof x === 'number') return Math.round(x * 100) / 100;
    if (x === null || typeof x !== 'object') return x;
    if (Array.isArray(x)) return [LIST, ...x.map(fold)];
    const fields = Object.entries(x).filter(([, v]) => v !== undefined);
    const shape = JSON.stringify(fields.map(([name, v]) => (typeof v === 'string' ? [name, v] : [name])));
    let kind = shapes.indexOf(shape);
    if (kind < 0) kind = shapes.push(shape) - 1;
    return [kind, ...fields.flatMap(([, v]) => (typeof v === 'string' ? [] : [fold(v)]))];
  };
  return JSON.stringify(fold(value));
}

export function unpack(text: string, shapes: readonly string[]): unknown {
  const unfold = (x: unknown): unknown => {
    if (!Array.isArray(x)) return x;
    const [kind, ...values] = x as [number, ...unknown[]];
    if (kind === LIST) return values.map(unfold);
    let next = 0;
    return Object.fromEntries(
      (JSON.parse(shapes[kind]!) as Shape).map(([name, word]) => [name, word ?? unfold(values[next++])]),
    );
  };
  return unfold(JSON.parse(text));
}
