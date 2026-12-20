#!/bin/sh
# Measure only the two processes identified by the operator. A WebKit XPC
# process need not be a Unix child of the mixer; never guess by process name.
set -eu
export LC_ALL=C
usage() {
  echo "Usage: sh soak.sh MIXER_PID WEB_CONTENT_PID NEW_REPORT.csv [minutes, default 480]" >&2
  exit 2
}
[ "$#" -ge 3 ] && [ "$#" -le 4 ] || usage
mixer=$1 web=$2 report=$3 minutes=${4:-480}
for number in "$mixer" "$web" "$minutes"; do
  case $number in ''|*[!0-9]*) usage ;; esac
done
[ "$minutes" -le 1440 ] && [ "$mixer" -gt 0 ] && [ "$web" -gt 0 ] && [ "$mixer" != "$web" ] || usage

# Stable birth time catches PID reuse. rss is resident KiB, not Activity
# Monitor's memory footprint. Do not conflate the two measurements.
sample() {
  ps -ww -p "$1" -o 'lstart=,rss=,%cpu=,comm=' | awk -v role="$2" '
    NF >= 8 {
      name = substr($0,index($0,$8))
      if (role == "mixer" && name !~ /(^|\/)mxyzptlk$/) next
      if (role == "web" && name !~ /(^|\/)com\.apple\.WebKit\.WebContent( |$)/) next
      print $1 "-" $2 "-" $3 "-" $4 "-" $5, $6, $7
    }'
}
mixer_start=$(sample "$mixer" mixer)
web_start=$(sample "$web" web)
[ -n "$mixer_start" ] && [ -n "$web_start" ] || {
  echo "Expected the mixer executable and its WebKit WebContent process. Check both PIDs in Activity Monitor." >&2
  exit 2
}
[ ! -e "$report" ] && [ ! -L "$report" ] || { echo "Refusing to replace an existing report." >&2; exit 2; }
set -C
exec 3>"$report"
printf '%s\n' 'utc,elapsed_seconds,role,pid,rss_kib,cpu_percent,event' >&3
started=$(date +%s)
deadline=$((started + minutes * 60))
echo "Sampling once per minute into $report. The mixer is not modified."
while :; do
  now=$(date +%s)
  stamp=$(date -u '+%Y-%m-%dT%H:%M:%SZ')
  lost=0
  for role in mixer web; do
    if [ "$role" = mixer ]; then pid=$mixer; identity=$mixer_start; else pid=$web; identity=$web_start; fi
    row=$(sample "$pid" "$role")
    if [ -n "$row" ] && [ "${row%% *}" = "${identity%% *}" ]; then
      metrics=${row#* }
      printf '%s,%s,%s,%s,%s,%s,ok\n' "$stamp" "$((now - started))" "$role" "$pid" "${metrics%% *}" "${metrics##* }" >&3
    else
      printf '%s,%s,%s,%s,,,process_lost\n' "$stamp" "$((now - started))" "$role" "$pid" >&3
      lost=1
    fi
  done
  [ "$lost" -eq 0 ] || { echo "A monitored process ended or was replaced; check the app recovery log." >&2; exit 1; }
  [ "$now" -lt "$deadline" ] || break
  remaining=$((deadline - now))
  if [ "$remaining" -gt 60 ]; then sleep 60; else sleep "$remaining"; fi
done
echo "Sampling finished. Review both RSS trends, audio, and the recovery log before signing off."
