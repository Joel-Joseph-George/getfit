#!/usr/bin/env bash
# install-browsers.sh <workspace package> <browser...>
# Installs Playwright's browsers and the system packages they need. It takes under a
# minute, but a download sometimes hangs until the whole job times out, so give up early
# and try again.
set -uo pipefail
package=$1
shift
for try in 1 2 3; do
  timeout --kill-after=10 150 \
    pnpm --filter "$package" exec playwright install --with-deps "$@" && exit 0
  echo "::warning::Installing browsers failed or hung (try $try of 3)"
  # `timeout` can't stop apt, which runs as root: left alone it holds the lock and every
  # retry fails.
  sudo pkill -x apt-get || true
  sudo pkill -x dpkg || true
  sleep 3
  # A stopped apt can leave its packages half set up.
  sudo dpkg --configure -a || true
done
exit 1
