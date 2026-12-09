/** The value of JSON text, or undefined for text that is not JSON. A schema then checks the value. */
export function parseJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}
