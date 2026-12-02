#!/usr/bin/env bash
# DriftWatch interactive demo. Works on macOS and Linux.
# Backs up live-state.json and the policies folder, injects a drift scenario,
# runs detection and (optionally) remediation, then restores everything.
set -u

pause() { read -r -p "$*"; }
run() { npx ts-node index.ts "$@"; }

backup_dir=$(mktemp -d)
cp live-state.json "$backup_dir/live-state.json"
cp -R policies "$backup_dir/policies"
restore() {
  cp "$backup_dir/live-state.json" live-state.json
  rm -rf policies && cp -R "$backup_dir/policies" policies
  rm -rf "$backup_dir"
}
trap restore EXIT

# Edit live-state.json with Node so the demo does not depend on sed flavors.
mutate() {
  node -e "
    const fs = require('fs');
    const state = JSON.parse(fs.readFileSync('live-state.json', 'utf8'));
    ($1)(state);
    fs.writeFileSync('live-state.json', JSON.stringify(state, null, 2));
  "
}

# Start every scenario from a compliant baseline.
run --fix > /dev/null 2>&1
run --clear > /dev/null

echo "DriftWatch interactive demo"
echo "---------------------------"
echo "1) Unauthorized change  (rogue port opened on web-server)"
echo "2) Accidental deletion  (required SSH rule removed)"
echo "3) In-place edit        (HTTPS moved to a different port)"
echo "4) Bad policy           (malformed YAML rejected by schema validation)"
echo "5) Clean run            (verify compliance)"
read -r -p "Choose a scenario [1-5]: " choice

case $choice in
  1) mutate "s => s['web-server'].push({ id: 'rogue-exploit', port: 666, protocol: 'tcp' })"; scenario="Unauthorized rule" ;;
  2) mutate "s => { s.infrastructure = s.infrastructure.filter(r => r.id !== 'ssh-inbound'); }"; scenario="Missing required rule" ;;
  3) mutate "s => { s['web-server'].find(r => r.id === 'https-in').port = 8443; }"; scenario="Changed rule" ;;
  4) printf 'resource_name: "broken"\nrules:\n  - id: "bad"\n    port: "INVALID"\n    protocol: "tcp"\n' > policies/broken.yaml; scenario="Schema validation" ;;
  5) scenario="Baseline compliance" ;;
  *) echo "Invalid choice."; exit 1 ;;
esac

echo
pause "Step 1: detect drift. Press Enter to run the audit..."
run
status=$?

if [[ $choice == 4 ]]; then
  result="Rejected before any comparison ran (exit code $status)"
elif [[ $status -eq 0 ]]; then
  result="Compliant, nothing to fix"
else
  read -r -p "Step 2: remediate all drift now? (y/n): " confirm
  if [[ $confirm =~ ^[yY] ]]; then
    run --fix
    result="Remediated"
  else
    result="Reported only, left for manual review"
  fi
fi

echo
pause "Step 3: view the audit trail. Press Enter..."
run --history

echo
echo "Scenario: $scenario"
echo "Result:   $result"
echo "Your original live-state.json and policies have been restored."
