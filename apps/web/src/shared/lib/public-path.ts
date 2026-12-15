// React Router prefixes links itself. Use this only for browser URLs outside it.
export function publicPath(path: string): string {
  return `${import.meta.env.BASE_URL.replace(/\/$/, '')}${path}`;
}
