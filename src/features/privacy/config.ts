import type { CookieConsentConfig } from "vanilla-cookieconsent";

import { DEFAULT_LOCALE } from "@/lib/i18n";

export const cookieConsentConfig: CookieConsentConfig = {
  mode: "opt-in",
  manageScriptTags: true,
  autoShow: true,
  guiOptions: {
    consentModal: {
      layout: "box",
      position: "bottom right",
      equalWeightButtons: true,
      flipButtons: false,
    },
    preferencesModal: {
      layout: "box",
      position: "right",
      equalWeightButtons: true,
      flipButtons: false,
    },
  },
  categories: {
    necessary: {
      enabled: true,
      readOnly: true,
    },
    analytics: {
      enabled: false,
      readOnly: false,
    },
  },
  language: {
    default: DEFAULT_LOCALE,
    translations: {
      en: {
        consentModal: {
          title: "Privacy and cookies",
          description:
            'Strictly necessary cookies keep your session secure. Optional analytics stay blocked until you opt in. Read our <a href="/privacy">Privacy Policy</a>.',
          acceptAllBtn: "Accept optional",
          acceptNecessaryBtn: "Necessary only",
          showPreferencesBtn: "Preferences",
        },
        preferencesModal: {
          title: "Cookie preferences",
          acceptAllBtn: "Accept optional",
          acceptNecessaryBtn: "Necessary only",
          savePreferencesBtn: "Save preferences",
          closeIconLabel: "Close modal",
          sections: [
            {
              title: "Strictly necessary cookies",
              description:
                "Required for Better Auth sessions, CSRF protection, your language preference, and storing your consent choice.",
              linkedCategory: "necessary",
            },
            {
              title: "Optional analytics",
              description:
                "Disabled by default under EU GDPR and Swiss nDSG. Scripts in this category only execute after opt-in.",
              linkedCategory: "analytics",
            },
          ],
        },
      },
      it: {
        consentModal: {
          title: "Privacy e cookie",
          description:
            'I cookie strettamente necessari proteggono la sessione. Eventuali statistiche restano bloccate finche non dai il consenso. Leggi la <a href="/privacy">Informativa Privacy</a>.',
          acceptAllBtn: "Accetta facoltativi",
          acceptNecessaryBtn: "Solo necessari",
          showPreferencesBtn: "Preferenze",
        },
        preferencesModal: {
          title: "Preferenze cookie",
          acceptAllBtn: "Accetta facoltativi",
          acceptNecessaryBtn: "Solo necessari",
          savePreferencesBtn: "Salva preferenze",
          closeIconLabel: "Chiudi finestra",
          sections: [
            {
              title: "Cookie strettamente necessari",
              description:
                "Necessari per sessioni Better Auth, protezione CSRF, lingua scelta e salvataggio del consenso.",
              linkedCategory: "necessary",
            },
            {
              title: "Analisi facoltative",
              description:
                "Disattivate per impostazione predefinita secondo GDPR UE e nLPD svizzera. Si attivano solo dopo consenso.",
              linkedCategory: "analytics",
            },
          ],
        },
      },
    },
  },
};
