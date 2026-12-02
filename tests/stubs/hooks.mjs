const STUB = new URL('./firebase-sdk.mjs', import.meta.url).href;
export async function resolve(specifier, context, next) {
  if (specifier.startsWith('https://www.gstatic.com/firebasejs/')) return { url: STUB, shortCircuit: true };
  return next(specifier, context);
}
