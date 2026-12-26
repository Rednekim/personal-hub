#!/usr/bin/env bash
set -euo pipefail

# Generates a PKCS#12 Android release signing keystore outside the repository,
# updates public/.well-known/assetlinks.json with its public SHA-256 fingerprint,
# and prints the four secret values to store in Infisical and GitHub Actions Secrets.

OPENSSL_BIN="/usr/bin/openssl"
PACKAGE_NAME="win.phub.app"
KEY_ALIAS="personalhub"
VALIDITY_DAYS=10000
KEYSTORE_DIR="${HOME}/.config/personal-hub"
KEYSTORE_PATH="${KEYSTORE_DIR}/win-phub-app.p12"

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "${SCRIPT_DIR}/.." && pwd)"
ASSETLINKS_PATH="${REPO_ROOT}/public/.well-known/assetlinks.json"

FORCE=false
for arg in "$@"; do
  case "$arg" in
    --force)
      FORCE=true
      ;;
    -h|--help)
      echo "Usage: $(basename "$0") [--force]"
      echo "Generates ${KEYSTORE_PATH} and updates public/.well-known/assetlinks.json."
      exit 0
      ;;
    *)
      echo "Unknown option: ${arg}" >&2
      exit 1
      ;;
  esac
done

if [[ ! -x "$OPENSSL_BIN" ]]; then
  echo "Error: ${OPENSSL_BIN} is required but not installed or executable." >&2
  exit 1
fi

if ! command -v node >/dev/null 2>&1; then
  echo "Error: node is required to update ${ASSETLINKS_PATH}." >&2
  exit 1
fi

if [[ -f "$KEYSTORE_PATH" && "$FORCE" != true ]]; then
  echo "Error: Keystore already exists at ${KEYSTORE_PATH}." >&2
  echo "Re-run with --force only if you intentionally want to replace it." >&2
  echo "Replacing a keystore prevents in-place upgrades of previously installed APKs." >&2
  exit 1
fi

umask 077
mkdir -p "$KEYSTORE_DIR"

TMP_DIR="$(mktemp -d)"
trap 'rm -rf "$TMP_DIR"' EXIT

KEY_FILE="${TMP_DIR}/signing.key"
CERT_FILE="${TMP_DIR}/signing.crt"

# Generate a hex password to avoid escaping issues and pipefail SIGPIPE in shell pipelines.
SIGNING_PASSWORD="$("$OPENSSL_BIN" rand -hex 20)"
export SIGNING_PASSWORD

"$OPENSSL_BIN" req -x509 -newkey rsa:2048 -nodes \
  -keyout "$KEY_FILE" \
  -out "$CERT_FILE" \
  -days "$VALIDITY_DAYS" \
  -subj "/CN=PersonalHub/O=PersonalHub/C=CH" \
  -sha256 \
  2>/dev/null

# Use AES-256-CBC and SHA-256 MAC for compatibility across OpenSSL 3.5 and Temurin JDK 17.
"$OPENSSL_BIN" pkcs12 -export \
  -inkey "$KEY_FILE" \
  -in "$CERT_FILE" \
  -name "$KEY_ALIAS" \
  -out "$KEYSTORE_PATH" \
  -passout env:SIGNING_PASSWORD \
  -certpbe AES-256-CBC \
  -keypbe AES-256-CBC \
  -macalg sha256

chmod 600 "$KEYSTORE_PATH"

FINGERPRINT_LINE="$("$OPENSSL_BIN" x509 -in "$CERT_FILE" -noout -fingerprint -sha256)"
FINGERPRINT="${FINGERPRINT_LINE#*=}"
FINGERPRINT="$(echo "$FINGERPRINT" | tr '[:lower:]' '[:upper:]')"

if [[ ! "$FINGERPRINT" =~ ^([0-9A-F]{2}:){31}[0-9A-F]{2}$ ]]; then
  echo "Error: Unexpected SHA-256 fingerprint format: ${FINGERPRINT}" >&2
  exit 1
fi

ASSETLINKS_PATH="$ASSETLINKS_PATH" PACKAGE_NAME="$PACKAGE_NAME" FINGERPRINT="$FINGERPRINT" node -e '
const fs = require("fs");
const assetlinksPath = process.env.ASSETLINKS_PATH;
const payload = [
  {
    relation: ["delegate_permission/common.handle_all_urls"],
    target: {
      namespace: "android_app",
      package_name: process.env.PACKAGE_NAME,
      sha256_cert_fingerprints: [process.env.FINGERPRINT],
    },
  },
];
fs.writeFileSync(assetlinksPath, JSON.stringify(payload, null, 2) + "\n", "utf8");
'

KEYSTORE_BASE64="$(base64 < "$KEYSTORE_PATH" | tr -d '\n')"

cat <<EOF
Keystore saved to: ${KEYSTORE_PATH} (permissions 0600)
Public SHA-256 fingerprint: ${FINGERPRINT}
Updated: ${ASSETLINKS_PATH}

Store these four values in Infisical and sync them to GitHub Actions Secrets:

ANDROID_KEYSTORE_BASE64=${KEYSTORE_BASE64}
ANDROID_KEYSTORE_PASSWORD=${SIGNING_PASSWORD}
ANDROID_KEY_ALIAS=${KEY_ALIAS}
ANDROID_KEY_PASSWORD=${SIGNING_PASSWORD}

Commit and deploy the updated public/.well-known/assetlinks.json to https://phub.win.
EOF
