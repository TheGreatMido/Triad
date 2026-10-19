export function getTriadEngineBaseUrl(): string {
  return process.env.TRIAD_ENGINE_URL ?? "https://engine.dyad.sh/v1";
}
