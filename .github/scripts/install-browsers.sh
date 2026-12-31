#!/usr/bin/env bash
# install-browsers.sh <workspace package> <browser...>
# Installs Playwright's browsers and the system packages they need. It takes under a
# minute, but a download sometimes hangs until the whole job times out, so give up early
# and try again.
set -uo pipefail
package=$1
shift
# A download server that stops answering is left after 15 seconds instead of apt's 30, and
# apt then asks again, up to 5 times; Ubuntu's list has more than one server.
sudo tee /etc/apt/apt.conf.d/99-quick-retry >/dev/null <<'APT'
Acquire::Retries "5";
Acquire::http::Timeout "15";
Acquire::https::Timeout "15";
APT
# A slow server is cut off too, but finished downloads are kept, so the next try goes on from
# there. The last try gets longer.
try=0
for seconds in 150 150 270; do
  try=$((try + 1))
  timeout --kill-after=10 "$seconds" \
    pnpm --filter "$package" exec playwright install --with-deps "$@" && exit 0
  echo "::warning::Installing browsers failed or hung (try $try of 3)"
  # `timeout` can't stop apt, which runs as root: left alone it holds the lock and every
  # retry fails.
  sudo pkill -x apt-get || true
  sudo pkill -x dpkg || true
  sleep 3
  # A stopped apt can leave its packages half set up.
  sudo dpkg --configure -a || true
  # GitHub's machines ask Azure's copy of Ubuntu's server first. When that one is slow it stays
  # slow, so the next tries ask Ubuntu's own. The packages are signed, whichever sends them.
  sudo find /etc/apt -type f \( -name '*.txt' -o -name '*.list' -o -name '*.sources' \) \
    -exec sed -i 's/azure\.archive\.ubuntu\.com/archive.ubuntu.com/g' {} + || true
done
exit 1
