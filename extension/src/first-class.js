// first-class.js — the first dashboard of each browser session opens the
// first class (its week and grade chart), so people see that a class opens.
//
// The background answers the dashboard's 'first-class' message with
// firstClassOnce: yes once per browser session, then no. It's kept in
// browser.storage.session, which the browser empties when it restarts and
// when the extension is updated or reloaded, so no startup event is needed
// (those don't fire reliably, e.g. for a build loaded from the command
// line). Content scripts can't read that area in every browser, hence the
// message. Without the area (Safari before 16.4) it's remembered while the
// background runs.

const KEY = 'firstClassShown';

// firstClassOnce(area) -> take(): Promise<boolean>. Questions are answered
// one at a time, so dashboards asking at once (tabs restored after a
// restart) get one yes between them. A storage error is a no.
export function firstClassOnce(area) {
  let shown = false; // without a session area
  let chain = Promise.resolve();
  return () => {
    const answer = chain.then(async () => {
      if (!area) {
        if (shown) return false;
        shown = true;
        return true;
      }
      const got = await area.get(KEY);
      if (got && got[KEY]) return false;
      await area.set({ [KEY]: true });
      return true;
    }).catch(() => false);
    chain = answer;
    return answer;
  };
}
