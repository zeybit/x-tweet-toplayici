#!/bin/sh
# extension/ klasöründen site/x-tweet-toplayici.zip dosyasını üretir
set -e
cd "$(dirname "$0")"
rm -rf /tmp/xtt-build && mkdir -p /tmp/xtt-build/x-tweet-toplayici
cp -r extension/* /tmp/xtt-build/x-tweet-toplayici/
rm -f site/x-tweet-toplayici.zip
(cd /tmp/xtt-build && zip -qr - x-tweet-toplayici) > site/x-tweet-toplayici.zip
echo "site/x-tweet-toplayici.zip hazır"
