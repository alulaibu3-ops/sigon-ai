function isRecord(value) {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function defineValue(target, key, value) {
  Object.defineProperty(target, key, {
    configurable: true,
    enumerable: true,
    value,
    writable: true,
  });
}

export function mergeProfile(existing, update) {
  if (!isRecord(existing) || !isRecord(update)) {
    throw new Error("Profiles must be JSON objects.");
  }

  const merged = { ...existing };
  for (const [key, incomingValue] of Object.entries(update)) {
    const existingValue = existing[key];
    let value = incomingValue;
    if (isRecord(existingValue) && isRecord(incomingValue)) {
      value = mergeProfile(existingValue, incomingValue);
    } else if (Array.isArray(existingValue) && Array.isArray(incomingValue)) {
      value = [...existingValue];
      for (const item of incomingValue) {
        if (!existingValue.some((existingItem) => JSON.stringify(existingItem) === JSON.stringify(item))) {
          value.push(item);
        }
      }
    }
    defineValue(merged, key, value);
  }
  return merged;
}
