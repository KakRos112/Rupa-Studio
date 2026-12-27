// An open Studio tab asks for the status every two seconds, or about once a
// minute while hidden. When those requests stop, every tab is closed and the
// waiting Codex processes can go. Working ones are not in the idle pool, so they
// finish first and are closed on a later pass.
module.exports = function sleepWithoutTabs(release, limit = 90000) {
  let seen = Date.now();
  setInterval(() => {
    if (Date.now() - seen > limit) release();
  }, Math.min(15000, limit / 2)).unref();
  return () => {
    seen = Date.now();
  };
};
