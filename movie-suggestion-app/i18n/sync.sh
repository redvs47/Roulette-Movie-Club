#!/bin/sh
# Copies the shared Spanish dictionary into both apps. Run after editing i18n/es.json.
# The website's and the phone's tests fail if a copy is out of date.
set -e
cd "$(dirname "$0")"
cp es.json ../frontend/src/lib/es.json
cp es.json ../mobile/assets/i18n/es.json
echo "Copied es.json to the website and the phone app."
