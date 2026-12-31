export const won = (n: number) => n.toLocaleString('ko-KR');
export const signed = (n: number) => (n > 0 ? '+' : n < 0 ? '−' : '') + won(Math.abs(n));
export const tone = (n: number) => (n > 0 ? 'up' : n < 0 ? 'down' : '');
export const toNumber = (v: string) => Number(v.replace(/\D/g, '').slice(0, 8));
