/// <reference types="astro/client" />

interface ImportMetaEnv {
  /** Endpoint de leads (`/api/tool-lead` do site). Ausente ⇒ o LeadForm cai em mailto:. */
  readonly PUBLIC_TOOL_LEAD_ENDPOINT?: string;
  /** Site key pública do Turnstile. Ausente ⇒ o widget anti-robô não é renderizado. */
  readonly PUBLIC_TURNSTILE_SITE_KEY?: string;
  /** Website ID do Umami. Ausente ⇒ o script de analytics é omitido. */
  readonly PUBLIC_UMAMI_WEBSITE_ID?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
