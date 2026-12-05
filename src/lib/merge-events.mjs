// Combines every imported/<source>-events.json file into one sorted list of events.
export function mergeEventFiles(files) {
  const events = [];
  const checkedAt = {};
  const seen = new Map();
  for (const [path, file] of files) {
    const name = /([^/]+)-events\.json$/.exec(path)?.[1];
    if (!name) throw new Error(`${path}: the file name must look like <source>-events.json.`);
    if (file.source !== name) {
      throw new Error(`${path}: "source" is "${file.source}" but the file name says "${name}". Make them match.`);
    }
    checkedAt[name] = file.checkedAt;
    for (const event of file.events) {
      if (seen.has(event.id)) throw new Error(`${path}: event id "${event.id}" is also in ${seen.get(event.id)}. Ids must be unique across sources.`);
      seen.set(event.id, path);
      events.push(event);
    }
  }
  events.sort((a, b) => a.start.localeCompare(b.start) || a.id.localeCompare(b.id));
  return { events, checkedAt };
}
