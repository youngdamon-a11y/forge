#!/usr/bin/env bash
# Sets up everything Forge needs for accounts and groups, in your own free Google project:
# a private database in London, the privacy rules, and Sign in with Google.
#
# Run it in Cloud Shell (https://shell.cloud.google.com):
#   curl -L https://youngdamon-a11y.github.io/forge/go | bash
# It lists your Google projects and only lets you pick one that no other app keeps its data or sign-in in.
# It's safe to run again.
set -euo pipefail

APP=https://youngdamon-a11y.github.io/forge/
MARK=$HOME/.forge-project # The project picked last time, so a second run carries on with it.
PROJECT=''
CODE=https://raw.githubusercontent.com/youngdamon-a11y/forge/main

main() {
  local project email dir cli config key app client=''
  if [ -s "$MARK" ]; then
    project=$(cat "$MARK")
    echo "Carrying on with $project."
  else
    choose
    project=$PROJECT
  fi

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
  if ! $cli projects:list --non-interactive --json | grep -q "\"projectId\": *\"$project\""; then
    $cli projects:addfirebase "$project" --non-interactive
  fi
  echo "$project" > "$MARK"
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

  # These say which project the app talks to. They're public in any web app, and nothing here is personal.
  # Keeping them where the app's builder can read them saves copying a long line off a phone.
  echo
  if curl -fsS -o /dev/null -X PATCH -H "Authorization: Bearer $(gcloud auth print-access-token)" -H "x-goog-user-project: $project" -H 'content-type: application/json' \
    -d "{\"fields\":{\"apiKey\":{\"stringValue\":\"$key\"},\"appId\":{\"stringValue\":\"$app\"},\"clientId\":{\"stringValue\":\"$client\"}}}" \
    "https://firestore.googleapis.com/v1/projects/$project/databases/(default)/documents/public/app"; then
    echo "ALL DONE. Tell Claude this name,"
    echo "or send a screenshot:"
  else
    echo "ALL DONE. Send Claude a screenshot of this:"
    echo
    echo "$key"
    echo "$app"
    echo "$client"
  fi
  echo
  echo "    $project"
  echo
}

# Lists the account's projects and puts the one picked in PROJECT.
choose() {
  local ids=() names=() notes=() good=() hidden=0 id name i pick work note
  gcloud auth print-access-token >/dev/null 2>&1 || { echo "Google isn't signed in here. Click Authorize if a box asks, then run this again."; exit 1; }
  echo
  echo "Looking at your Google projects..."
  while IFS=$'\t' read -r id name; do
    if [ -n "$id" ]; then ids+=("$id"); names+=("${name:-$id}"); fi
  done < <(gcloud projects list --filter='lifecycleState:ACTIVE AND NOT projectId:sys-*' --format='value(projectId,name)' 2>/dev/null)
  if [ ${#ids[@]} -eq 0 ]; then
    echo "This Google account has no projects. Create one called Forge at https://console.firebase.google.com and run this again."
    exit 1
  fi
  work=$(mktemp -d)
  for i in "${!ids[@]}"; do check "${ids[$i]}" > "$work/$i" & done
  wait
  for i in "${!ids[@]}"; do
    note=$(cat "$work/$i")
    if [[ "$note" == OK* ]]; then good+=("$i"); notes+=("${note#OK}"); else hidden=$((hidden + 1)); fi
  done
  echo
  if [ ${#good[@]} -eq 0 ]; then
    for i in "${!ids[@]}"; do echo "- ${names[$i]}: $(cat "$work/$i")"; done
    echo
    echo "None of these can be used safely. Send Claude a screenshot of this list."
    exit 1
  fi
  echo "Forge can use one of these:"
  echo
  for i in "${!good[@]}"; do
    echo "  $((i + 1)). ${names[${good[$i]}]}${notes[$i]}"
    echo "     ${ids[${good[$i]}]}"
  done
  echo
  if [ "$hidden" -gt 0 ]; then echo "($hidden hidden: in use, or couldn't be checked)"; fi
  echo "Pick one you don't use any more."
  echo "Nothing in it gets deleted."
  while true; do
    read -r -p "Number, then Return: " pick
    if [[ "$pick" =~ ^[0-9]{1,3}$ ]] && [ "$pick" -ge 1 ] && [ "$pick" -le ${#good[@]} ]; then break; fi
    echo "Type a number from the list."
  done
  PROJECT=${ids[${good[$((pick - 1))]}]}
  echo "Setting up Forge in $PROJECT."
}

# Says whether Forge can use a project without disturbing another app. When in doubt, the answer is no.
check() {
  local id=$1 out sign_in paid=''
  if out=$(gcloud firestore databases list --project "$id" --format='value(name)' --quiet 2>&1 </dev/null); then
    if [ -n "$out" ]; then echo "In use: it already has a database"; return; fi
  elif ! grep -qE 'SERVICE_DISABLED|has not been used in project|is disabled|not enabled' <<<"$out"; then
    echo "Couldn't check this one, so leave it alone"; return
  fi
  sign_in=$(curl -sS -w '\n%{http_code}' -H "Authorization: Bearer $(gcloud auth print-access-token 2>/dev/null)" -H "x-goog-user-project: $id" \
    "https://identitytoolkit.googleapis.com/admin/v2/projects/$id/config") || sign_in=000
  case ${sign_in##*$'\n'} in
    200) echo "In use: people already sign in to an app here"; return ;;
    404) ;; # Sign-in was never set up.
    403) grep -qE 'SERVICE_DISABLED|has not been used in project' <<<"$sign_in" || { echo "Couldn't check this one, so leave it alone"; return; } ;;
    *) echo "Couldn't check this one, so leave it alone"; return ;;
  esac
  if [ "$(gcloud billing projects describe "$id" --format='value(billingEnabled)' 2>/dev/null </dev/null)" = True ]; then
    paid=" (billing is on: avoid)"
  fi
  echo "OK$paid"
}

field() { grep -oE "\"$1\": *\"[^\"]+\"" | head -1 | sed -E 's/.*: *"([^"]+)"/\1/'; }

main "$@"
