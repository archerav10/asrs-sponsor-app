// Training homes: practice locations with made-up residents, used to try
// the apps and their reports without touching real data.
//
// - A training home is granted only to the training admin account, so
//   every report scoped by Granted Locations already keeps it apart.
// - Agency-wide reports leave training homes out for real accounts, and
//   a training-only account sees only training data in them.
// - The alert, reminder and text jobs list the real homes by name, so a
//   training home never sends texts.
const TRAINING_LOCATIONS = ['OpalineRoad'];

function norm(s) { return String(s || '').toLowerCase().replace(/[^a-z]/g, ''); }

function isTrainingLocation(location) {
  const n = norm(location);
  return !!n && TRAINING_LOCATIONS.some(function (t) { return norm(t) === n; });
}

// True when every location in the list is a training home (and there is at least one).
function isTrainingOnly(locations) {
  const list = (locations || []).filter(Boolean);
  return list.length > 0 && list.every(isTrainingLocation);
}

// Keep rows whose location is (training) or is not (real) a training home.
function splitByTraining(rows, locationOf, training) {
  return (rows || []).filter(function (r) { return isTrainingLocation(locationOf(r)) === !!training; });
}

module.exports = { TRAINING_LOCATIONS, isTrainingLocation, isTrainingOnly, splitByTraining };
