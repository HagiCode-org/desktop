#!/usr/bin/env bash
# CI only: load the Developer ID certificate into a temporary keychain and write
# the App Store Connect API key to disk. `--cleanup` removes both.
set -euo pipefail

work="${RUNNER_TEMP:?RUNNER_TEMP is required}"
keychain="${work}/hagicode-signing.keychain-db"
certificate="${work}/hagicode-signing.p12"
api_key="${work}/hagicode-notary-key.p8"

if [[ "${1:-}" == '--cleanup' ]]; then
  [[ -f "${keychain}" ]] && security delete-keychain "${keychain}"
  rm -f "${certificate}" "${api_key}"
  exit 0
fi

: "${CSC_LINK:?}" "${CSC_KEY_PASSWORD:?}" "${GITHUB_ENV:?}"
umask 077
# CSC_LINK holds the base64-encoded .p12 export of the Developer ID Application certificate.
printf '%s' "${CSC_LINK}" | base64 --decode > "${certificate}"

keychain_password="$(openssl rand -hex 24)"
security create-keychain -p "${keychain_password}" "${keychain}"
security set-keychain-settings -lut 21600 "${keychain}"
security unlock-keychain -p "${keychain_password}" "${keychain}"
security import "${certificate}" -k "${keychain}" -P "${CSC_KEY_PASSWORD}" -T /usr/bin/codesign
security set-key-partition-list -S apple-tool:,apple:,codesign: -s -k "${keychain_password}" "${keychain}" >/dev/null
security list-keychains -d user -s "${keychain}" $(security list-keychains -d user | tr -d '"')
rm -f "${certificate}"

identity="$(security find-identity -v -p codesigning "${keychain}" | sed -n 's/.*"\(Developer ID Application: .*\)"/\1/p' | head -n 1)"
if [[ -z "${identity}" ]]; then
  echo '::error::CSC_LINK does not contain a Developer ID Application identity.'
  exit 1
fi
echo "CSC_NAME=${identity}" >> "${GITHUB_ENV}"

# APPLE_API_KEY is the text of the .p8 file.
if [[ -n "${APPLE_API_KEY:-}" ]]; then
  printf '%s\n' "${APPLE_API_KEY}" > "${api_key}"
  echo "APPLE_API_KEY_PATH=${api_key}" >> "${GITHUB_ENV}"
fi
