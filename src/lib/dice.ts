// Броски кубиков: «2d6+3», «d20», «4d8-1»
const rnd = (faces: number) => Math.floor((crypto.getRandomValues(new Uint32Array(1))[0] / 2 ** 32) * faces) + 1;

export interface Roll {
  text: string;
  total: number;
}

export function rollExpr(expr: string): Roll | null {
  const s = expr.replace(/\s+/g, '').toLowerCase();
  if (!/^[+-]?(\d*d\d+|\d+)([+-](\d*d\d+|\d+))*$/.test(s)) return null;
  const terms = s.match(/[+-]?[^+-]+/g);
  if (!terms) return null;
  let total = 0;
  let dice = 0;
  const parts: string[] = [];
  for (const t of terms) {
    const sign = t.startsWith('-') ? -1 : 1;
    const body = t.replace(/^[+-]/, '');
    const m = body.match(/^(\d*)d(\d+)$/);
    const prefix = sign < 0 ? '− ' : parts.length ? '+ ' : '';
    if (m) {
      const n = Number(m[1] || 1);
      const faces = Number(m[2]);
      if (n < 1 || n > 100 || faces < 2 || faces > 1000) return null;
      dice += n;
      const rolls = Array.from({ length: n }, () => rnd(faces));
      total += sign * rolls.reduce((a, b) => a + b, 0);
      parts.push(`${prefix}${n}d${faces} [${rolls.join(', ')}]`);
    } else {
      total += sign * Number(body);
      parts.push(`${prefix}${body}`);
    }
  }
  if (dice === 0) return null;
  return { text: `${parts.join(' ')} = ${total}`, total };
}

export function rollAdvantage(kind: 'adv' | 'dis'): Roll {
  const a = rnd(20);
  const b = rnd(20);
  const pick = kind === 'adv' ? Math.max(a, b) : Math.min(a, b);
  return { text: `d20 ${kind === 'adv' ? 'с преимуществом' : 'с помехой'} [${a}, ${b}] = ${pick}`, total: pick };
}
