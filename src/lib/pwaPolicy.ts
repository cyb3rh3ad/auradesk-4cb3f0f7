const PREVIEW_LABEL = /^(?:id-preview|preview)(?:-[a-z0-9]+)?--.+$/;
const PREVIEW_DOMAINS = ['lovable.app', 'gpt-eng.com', 'gptengineer.run'];
const PROJECT_DEV_LABEL = 'project--fc4bd383-e19d-4e41-b174-125d10b92719-dev';

interface AppSWPolicyInput {
  hostname: string;
  href: string;
  protocol: string;
  isProduction: boolean;
  isFramed: boolean;
}

export function shouldRegisterAppSW({
  hostname: rawHostname,
  href,
  protocol,
  isProduction,
  isFramed,
}: AppSWPolicyInput): boolean {
  if (!isProduction || isFramed || !['http:', 'https:'].includes(protocol)) return false;

  const hostname = rawHostname.toLowerCase();
  if (new URL(href).searchParams.get('sw') === 'off') return false;
  if (
    hostname === 'lovableproject.com' || hostname.endsWith('.lovableproject.com') ||
    hostname === 'lovableproject-dev.com' || hostname.endsWith('.lovableproject-dev.com') ||
    hostname === 'beta.lovable.dev' || hostname.endsWith('.beta.lovable.dev')
  ) return false;

  const firstLabel = hostname.split('.')[0];
  const isPlatformDomain = PREVIEW_DOMAINS.some((domain) => hostname.endsWith(`.${domain}`));
  if (isPlatformDomain && (PREVIEW_LABEL.test(firstLabel) || firstLabel === PROJECT_DEV_LABEL)) return false;

  return true;
}

export function isAppServiceWorker(scriptUrl: string, origin: string): boolean {
  try {
    const url = new URL(scriptUrl);
    return url.origin === origin && url.pathname === '/sw.js';
  } catch {
    return false;
  }
}
