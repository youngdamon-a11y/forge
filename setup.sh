#!/usr/bin/env bash
# Sets up everything Forge needs for accounts and groups, in your own free Google project:
# a private database in London, the privacy rules, and Sign in with Google.
#
# Run it from Cloud Shell in the Firebase console, with your Forge project open:
#   bash <(curl -sSL https://raw.githubusercontent.com/youngdamon-a11y/forge/main/setup.sh)
# It's safe to run again.
set -euo pipefail

APP=https://youngdamon-a11y.github.io/forge/
CODE=https://raw.githubusercontent.com/youngdamon-a11y/forge/main

main() {
  local project email dir cli config key app client=''
  project=${1:-${DEVSHELL_PROJECT_ID:-${GOOGLE_CLOUD_PROJECT:-}}}
  if [ -z "$project" ]; then
    echo "No project is open. Open your Forge project at https://console.firebase.google.com, start Cloud Shell from there, and run this again."
    exit 1
  fi
  echo
  echo "This sets up Forge in the Google project: $project"
  echo "Only use a project made for Forge, because its database rules are replaced."
  read -r -p "Press Return to start, or Ctrl+C to stop. "

  trap 'echo; echo "It stopped before the end. Nothing is broken. Send Claude a screenshot of this window."' ERR
  email=$(gcloud config get-value account 2>/dev/null)
  dir=$(mktemp -d)
  cd "$dir"
  curl -fsSL "$CODE/firestore.rules" -o firestore.rules
  cat > firebase.json <<JSON
{
  "firestore": { "database": "(default)", "location": "europe-west2", "rules": "firestore.rules" },
  "auth": { "providers": { "googleSignIn": { "oAuthBrandDisplayName": "Forge", "supportEmail": "$email", "authorizedRedirectUris": ["$APP"] } } }
}
JSON

  echo "Getting Google's setup tool. This takes a minute or two."
  cli="npx -y firebase-tools@16.0.1"
  $cli --version >/dev/null 2>&1 || cli=firebase
  gcloud services enable cloudresourcemanager.googleapis.com firebase.googleapis.com firestore.googleapis.com firebaserules.googleapis.com \
    identitytoolkit.googleapis.com --project "$project" --quiet || true
  $cli deploy --only firestore,auth --project "$project" --non-interactive

  config=$($cli apps:sdkconfig WEB --project "$project" --non-interactive --json)
  key=$(field apiKey <<<"$config")
  app=$(field appId <<<"$config")
  # Google takes a little while to switch sign-in on.
  for _ in 1 2 3 4 5 6 7 8; do
    client=$(curl -sS -H 'content-type: application/json' -d "{\"providerId\":\"google.com\",\"continueUri\":\"https://$project.firebaseapp.com\"}" \
      "https://identitytoolkit.googleapis.com/v1/accounts:createAuthUri?key=$key" | grep -oE '[0-9]+-[a-z0-9]+\.apps\.googleusercontent\.com' | head -1) || true
    [ -n "$client" ] && break
    sleep 5
  done

  echo
  echo "Done. Copy the line below and send it to Claude. None of it is secret."
  echo
  echo "FORGE $project $key $app ${client:-no-client-yet}"
  echo
}

field() { grep -oE "\"$1\": *\"[^\"]+\"" | head -1 | sed -E 's/.*: *"([^"]+)"/\1/'; }

main "$@"
