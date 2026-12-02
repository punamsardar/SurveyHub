export function createSurveyAutosaver({
  save,
  onStatus = () => {},
  onSaved = () => {},
  onFailure = () => {},
  delay = 700
}) {
  let timer = null;
  let latestPayload = null;
  let version = 0;
  let inFlight = false;
  let inFlightPromise = null;
  let lastError = null;
  let disposed = false;

  async function flush() {
    if (timer) {
      clearTimeout(timer);
      timer = null;
    }
    if (disposed || !latestPayload) return { saved: true };
    if (inFlight) {
      const activeRequest = inFlightPromise;
      await activeRequest;
      if (!disposed && version !== activeRequest.version) return flush();
      return { saved: lastError === null, error: lastError };
    }

    const savedVersion = version;
    const payload = latestPayload;
    inFlight = true;
    onStatus('saving');
    const request = (async () => {
      try {
        const result = await save(payload, { version: savedVersion });
        lastError = null;
        if (!disposed) {
          onSaved(result, {
            payload,
            version: savedVersion,
            isLatest: version === savedVersion
          });
          if (version === savedVersion) onStatus('saved');
        }
      } catch (error) {
        lastError = error;
        if (!disposed) {
          const isLatest = version === savedVersion;
          onFailure(error, { payload, version: savedVersion, isLatest });
          if (isLatest) onStatus('failed');
        }
      } finally {
        inFlight = false;
        inFlightPromise = null;
      }
    })();
    request.version = savedVersion;
    inFlightPromise = request;
    await request;
    if (!disposed && version !== savedVersion) return flush();
    return { saved: lastError === null, error: lastError };
  }

  function schedule(payload) {
    latestPayload = JSON.parse(JSON.stringify(payload));
    version += 1;
    onStatus('saving');
    if (timer) clearTimeout(timer);
    timer = setTimeout(() => {
      timer = null;
      void flush();
    }, delay);
    return version;
  }

  return {
    schedule,
    flush,
    dispose() {
      disposed = true;
      if (timer) clearTimeout(timer);
      timer = null;
    }
  };
}
