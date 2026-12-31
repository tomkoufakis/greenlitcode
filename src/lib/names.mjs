// A scorecard is a file that may come from someone else, so names read from it are checked before they become part of a path.

/** An area id or prompt name: lower-case letters, digits and hyphens only. */
export function plainName(value, what) {
  if (typeof value !== 'string' || !/^[a-z0-9][a-z0-9-]*$/.test(value)) throw new Error(`${what} ${JSON.stringify(value)} is not valid: use only lower-case letters, digits and hyphens`)
  return value
}

/** Text used inside a report's file name, such as a repository name: anything that cannot point to another folder. */
export function fileNamePart(value, what) {
  if (/[/\\:]/.test(String(value))) throw new Error(`${what} ${JSON.stringify(value)} is not valid: it cannot contain "/", "\\" or ":"`)
  return value
}
