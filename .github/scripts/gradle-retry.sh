#!/usr/bin/env bash
# Runs ./gradlew with the given arguments, from the current directory. When the run fails because
# a dependency could not be downloaded (Maven Central rate-limits GitHub's shared runners with
# "429 Too Many Requests"), it waits and tries again, up to 3 runs in all. Any other failure, such
# as a failing test, fails at once. Files already downloaded stay in the Gradle cache.
set -uo pipefail

log="$(mktemp)"
for attempt in 1 2 3; do
  ./gradlew --no-daemon "$@" 2>&1 | tee "$log"
  status=$?
  [ "$status" -eq 0 ] && exit 0
  if ! grep -qE 'Could not (resolve|GET|HEAD|download)|Received status code (429|5[0-9][0-9])' "$log"; then
    exit "$status"
  fi
  if [ "$attempt" -lt 3 ]; then
    wait_s=$((attempt * 90))
    echo "::warning::Gradle could not download a dependency (run $attempt of 3). Trying again in ${wait_s} s."
    sleep "$wait_s"
  fi
done
echo "::error::Gradle could not download its dependencies after 3 runs. Re-run the job later."
exit "$status"
