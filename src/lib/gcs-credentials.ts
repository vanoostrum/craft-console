import "server-only";
import { createPrivateKey } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { gaxios, GoogleAuth, JWT, type AuthClient } from "google-auth-library";
import { z } from "zod";
import type { ConsoleSettings } from "./console-data";
import { parseJson } from "./parse-json";

const SCOPE = "https://www.googleapis.com/auth/devstorage.read_only";
const INVALID_KEY = "GCS_CREDENTIALS_JSON is not a valid service account key";
const ADC_FAILED = "could not load Application Default Credentials";

/** A credential failure before any bucket request. Its message is a fixed reason, never a credential. */
export class CredentialError extends Error {
  constructor(reason: string) {
    super(reason);
    this.name = "CredentialError";
  }
}

/** The credential settings. */
type CredentialSettings = Pick<
  ConsoleSettings,
  "gcsCredentialsJson" | "googleApplicationCredentials" | "home"
>;

/** The fields of a service account key that the client needs. */
const ServiceAccountKey = z.object({
  client_email: z.string(),
  private_key: z.string(),
});

/** An ADC file: an object, which `fromJSON` checks by its `type`. A service account file holds a `private_key`. */
const AdcFile = z.looseObject({
  type: z.string().optional(),
  private_key: z.string().optional(),
});

/** The ADC file, if one exists: the file `GOOGLE_APPLICATION_CREDENTIALS` names, else the gcloud file in HOME. */
function adcFile(settings: CredentialSettings): string | undefined {
  const named = settings.googleApplicationCredentials;
  if (named && existsSync(named)) return named;
  const gcloud = join(
    settings.home ?? homedir(),
    ".config/gcloud/application_default_credentials.json",
  );
  return existsSync(gcloud) ? gcloud : undefined;
}

/** Whether `privateKey` can sign. A key that cannot sign fails here, before any token request. */
function canSign(privateKey: string): boolean {
  try {
    createPrivateKey(privateKey);
    return true;
  } catch {
    return false;
  }
}

type ClientOptions = {
  transporterOptions?: { fetchImplementation?: typeof fetch };
};

function serviceAccountClient(
  json: string,
  options: ClientOptions,
): AuthClient {
  const key = ServiceAccountKey.safeParse(parseJson(json));
  if (!key.success || !canSign(key.data.private_key))
    throw new CredentialError(INVALID_KEY);
  return new JWT({
    email: key.data.client_email,
    key: key.data.private_key,
    scopes: [SCOPE],
    ...options,
  });
}

function adcClient(path: string, options: ClientOptions): AuthClient {
  let text: string;
  try {
    text = readFileSync(path, "utf8");
  } catch {
    throw new CredentialError(ADC_FAILED);
  }
  const json = AdcFile.safeParse(parseJson(text));
  const key = json.data?.private_key;
  if (!json.success || (key !== undefined && !canSign(key)))
    throw new CredentialError(ADC_FAILED);
  try {
    return new GoogleAuth({ scopes: [SCOPE] }).fromJSON(json.data, options);
  } catch {
    throw new CredentialError(ADC_FAILED);
  }
}

/**
 * The token of client as headers. A refused token request gives its status,
 * and a token request with no answer gives "network error". An answer with no
 * token gives otherwise. Throws every other error again.
 */
async function bearer(
  client: AuthClient,
  otherwise: string,
): Promise<Record<string, string>> {
  let token: string | null | undefined;
  try {
    ({ token } = await client.getAccessToken());
  } catch (error) {
    if (!(error instanceof gaxios.GaxiosError)) throw error;
    const { response } = error;
    throw new CredentialError(
      `could not get a Google access token: ${
        response
          ? `${response.status} ${response.statusText}`.trim()
          : "network error"
      }`,
    );
  }
  if (!token) throw new CredentialError(otherwise);
  return { Authorization: `Bearer ${token}` };
}

/**
 * The headers for a bucket request, in this order: the service account key in
 * `GCS_CREDENTIALS_JSON`; else Application Default Credentials when an ADC file
 * exists; else none, for the cloud proxy, which adds them. It never probes the
 * GCE metadata server. Throws a `CredentialError` with a fixed reason.
 */
export function gcsAuth(
  settings: CredentialSettings,
  deps: { fetch?: typeof fetch } = {},
): () => Promise<Record<string, string>> {
  const options: ClientOptions = deps.fetch
    ? { transporterOptions: { fetchImplementation: deps.fetch } }
    : {};
  const key = settings.gcsCredentialsJson;
  if (key)
    return async () => bearer(serviceAccountClient(key, options), INVALID_KEY);
  const adc = adcFile(settings);
  if (adc) return async () => bearer(adcClient(adc, options), ADC_FAILED);
  return async () => ({});
}
